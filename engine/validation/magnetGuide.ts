/**
 * Magnetic-cover rules from a manufacturer accessory guide (profile.accessoryGuide.magnet).
 * Pure: shared by the case generator (recess size, warnings) and the editor panel (guide values, "apply" button).
 *
 * Mapping to the printed case: the magnet stack sits in a recess cut from the INSIDE of the back.
 *   back thickness B          ↔ d_z,1 (cover thickness at the magnet; minus the air gap when the guide includes it)
 *   floor under the recess    ↔ d_z,2 (magnet ↔ outer cover surface)
 *   recess depth              ≥ T_tt (magnet stack), so the stack does not touch the phone
 */
import type { AccessoryGuide, PhoneProfile } from '@/types/profiles';

/** Generic self-adhesive magnet ring used when a phone has no guide (radii of the recess annulus, mm). */
export const GENERIC_MAGNET_RECESS = { rIn: 22.5, rOut: 28.5 } as const;
/** Radial clearance added on each side of the guide's magnet / shield envelope so the printed recess accepts it. */
export const MAGNET_RECESS_CLEARANCE = 0.15;
/** Thinnest floor the generator leaves under a recess (mirrors MIN_FLOOR in engine/geometry/case.ts). */
export const MAGNET_MIN_FLOOR = 0.6;

type MagnetGuide = AccessoryGuide['magnet'];

/** Annulus that holds every magnet and the shield, plus clearance. */
export function magnetRecessRadii(phone: PhoneProfile): { rIn: number; rOut: number; guided: boolean } {
  const m = phone.accessoryGuide?.magnet;
  if (!m) return { ...GENERIC_MAGNET_RECESS, guided: false };
  const rIn = Math.min(m.a.rIn, m.b.rIn, m.shield.rIn) - MAGNET_RECESS_CLEARANCE;
  const rOut = Math.max(m.a.rOut, m.b.rOut, m.shield.rOut) + MAGNET_RECESS_CLEARANCE;
  return { rIn: +rIn.toFixed(3), rOut: +rOut.toFixed(3), guided: true };
}

/** Allowed back thickness of the printed case at the magnet (the guide's d_z,1, without the air gap). */
export function guideBackRange(m: MagnetGuide): { min: number; max: number } {
  // The printed d_z,1 range is applied to the solid back. On the S26 sheets d_z,1 also contains the air gap, so this
  // is the conservative reading: a back inside the range keeps the magnet-to-device distance inside the guide too.
  return { min: m.coverThickness.min, max: m.coverThickness.max };
}

/** Recommended back thickness and recess depth that satisfy the guide (mid-range, floor ≥ the generator minimum). */
export function guideRecommendation(m: MagnetGuide): { back: number; floor: number; depth: number } {
  const b = guideBackRange(m);
  const back = +((b.min + b.max) / 2).toFixed(2);
  const floor = +Math.max(MAGNET_MIN_FLOOR, (m.magnetToSurface.min + m.magnetToSurface.max) / 2).toFixed(2);
  return { back, floor, depth: +(back - floor).toFixed(2) };
}

/**
 * Warnings for a magnetic case on a phone with a guide. `back` is the case back thickness, `depth` the recess depth
 * actually cut (after the generator's floor limit).
 */
export function magnetGuideWarnings(phone: PhoneProfile, back: number, depth: number): string[] {
  const m = phone.accessoryGuide?.magnet;
  if (!m || depth <= 0) return [];
  const out: string[] = [];
  const floor = back - depth;
  const f = (x: number) => x.toFixed(2);
  const b = guideBackRange(m);
  if (back < b.min - m.tolerance || back > b.max + m.tolerance) {
    out.push(`Back thickness ${f(back)} mm is outside the manufacturer's magnetic-cover range (d_z,1 ${b.min === b.max ? f(b.min) : `${f(b.min)}–${f(b.max)}`} mm): wireless charging and magnet pull are specified for that range.`);
  }
  if (floor > m.magnetToSurface.max + 1e-6) {
    out.push(`Floor under the magnet ring is ${f(floor)} mm; the guide allows at most ${f(m.magnetToSurface.max)} mm (d_z,2), so magnetic accessories will hold weaker. Make the recess deeper.`);
  } else if (floor < m.magnetToSurface.min - 1e-6) {
    out.push(`Floor under the magnet ring is ${f(floor)} mm; the guide asks for at least ${f(m.magnetToSurface.min)} mm (d_z,2) to limit pull and shear force.`);
  }
  if (depth < m.stack - 1e-6) {
    out.push(`Recess depth ${f(depth)} mm is less than the magnet stack (T_tt ${f(m.stack)} mm): the ring would stand ${f(m.stack - depth)} mm proud towards the phone.`);
  }
  return out;
}
