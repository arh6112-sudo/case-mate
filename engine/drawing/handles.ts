/**
 * What can be dragged in the 2D drawing of a custom phone: camera island, lenses, flash, sensors, buttons and openings.
 * Every handle knows its place in one view and turns a movement on the paper into an edit of the phone profile, the same
 * numbers that the panel and the typed dimensions change. Pure logic; the canvas is components/drawing/PhoneHandles.tsx.
 */
import type { PhoneProfile } from '@/types/profiles';
import type { Vec3, ViewId } from '@/types/drawing';
import type { Dimensions } from '@/engine/geometry/construction';
import { islandsOf, moveIsland, reshape, withIsland } from '@/engine/customPhone';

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
  ellipse?: boolean;
  /** degrees, counter-clockwise in the view; half sizes and pulling are then along the turned sides */
  rotation?: number;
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
  /** a pull at the corner, seen along the turned sides of the part: how much wider and higher it gets on each side */
  const pull = (right: number, up: number, deg = 0): [number, number] => { const r = (deg * Math.PI) / 180; return [right * Math.cos(r) + up * Math.sin(r), right * Math.sin(r) - up * Math.cos(r)]; };
  const several = !!phone.extraIslands?.length;
  let lens = 0;
  type Round = { u: number; v: number; d: number; shape?: 'circle' | 'ellipse' | 'rounded-rect' | 'pill'; w?: number; h?: number; cornerRadius?: number; rotation?: number };
  const small = (id: string, label: string, q: Round, get: (p: PhoneProfile) => Round, set: (p: PhoneProfile, f: (x: Round) => Round) => PhoneProfile) => {
    const shaped = !!q.shape && q.shape !== 'circle', w = shaped ? q.w ?? q.d : q.d, h = shaped ? q.h ?? q.d : q.d;
    out.push({
      id, label, view: 'back', center: back(q.u, q.v), half: [w / 2, h / 2], axes: 'both', ellipse: !shaped || q.shape === 'ellipse', rotation: shaped ? q.rotation ?? 0 : 0,
      round: q.shape === 'rounded-rect' ? Math.min(q.cornerRadius ?? Math.min(w, h) / 4, w / 2, h / 2) : Math.min(w, h) / 2,
      edit: (p, s, t, m) => set(p, (x) => {
        if (m === 'move') return { ...x, u: r1(x.u + s), v: r1(x.v + t) };
        if (!shaped) return { ...x, d: Math.max(MIN, r1(x.d + 2 * Math.max(s, -t))) };
        const [gw, gh] = pull(s, t, x.rotation);
        return reshape(x, { w: Math.max(MIN, r1((x.w ?? x.d) + 2 * gw)), h: Math.max(MIN, r1((x.h ?? x.d) + 2 * gh)) });
      }),
      text: (p) => { const x = get(p); return `${shaped ? `${f(x.w ?? x.d)} × ${f(x.h ?? x.d)}` : `Ø ${f(x.d)}`} mm, ${at(x.u, x.v)}`; },
    });
  };
  islandsOf(phone).forEach((c, i) => {
    if (i || c.layout !== 'rings') out.push({
      id: i ? `island-${i + 1}` : 'island', label: several ? `Camera island ${i + 1}` : 'Camera island', view: 'back', center: back(c.u, c.v), half: [c.width / 2, c.height / 2], round: c.cornerRadius, axes: 'both', ellipse: c.shape === 'ellipse', rotation: c.rotation ?? 0,
      edit: (p, s, t, m) => {
        const q = islandsOf(p)[i];
        if (m === 'move') return moveIsland(p, r1(q.u + s) - q.u, r1(q.v + t) - q.v, i);
        const [gw, gh] = pull(s, t, q.rotation), width = Math.max(MIN, r1(q.width + 2 * gw)), height = Math.max(MIN, r1(q.height + 2 * gh));
        return withIsland(p, i, { ...q, width, height, cornerRadius: Math.min(q.cornerRadius, width / 2, height / 2) });
      },
      text: (p) => { const q = islandsOf(p)[i]; return `${f(q.width)} × ${f(q.height)} mm, centre ${at(q.u, q.v)}`; },
    });
    (c.lenses ?? []).forEach((l, j) => small(`lens-${lens++}`, `Lens ${lens}`, l, (p) => islandsOf(p)[i].lenses![j], (p, g) => { const q = islandsOf(p)[i]; return withIsland(p, i, { ...q, lenses: q.lenses!.map((x, k) => (k === j ? { ...x, ...g(x) } : x)) }); }));
  });
  (phone.backFeatures ?? []).forEach((q, i) => small(`feature-${i}`, q.kind[0].toUpperCase() + q.kind.slice(1), q, (p) => p.backFeatures![i], (p, g) => ({ ...p, backFeatures: p.backFeatures!.map((x, j) => (j === i ? { ...x, ...g(x) } : x)) })));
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
