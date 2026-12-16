import type { M } from './manifold';
import type { MeshData } from '@/types/engine';

/** Plain mesh (positions + indices) of a manifold, optionally with smooth/sharp normals for rendering. */
export function toMeshData(m: M, withNormals: boolean): MeshData {
  const src = withNormals ? m.calculateNormals(0, 40) : m;
  const mesh = src.getMesh();
  const np = mesh.numProp;
  const nv = mesh.vertProperties.length / np;
  const positions = new Float32Array(nv * 3);
  const normals = withNormals && np >= 6 ? new Float32Array(nv * 3) : undefined;
  for (let i = 0; i < nv; i++) {
    positions[i * 3] = mesh.vertProperties[i * np];
    positions[i * 3 + 1] = mesh.vertProperties[i * np + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * np + 2];
    if (normals) {
      normals[i * 3] = mesh.vertProperties[i * np + 3];
      normals[i * 3 + 1] = mesh.vertProperties[i * np + 4];
      normals[i * 3 + 2] = mesh.vertProperties[i * np + 5];
    }
  }
  const out = { positions, normals, indices: new Uint32Array(mesh.triVerts) };
  return withNormals ? out : weldMesh(out);
}

/**
 * Welds vertices that are identical as float32 (how STL stores them) and drops the zero-area triangles this reveals.
 * The kernel keeps vertices that differ only in double precision; in a file they would read as 4-sided edges.
 */
export function weldMesh(mesh: MeshData): MeshData {
  const p = mesh.positions;
  const map = new Map<string, number>();
  const id = new Uint32Array(p.length / 3);
  const pos: number[] = [];
  for (let i = 0; i < id.length; i++) {
    const k = `${p[i * 3]},${p[i * 3 + 1]},${p[i * 3 + 2]}`;
    let v = map.get(k);
    if (v === undefined) { v = map.size; map.set(k, v); pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); }
    id[i] = v;
  }
  const idx: number[] = [];
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const a = id[mesh.indices[t]], b = id[mesh.indices[t + 1]], c = id[mesh.indices[t + 2]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx) };
}

/**
 * Independent watertightness check on exported data: welds vertices by position and verifies
 * that every undirected edge is shared by exactly two triangles with opposite orientation.
 */
export function checkWatertight(mesh: MeshData): { ok: boolean; openEdges: number; nonManifoldEdges: number; at?: [number, number, number] } {
  // exact float32 welding — what STL readers in slicers do
  const key = (i: number) => `${mesh.positions[i * 3]},${mesh.positions[i * 3 + 1]},${mesh.positions[i * 3 + 2]}`;
  const weld = new Map<string, number>();
  const id = new Uint32Array(mesh.positions.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = key(i);
    let v = weld.get(k);
    if (v === undefined) { v = weld.size; weld.set(k, v); }
    id[i] = v;
  }
  const edges = new Map<string, number>();
  const firstVert = new Map<string, number>();
  const idx = mesh.indices;
  for (let t = 0; t < idx.length; t += 3) {
    for (let j = 0; j < 3; j++) {
      const a = id[idx[t + j]], b = id[idx[t + ((j + 1) % 3)]];
      if (a === b) continue;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      const dir = a < b ? 1 : 1000;
      edges.set(k, (edges.get(k) ?? 0) + dir);
      if (!firstVert.has(k)) firstVert.set(k, idx[t + j]);
    }
  }
  let open = 0, nonManifold = 0;
  let at: [number, number, number] | undefined;
  for (const [k, v] of edges) {
    if (v === 1001) continue;
    const fwd = v % 1000, bwd = Math.floor(v / 1000);
    if (fwd + bwd === 1) open++;
    else nonManifold++;
    if (!at) {
      const vi = firstVert.get(k)! * 3;
      at = [mesh.positions[vi], mesh.positions[vi + 1], mesh.positions[vi + 2]];
    }
  }
  return { ok: open === 0 && nonManifold === 0, openEdges: open, nonManifoldEdges: nonManifold, at };
}

/** Distance (mm) within which strict file readers treat two vertices as one; matches scripts/validate-mesh.mjs. */
const WELD = 1e-5;
/** A triangle below this area (mm²) is flat for a strict reader; matches scripts/validate-mesh.mjs. */
const FLAT_AREA = 1e-9;
/** safety margin for meshes that are still to be moved (see fileDefects) */
export const MOVE_MARGIN = 20;

/**
 * What a strict reader finds in a written file: vertices closer than 0.01 µm become one, the triangles that collapse are
 * dropped, and the rest must be closed. Stricter than checkWatertight, which only merges identical coordinates.
 */
export function fileDefects(mesh: MeshData, margin = 1): { openEdges: number; degenerate: number } {
  // margin > 1: also count what would only just pass. Files are moved onto the print bed afterwards, and rounding the new
  // coordinates can flatten a sliver that was still above the limit.
  const READER_WELD = WELD * margin, FLAT = FLAT_AREA * margin;
  const p = mesh.positions, idx = mesh.indices;
  const weld = new Map<string, number>();
  const id = new Uint32Array(p.length / 3);
  const rep: number[] = [];
  for (let i = 0; i < id.length; i++) {
    const k = `${Math.round(p[i * 3] / READER_WELD)},${Math.round(p[i * 3 + 1] / READER_WELD)},${Math.round(p[i * 3 + 2] / READER_WELD)}`;
    let v = weld.get(k);
    if (v === undefined) { v = weld.size; weld.set(k, v); rep.push(i * 3); }
    id[i] = v;
  }
  const edges = new Map<number, number>();
  let degenerate = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const v = [id[idx[t]], id[idx[t + 1]], id[idx[t + 2]]];
    const [a, b, c] = v.map((x) => rep[x]);
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    const area = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2] || area < FLAT) { degenerate++; continue; }
    for (let j = 0; j < 3; j++) {
      const m = v[j], n = v[(j + 1) % 3];
      const k = Math.min(m, n) * 4294967296 + Math.max(m, n);
      edges.set(k, (edges.get(k) ?? 0) + (m < n ? 1 : 1000));
    }
  }
  let openEdges = 0;
  for (const e of edges.values()) if (e !== 1001) openEdges++;
  return { openEdges, degenerate };
}

/**
 * Removes triangles whose three corners lie on one line. They have no area, but their long edge has no partner once a file
 * reader drops them. The edge is turned over to the opposite corner, which moves no vertex and leaves the solid unchanged.
 * Edits that would create another flat or turned-over triangle, or an edge that exists already, are skipped.
 */
export function flipFlatTriangles(mesh: MeshData): MeshData {
  const FLAT = FLAT_AREA;
  const p = mesh.positions, idx = new Uint32Array(mesh.indices), n = p.length / 3;
  const normal = (a: number, b: number, c: number): [number, number, number] => {
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const wx = p[c * 3] - p[a * 3], wy = p[c * 3 + 1] - p[a * 3 + 1], wz = p[c * 3 + 2] - p[a * 3 + 2];
    return [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
  };
  const area = (v: [number, number, number]) => Math.hypot(...v) / 2;
  const dist = (a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  const owner = new Map<number, number>(); // directed edge → triangle
  for (let t = 0; t < idx.length; t += 3) for (let j = 0; j < 3; j++) owner.set(idx[t + j] * n + idx[t + ((j + 1) % 3)], t);
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let t = 0; t < idx.length; t += 3) {
      const v = [idx[t], idx[t + 1], idx[t + 2]];
      if (area(normal(v[0], v[1], v[2])) >= FLAT) continue;
      const j = [0, 1, 2].reduce((m, k) => (dist(v[k], v[(k + 1) % 3]) > dist(v[m], v[(m + 1) % 3]) ? k : m), 0);
      const a = v[j], b = v[(j + 1) % 3], c = v[(j + 2) % 3]; // a–b is the long edge, c lies on it
      const u = owner.get(b * n + a);
      if (u === undefined) continue;
      const d = [idx[u], idx[u + 1], idx[u + 2]].find((x) => x !== a && x !== b)!;
      if (d === c || owner.has(c * n + d) || owner.has(d * n + c)) continue;
      const old = normal(b, a, d), n1 = normal(c, a, d), n2 = normal(b, c, d);
      const same = (q: [number, number, number]) => area(q) >= FLAT && q[0] * old[0] + q[1] * old[1] + q[2] * old[2] > 0;
      if (!same(n1) || !same(n2)) continue;
      for (const [x, y] of [[a, b], [b, c], [c, a], [b, a], [a, d], [d, b]]) owner.delete(x * n + y);
      idx.set([c, a, d], t); idx.set([b, c, d], u);
      for (const q of [t, u]) for (let k = 0; k < 3; k++) owner.set(idx[q + k] * n + idx[q + ((k + 1) % 3)], q);
      changed = true;
    }
    if (!changed) break;
  }
  return { ...mesh, indices: idx };
}

/**
 * Downward-facing area that is not on the build plate, for printing back-down (−Z is down).
 * Faces steeper than `maxAngle` from vertical need support.
 */
export function overhangArea(mesh: MeshData, maxAngleDeg = 50, bedTolerance = 0.3): number {
  const p = mesh.positions, idx = mesh.indices;
  let minZ = Infinity;
  for (let i = 2; i < p.length; i += 3) minZ = Math.min(minZ, p[i]);
  const limit = -Math.cos((maxAngleDeg * Math.PI) / 180);
  let area = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len === 0) continue;
    const cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    if (nz / len < limit && cz > minZ + bedTolerance) area += len / 2;
  }
  return area;
}
