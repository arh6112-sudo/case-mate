/**
 * What can be dragged in the 2D drawing of a custom phone: camera island, lenses, flash, sensors, buttons and openings.
 * Every handle knows its place in one view and turns a movement on the paper into an edit of the phone profile, the same
 * numbers that the panel and the typed dimensions change. Pure logic; the canvas is components/drawing/PhoneHandles.tsx.
 */
import type { PhoneProfile } from '@/types/profiles';
import type { Vec3, ViewId } from '@/types/drawing';
import type { Dimensions } from '@/engine/geometry/construction';
import { moveIsland } from '@/engine/customPhone';

export type DragMode = 'move' | 'resize';
export interface PhoneHandle {
  id: string;
  label: string;
  view: ViewId;
  /** centre in the model (front frame, mm) */
  center: Vec3;
  /** half size in the view: to the right / up (mm) */
  half: [number, number];
  /** rounding of the drawn outline (mm) */
  round: number;
  /** the directions in which it can move; resizing pulls at the lower right corner, the centre stays */
  axes: 'both' | 'h' | 'v';
  /** a movement on the paper (mm, right and up) as an edit of the phone */
  edit: (p: PhoneProfile, right: number, up: number, mode: DragMode) => PhoneProfile;
  /** position and size in words, measured from the phone's edges */
  text: (p: PhoneProfile) => string;
}

/** dragging works in steps of 0.1 mm; finer values are typed */
const r1 = (v: number) => Math.round(v * 10) / 10;
const f = (v: number) => v.toFixed(1);
const MIN = 0.5;

export function phoneHandles(phone: PhoneProfile, d: Pick<Dimensions, 'B' | 'xL' | 'xR' | 'yT' | 'yB'>): PhoneHandle[] {
  const { width: W, height: H, thickness: T } = phone.body;
  const out: PhoneHandle[] = [];
  const back = (u: number, v: number): Vec3 => [-u, v, -d.B];
  const at = (u: number, v: number) => `${f(u + W / 2)} from left, ${f(H / 2 - v)} from top`;
  const c = phone.camera;
  if (c.layout !== 'rings') out.push({
    id: 'island', label: 'Camera island', view: 'back', center: back(c.u, c.v), half: [c.width / 2, c.height / 2], round: c.cornerRadius, axes: 'both',
    edit: (p, s, t, m) => {
      if (m === 'move') return moveIsland(p, r1(p.camera.u + s) - p.camera.u, r1(p.camera.v + t) - p.camera.v);
      const width = Math.max(MIN, r1(p.camera.width + 2 * s)), height = Math.max(MIN, r1(p.camera.height - 2 * t));
      return { ...p, camera: { ...p.camera, width, height, cornerRadius: Math.min(p.camera.cornerRadius, width / 2, height / 2) } };
    },
    text: (p) => `${f(p.camera.width)} × ${f(p.camera.height)} mm, centre ${at(p.camera.u, p.camera.v)}`,
  });
  const round = (q: { u: number; v: number; d: number }, s: number, t: number, m: DragMode) => (m === 'move' ? { u: r1(q.u + s), v: r1(q.v + t) } : { d: Math.max(MIN, r1(q.d + 2 * Math.max(s, -t))) });
  (c.lenses ?? []).forEach((l, i) => out.push({
    id: `lens-${i}`, label: `Lens ${i + 1}`, view: 'back', center: back(l.u, l.v), half: [l.d / 2, l.d / 2], round: l.d / 2, axes: 'both',
    edit: (p, s, t, m) => ({ ...p, camera: { ...p.camera, lenses: p.camera.lenses!.map((x, j) => (j === i ? { ...x, ...round(x, s, t, m) } : x)) } }),
    text: (p) => { const x = p.camera.lenses![i]; return `Ø ${f(x.d)} mm, ${at(x.u, x.v)}`; },
  }));
  (phone.backFeatures ?? []).forEach((q, i) => out.push({
    id: `feature-${i}`, label: q.kind[0].toUpperCase() + q.kind.slice(1), view: 'back', center: back(q.u, q.v), half: [q.d / 2, q.d / 2], round: q.d / 2, axes: 'both',
    edit: (p, s, t, m) => ({ ...p, backFeatures: p.backFeatures!.map((x, j) => (j === i ? { ...x, ...round(x, s, t, m) } : x)) }),
    text: (p) => { const x = p.backFeatures![i]; return `Ø ${f(x.d)} mm, ${at(x.u, x.v)}`; },
  }));
  /** a button or opening in a side wall: `along` is its model coordinate along the side */
  const side = (id: string, label: string, s: 'left' | 'right' | 'top' | 'bottom', along: number, len: number, hz: number, zc: number, edit: (p: PhoneProfile, by: number, mode: DragMode) => PhoneProfile, text: PhoneHandle['text']) => {
    const v = s === 'left' || s === 'right';
    const center: Vec3 = s === 'left' ? [-d.xL, along, zc] : s === 'right' ? [d.xR, along, zc] : s === 'top' ? [along, d.yT, zc] : [along, -d.yB, zc];
    out.push({ id, label, view: s, center, half: v ? [hz / 2, len / 2] : [len / 2, hz / 2], round: Math.min(hz, len) / 2, axes: v ? 'v' : 'h',
      edit: (p, right, up, m) => edit(p, v ? (m === 'move' ? up : -up) : right, m), text });
  };
  phone.buttons.forEach((b, i) => {
    const v = b.side === 'left' || b.side === 'right';
    side(`button-${i}`, 'Button', b.side, v ? H / 2 - b.fromTop : -W / 2 + b.fromTop, b.length, b.height, b.fromBack ?? T / 2,
      (p, by, m) => ({ ...p, buttons: p.buttons.map((x, j) => (j !== i ? x : m === 'move' ? { ...x, fromTop: r1(x.fromTop + (v ? -by : by)) } : { ...x, length: Math.max(MIN, r1(x.length + 2 * by)) })) }),
      (p) => `${f(p.buttons[i].length)} mm long, centre ${f(p.buttons[i].fromTop)} from ${v ? 'top' : 'left'}`);
  });
  phone.bottom.forEach((o, i) => {
    const s = o.side ?? 'bottom', v = s === 'left' || s === 'right', circle = o.shape === 'circle';
    side(`port-${i}`, 'Opening', s, o.x, o.width, circle ? o.width : o.height, o.fromBack ?? T / 2,
      (p, by, m) => ({ ...p, bottom: p.bottom.map((x, j) => { if (j !== i) return x; if (m === 'move') return { ...x, x: r1(x.x + by) }; const width = Math.max(MIN, r1(x.width + 2 * by)); return { ...x, width, ...(circle ? { height: width } : {}) }; }) }),
      (p) => `${f(p.bottom[i].width)} mm wide, ${v ? `centre ${f(H / 2 - p.bottom[i].x)} from top` : `${f(p.bottom[i].x)} from the middle`}`);
  });
  return out;
}
