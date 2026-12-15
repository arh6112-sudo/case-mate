/**
 * Manufacturing files for a multipart case: one STL per component, a 3MF (assembled, or separate parts laid out on build
 * plates), the assembly guide and a ZIP of everything. Pure functions on AssemblyExport (engine/assembly); access control
 * lives in services/multipartExport.ts.
 */
import { strToU8, zipSync } from 'fflate';
import type { AssemblyExport, Transform } from '@/types/assembly';
import type { MeshData } from '@/types/engine';
import { SLICER_SETTINGS_PATH, slicerSettings, type SlicerObject } from './slicerSettings';
import { toBinarySTL } from './stl';
import { fileDefects } from '../geometry/mesh';

type Comp = AssemblyExport['components'][number];

/** Build plate used when no printer is selected (a common minimum, stated in the guide). */
export const DEFAULT_BED: [number, number, number] = [220, 220, 220];
const SPACING = 6;

export const slugPart = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const componentFile = (phoneId: string, id: string) => `${slugPart(phoneId)}__${slugPart(id)}.stl`;

/** Applies a row-major 3×4 transform (3MF order). */
export function transformMesh(mesh: MeshData, t: Transform): MeshData {
  const p = mesh.positions, out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    out[i] = x * t[0] + y * t[3] + z * t[6] + t[9];
    out[i + 1] = x * t[1] + y * t[4] + z * t[7] + t[10];
    out[i + 2] = x * t[2] + y * t[5] + z * t[8] + t[11];
  }
  return { positions: out, indices: mesh.indices };
}

export function meshBounds(mesh: MeshData) {
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i++) { const k = i % 3; min[k] = Math.min(min[k], mesh.positions[i]); max[k] = Math.max(max[k], mesh.positions[i]); }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as [number, number, number] };
}

/** Mesh of one component in print orientation, standing on z = 0 and centred: exactly what its STL holds. */
function printMesh(c: Pick<Comp, 'mesh' | 'print'>): MeshData {
  const m = transformMesh(c.mesh, c.print);
  const b = meshBounds(m);
  return transformMesh(m, [1, 0, 0, 0, 1, 0, 0, 0, 1, -(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]);
}

/** STL of one component in print orientation. */
export const componentSTL = (c: Comp): ArrayBuffer => toBinarySTL(printMesh(c), `CASEVO ${c.name}`);

/** Last check on the meshes about to be written: throws when a part, or one of its colour volumes, is not closed. */
export function assertClosed(components: Pick<Comp, 'name' | 'mesh' | 'print' | 'volumes'>[]) {
  const open = components.filter((c) => [printMesh(c), ...c.volumes.map((v) => v.mesh)].some((m) => !m.indices.length || fileDefects(m).openEdges > 0));
  if (open.length) throw new Error(`Not exported: the surface of ${open.map((c) => c.name).join(', ')} is not closed. Change the camera clearance or contour slightly and try again.`);
}

/** The same check for the meshes of a one-piece case. */
export function assertMeshClosed(meshes: MeshData[]) {
  if (meshes.some((m) => !m.indices.length || fileDefects(m).openEdges > 0)) throw new Error('Not exported: the surface of the case is not closed. Change the pattern or the camera clearance slightly and try again.');
}

export interface PlateItem { id: string; transform: Transform; /** footprint on the bed */ rect: [number, number, number, number] }
export interface Plates { plates: PlateItem[][]; oversize: string[]; bed: [number, number, number] }

/**
 * Shelf packing of the print-oriented components; a component that does not fit next to the others starts a new plate.
 * Packing decisions use the component size only (print orientation is the case frame or a half turn about x, so the
 * footprint is size x × size y): the package plan (preview geometry, no meshes) and the download give the same plates.
 */
export function packPlates(items: { id: string; size: [number, number, number] }[], bed: [number, number, number] = DEFAULT_BED): { plates: { id: string; turn: boolean; rect: [number, number, number, number] }[][]; oversize: string[] } {
  const margin = 4;
  const oversize: string[] = [];
  const sorted = items.map((c) => {
    const turn = c.size[0] > bed[0] - 2 * margin || c.size[1] > bed[1] - 2 * margin;
    return { c, turn, w: turn ? c.size[1] : c.size[0], h: turn ? c.size[0] : c.size[1] };
  }).sort((p, q) => q.h * q.w - p.h * p.w || p.c.id.localeCompare(q.c.id));
  const plates: { items: { id: string; turn: boolean; rect: [number, number, number, number] }[]; x: number; y: number; row: number }[] = [];
  for (const it of sorted) {
    if (it.w > bed[0] || it.h > bed[1] || it.c.size[2] > bed[2]) { oversize.push(it.c.id); continue; }
    const m = Math.min(margin, (bed[0] - it.w) / 2, (bed[1] - it.h) / 2);
    let spot: { p: (typeof plates)[number]; x: number; y: number } | null = null;
    for (const p of plates) {
      if (p.x + it.w <= bed[0] - m && p.y + it.h <= bed[1] - m) { spot = { p, x: p.x, y: p.y }; break; }
      const y2 = p.y + p.row + SPACING;
      if (y2 + it.h <= bed[1] - m && m + it.w <= bed[0] - m + 1e-9) { p.y = y2; p.row = 0; spot = { p, x: m, y: y2 }; break; }
    }
    if (!spot) { const p = { items: [], x: m, y: m, row: 0 }; plates.push(p); spot = { p, x: m, y: m }; }
    spot.p.items.push({ id: it.c.id, turn: it.turn, rect: [spot.x, spot.y, spot.x + it.w, spot.y + it.h] });
    spot.p.x = spot.x + it.w + SPACING;
    spot.p.row = Math.max(spot.p.row, it.h);
  }
  return { plates: plates.map((p) => p.items), oversize };
}

/** Plates with the transforms that put each print-oriented mesh on its spot. */
export function layoutPlates(a: AssemblyExport, bed: [number, number, number] = DEFAULT_BED): Plates {
  const packed = packPlates(a.components, bed);
  const plates = packed.plates.map((plate) => plate.map((it) => {
    const c = a.components.find((k) => k.id === it.id)!;
    // print orientation, optional quarter turn about z, then to its spot on the bed
    const base = c.print;
    const r: Transform = it.turn ? [-base[1], base[0], base[2], -base[4], base[3], base[5], -base[7], base[6], base[8], -base[10], base[9], base[11]] as Transform : base;
    const rb = meshBounds(transformMesh(c.mesh, r));
    const t = [...r] as Transform;
    t[9] += it.rect[0] - rb.min[0]; t[10] += it.rect[1] - rb.min[1]; t[11] -= rb.min[2];
    return { id: it.id, transform: t, rect: it.rect };
  }));
  return { plates, oversize: packed.oversize, bed };
}

// ---------------------------------------------------------------- 3MF

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
const num = (v: number) => String(+v.toFixed(5));
const tf = (t: Transform) => t.map(num).join(' ');

/** Float32 values printed with enough digits to round-trip, so distinct vertices never merge in the file. */
function meshXml(mesh: MeshData): string {
  const out: string[] = ['<mesh><vertices>'];
  const p = mesh.positions;
  const f = (v: number) => String(+v.toPrecision(9));
  for (let i = 0; i < p.length; i += 3) out.push(`<vertex x="${f(p[i])}" y="${f(p[i + 1])}" z="${f(p[i + 2])}"/>`);
  out.push('</vertices><triangles>');
  for (let t = 0; t < mesh.indices.length; t += 3) out.push(`<triangle v1="${mesh.indices[t]}" v2="${mesh.indices[t + 1]}" v3="${mesh.indices[t + 2]}"/>`);
  out.push('</triangles></mesh>');
  return out.join('');
}

/**
 * Standard 3MF with named objects and per-part colours (<basematerials>).
 *  - assembled: one build object whose components sit in their assembled position (for multi-material printing in place)
 *  - separate: the given plate's parts, each its own build object, print-oriented and side by side
 * Colours are plain 3MF display colours; every material and colour also gets its own filament number for the slicers that
 * read it (slicerSettings.ts), which the user can change there.
 */
export function multipart3MF(a: AssemblyExport, opts: { title: string; mode: 'assembled' | 'separate'; plate?: PlateItem[]; bed?: [number, number, number]; materialName?: (id: string) => string }): Uint8Array {
  const matName = opts.materialName ?? ((id) => id.toUpperCase());
  const comps = opts.mode === 'assembled' ? a.components : a.components.filter((c) => opts.plate?.some((i) => i.id === c.id));
  const bases: { key: string; name: string; color: string }[] = [];
  const baseIndex = (c: Comp, color: string) => {
    const key = `${c.materialId}|${color.toLowerCase()}`;
    let i = bases.findIndex((b) => b.key === key);
    if (i < 0) { i = bases.length; bases.push({ key, name: `${matName(c.materialId)} ${color.toUpperCase()}`, color }); }
    return i;
  };
  let next = 2;
  const objects: string[] = [];
  const idOf = new Map<string, number>();
  const partsOf = new Map<string, SlicerObject['parts']>();
  for (const c of comps) {
    const vols = c.volumes.map((v, i) => {
      const id = next++;
      const name = c.volumes.length > 1 ? `${c.name} (colour ${i + 1})` : c.name;
      const material = baseIndex(c, v.color);
      partsOf.set(c.id, [...(partsOf.get(c.id) ?? []), { id, name, filament: material + 1 }]);
      objects.push(`<object id="${id}" name="${esc(name)}" partnumber="${esc(c.id)}" type="model" pid="1" pindex="${material}">${meshXml(v.mesh)}</object>`);
      return id;
    });
    if (vols.length === 1) idOf.set(c.id, vols[0]);
    else {
      const id = next++;
      objects.push(`<object id="${id}" name="${esc(c.name)}" partnumber="${esc(c.id)}" type="model"><components>${vols.map((v) => `<component objectid="${v}"/>`).join('')}</components></object>`);
      idOf.set(c.id, id);
    }
  }
  const bed = opts.bed ?? DEFAULT_BED;
  let items: string;
  let slicer: SlicerObject[];
  if (opts.mode === 'assembled') {
    const id = next++;
    objects.push(`<object id="${id}" name="${esc(opts.title)}" type="model"><components>${comps.map((c) => `<component objectid="${idOf.get(c.id)}" transform="${tf(c.assembled)}"/>`).join('')}</components></object>`);
    const minZ = Math.min(...comps.map((c) => meshBounds(c.mesh).min[2]));
    slicer = [{ id, name: opts.title, parts: comps.flatMap((c) => partsOf.get(c.id)!) }];
    items = `<item objectid="${id}" transform="${tf([1, 0, 0, 0, 1, 0, 0, 0, 1, bed[0] / 2, bed[1] / 2, -minZ])}"/>`;
  } else {
    slicer = comps.map((c) => ({ id: idOf.get(c.id)!, name: c.name, parts: partsOf.get(c.id)! }));
    items = (opts.plate ?? []).map((i) => `<item objectid="${idOf.get(i.id)}" transform="${tf(i.transform)}"/>`).join('');
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${esc(opts.title)}</metadata>
<metadata name="Application">CASEVO</metadata>
<resources>
<basematerials id="1">${bases.map((b) => `<base name="${esc(b.name)}" displaycolor="${b.color.toUpperCase()}FF"/>`).join('')}</basematerials>
${objects.join('\n')}
</resources>
<build>${items}</build>
</model>`;
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(model),
    [SLICER_SETTINGS_PATH]: slicerSettings(slicer),
  });
}

// ---------------------------------------------------------------- assembly guide

/** Shaded line-of-sight drawing of the exploded assembly (painter's algorithm on the manufacturing meshes). */
export interface ExplodedScene { tris: { pts: [number, number][]; rgb: [number, number, number] }[]; labels: { x: number; y: number; n: number }[]; box: [number, number, number, number]; fromInside: boolean }

/** The exploded view as flat shaded triangles (back to front, y down) plus numbered part labels. */
export function explodedScene(a: AssemblyExport, exploded = true, fromInside = a.components.some((c) => c.attachment?.insertFrom === 'inside')): ExplodedScene {
  const norm = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]); return v.map((k) => k / l); };
  const cross = (p: number[], q: number[]) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  // towards the viewer: from the inside of the case (parts inserted from inside float between case and viewer) or the back
  const dir = norm(fromInside ? [-0.55, 0.35, 0.76] : [-0.62, 0.3, -0.72]);
  const right = norm(cross([0, 1, 0], dir)), up = cross(dir, right);
  const dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const tris: { d: number; pts: [number, number][]; rgb: [number, number, number] }[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const labels: ExplodedScene['labels'] = [];
  for (const [n, c] of a.components.entries()) {
    const off = exploded ? c.explode * 2.2 : 0;
    const rgb = [1, 3, 5].map((i) => parseInt(c.color.slice(i, i + 2), 16));
    const p = c.mesh.positions;
    let cx = 0, cy = -Infinity, sum = 0;
    for (let t = 0; t < c.mesh.indices.length; t += 3) {
      const v = [0, 1, 2].map((k) => { const i = c.mesh.indices[t + k] * 3; return [p[i], p[i + 1], p[i + 2] + off]; });
      const nrm = cross(v[1].map((k, i) => k - v[0][i]), v[2].map((k, i) => k - v[0][i]));
      const l = Math.hypot(nrm[0], nrm[1], nrm[2]);
      if (l < 1e-9 || dot(nrm, dir) <= 0) continue;
      const shade = 0.45 + 0.55 * Math.max(0, dot(nrm, norm([-0.3, 0.6, fromInside ? 0.8 : -0.8])) / l);
      const s = v.map((q) => [dot(q, right), -dot(q, up)] as [number, number]);
      for (const [x, y] of s) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); cx += x; sum++; cy = Math.max(cy, y); }
      tris.push({ d: v.reduce((m, q) => m + dot(q, dir), 0) / 3, pts: s, rgb: rgb.map((k) => Math.round(Math.min(255, 40 + k * shade * 0.85))) as [number, number, number] });
    }
    if (sum) labels.push({ x: cx / sum, y: cy + 4, n: n + 1 });
  }
  tris.sort((p, q) => p.d - q.d);
  return { tris: tris.map(({ pts, rgb }) => ({ pts, rgb })), labels, box: [x0, y0, x1, y1], fromInside };
}

/** Shaded line-of-sight drawing of the exploded assembly as SVG. */
export function explodedSVG(a: AssemblyExport, exploded = true, fromInside?: boolean): string {
  const sc = explodedScene(a, exploded, fromInside);
  const [x0, y0, x1, y1] = sc.box;
  const hex = (rgb: number[]) => `#${rgb.map((k) => k.toString(16).padStart(2, '0')).join('')}`;
  const tris = sc.tris.map((t) => ({ pts: t.pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), fill: hex(t.rgb) }));
  const labels = sc.labels.map((l) => `<g transform="translate(${l.x.toFixed(1)} ${l.y.toFixed(1)})"><circle r="4" fill="#fff" stroke="#111" stroke-width=".4"/><text font-size="5" text-anchor="middle" y="1.7" font-family="sans-serif">${l.n}</text></g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(x0 - 8).toFixed(1)} ${(y0 - 8).toFixed(1)} ${(x1 - x0 + 16).toFixed(1)} ${(y1 - y0 + 20).toFixed(1)}" role="img" aria-label="Exploded assembly">${tris.map((t) => `<polygon points="${t.pts}" fill="${t.fill}" stroke="${t.fill}" stroke-width=".15"/>`).join('')}${labels.join('')}</svg>`;
}
