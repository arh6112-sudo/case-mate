/**
 * QA helpers: independent, mesh-based inspection of the camera openings in an exported solid.
 *
 * Only reads the phone PROFILE (hardware positions) and the exported MESH. It does not call the product's camera
 * geometry code, so it can confirm or refute what the engine claims:
 *  - slice the solid just above its lowest point (the outside of the back / the camera surround)
 *  - holes = slice loops with clockwise orientation (material on the left of every boundary)
 *  - each hardware component (lens, flash, sensor, mic) must sit inside a hole, fully cleared
 *  - components that share one hole are reported as MERGED openings
 *  - the thinnest material between two distinct camera holes is measured
 */
import type { MeshData } from '@/types/engine';
import type { PhoneProfile } from '@/types/profiles';

export type P2 = [number, number];
export interface Loop { pts: P2[]; area: number; centroid: P2; bbox: [number, number, number, number] }

function loopStats(pts: P2[]): Loop {
  let a = 0, cx = 0, cy = 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const c = ax * by - bx * ay;
    a += c; cx += (ax + bx) * c; cy += (ay + by) * c;
    x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, ax); y1 = Math.max(y1, ay);
  }
  a /= 2;
  return { pts, area: a, centroid: a ? [cx / (6 * a), cy / (6 * a)] : pts[0], bbox: [x0, y0, x1, y1] };
}

/** Intersect a closed, outward-oriented mesh with the plane z = z0. Loops: material CCW, holes CW. */
export function sliceMesh(mesh: MeshData, z0: number): Loop[] {
  const p = mesh.positions, idx = mesh.indices;
  const segs: [P2, P2][] = [];
  const at = (i: number): [number, number, number] => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2] - z0];
  for (let t = 0; t < idx.length; t += 3) {
    const ids = [idx[t], idx[t + 1], idx[t + 2]];
    const v = ids.map(at);
    const pts: P2[] = [];
    for (let k = 0; k < 3; k++) {
      // canonical edge order (by vertex index) so both triangles sharing an edge compute the identical point
      let i0 = k, i1 = (k + 1) % 3;
      if (ids[i0] > ids[i1]) [i0, i1] = [i1, i0];
      const a = v[i0], b = v[i1];
      if ((a[2] > 0) !== (b[2] > 0)) {
        const s = a[2] / (a[2] - b[2]);
        pts.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]);
      }
    }
    if (pts.length !== 2) continue;
    // orient: tangent = z × n (material on the left)
    const [a, b, c] = v;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz;
    const tx = -ny, ty = nx;
    const d: P2 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]];
    segs.push(d[0] * tx + d[1] * ty >= 0 ? [pts[0], pts[1]] : [pts[1], pts[0]]);
  }
  // chain segments by quantised endpoints
  const q = (pt: P2) => `${Math.round(pt[0] * 1e4)},${Math.round(pt[1] * 1e4)}`;
  const byStart = new Map<string, number[]>();
  segs.forEach((s, i) => { const k = q(s[0]); byStart.set(k, [...(byStart.get(k) ?? []), i]); });
  const used = new Uint8Array(segs.length);
  const loops: Loop[] = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    const pts: P2[] = [];
    let j = i;
    while (j !== -1 && !used[j]) {
      used[j] = 1;
      pts.push(segs[j][0]);
      const next = (byStart.get(q(segs[j][1])) ?? []).find((n) => !used[n]);
      j = next ?? -1;
    }
    if (pts.length >= 3) loops.push(loopStats(pts));
  }
  return loops;
}

export function pointInLoop(pt: P2, loop: Loop): boolean {
  const [x, y] = pt;
  const [x0, y0, x1, y1] = loop.bbox;
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  let inside = false;
  const P = loop.pts;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segDist(p: P2, a: P2, b: P2) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** Minimum boundary distance between two loops (vertex-to-segment both ways). */
export function loopDistance(A: Loop, B: Loop): number {
  let m = Infinity;
  for (const [X, Y] of [[A, B], [B, A]] as const)
    for (const p of X.pts) for (let i = 0; i < Y.pts.length; i++) m = Math.min(m, segDist(p, Y.pts[i], Y.pts[(i + 1) % Y.pts.length]));
  return m;
}

export interface Hardware { id: string; kind: string; x: number; y: number; r: number }

/** Hardware from the profile (front frame x = -u, y = v). Phones without explicit lenses: the island as one component. */
export function hardware(phone: PhoneProfile): Hardware[] {
  const cam = phone.camera;
  const out: Hardware[] = [];
  if (cam.lenses?.length) cam.lenses.forEach((l, i) => out.push({ id: `lens-${i + 1}`, kind: 'lens', x: -l.u, y: l.v, r: l.d / 2 }));
  else out.push({ id: 'module', kind: 'module', x: -cam.u, y: cam.v, r: Math.min(cam.width, cam.height) / 2 });
  const n = { lens: out.length, flash: 0, sensor: 0, microphone: 0 };
  for (const f of phone.backFeatures ?? []) {
    n[f.kind] += 1;
    const id = f.kind === 'lens' ? `lens-${n.lens}` : f.kind === 'microphone' ? `mic-${n.microphone}` : `${f.kind}-${n[f.kind]}`;
    out.push({ id, kind: f.kind, x: -f.u, y: f.v, r: f.d / 2 });
  }
  return out;
}

export interface CameraHoleReport {
  /** distinct through-openings in the camera region (not counting the open space outside the case) */
  holes: number;
  /** components whose centre is not open (covered by case material) */
  covered: string[];
  /** components whose disc is only partly open (material over the hardware) */
  obstructed: { id: string; clearedFraction: number }[];
  /** groups of components that share ONE through-opening */
  shared: string[][];
  /** thinnest material between two distinct camera openings (mm, ± one raster cell); Infinity with < 2 openings */
  minWall: number;
  minWallPair: string;
  /** through-openings in the camera region that contain no hardware (unintended gaps / slivers ≥ 0.1 mm²) */
  unintended: { centroid: P2; area: number }[];
  /** per opening: open area (mm²), centroid and member components; used for before/after comparisons */
  holeSummary: { centroid: P2; area: number; members: string[] }[];
  /** raster of the through-open region (for overlap / IoU comparisons between designs) */
  mask: { x0: number; y0: number; h: number; nx: number; ny: number; open: Uint8Array };
}

/** Even-odd scanline fill of all loops into a raster (1 = inside material). */
function fill(loops: Loop[], x0: number, y0: number, h: number, nx: number, ny: number, out: Uint8Array) {
  const edges: [number, number, number, number][] = [];
  for (const l of loops) for (let i = 0; i < l.pts.length; i++) { const a = l.pts[i], b = l.pts[(i + 1) % l.pts.length]; edges.push([a[0], a[1], b[0], b[1]]); }
  for (let j = 0; j < ny; j++) {
    const y = y0 + (j + 0.5) * h;
    const xs: number[] = [];
    for (const [ax, ay, bx, by] of edges) if ((ay > y) !== (by > y)) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - x0) / h - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[k + 1] - x0) / h - 0.5));
      for (let i = i0; i <= i1; i++) out[j * nx + i] = 1;
    }
  }
}

/**
 * Inspect the camera openings of an exported solid (front frame, back of the case at z < 0).
 * A point is OPEN when it lies outside the material at every slice level from the lowest point of the solid
 * (camera surround / back face) up to just below the phone's back (z = -0.07): a straight line of sight.
 */
export function cameraHoles(mesh: MeshData, phone: PhoneProfile, opts: { h?: number; levels?: number; mode?: 'single' | 'separate' } = {}): CameraHoleReport {
  const h = opts.h ?? 0.05, L = opts.levels ?? 12;
  let zmin = Infinity;
  for (let i = 2; i < mesh.positions.length; i += 3) zmin = Math.min(zmin, mesh.positions[i]);
  // without explicit lens data there is no lens position to verify in separate mode (the island centre is not a lens)
  const hw = hardware(phone).filter((c) => !(opts.mode === 'separate' && c.kind === 'module'));
  const cam = phone.camera;
  const xs = [...hw.map((c) => c.x - c.r), ...hw.map((c) => c.x + c.r), -cam.u - cam.width / 2, -cam.u + cam.width / 2];
  const ys = [...hw.map((c) => c.y - c.r), ...hw.map((c) => c.y + c.r), cam.v - cam.height / 2, cam.v + cam.height / 2];
  const x0 = Math.min(...xs) - 8, x1 = Math.max(...xs) + 8, y0 = Math.min(...ys) - 8, y1 = Math.max(...ys) + 8;
  const nx = Math.ceil((x1 - x0) / h), ny = Math.ceil((y1 - y0) / h), N = nx * ny;
  const open = new Uint8Array(N).fill(1);
  const mat = new Uint8Array(N);
  const zTop = -0.0713, zBot = zmin + 0.0731;
  // outline of the case footprint (largest material loop just below the phone's back): space outside it is not an opening
  const outer = sliceMesh(mesh, zTop).filter((l) => l.area > 0).sort((a, b) => b.area - a.area)[0];
  for (let s = 0; s < L; s++) {
    const z = zBot + ((zTop - zBot) * s) / (L - 1);
    mat.fill(0);
    fill(sliceMesh(mesh, z), x0, y0, h, nx, ny, mat);
    for (let i = 0; i < N; i++) if (mat[i]) open[i] = 0;
  }
  // label 4-connected open components; label 1 is reserved for space connected to the raster border (outside the case)
  const lab = new Int32Array(N);
  let next = 2;
  const stack: number[] = [];
  for (let start = 0; start < N; start++) {
    if (!open[start] || lab[start]) continue;
    const id = next++;
    let border = false;
    const cells: number[] = [];
    stack.push(start); lab[start] = id;
    while (stack.length) {
      const c = stack.pop()!;
      cells.push(c);
      const i = c % nx, j = (c - i) / nx;
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) border = true;
      for (const n of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, j > 0 ? c - nx : -1, j < ny - 1 ? c + nx : -1])
        if (n >= 0 && open[n] && !lab[n]) { lab[n] = id; stack.push(n); }
    }
    // a component reaching the raster border is OUTSIDE the case only if part of it lies outside the case footprint
    if (border) {
      const step = Math.max(1, Math.floor(cells.length / 400));
      let outside = !outer;
      for (let k = 0; k < cells.length && !outside; k += step) {
        const c = cells[k], i = c % nx, j = (c - i) / nx;
        if (!pointInLoop([x0 + (i + 0.5) * h, y0 + (j + 0.5) * h], outer)) outside = true;
      }
      if (outside) for (const c of cells) lab[c] = 1;
    }
  }
  const cellOf = (x: number, y: number) => {
    const i = Math.floor((x - x0) / h), j = Math.floor((y - y0) / h);
    return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i;
  };
  const members = new Map<number, string[]>();
  const covered: string[] = [];
  const obstructed: CameraHoleReport['obstructed'] = [];
  for (const c of hw) {
    const k = cellOf(c.x, c.y);
    const id = k >= 0 ? lab[k] : 0;
    if (id < 2) { covered.push(c.id); continue; }
    members.set(id, [...(members.get(id) ?? []), c.id]);
    let ok = 0;
    const S = 48;
    for (let i = 0; i < S; i++) {
      const a = (i / S) * Math.PI * 2;
      const q = cellOf(c.x + Math.cos(a) * (c.r - 0.06), c.y + Math.sin(a) * (c.r - 0.06));
      if (q >= 0 && lab[q] === id) ok++;
    }
    if (ok < S) obstructed.push({ id: c.id, clearedFraction: +(ok / S).toFixed(3) });
  }
  // boundary cells per opening, then the thinnest wall between two openings
  const ids = [...new Set(Array.from(lab).filter((v) => v >= 2))];
  const bnd = new Map<number, number[]>();
  for (let c = 0; c < N; c++) {
    const id = lab[c];
    if (id < 2) continue;
    const i = c % nx;
    if ((i > 0 && !open[c - 1]) || (i < nx - 1 && !open[c + 1]) || (c >= nx && !open[c - nx]) || (c + nx < N && !open[c + nx])) bnd.set(id, [...(bnd.get(id) ?? []), c]);
  }
  const name = (id: number) => (members.get(id) ?? []).join('+') || 'unassigned opening';
  let minWall = Infinity, minWallPair = '';
  // walls are measured between openings that serve hardware; unassigned gaps are reported separately
  const served = ids.filter((id) => members.has(id));
  for (let a = 0; a < served.length; a++)
    for (let b = a + 1; b < served.length; b++) {
      const A = bnd.get(served[a]) ?? [], B = bnd.get(served[b]) ?? [];
      let d2 = Infinity;
      for (const p of A) {
        const pi = p % nx, pj = (p - pi) / nx;
        for (const q of B) { const qi = q % nx, qj = (q - qi) / nx; const dd = (pi - qi) ** 2 + (pj - qj) ** 2; if (dd < d2) d2 = dd; }
      }
      const wall = Math.max(0, Math.sqrt(d2) * h - h);
      if (wall < minWall) { minWall = wall; minWallPair = `${name(served[a])} | ${name(served[b])}`; }
    }
  const holeSummary = ids.map((id) => {
    let n = 0, sx = 0, sy = 0;
    for (let c = 0; c < N; c++) if (lab[c] === id) { n++; const i = c % nx; sx += i; sy += (c - i) / nx; }
    return { centroid: [x0 + (sx / n + 0.5) * h, y0 + (sy / n + 0.5) * h] as P2, area: +(n * h * h).toFixed(2), members: members.get(id) ?? [] };
  });
  const inner = new Uint8Array(N);
  for (let c = 0; c < N; c++) inner[c] = lab[c] >= 2 ? 1 : 0;
  // phones without explicit lens data: in separate mode the engine cuts ESTIMATED lens holes, which cannot be attributed
  const estimatedLenses = opts.mode === 'separate' && !phone.camera.lenses?.length;
  const unintended = estimatedLenses ? [] : holeSummary.filter((x) => !x.members.length && x.area >= 0.1).map(({ centroid, area }) => ({ centroid, area }));
  return {
    holes: served.length, covered, obstructed, unintended,
    shared: [...members.values()].filter((m) => m.length > 1),
    minWall: +minWall.toFixed(3), minWallPair, holeSummary,
    mask: { x0, y0, h, nx, ny, open: inner },
  };
}

/** Intersection-over-union of two opening masks on the same raster (1 = identical openings). */
export function maskIoU(a: CameraHoleReport['mask'], b: CameraHoleReport['mask']): number {
  if (a.nx !== b.nx || a.ny !== b.ny || Math.abs(a.x0 - b.x0) > 1e-9 || Math.abs(a.y0 - b.y0) > 1e-9) throw new Error('masks on different rasters');
  let i = 0, u = 0;
  for (let k = 0; k < a.open.length; k++) { if (a.open[k] && b.open[k]) i++; if (a.open[k] || b.open[k]) u++; }
  return u ? i / u : 1;
}

/** Binary STL → triangle-soup MeshData (for cameraHoles on downloaded files). */
export function stlToMesh(bytes: Uint8Array): MeshData {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = dv.getUint32(80, true);
  const positions = new Float32Array(n * 9);
  for (let t = 0, o = 84; t < n; t++, o += 50) for (let k = 0; k < 9; k++) positions[t * 9 + k] = dv.getFloat32(o + 12 + k * 4, true);
  return { positions, indices: Uint32Array.from({ length: n * 3 }, (_, i) => i) };
}
