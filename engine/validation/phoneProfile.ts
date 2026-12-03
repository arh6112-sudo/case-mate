/**
 * Plausibility checks for user-entered phone profiles (custom phone editor, admin import).
 * Schema validation (types, positive numbers) is done by zod; this catches geometrically impossible
 * or implausible combinations. Passing these checks does NOT verify the dimensions.
 */
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import { lensLayout } from '@/engine/geometry/camera';

export interface ProfileIssues { errors: string[]; warnings: string[] }

export function validatePhoneProfile(raw: unknown): ProfileIssues & { profile: PhoneProfile | null } {
  const parsed = phoneProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return { profile: null, warnings: [], errors: parsed.error.issues.slice(0, 12).map((i) => `${i.path.join('.') || 'profile'}: ${i.message}`) };
  }
  const p = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const { width: W, height: H, thickness: T, cornerRadius: R, edgeRadius: e } = p.body;

  if (W < 40 || W > 110) errors.push(`Width ${W} mm is outside the 40–110 mm range of phones.`);
  if (H < 90 || H > 200) errors.push(`Height ${H} mm is outside the 90–200 mm range of phones.`);
  if (T < 4 || T > 16) errors.push(`Thickness ${T} mm is outside the 4–16 mm range (measure without the camera bump).`);
  if (W > H) errors.push('Width is larger than height: enter the phone in portrait orientation.');
  if (R >= Math.min(W, H) / 2) errors.push(`Corner radius ${R} mm must be smaller than half the width (${(W / 2).toFixed(1)} mm).`);
  if (R < 1) warnings.push('A corner radius under 1 mm is unusual; check the measurement.');
  if (e * 2 > T) errors.push(`Edge radius ${e} mm must be at most half the thickness (${(T / 2).toFixed(2)} mm).`);

  const c = p.camera;
  // islands may run to the edge (contour-cut housings, full-width camera bars) but not past it
  if (Math.abs(c.u) + c.width / 2 > W / 2 + 0.01 || Math.abs(c.v) + c.height / 2 > H / 2 + 0.01) errors.push('The camera island extends beyond the phone body. Check its position (centre, measured from the middle of the back) and size.');
  if (c.cornerRadius > Math.min(c.width, c.height) / 2) errors.push('Camera corner radius is larger than half the island size.');
  if (c.bump > 6) warnings.push(`A ${c.bump} mm camera bump is very large; measure from the flat back to the highest lens ring.`);
  for (const [i, l] of lensLayout(c).entries()) {
    if (Math.abs(l.u - c.u) + l.d / 2 > c.width / 2 + 0.01 || Math.abs(l.v - c.v) + l.d / 2 > c.height / 2 + 0.01) errors.push(`Lens ${i + 1} lies outside the camera island.`);
  }
  for (const f of p.backFeatures ?? []) {
    if (Math.abs(f.u) > W / 2 || Math.abs(f.v) > H / 2) errors.push(`The ${f.kind} opening lies outside the phone back.`);
  }

  for (const b of p.buttons) {
    if (b.fromTop - b.length / 2 < R * 0.3 || b.fromTop + b.length / 2 > H - R * 0.3) errors.push(`Button "${b.id}" runs into the corner (distance from top ${b.fromTop} mm, length ${b.length} mm).`);
    if (b.height > T - 0.5) errors.push(`Button "${b.id}" is taller (${b.height} mm) than the phone side.`);
  }
  const sides = ['left', 'right'] as const;
  for (const s of sides) {
    const bs = p.buttons.filter((b) => b.side === s).sort((a, b) => a.fromTop - b.fromTop);
    for (let i = 1; i < bs.length; i++) {
      if (bs[i].fromTop - bs[i].length / 2 < bs[i - 1].fromTop + bs[i - 1].length / 2 - 0.01) warnings.push(`Buttons "${bs[i - 1].id}" and "${bs[i].id}" overlap on the ${s} side.`);
    }
  }
  for (const f of p.bottom) {
    if (Math.abs(f.x) + f.width / 2 > W / 2 - R * 0.5) errors.push(`Bottom opening "${f.id}" runs into the corner.`);
    if (f.height > T - 0.4) errors.push(`Bottom opening "${f.id}" is taller than the phone side.`);
  }
  if (!p.buttons.length) warnings.push('No buttons defined. Rigid cases need button positions for the removal relief.');
  if (!p.bottom.some((f) => f.kind === 'usb-c')) warnings.push('No charging port defined; the bottom will stay closed.');
  if (p.magnetCenter && (Math.abs(p.magnetCenter[0]) + 28 > W / 2 || Math.abs(p.magnetCenter[1]) + 28 > H / 2)) warnings.push('The magnet ring (56 mm) does not fit on the back at that position.');
  if (p.verification !== 'demonstration' && p.custom) errors.push('Custom profiles cannot mark themselves as verified.');
  return { profile: p, errors, warnings };
}

/** How to measure each dimension; shown next to the fields in the editor. */
export const MEASURING_GUIDE: Record<string, string> = {
  body: 'Use digital callipers on the bare phone (no case, no protector). Measure width and height at the widest point and thickness at the frame, excluding the camera bump. Repeat 3 times and use the average.',
  corner: 'Corner radius: place the phone on paper, trace a corner, and fit a circle template or compare with radius gauges. Edge radius is the rounding of the side frame seen from the side.',
  camera: 'Camera position is the island centre measured from the centre of the back (right and up positive while looking at the back). Bump height: callipers from the flat back to the highest lens ring.',
  buttons: 'Button positions: distance from the TOP edge of the phone to the button centre, and button length along the side. Measure with the phone screen facing you.',
  ports: 'Port positions: horizontal distance from the phone centre to the opening centre, looking at the screen (right positive).',
};
