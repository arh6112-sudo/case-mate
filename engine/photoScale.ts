/** Lengths in a reference photo. Without a known length there is no scale, and so no measurement. */
export type Pt = [number, number];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** how exactly a point can be clicked (pixels of the photo, both ends together) */
const CLICK = 3;

export interface PhotoScale { /** photo pixels per millimetre */ pxPerMm: number; /** relative error of the calibration */ error: number }

/** null when the marked length is missing, not positive, or too short to calibrate with. */
export function photoScale(known: { a: Pt; b: Pt; mm: number }): PhotoScale | null {
  const px = dist(known.a, known.b);
  if (!(known.mm > 0) || px < 40) return null;
  return { pxPerMm: px / known.mm, error: CLICK / px + 0.1 / known.mm };
}

/** Estimate with its uncertainty: clicking both ends, the calibration, and 1 % for perspective and lens distortion. */
export function photoLength(line: { a: Pt; b: Pt }, s: PhotoScale): { mm: number; uncertainty: number } {
  const mm = dist(line.a, line.b) / s.pxPerMm;
  return { mm, uncertainty: Math.max(0.1, CLICK / s.pxPerMm + mm * (s.error + 0.01)) };
}
