/**
 * Sizes of the button and port openings. The phone's hardware is fixed; what a design can change is the ROOM around it
 * (design.openings.<feature id>.length / .height = opening size minus hardware size, mm, both sides together), so an
 * opening can never become smaller than the hardware and the value keeps its meaning when the phone changes.
 * One source for the case builder, the feature boxes, the checks and the 2D dimensions.
 */
import type { Design } from '@/types/design';
import type { BottomFeature, PhoneButton, PhoneProfile } from '@/types/profiles';
import type { ResolvedConstruction } from '@/types/engine';
import type { Dimensions } from './construction';

export const DEFAULT_ROOM = { button: { length: 2, height: 1.6 }, port: { length: 1.6, height: 1.2 } } as const;
export const MIN_ROOM = 0.6;
export const MAX_ROOM = 8;
/** wall kept between neighbouring openings in a side wall (mm) */
const WEB = 1.2;

type Size = { length: number; height: number };
const room = (design: Design, id: string, def: Size): Size => ({ ...def, ...design.openings?.[id] });

/** the profile's own clearance (custom phones) replaces the standard room; a design's edit still wins */
export const buttonRoom = (design: Design, b: PhoneButton): Size => room(design, `btn:${b.id}`, b.clearance !== undefined ? { length: 2 * b.clearance, height: 2 * b.clearance } : DEFAULT_ROOM.button);
export const portRoom = (design: Design, f: BottomFeature): Size => room(design, `port:${f.id}`, f.clearance !== undefined ? { length: 2 * f.clearance, height: 2 * f.clearance } : DEFAULT_ROOM.port);

/** tallest opening that leaves wall above and below it (mm) */
export const maxButtonHeight = (d: Pick<Dimensions, 'T' | 'c'>) => d.T + d.c - 0.6;
export const maxPortHeight = (d: Pick<Dimensions, 'T' | 'c'>) => d.T + d.c - 0.4;

/**
 * Room chosen on one phone can be too much on another whose openings stand closer together: the added length ends WEB mm
 * before the neighbouring opening. Judged against the neighbour's standard size (or its own, if smaller), so the result
 * does not depend on an order; the standard size itself is never reduced. Two neighbours that were both enlarged can
 * still meet: engine/validation/openings.ts reports that.
 */
function fitted(want: number, std: number, centre: number, others: { centre: number; length: number }[]): number {
  if (want <= std) return want;
  const free = Math.min(...others.map((o) => 2 * (Math.abs(o.centre - centre) - o.length / 2 - WEB)), Infinity);
  return Math.min(want, Math.max(std, free));
}

export function buttonOpening(design: Design, phone: PhoneProfile, b: PhoneButton, d: Pick<Dimensions, 'T' | 'c'>): Size {
  const r = buttonRoom(design, b), def = DEFAULT_ROOM.button;
  const others = phone.buttons.filter((x) => x.side === b.side && x.id !== b.id).map((x) => ({ centre: x.fromTop, length: x.length + Math.min(buttonRoom(design, x).length, def.length) }));
  return { length: fitted(b.length + r.length, b.length + def.length, b.fromTop, others), height: Math.min(b.height + r.height, maxButtonHeight(d)) };
}
export function portOpening(design: Design, phone: PhoneProfile, f: BottomFeature, d: Pick<Dimensions, 'T' | 'c'>): Size {
  const r = portRoom(design, f), def = DEFAULT_ROOM.port;
  const others = phone.bottom.filter((x) => x.id !== f.id && (x.side ?? 'bottom') === (f.side ?? 'bottom')).map((x) => ({ centre: x.x, length: x.width + Math.min(portRoom(design, x).length, def.length) }));
  return { length: fitted(f.width + r.length, f.width + def.length, f.x, others), height: Math.min(f.height + r.height, maxPortHeight(d)) };
}

export interface OpeningRange { min: number; max: number; reason?: string }

/** allowed opening length: grows evenly on both sides until WEB mm of wall is left to the nearest neighbour */
function grow(centre: number, hardware: number, def: number, others: { lo: number; hi: number; name: string }[]): OpeningRange {
  let max = hardware + MAX_ROOM;
  let reason: string | undefined;
  for (const o of others) {
    const half = centre < o.lo ? o.lo - WEB - centre : centre > o.hi ? centre - o.hi - WEB : Infinity;
    if (2 * half < max) { max = 2 * half; reason = `${WEB} mm of wall must remain beside ${o.name}`; }
  }
  // never below the standard opening: existing layouts stay valid
  return max < hardware + def ? { min: hardware + MIN_ROOM, max: hardware + def, reason } : { min: hardware + MIN_ROOM, max, reason };
}

export function buttonLengthRange(design: Design, phone: PhoneProfile, b: PhoneButton, d: Dimensions, k: ResolvedConstruction): OpeningRange {
  const y = (x: PhoneButton) => d.H / 2 - x.fromTop;
  const others = [
    ...phone.buttons.filter((x) => x.side === b.side && x.id !== b.id).map((x) => { const l = buttonOpening(design, phone, x, d).length; return { lo: y(x) - l / 2, hi: y(x) + l / 2, name: 'the next button opening' }; }),
    ...k.reliefSpans.filter((s) => s.side === b.side).map((s) => ({ lo: s.y0, hi: s.y1, name: 'the removal relief' })),
    { lo: d.H / 2 - d.R * 0.3, hi: Infinity, name: 'the corner' },
    { lo: -Infinity, hi: -d.H / 2 + d.R * 0.3, name: 'the corner' },
  ];
  return grow(y(b), b.length, DEFAULT_ROOM.button.length, others);
}
export function portLengthRange(design: Design, phone: PhoneProfile, f: BottomFeature, d: Dimensions): OpeningRange {
  const others = [
    ...phone.bottom.filter((x) => x.id !== f.id && (x.side ?? 'bottom') === (f.side ?? 'bottom')).map((x) => { const l = portOpening(design, phone, x, d).length; return { lo: x.x - l / 2, hi: x.x + l / 2, name: 'the next opening' }; }),
    ...(['left', 'right'].includes(f.side ?? 'bottom')
      ? [{ lo: d.H / 2 - d.R * 0.6, hi: Infinity, name: 'the corner' }, { lo: -Infinity, hi: -d.H / 2 + d.R * 0.6, name: 'the corner' }]
      : [{ lo: d.W / 2 - d.R * 0.6, hi: Infinity, name: 'the corner' }, { lo: -Infinity, hi: -d.W / 2 + d.R * 0.6, name: 'the corner' }]),
  ];
  return grow(f.x, f.width, DEFAULT_ROOM.port.length, others);
}
/** allowed opening height; the wall above and below stays */
export const heightRange = (hardware: number, def: number, limit: number): OpeningRange => ({ min: Math.min(hardware + MIN_ROOM, limit), max: Math.max(limit, Math.min(hardware + def, limit)), reason: 'the wall above and below the opening must remain' });
