/**
 * Spring arms: retention for brittle (rigid) materials on phones where the fixed lip hardly reaches the phone.
 *
 * A retaining wall that bends about the floor is only as long as the case is high (8-9 mm) and bends across the print
 * layers, so in PLA its overhang has to stay near 0.4 mm, which the fit gap nearly uses up. A spring arm is a piece of
 * the long side wall cut free by a slot in the floor and a slit at one end. It bends ALONG the wall, within the print
 * layers, over a length that does not depend on the phone's thickness, and carries a small hook at its free end.
 *
 *   top view of the right wall          section through the arm
 *      | hook |                             |hook
 *   ---+======+ <- slit (free end)          ||  wall
 *      |  arm |                             ||
 *      |      |  slot in the floor          ||
 *   ---+      + <- root                 __ _/|  <- foot: stays on the print bed
 *
 * Pure (no WASM): the same plan is used by the geometry, the checks and the documents.
 * Calculated with beam theory; not confirmed by a physical test.
 */
import type { Design } from '@/types/design';
import type { MaterialProfile, PhoneButton, PhoneProfile } from '@/types/profiles';
import type { ResolvedConstruction, SpringArm } from '@/types/engine';
import type { Dimensions } from './construction';
import { buttonRoom } from './openings';

/** hook overlap that remains when the phone sits against the opposite wall (mm) */
export const ARM_HOLD = 0.4;
/** hook length along the wall, slot widths, and the strip of floor that stays with the arm (mm) */
export const ARM = { hook: 8, slit: 1, slot: 1, foot: 1.2, minLength: 18, maxLength: 34, rootRadius: 0.9 } as const;
/** share of the material's allowable strain the arm is designed for */
const TARGET = 0.6;

export interface ArmSection { area: number; inertia: number; cMax: number }

/** Cross-section of the arm (wall, foot and floor fillet): second moment about its own axis and outermost fibre. */
export function armSection(d: Pick<Dimensions, 'B' | 't' | 'zTop' | 'e' | 'c'>, edgeShape: string, screenLip: number): ArmSection {
  const eb = edgeShape === 'flat' ? 0.3 : Math.min(d.B + 1.2, 2.4);
  const et = edgeShape === 'flat' ? 0.3 : Math.min(1.2, screenLip + d.t * 0.5);
  const fil = Math.min(d.e + d.c, 3);
  const n = 400;
  const dz = (d.zTop + d.B) / n;
  const round = (r: number, h: number) => (h >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - h) ** 2)));
  const slices: [number, number][] = []; // x measured outward from the cavity face
  for (let i = 0; i < n; i++) {
    const z = -d.B + (i + 0.5) * dz;
    const out = d.t - Math.max(round(eb, z + d.B), round(et, d.zTop - z));
    const inn = z < 0 ? -ARM.foot : -Math.min(ARM.foot, round(fil, z));
    if (out > inn) slices.push([inn, out]);
  }
  const area = slices.reduce((s, [a, b]) => s + (b - a) * dz, 0);
  const xc = slices.reduce((s, [a, b]) => s + ((b * b - a * a) / 2) * dz, 0) / area;
  const inertia = slices.reduce((s, [a, b]) => s + (((b - xc) ** 3 - (a - xc) ** 3) / 3) * dz, 0);
  const cMax = Math.max(...slices.map(([a, b]) => Math.max(b - xc, xc - a)));
  return { area, inertia, cMax };
}

/** a button opening plus 3 mm of solid wall at each end (front frame) */
function buttonZone(design: Design, b: PhoneButton, H: number): [number, number] {
  const half = (b.length + buttonRoom(design, b).length) / 2 + 3;
  return [H / 2 - b.fromTop - half, H / 2 - b.fromTop + half];
}

/** Finger notch opposite the relief (front frame), clear of buttons and spring arms; null when there is no room. */
export function notchPosition(design: Design, phone: PhoneProfile, k: Pick<ResolvedConstruction, 'reliefSpans' | 'relief' | 'springArms'>): { side: 'left' | 'right'; y: number } | null {
  const H = phone.body.height;
  const reliefSide = k.reliefSpans[0]?.side ?? 'left';
  const side: 'left' | 'right' = k.relief === 'both' ? reliefSide : reliefSide === 'left' ? 'right' : 'left';
  const w = design.construction.relief.notchWidth;
  const busy = phone.buttons.filter((b) => b.side === side).map((b) => buttonZone(design, b, H));
  const free = (list: number[][]) => (cy: number) => list.every(([lo, hi]) => cy + w / 2 < lo || cy - w / 2 > hi);
  const candidates = [-H * 0.18, -H * 0.3, H * 0.05, -H * 0.05];
  const arms = (k.springArms ?? []).filter((a) => a.side === side).map((a) => [a.y0 - 4, a.y1 + 4]);
  if (!arms.length) return { side, y: candidates.find(free(busy)) ?? -H * 0.3 };
  const limit = H / 2 - (phone.body.corners ? Math.max(...Object.values(phone.body.corners)) : phone.body.cornerRadius) - 4 - w / 2;
  const scan = Array.from({ length: 60 }, (_, i) => -limit + i * 2).filter((y) => y <= limit);
  const y = [...candidates, ...scan].find(free([...busy, ...arms]));
  return y === undefined ? null : { side, y };
}

/** One arm per long side, hooks as close to the middle of the phone as the buttons and the relief allow; null when a side has no room. */
export function planSpringArms(design: Design, phone: PhoneProfile, material: MaterialProfile, d: Dimensions, reliefSpans: ResolvedConstruction['reliefSpans']): SpringArm[] | null {
  const overhang = Math.round((Math.max(d.cx, d.cy) + ARM_HOLD) * 100) / 100;
  const sec = armSection(d, design.params.edgeShape, design.params.screenLip);
  const free = Math.max(ARM.minLength, Math.ceil(Math.sqrt((3 * sec.cMax * overhang) / (TARGET * material.allowableStrain))));
  if (free > ARM.maxLength) return null;
  const total = free + ARM.hook + ARM.slit;
  const limit = d.H / 2 - d.R - 8;
  const arms: SpringArm[] = [];
  for (const side of ['left', 'right'] as const) {
    const busy = [
      ...phone.buttons.filter((b) => b.side === side).map((b) => buttonZone(design, b, d.H)),
      ...reliefSpans.filter((s) => s.side === side).map((s) => [s.y0 - 10, s.y1 + 10]), // including the reinforcement beside it
    ];
    const fits = (y0: number) => y0 >= -limit && y0 + total <= limit && busy.every(([lo, hi]) => y0 + total <= lo || y0 >= hi);
    let best: number | null = null;
    for (let y0 = -limit; y0 + total <= limit; y0 += 0.5) {
      if (fits(y0) && (best === null || Math.abs(y0 + total - 5) < Math.abs(best + total - 5))) best = y0;
    }
    if (best === null) return null; // held on one side only is not held
    const y0 = best, hook0 = y0 + free;
    const strain = (3 * sec.cMax * overhang) / (free * free);
    const force = (3 * material.flexModulus * sec.inertia * ARM_HOLD) / free ** 3;
    arms.push({ side, y0, y1: y0 + total, hookY0: hook0, hookY1: hook0 + ARM.hook, length: free, overhang, hold: ARM_HOLD, strain, force });
  }
  return arms;
}
