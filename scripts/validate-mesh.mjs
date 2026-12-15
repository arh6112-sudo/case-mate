#!/usr/bin/env node
/**
 * Independent manufacturing-export validator (QA). Does NOT import any CaseStudio product code.
 *
 *   node scripts/validate-mesh.mjs <file.stl|file.3mf> [...more] [--json] [--weld=1e-5]
 *
 * Checks per mesh (per object for 3MF, plus the whole build):
 *  - closed 2-manifold: every undirected edge used by exactly two triangles, in opposite directions
 *  - boundary edges (used once), non-manifold edges (used > 2 times), orientation flips
 *  - degenerate triangles (collapsed indices after welding, or area below 1e-9 mm²)
 *  - outward orientation: positive signed volume
 *  - connected components (triangles sharing a welded vertex)
 *  - bounding box, volume (mm³), surface area (mm²)
 * Exit code 0 when every mesh passes, 1 otherwise, 2 on usage / parse errors.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';

// ------------------------------------------------------------------ parsing

/** @returns {{ name: string, positions: Float32Array|Float64Array, indices: Uint32Array|null }[]} */
export function parseSTL(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const binaryLen = u8.byteLength >= 84 ? 84 + dv.getUint32(80, true) * 50 : -1;
  const head = strFromU8(u8.subarray(0, Math.min(u8.byteLength, 512)));
  if (binaryLen !== u8.byteLength && /^\s*solid/.test(head)) {
    // ASCII STL
    const text = strFromU8(u8);
    const nums = [];
    const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
    let m;
    while ((m = re.exec(text))) nums.push(+m[1], +m[2], +m[3]);
    if (nums.length % 9) throw new Error('ASCII STL: vertex count is not a multiple of 3');
    return [{ name: 'stl', positions: Float64Array.from(nums), indices: null }];
  }
  if (binaryLen !== u8.byteLength) throw new Error(`Binary STL: size ${u8.byteLength} does not match triangle count (${binaryLen})`);
  const tris = dv.getUint32(80, true);
  const positions = new Float32Array(tris * 9);
  let o = 84;
  for (let t = 0; t < tris; t++) {
    o += 12; // facet normal (ignored; orientation is checked from winding)
    for (let k = 0; k < 9; k++) positions[t * 9 + k] = dv.getFloat32(o + k * 4, true);
    o += 38;
  }
  return [{ name: 'stl', positions, indices: null }];
}

const attr = (s, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(s); return m ? m[1] : undefined; };

/**
 * PrusaSlicer keeps the parts of an object as triangle ranges of one mesh (Metadata/Slic3r_PE_model.config). It prints
 * them as separate volumes, so each is checked on its own. The ranges must cover every triangle exactly once.
 */
function prusaVolumes(files) {
  const out = new Map();
  const config = files['Metadata/Slic3r_PE_model.config'];
  if (!config) return out;
  for (const o of strFromU8(config).matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    out.set(attr(o[1], 'id'), [...o[2].matchAll(/<volume\b([^>]*)>([\s\S]*?)<\/volume>/g)].map((v) => ({ first: +attr(v[1], 'firstid'), last: +attr(v[1], 'lastid'), name: /key="name" value="([^"]*)"/.exec(v[2])?.[1] })));
  }
  return out;
}

/** 3MF core: every <object type="model"> with a <mesh>, placed by its <build><item> transform(s). */
export function parse3MF(bytes) {
  const files = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const modelPath = Object.keys(files).find((k) => /\.model$/i.test(k));
  if (!modelPath) throw new Error('3MF: no .model part in the package');
  if (!files['[Content_Types].xml']) throw new Error('3MF: missing [Content_Types].xml');
  const xml = strFromU8(files[modelPath]);
  const unit = attr(/<model\b[^>]*>/.exec(xml)?.[0] ?? '', 'unit') ?? 'millimeter';
  const objects = new Map();
  const volumes = prusaVolumes(files);
  const objRe = /<object\b([^>]*)>([\s\S]*?)<\/object>/g;
  let m;
  while ((m = objRe.exec(xml))) {
    const id = attr(m[1], 'id');
    const name = attr(m[1], 'name') ?? `object ${id}`;
    const body = m[2];
    const vs = [];
    const vRe = /<vertex\b([^>]*)\/>/g;
    let v;
    while ((v = vRe.exec(body))) vs.push(+attr(v[1], 'x'), +attr(v[1], 'y'), +attr(v[1], 'z'));
    const ts = [];
    const tRe = /<triangle\b([^>]*)\/>/g;
    let t;
    while ((t = tRe.exec(body))) ts.push(+attr(t[1], 'v1'), +attr(t[1], 'v2'), +attr(t[1], 'v3'));
    if (vs.length) objects.set(id, { name, positions: Float64Array.from(vs), indices: Uint32Array.from(ts) });
    else if (/<component\b/.test(body)) objects.set(id, { name, components: [...body.matchAll(/<component\b([^>]*)\/?>/g)].map((c) => ({ objectid: attr(c[1], 'objectid'), transform: attr(c[1], 'transform') })) });
  }
  const items = [...xml.matchAll(/<item\b([^>]*)\/?>/g)].map((x) => ({ objectid: attr(x[1], 'objectid'), transform: attr(x[1], 'transform') }));
  const out = [];
  const parseTf = (s) => (s ?? '1 0 0 0 1 0 0 0 1 0 0 0').trim().split(/\s+/).map(Number);
  // row vectors: p' = p · A · B  (component transform first, then its parent's / the build item's)
  const mul = (a, b) => {
    const r = new Array(12);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0);
    return r;
  };
  // 3MF components: an object made of other objects, each with its own transform (resolved recursively)
  const place = (objectid, tf, depth) => {
    const obj = objects.get(objectid);
    if (!obj) throw new Error(`3MF: reference to missing object ${objectid}`);
    if (depth > 16) throw new Error('3MF: component nesting too deep');
    if (obj.components) { for (const c of obj.components) place(c.objectid, mul(parseTf(c.transform), tf), depth + 1); return; }
    const p = obj.positions, q = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
      q[i] = x * tf[0] + y * tf[3] + z * tf[6] + tf[9];
      q[i + 1] = x * tf[1] + y * tf[4] + z * tf[7] + tf[10];
      q[i + 2] = x * tf[2] + y * tf[5] + z * tf[8] + tf[11];
    }
    const parts = volumes.get(objectid);
    if (!parts?.length) { out.push({ name: obj.name, positions: q, indices: obj.indices }); return; }
    let next = 0;
    for (const v of parts) {
      if (v.first !== next || v.last < v.first) throw new Error(`3MF: the parts of object ${objectid} do not cover its triangles in order`);
      next = v.last + 1;
      // only the vertices this part uses
      const used = new Map(), at = [];
      const indices = obj.indices.slice(v.first * 3, next * 3).map((i) => { let k = used.get(i); if (k === undefined) { k = used.size; used.set(i, k); at.push(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]); } return k; });
      out.push({ name: v.name ?? obj.name, positions: Float64Array.from(at), indices });
    }
    if (next * 3 !== obj.indices.length) throw new Error(`3MF: object ${objectid} has triangles that belong to no part`);
  };
  for (const it of items.length ? items : [...objects.keys()].map((objectid) => ({ objectid }))) place(it.objectid, parseTf(it.transform), 0);
  out.unit = unit;
  return out;
}

// ------------------------------------------------------------------ analysis

/**
 * Validate one triangle mesh. `indices` null = triangle soup (STL): vertices are welded first.
 * @returns report object
 */
export function analyzeMesh({ name, positions, indices }, { weld = 1e-5 } = {}) {
  // weld vertices on a grid of size `weld` (exact float repeats collapse; near-duplicates within weld too)
  const nIn = indices ? positions.length / 3 : positions.length / 3;
  const key = (i) => `${Math.round(positions[i * 3] / weld)},${Math.round(positions[i * 3 + 1] / weld)},${Math.round(positions[i * 3 + 2] / weld)}`;
  const map = new Map();
  const remap = new Uint32Array(nIn);
  const P = [];
  for (let i = 0; i < nIn; i++) {
    const k = key(i);
    let j = map.get(k);
    if (j === undefined) { j = P.length / 3; map.set(k, j); P.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]); }
    remap[i] = j;
  }
  const triCount = indices ? indices.length / 3 : nIn / 3;
  const T = new Uint32Array(triCount * 3);
  for (let t = 0; t < triCount * 3; t++) T[t] = remap[indices ? indices[t] : t];

  let degenerate = 0, volume6 = 0, area = 0;
  const bbMin = [Infinity, Infinity, Infinity], bbMax = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { bbMin[k] = Math.min(bbMin[k], P[i + k]); bbMax[k] = Math.max(bbMax[k], P[i + k]); }
  const edges = new Map(); // undirected key -> { fwd, rev }
  const valid = new Uint8Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2];
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ar = Math.hypot(nx, ny, nz) / 2;
    if (a === b || b === c || a === c || ar < 1e-9) { degenerate++; continue; }
    valid[t] = 1;
    area += ar;
    volume6 += ax * nx + ay * ny + az * nz; // divergence theorem with origin at 0 (a · (u × v))
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const lo = Math.min(p, q), hi = Math.max(p, q);
      const k = lo * 4294967296 + hi;
      let e = edges.get(k);
      if (!e) { e = { fwd: 0, rev: 0 }; edges.set(k, e); }
      if (p < q) e.fwd++; else e.rev++;
    }
  }
  let boundary = 0, nonManifold = 0, flipped = 0;
  for (const e of edges.values()) {
    const n = e.fwd + e.rev;
    if (n === 1) boundary++;
    else if (n > 2) nonManifold++;
    else if (e.fwd !== 1) flipped++;
  }
  // connected components via union-find over welded vertices of valid triangles
  const parent = new Int32Array(P.length / 3).map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const unite = (x, y) => { x = find(x); y = find(y); if (x !== y) parent[x] = y; };
  const used = new Uint8Array(P.length / 3);
  for (let t = 0; t < triCount; t++) {
    if (!valid[t]) continue;
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2];
    used[a] = used[b] = used[c] = 1;
    unite(a, b); unite(b, c);
  }
  const roots = new Set();
  for (let i = 0; i < used.length; i++) if (used[i]) roots.add(find(i));
  const volume = volume6 / 6;
  const problems = [];
  if (!triCount) problems.push('no triangles');
  if (boundary) problems.push(`${boundary} open (boundary) edges`);
  if (nonManifold) problems.push(`${nonManifold} non-manifold edges`);
  if (flipped) problems.push(`${flipped} edges with inconsistent triangle orientation`);
  if (degenerate) problems.push(`${degenerate} degenerate triangles`);
  if (volume <= 0) problems.push(`signed volume ${volume.toFixed(2)} mm³ ≤ 0 (normals point inwards)`);
  return {
    name, triangles: triCount, vertices: P.length / 3, components: roots.size,
    boundaryEdges: boundary, nonManifoldEdges: nonManifold, flippedEdges: flipped, degenerateTriangles: degenerate,
    volume: +volume.toFixed(3), surfaceArea: +area.toFixed(3),
    bbox: { min: bbMin.map((x) => +x.toFixed(4)), max: bbMax.map((x) => +x.toFixed(4)), size: bbMax.map((x, k) => +(x - bbMin[k]).toFixed(4)) },
    ok: problems.length === 0, problems,
  };
}

/** Validate a file's bytes. kind: 'stl' | '3mf' (guessed from the ZIP signature when omitted). */
export function validateBytes(bytes, kind) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const isZip = u8[0] === 0x50 && u8[1] === 0x4b;
  const k = kind ?? (isZip ? '3mf' : 'stl');
  const meshes = k === '3mf' ? parse3MF(u8) : parseSTL(u8);
  const reports = meshes.map((m) => analyzeMesh(m));
  // whole build: all objects together (bbox / volume / triangle totals)
  const all = reports.length > 1 ? {
    triangles: reports.reduce((s, r) => s + r.triangles, 0),
    volume: +reports.reduce((s, r) => s + r.volume, 0).toFixed(3),
    bbox: {
      min: [0, 1, 2].map((i) => Math.min(...reports.map((r) => r.bbox.min[i]))),
      max: [0, 1, 2].map((i) => Math.max(...reports.map((r) => r.bbox.max[i]))),
    },
  } : null;
  return { kind: k, unit: meshes.unit ?? 'millimeter', objects: reports, build: all, ok: reports.length > 0 && reports.every((r) => r.ok) };
}

// ------------------------------------------------------------------ CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const files = args.filter((a) => !a.startsWith('--'));
  const json = args.includes('--json');
  if (!files.length) { console.error('usage: node scripts/validate-mesh.mjs <file.stl|file.3mf> [...] [--json]'); process.exit(2); }
  let allOk = true;
  const out = [];
  for (const f of files) {
    try {
      const r = validateBytes(readFileSync(f), /\.3mf$/i.test(f) ? '3mf' : /\.stl$/i.test(f) ? 'stl' : undefined);
      out.push({ file: f, ...r });
      allOk &&= r.ok;
      if (!json) {
        console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${basename(f)}  (${r.kind}, ${r.objects.length} object${r.objects.length > 1 ? 's' : ''})`);
        for (const o of r.objects) console.log(`   ${o.ok ? 'ok ' : 'BAD'} ${o.name}: ${o.triangles} tris, ${o.components} body, vol ${o.volume} mm³, size ${o.bbox.size.join(' × ')} mm${o.problems.length ? ' — ' + o.problems.join('; ') : ''}`);
      }
    } catch (e) {
      allOk = false;
      out.push({ file: f, ok: false, error: e.message });
      if (!json) console.log(`ERROR ${basename(f)}: ${e.message}`);
    }
  }
  if (json) console.log(JSON.stringify(out, null, 2));
  process.exit(out.some((x) => x.error) ? 2 : allOk ? 0 : 1);
}
