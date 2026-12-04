/**
 * Orthographic projection of the manufacturing meshes with hidden-line removal.
 *
 * Input: the engine's printable part meshes (the same triangles that go to STL / 3MF). Nothing here models the
 * case independently: edges are extracted from the mesh itself.
 *
 *  1. Weld vertices by position (1 µm grid), build the edge → triangle adjacency.
 *  2. Line candidates per view: crease edges (dihedral angle > CREASE_DEG), open / non-manifold edges, and
 *     silhouette edges (one adjacent face towards the viewer, the other away from it).
 *  3. Rasterise all triangles into a software depth buffer (≈ 0.1 mm pixels) and classify samples along each
 *     candidate edge as visible or hidden. Hidden samples that coincide with a visible line are dropped
 *     (visible lines take precedence, as in drafting practice).
 *  4. Chain the resulting segments into polylines and remove collinear points.
 *
 * Sections cut the meshes with a plane: the cut loops come from exact triangle–plane intersections and the
 * geometry beyond the plane is projected from the triangles clipped to the kept half-space.
 */
import type { MeshData } from '@/types/engine';
import type { Vec3, ViewId } from '@/types/drawing';
import { VIEWS, SECTION_VIEW, type ViewDef } from './views';
import { chainSegments, polylineBounds, type Polyline } from './geom2d';

export const CREASE_DEG = 24;

export interface PreparedMesh {
  /** welded vertex positions */
  pos: Float64Array;
  /** triangle vertex indices (welded) */
  tri: Uint32Array;
  /** unit face normals (0,0,0 for degenerate faces) */
  fn: Float64Array;
  /** edges: vertex a, vertex b, face 1, face 2 (-1 = open, -2 = non-manifold) */
  ea: Uint32Array; eb: Uint32Array; ef1: Int32Array; ef2: Int32Array;
  /** crease / open / non-manifold flags (view independent) */
  feature: Uint8Array;
  triangles: number;
}

export interface ViewProjection {
  view: ViewId;
  visible: Polyline[];
  hidden: Polyline[];
  /** paper-space bounds (s0, t0, s1, t1) of the projected geometry */
  bbox: [number, number, number, number];
  stats: { triangles: number; candidates: number; ms: number };
}

export interface SectionProjection {
  axis: 'x' | 'y' | 'z';
  pos: number;
  view: ViewId;
  /** closed cut loops in the section view's paper coordinates */
  loops: Polyline[];
  /** geometry beyond the cutting plane */
  beyond: ViewProjection;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Merges meshes and welds vertices by position. */
export function prepareMeshes(meshes: MeshData[], weldTol = 1e-3): PreparedMesh {
  let nv = 0, nt = 0;
  for (const m of meshes) { nv += m.positions.length / 3; nt += m.indices.length / 3; }
  const inv = 1 / weldTol;
  const pos: number[] = [];
  const map = new Map<string, number>();
  const tri = new Uint32Array(nt * 3);
  let t = 0;
  for (const m of meshes) {
    const n = m.positions.length / 3;
    const remap = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const x = m.positions[i * 3], y = m.positions[i * 3 + 1], z = m.positions[i * 3 + 2];
      const k = `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}`;
      let id = map.get(k);
      if (id === undefined) { id = pos.length / 3; pos.push(x, y, z); map.set(k, id); }
      remap[i] = id;
    }
    for (let i = 0; i < m.indices.length; i++) tri[t++] = remap[m.indices[i]];
  }
  void nv;
  const P = Float64Array.from(pos);
  const fn = new Float64Array(nt * 3);
  for (let f = 0; f < nt; f++) {
    const a = tri[f * 3] * 3, b = tri[f * 3 + 1] * 3, c = tri[f * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-12) { fn[f * 3] = nx / l; fn[f * 3 + 1] = ny / l; fn[f * 3 + 2] = nz / l; }
  }
  // edge adjacency
  const nvw = P.length / 3;
  const emap = new Map<number, number>();
  const ea: number[] = [], eb: number[] = [], ef1: number[] = [], ef2: number[] = [];
  for (let f = 0; f < nt; f++) {
    if (fn[f * 3] === 0 && fn[f * 3 + 1] === 0 && fn[f * 3 + 2] === 0) continue; // degenerate
    for (let j = 0; j < 3; j++) {
      const a = tri[f * 3 + j], b = tri[f * 3 + ((j + 1) % 3)];
      if (a === b) continue;
      const lo = a < b ? a : b, hi = a < b ? b : a;
      const key = lo * nvw + hi;
      const e = emap.get(key);
      if (e === undefined) { emap.set(key, ea.length); ea.push(lo); eb.push(hi); ef1.push(f); ef2.push(-1); }
      else if (ef2[e] === -1) ef2[e] = f;
      else ef2[e] = -2;
    }
  }
  const ne = ea.length;
  const feature = new Uint8Array(ne);
  const cosCrease = Math.cos((CREASE_DEG * Math.PI) / 180);
  for (let e = 0; e < ne; e++) {
    if (ef2[e] < 0) { feature[e] = 1; continue; }
    const f1 = ef1[e] * 3, f2 = ef2[e] * 3;
    const c = fn[f1] * fn[f2] + fn[f1 + 1] * fn[f2 + 1] + fn[f1 + 2] * fn[f2 + 2];
    if (c < cosCrease) feature[e] = 1;
  }
  return { pos: P, tri, fn, ea: Uint32Array.from(ea), eb: Uint32Array.from(eb), ef1: Int32Array.from(ef1), ef2: Int32Array.from(ef2), feature, triangles: nt };
}

interface DepthBuffer { w: number; h: number; s0: number; t0: number; px: number; z: Float32Array }

function rasterise(m: PreparedMesh, proj: Float64Array, bbox: [number, number, number, number], px: number): DepthBuffer {
  const [s0, t0, s1, t1] = bbox;
  const w = Math.max(2, Math.ceil((s1 - s0) / px) + 3), h = Math.max(2, Math.ceil((t1 - t0) / px) + 3);
  const S0 = s0 - px, T0 = t0 - px;
  const z = new Float32Array(w * h).fill(-Infinity);
  const tri = m.tri;
  for (let f = 0; f < m.triangles; f++) {
    const a = tri[f * 3] * 3, b = tri[f * 3 + 1] * 3, c = tri[f * 3 + 2] * 3;
    const ax = (proj[a] - S0) / px, ay = (proj[a + 1] - T0) / px, az = proj[a + 2];
    const bx = (proj[b] - S0) / px, by = (proj[b + 1] - T0) / px, bz = proj[b + 2];
    const cx = (proj[c] - S0) / px, cy = (proj[c + 1] - T0) / px, cz = proj[c + 2];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    const inv = 1 / area;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const pxx = x + 0.5;
        const w0 = ((bx - pxx) * (cy - py) - (by - py) * (cx - pxx)) * inv;
        const w1 = ((cx - pxx) * (ay - py) - (cy - py) * (ax - pxx)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-7 || w1 < -1e-7 || w2 < -1e-7) continue;
        const d = w0 * az + w1 * bz + w2 * cz;
        const i = y * w + x;
        if (d > z[i]) z[i] = d;
      }
    }
  }
  return { w, h, s0: S0, t0: T0, px, z };
}

export interface ProjectOptions {
  /** depth-buffer pixel size (mm); default: longest extent / 1400, clamped to [0.04, 0.25] */
  px?: number;
  /** depth tolerance (mm) for visibility */
  eps?: number;
  /** compute hidden lines (default true) */
  hidden?: boolean;
}

/** Projects prepared meshes into one view with hidden-line removal. */
export function projectView(m: PreparedMesh, viewOrDef: ViewId | ViewDef, opts: ProjectOptions = {}): ViewProjection {
  const t0 = now();
  const v = typeof viewOrDef === 'string' ? VIEWS[viewOrDef] : viewOrDef;
  const nv = m.pos.length / 3;
  const proj = new Float64Array(nv * 3);
  let s0 = Infinity, s1 = -Infinity, tt0 = Infinity, tt1 = -Infinity;
  for (let i = 0; i < nv; i++) {
    const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2];
    const s = x * v.r[0] + y * v.r[1] + z * v.r[2];
    const t = x * v.u[0] + y * v.u[1] + z * v.u[2];
    const d = -(x * v.f[0] + y * v.f[1] + z * v.f[2]);
    proj[i * 3] = s; proj[i * 3 + 1] = t; proj[i * 3 + 2] = d;
    if (s < s0) s0 = s; if (s > s1) s1 = s; if (t < tt0) tt0 = t; if (t > tt1) tt1 = t;
  }
  const bbox: [number, number, number, number] = nv ? [s0, tt0, s1, tt1] : [0, 0, 0, 0];
  if (!nv) return { view: v.id, visible: [], hidden: [], bbox, stats: { triangles: 0, candidates: 0, ms: 0 } };
  const ext = Math.max(s1 - s0, tt1 - tt0, 1);
  const px = opts.px ?? Math.min(0.25, Math.max(0.04, ext / 1400));
  const eps = opts.eps ?? Math.max(0.06, px * 0.8);
  const db = rasterise(m, proj, bbox, px);

  // candidate edges: creases / open edges + silhouettes for this view
  const fdot = (f: number) => m.fn[f * 3] * v.f[0] + m.fn[f * 3 + 1] * v.f[1] + m.fn[f * 3 + 2] * v.f[2];
  const ne = m.ea.length;
  const cand: number[] = [];
  for (let e = 0; e < ne; e++) {
    if (m.feature[e]) { cand.push(e); continue; }
    const a = fdot(m.ef1[e]), b = fdot(m.ef2[e]);
    // front-facing: normal against the viewing direction
    const fa = a < -1e-6, fb = b < -1e-6;
    if (fa !== fb) cand.push(e);
  }

  const vis: number[] = [], hid: number[] = [];
  const step = px * 0.6;
  const depthAt = (s: number, t: number) => {
    const x = Math.floor((s - db.s0) / px), y = Math.floor((t - db.t0) / px);
    let lo = Infinity;
    for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) {
      if (xx < 0 || yy < 0 || xx >= db.w || yy >= db.h) continue;
      const d = db.z[yy * db.w + xx];
      if (d < lo) lo = d;
    }
    // nearest surface in the 3×3 neighbourhood that is still "in front" — use the farthest of the near pixels so
    // that an edge lying on a surface is never hidden by its own neighbouring face
    return lo === Infinity ? -Infinity : lo;
  };
  const wantHidden = opts.hidden !== false;
  const hiddenRuns: number[][] = [];
  for (const e of cand) {
    const a = m.ea[e] * 3, b = m.eb[e] * 3;
    const as = proj[a], at = proj[a + 1], ad = proj[a + 2];
    const bs = proj[b], bt = proj[b + 1], bd = proj[b + 2];
    const len = Math.hypot(bs - as, bt - at);
    if (len < 1e-6) continue; // edge seen end-on
    const n = Math.max(1, Math.ceil(len / step));
    const flags = new Uint8Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const s = as + (bs - as) * k, t = at + (bt - at) * k, d = ad + (bd - ad) * k;
      flags[i] = d >= depthAt(s, t) - eps ? 1 : 0;
    }
    // majority filter removes single-sample flicker
    if (n >= 2) {
      const g = flags.slice();
      for (let i = 1; i < n; i++) g[i] = flags[i - 1] + flags[i] + flags[i + 1] >= 2 ? 1 : 0;
      flags.set(g);
    }
    // runs of equal flags [i0, i1]; a run covers parameters from the midpoint before i0 to the midpoint after i1
    let i0 = 0;
    for (let i = 1; i <= n + 1; i++) {
      if (i <= n && flags[i] === flags[i0]) continue;
      const i1 = i - 1;
      const ka = i0 === 0 ? 0 : (i0 - 0.5) / n;
      const kb = i1 === n ? 1 : (i1 + 0.5) / n;
      const seg = [as + (bs - as) * ka, at + (bt - at) * ka, as + (bs - as) * kb, at + (bt - at) * kb];
      if (flags[i0]) vis.push(...seg);
      else if (wantHidden) hiddenRuns.push(seg);
      i0 = i;
    }
  }

  // visible lines take precedence: drop hidden pieces lying on visible ones
  if (wantHidden && hiddenRuns.length) {
    const cov = new Uint8Array(db.w * db.h);
    const mark = (s: number, t: number) => {
      const x = Math.floor((s - db.s0) / px), y = Math.floor((t - db.t0) / px);
      for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (xx >= 0 && yy >= 0 && xx < db.w && yy < db.h) cov[yy * db.w + xx] = 1;
    };
    for (let i = 0; i < vis.length; i += 4) {
      const len = Math.hypot(vis[i + 2] - vis[i], vis[i + 3] - vis[i + 1]);
      const n = Math.max(1, Math.ceil(len / (px * 0.5)));
      for (let k = 0; k <= n; k++) mark(vis[i] + ((vis[i + 2] - vis[i]) * k) / n, vis[i + 1] + ((vis[i + 3] - vis[i + 1]) * k) / n);
    }
    const covered = (s: number, t: number) => {
      const x = Math.floor((s - db.s0) / px), y = Math.floor((t - db.t0) / px);
      return x >= 0 && y >= 0 && x < db.w && y < db.h && cov[y * db.w + x] === 1;
    };
    for (const [as, at, bs, bt] of hiddenRuns) {
      const len = Math.hypot(bs - as, bt - at);
      const n = Math.max(1, Math.ceil(len / step));
      let start = -1;
      for (let k = 0; k <= n + 1; k++) {
        const ok = k <= n && !covered(as + ((bs - as) * k) / n, at + ((bt - at) * k) / n);
        if (ok && start < 0) start = k;
        if (!ok && start >= 0) {
          const k1 = k - 1;
          if (k1 > start) hid.push(as + ((bs - as) * start) / n, at + ((bt - at) * start) / n, as + ((bs - as) * k1) / n, at + ((bt - at) * k1) / n);
          start = -1;
        }
      }
    }
  }

  const visible = chainSegments(vis, px * 0.05, px * 0.15);
  const hidden = chainSegments(hid, px * 0.05, px * 0.15).filter((p) => p.length >= 4);
  return { view: v.id, visible, hidden, bbox, stats: { triangles: m.triangles, candidates: cand.length, ms: now() - t0 } };
}

/** Convenience: project raw meshes into several views. */
export function projectMeshes(meshes: MeshData[], views: ViewId[], opts: ProjectOptions = {}): ViewProjection[] {
  const m = prepareMeshes(meshes);
  return views.map((v) => projectView(m, v, opts));
}

const AXIS = { x: 0, y: 1, z: 2 } as const;

/** Clips prepared triangles to coord(axis) <= pos (exact, shared edges cut identically). */
function clipHalfSpace(m: PreparedMesh, axis: 'x' | 'y' | 'z', pos: number): MeshData {
  const k = AXIS[axis];
  const P = m.pos;
  const out: number[] = [];
  const cut = (i: number, j: number): Vec3 => {
    // consistent ordering → identical points for both triangles sharing the edge
    const [a, b] = i < j ? [i, j] : [j, i];
    const da = P[a * 3 + k] - pos, dbb = P[b * 3 + k] - pos;
    const t = da / (da - dbb);
    return [P[a * 3] + (P[b * 3] - P[a * 3]) * t, P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t, P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t];
  };
  const pt = (i: number): Vec3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  for (let f = 0; f < m.triangles; f++) {
    const ids = [m.tri[f * 3], m.tri[f * 3 + 1], m.tri[f * 3 + 2]];
    const inside = ids.map((i) => P[i * 3 + k] <= pos);
    const nIn = inside.filter(Boolean).length;
    if (nIn === 0) continue;
    if (nIn === 3) { for (const i of ids) out.push(...pt(i)); continue; }
    const poly: Vec3[] = [];
    for (let j = 0; j < 3; j++) {
      const a = ids[j], b = ids[(j + 1) % 3];
      if (inside[j]) poly.push(pt(a));
      if (inside[j] !== inside[(j + 1) % 3]) poly.push(cut(a, b));
    }
    for (let j = 1; j + 1 < poly.length; j++) out.push(...poly[0], ...poly[j], ...poly[j + 1]);
  }
  const positions = Float32Array.from(out);
  const indices = new Uint32Array(positions.length / 3).map((_, i) => i);
  return { positions, indices };
}

/** Exact cut loops of the meshes with the plane coord(axis) = pos, in the section view's paper coordinates. */
export function sectionLoops(m: PreparedMesh, axis: 'x' | 'y' | 'z', pos: number): Polyline[] {
  const k = AXIS[axis];
  const P = m.pos;
  const v = VIEWS[SECTION_VIEW[axis]];
  const segs: number[] = [];
  const ptOn = (i: number, j: number): [number, number] => {
    const [a, b] = i < j ? [i, j] : [j, i];
    const da = P[a * 3 + k] - pos, dbb = P[b * 3 + k] - pos;
    const t = da / (da - dbb);
    const x = P[a * 3] + (P[b * 3] - P[a * 3]) * t, y = P[a * 3 + 1] + (P[b * 3 + 1] - P[a * 3 + 1]) * t, z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t;
    return [x * v.r[0] + y * v.r[1] + z * v.r[2], x * v.u[0] + y * v.u[1] + z * v.u[2]];
  };
  for (let f = 0; f < m.triangles; f++) {
    const ids = [m.tri[f * 3], m.tri[f * 3 + 1], m.tri[f * 3 + 2]];
    // nudge exact on-plane vertices to one side so every crossing is a proper edge crossing
    const side = ids.map((i) => P[i * 3 + k] - pos > 0);
    const pts: [number, number][] = [];
    for (let j = 0; j < 3; j++) if (side[j] !== side[(j + 1) % 3]) pts.push(ptOn(ids[j], ids[(j + 1) % 3]));
    if (pts.length === 2) segs.push(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
  }
  return chainSegments(segs, 1e-5, 1e-4).filter((p) => p.length >= 6);
}

/** Section view: exact cut loops plus the geometry beyond the cutting plane (material with coord <= pos). */
export function projectSection(m: PreparedMesh, axis: 'x' | 'y' | 'z', pos: number, opts: ProjectOptions = {}): SectionProjection {
  const loops = sectionLoops(m, axis, pos);
  const half = prepareMeshes([clipHalfSpace(m, axis, pos)]);
  const beyond = projectView(half, SECTION_VIEW[axis], { ...opts, hidden: false });
  // the cut face itself is drawn from the loops; drop beyond-lines lying on the plane (open edges of the clip)
  return { axis, pos, view: SECTION_VIEW[axis], loops, beyond: { ...beyond, bbox: polylineBounds(loops, beyond.bbox) } };
}
