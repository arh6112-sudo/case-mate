/**
 * Edits of a custom phone profile, shared by the studio panel and the 2D drawing. Positions are stored from the middle of
 * the phone, but people measure from its edges: changing the body keeps those measured distances.
 */
import type { PhoneProfile } from '@/types/profiles';

const r2 = (v: number) => Math.round(v * 100) / 100;

/** New body width / height: camera parts keep their distance to the left and top edge of the back, side openings to the top. */
export function resizeBody(p: PhoneProfile, size: { width?: number; height?: number }): PhoneProfile {
  const du = -((size.width ?? p.body.width) - p.body.width) / 2, dv = ((size.height ?? p.body.height) - p.body.height) / 2;
  const mv = <T extends { u: number; v: number }>(x: T): T => ({ ...x, u: r2(x.u + du), v: r2(x.v + dv) });
  const cam = <T extends PhoneProfile['camera']>(c: T): T => ({ ...mv(c), ...(c.lenses ? { lenses: c.lenses.map(mv) } : {}) });
  return {
    ...p, body: { ...p.body, ...size }, camera: cam(p.camera),
    ...(p.extraIslands ? { extraIslands: p.extraIslands.map(cam) } : {}),
    ...(p.backFeatures ? { backFeatures: p.backFeatures.map(mv) } : {}),
    bottom: p.bottom.map((f) => (f.side === 'left' || f.side === 'right' ? { ...f, x: r2(f.x + dv) } : f)),
  };
}

export type Island = PhoneProfile['camera'];
/** main island first, then the further ones */
export const islandsOf = (p: PhoneProfile): Island[] => [p.camera, ...(p.extraIslands ?? [])];
export const withIsland = (p: PhoneProfile, i: number, x: Island): PhoneProfile => (i === 0 ? { ...p, camera: x } : { ...p, extraIslands: p.extraIslands!.map((q, j) => (j === i - 1 ? x : q)) });

/**
 * A phone without a raised island still stores the area its lenses lie in (fit tests and the drawing look there). Nobody sees
 * that area, so it follows the lenses; it must never be the reason why a lens cannot be moved.
 */
export function fitLensArea(p: PhoneProfile): PhoneProfile {
  const c = p.camera, l = c.lenses, W = p.body.width / 2, H = p.body.height / 2;
  if (c.layout !== 'rings' || !l?.length) return p;
  const x0 = Math.min(...l.map((q) => q.u - q.d / 2)), x1 = Math.max(...l.map((q) => q.u + q.d / 2)), y0 = Math.min(...l.map((q) => q.v - q.d / 2)), y1 = Math.max(...l.map((q) => q.v + q.d / 2));
  const l0 = c.u - c.width / 2, l1 = c.u + c.width / 2, b0 = c.v - c.height / 2, b1 = c.v + c.height / 2;
  if (x0 >= l0 && x1 <= l1 && y0 >= b0 && y1 <= b1 && l0 >= -W && l1 <= W && b0 >= -H && b1 <= H) return p;
  const [u0, u1, v0, v1] = [Math.max(-W, x0 - 2), Math.min(W, x1 + 2), Math.max(-H, y0 - 2), Math.min(H, y1 + 2)];
  const width = r2(u1 - u0), height = r2(v1 - v0);
  return { ...p, camera: { ...c, u: r2((u0 + u1) / 2), v: r2((v0 + v1) / 2), width, height, cornerRadius: Math.min(c.cornerRadius, Math.floor(Math.min(width, height) * 50) / 100) } };
}

const turn = (q: { u: number; v: number }, c: { u: number; v: number }, deg: number) => {
  const r = (deg * Math.PI) / 180, x = q.u - c.u, y = q.v - c.v;
  return { u: r2(c.u + x * Math.cos(r) - y * Math.sin(r)), v: r2(c.v + x * Math.sin(r) + y * Math.cos(r)) };
};
/** lies the point on this island (its box before turning)? */
function onIsland(c: Island, q: { u: number; v: number }): boolean {
  const l = turn(q, c, -(c.rotation ?? 0));
  return Math.abs(l.u - c.u) <= c.width / 2 && Math.abs(l.v - c.v) <= c.height / 2;
}
/** everything on an island follows it: its lenses, and a flash or sensor that lies on it */
function carry(p: PhoneProfile, i: number, next: Island, mv: <T extends { u: number; v: number }>(q: T) => T): PhoneProfile {
  const c = islandsOf(p)[i];
  return { ...withIsland(p, i, { ...next, ...(c.lenses ? { lenses: c.lenses.map(mv) } : {}) }), ...(p.backFeatures ? { backFeatures: p.backFeatures.map((q) => (onIsland(c, q) ? mv(q) : q)) } : {}) };
}

/** A camera island moves together with everything on it. */
export function moveIsland(p: PhoneProfile, du: number, dv: number, i = 0): PhoneProfile {
  const c = islandsOf(p)[i];
  const mv = <T extends { u: number; v: number }>(q: T): T => ({ ...q, u: r2(q.u + du), v: r2(q.v + dv) });
  return carry(p, i, mv(c), mv);
}
/** A camera island turns about its centre together with everything on it (degrees, counter-clockwise on the back). */
export function turnIsland(p: PhoneProfile, deg: number, i = 0): PhoneProfile {
  const c = islandsOf(p)[i], by = deg - (c.rotation ?? 0);
  const mv = <T extends { u: number; v: number }>(q: T): T => ({ ...q, ...turn(q, c, by), ...('shape' in q && q.shape && q.shape !== 'circle' ? { rotation: norm(((q as { rotation?: number }).rotation ?? 0) + by) } : {}) });
  return carry(p, i, { ...c, rotation: norm(deg) || undefined }, mv);
}
export const norm = (deg: number) => { const x = ((((deg + 180) % 360) + 360) % 360) - 180; return r2(x === -180 ? 180 : x); };

/** a lens, flash or sensor with another outline or size; `d` always stays the larger side */
export function reshape<T extends { d: number; shape?: string; w?: number; h?: number; rotation?: number; cornerRadius?: number }>(q: T, v: Partial<Pick<T, 'shape' | 'w' | 'h' | 'rotation' | 'cornerRadius' | 'd'>>): T {
  const n = { ...q, ...v };
  if (!n.shape || n.shape === 'circle') { const { shape: _s, w: _w, h: _h, rotation: _r, cornerRadius: _c, ...c } = n; return c as T; }
  n.w ??= q.d; n.h ??= r2(q.d * 0.7);
  if (n.shape !== 'rounded-rect') delete n.cornerRadius; else if (n.cornerRadius !== undefined) n.cornerRadius = Math.min(n.cornerRadius, n.w / 2, n.h / 2);
  n.d = Math.max(n.w, n.h);
  return n;
}

/**
 * Edits whose meaning is more than one stored number. Returns the new profile, or null when the path can be written as it is.
 * `path` is relative to the design ('phone.body.width').
 */
export function specialPhoneEdit(p: PhoneProfile, path: string, value: unknown): PhoneProfile | null {
  if (typeof value !== 'number') return null;
  if (path === 'phone.body.width') return resizeBody(p, { width: value });
  if (path === 'phone.body.height') return resizeBody(p, { height: value });
  if (path === 'phone.camera.u') return moveIsland(p, value - p.camera.u, 0);
  if (path === 'phone.camera.v') return moveIsland(p, 0, value - p.camera.v);
  const far = /^phone\.extraIslands\.(\d+)\.(u|v)$/.exec(path);
  if (far) { const i = +far[1] + 1, c = islandsOf(p)[i]; return far[2] === 'u' ? moveIsland(p, value - c.u, 0, i) : moveIsland(p, 0, value - c.v, i); }
  const size = /^phone\.(?:camera\.lenses|extraIslands\.(\d+)\.lenses|backFeatures)\.(\d+)\.(w|h)$/.exec(path);
  if (size) {
    const j = +size[2], change = <T extends Parameters<typeof reshape>[0]>(l: T[]) => l.map((q, k) => (k === j ? reshape(q, { [size[3]]: value }) : q));
    if (path.startsWith('phone.backFeatures')) return { ...p, backFeatures: change(p.backFeatures!) };
    const i = size[1] === undefined ? 0 : +size[1] + 1, c = islandsOf(p)[i];
    return withIsland(p, i, { ...c, lenses: change(c.lenses!) });
  }
  const corner = /^phone\.body\.corners\.(tl|tr|bl|br)$/.exec(path);
  if (corner) {
    const r = p.body.cornerRadius;
    return { ...p, body: { ...p.body, corners: { ...(p.body.corners ?? { tl: r, tr: r, bl: r, br: r }), [corner[1]]: value } } };
  }
  return null;
}
