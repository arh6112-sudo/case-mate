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

/** The camera island moves together with everything on it. */
export function moveIsland(p: PhoneProfile, du: number, dv: number): PhoneProfile {
  const c = p.camera;
  const on = (q: { u: number; v: number }) => Math.abs(q.u - c.u) <= c.width / 2 && Math.abs(q.v - c.v) <= c.height / 2;
  const mv = <T extends { u: number; v: number }>(q: T): T => ({ ...q, u: r2(q.u + du), v: r2(q.v + dv) });
  return { ...p, camera: { ...mv(c), ...(c.lenses ? { lenses: c.lenses.map(mv) } : {}) }, ...(p.backFeatures ? { backFeatures: p.backFeatures.map((f) => (on(f) ? mv(f) : f)) } : {}) };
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
  const corner = /^phone\.body\.corners\.(tl|tr|bl|br)$/.exec(path);
  if (corner) {
    const r = p.body.cornerRadius;
    return { ...p, body: { ...p.body, corners: { ...(p.body.corners ?? { tl: r, tr: r, bl: r, br: r }), [corner[1]]: value } } };
  }
  return null;
}
