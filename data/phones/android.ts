import type { PhoneProfile } from '@/types/profiles';
import {
  bottomStandard, motorolaButtons, oneplusButtons, phone, pixelButtons, samsungButtons, sonyButtons, xiaomiButtons, type CamSpec,
} from './helpers';
import { withAccessoryGuide } from './samsung-guides';

/*
 * Android phones.
 *
 * Body width / height / depth follow each manufacturer's published specification. Android makers do not publish
 * dimensioned accessory drawings, so camera, flash, button and port POSITIONS are estimates. The camera STRUCTURE
 * (island vs. separate lens rings, number and arrangement of lenses, flash / laser-AF outside the island) follows the
 * product design, so openings line up with the real features in kind and order. Every profile here stays
 * 'demonstration' until measured: print the camera calibration coupon before trusting lens positions.
 *
 * Camera layouts are written in drawing coordinates: looking at the BACK, x from the left edge, y down from the top.
 */

const S = 'Samsung';
/** Ultra models: S Pen silo on the bottom edge (front frame: left of the USB-C port). */
const ultraBottom = (W: number) => [...bottomStandard(15), { id: 'pen', kind: 'sim-tray' as const, x: -(W / 2 - 13), width: 7, height: 3.2 }];

/** S23 / S24 / S25 (+ FE): three separate lens rings in a vertical column, flash to the right of the top lens. */
const sRings = (pitch: number, d: number, bump: number, x = 13.5, y0 = 14): CamSpec => ({
  bump, lenses: [[x, y0, d], [x, y0 + pitch, d], [x, y0 + 2 * pitch, d]], flash: [[x + d / 2 + 6, y0, 4.5]],
});
/**
 * Camera geometry taken from a manufacturer drawing: per-component ring heights (ids per docs/CONTRACT.md), the camera
 * group marked as drawing-derived, and a note saying how it was obtained.
 */
const withCameraFromDrawing = (p: PhoneProfile, protrusion: Record<string, number>, note: string): PhoneProfile => ({
  ...p,
  camera: { ...p.camera, lenses: p.camera.lenses?.map((l) => (l.id && l.id in protrusion ? { ...l, protrusion: protrusion[l.id] } : l)) },
  backFeatures: p.backFeatures?.map((f) => (f.id && f.id in protrusion ? { ...f, protrusion: protrusion[f.id] } : f)),
  dataStatus: { ...p.dataStatus!, camera: 'official-drawing' },
  sourceNote: `Width, height and depth follow the manufacturer’s published specifications. ${note} Button and port positions are estimates. Not print-tested.`,
});
/** S22 Ultra – S24 Ultra (estimated): column of three rings, periscope ring to the right of the lower lenses, flash + laser AF top right. */
const ultraRings = (d: number, dMain: number, bump: number): CamSpec => ({
  bump, lenses: [[14.5, 15.5, d], [14.5, 32, dMain], [14.5, 48.5, d], [31, 40.5, d]],
  flash: [[31, 15.5, 4.6]], sensors: [[31, 24, 4.2]],
});
/** S26 / S26+: three lenses on a raised vertical pill island, flash outside to the right. */
const sPill = (d: number, pitch: number, bump: number): CamSpec => {
  const x = 13.5, y0 = 14, w = d + 3;
  return { island: [x - w / 2, x + w / 2, y0 - w / 2, y0 + 2 * pitch + w / 2, w / 2], bump, plateau: bump - 0.7, lenses: [[x, y0, d], [x, y0 + pitch, d], [x, y0 + 2 * pitch, d]], flash: [[x + w / 2 + 5, y0, 4.5]] };
};
/** S21 / S22 ("contour cut"): lens housing merged into the frame at the top-left corner, flash outside to the right. */
const contour = (d: number, pitch: number, wHousing: number, hHousing: number, bump: number): CamSpec => ({
  island: [0.4, wHousing, 0.4, hHousing, 8], bump, plateau: bump - 0.5,
  lenses: [[11.5, 12, d], [11.5, 12 + pitch, d], [11.5, 12 + 2 * pitch, d]], flash: [[wHousing + 4.5, 12, 4.5]],
});

export const samsungPhones: PhoneProfile[] = [
  phone({ id: 'samsung-galaxy-s26-ultra', brand: S, model: 'Galaxy S26 Ultra', year: 2026, W: 78.1, H: 163.6, T: 7.9, R: 9.5, e: 1.2,
    // Three lenses on a vertical pill island. Outside, to the right, from top to bottom: a lens level with lens 1, the
    // flash, and a second small lens level with lens 2. Positions and sizes are measured from a Samsung product render
    // (frontal back view, scaled by the 163.6 mm body height, about ±0.8 mm). They are NOT from a dimensioned drawing.
    // The earlier estimate put a large periscope ring at y = 40, where the phone has nothing (user report 2026-12-04).
    cam: { island: [4.2, 25.7, 4.2, 61.7, 10.75], bump: 3.0, plateau: 1.9, lenses: [[14.8, 14.5, 15.7], [14.8, 32.8, 15.7], [14.8, 51.1, 15.7]],
      outside: [[32.8, 14.5, 9.3], [32.8, 32.8, 9.3]], flash: [[32.8, 23.8, 3.9]] },
    buttons: samsungButtons(163.6), bottom: ultraBottom(78.1),
    note: 'Pill island with three lenses; outside it, a lens, the flash and a small lens in a column. Camera positions measured from a product render (±0.8 mm), not from a dimensioned drawing.' }),
  phone({ id: 'samsung-galaxy-s26-plus', brand: S, model: 'Galaxy S26+', year: 2026, W: 75.8, H: 158.4, T: 7.3, R: 10, e: 1.4, cam: sPill(11.5, 13.5, 2.0), buttons: samsungButtons(158.4) }),
  phone({ id: 'samsung-galaxy-s26', brand: S, model: 'Galaxy S26', year: 2026, W: 71.7, H: 149.6, T: 7.2, R: 9.5, e: 1.4, cam: sPill(11, 13, 2.0), buttons: samsungButtons(149.6) }),
  phone({ id: 'samsung-galaxy-s26-fe', brand: S, model: 'Galaxy S26 FE', year: 2026, W: 76.9, H: 161.6, T: 7.4, R: 10, e: 1.4, cam: sRings(14, 12.5, 1.6), buttons: samsungButtons(161.6),
    note: 'Width and height agree with Samsung’s accessory drawing to within 0.06 mm (coil centre 38.48 mm from the right edge and 82.83 mm from the top, d_shift 2 mm). Depth is not on the drawing and is unconfirmed. Camera positions are assumed to follow the S25 FE.' }),
  withCameraFromDrawing(phone({ id: 'samsung-galaxy-s25-ultra', brand: S, model: 'Galaxy S25 Ultra', year: 2025, W: 77.6, H: 162.8, T: 8.2, R: 9, e: 1.2,
    // Measured from the vector geometry of Samsung's accessory drawing (S25 series, sheet "Galaxy S25 Ultra", drawn
    // 1:1 — the printed 84.41 / 22.00 dimensions span exactly 84.41 / 22.00 mm). Back view, x from the left, y from the
    // top: three Ø16.35 rings in a column (pitch 18.25); right column: laser-AF ring (two windows, Detail 'A'), flash,
    // periscope ring level with lens 2. Ring heights from the side views: 2.45 mm (column), 1.55 mm (right column).
    cam: { bump: 2.45, lenses: [[14.18, 14.18, 16.35], [14.18, 32.43, 16.35], [14.18, 50.68, 16.35]],
      outside: [[30.98, 32.43, 9.72]], flash: [[30.98, 23.3, 3.9]], sensors: [[30.98, 14.18, 9.72]] },
    buttons: samsungButtons(162.8), bottom: ultraBottom(77.6) }),
  { 'lens-4': 1.55, 'sensor-1': 1.55 },
  'Camera positions, diameters and ring heights measured from the vector geometry of Samsung’s 1:1 accessory drawing (Galaxy S25 Ultra sheet, 2025-01-13; ±0.05 mm). The drawing prints no camera dimensions, so these are measured, not printed, values.'),
  phone({ id: 'samsung-galaxy-s25-edge', brand: S, model: 'Galaxy S25 Edge', year: 2025, W: 75.6, H: 158.2, T: 5.8, R: 9.5, e: 0.9,
    // two lenses on a tall vertical pill island, flash outside to the right
    cam: { island: [5.5, 24.5, 5, 45, 9.5], bump: 3.4, plateau: 2.2, lenses: [[15, 14.5, 15], [15, 33, 13]], flash: [[30.5, 14.5, 4.6]] },
    buttons: samsungButtons(158.2).map((b) => ({ ...b, height: 2 })) }),
  phone({ id: 'samsung-galaxy-s25-plus', brand: S, model: 'Galaxy S25+', year: 2025, W: 75.8, H: 158.4, T: 7.3, R: 10, e: 1.4, cam: sRings(14, 12, 1.5), buttons: samsungButtons(158.4) }),
  phone({ id: 'samsung-galaxy-s25', brand: S, model: 'Galaxy S25', year: 2025, W: 70.5, H: 146.9, T: 7.2, R: 9.5, e: 1.4, cam: sRings(13.5, 11.5, 1.5), buttons: samsungButtons(146.9) }),
  phone({ id: 'samsung-galaxy-s25-fe', brand: S, model: 'Galaxy S25 FE', year: 2025, W: 76.6, H: 161.3, T: 7.4, R: 10, e: 1.4, cam: sRings(14, 12.5, 1.6), buttons: samsungButtons(161.3) }),
  phone({ id: 'samsung-galaxy-s24-ultra', brand: S, model: 'Galaxy S24 Ultra', year: 2024, W: 79.0, H: 162.3, T: 8.6, R: 4.5, e: 1.2, cam: ultraRings(13.5, 15.5, 1.7), buttons: samsungButtons(162.3), bottom: ultraBottom(79.0) }),
  phone({ id: 'samsung-galaxy-s24-plus', brand: S, model: 'Galaxy S24+', year: 2024, W: 75.9, H: 158.5, T: 7.7, R: 10, e: 1.4, cam: sRings(14, 12, 1.4), buttons: samsungButtons(158.5) }),
  phone({ id: 'samsung-galaxy-s24', brand: S, model: 'Galaxy S24', year: 2024, W: 70.6, H: 147.0, T: 7.6, R: 9.5, e: 1.4, cam: sRings(13.5, 11.5, 1.4), buttons: samsungButtons(147.0) }),
  phone({ id: 'samsung-galaxy-s24-fe', brand: S, model: 'Galaxy S24 FE', year: 2024, W: 77.3, H: 162.0, T: 8.0, R: 10, e: 1.4, cam: sRings(14, 12.5, 1.6), buttons: samsungButtons(162.0) }),
  phone({ id: 'samsung-galaxy-s23-ultra', brand: S, model: 'Galaxy S23 Ultra', year: 2023, W: 78.1, H: 163.4, T: 8.9, R: 6, e: 3.5, cam: ultraRings(13, 15, 1.6), buttons: samsungButtons(163.4), bottom: ultraBottom(78.1) }),
  phone({ id: 'samsung-galaxy-s23-plus', brand: S, model: 'Galaxy S23+', year: 2023, W: 76.2, H: 157.8, T: 7.6, R: 10, e: 1.6, cam: sRings(14, 12, 1.4), buttons: samsungButtons(157.8) }),
  phone({ id: 'samsung-galaxy-s23', brand: S, model: 'Galaxy S23', year: 2023, W: 70.9, H: 146.3, T: 7.6, R: 9.5, e: 1.6, cam: sRings(13.5, 11.5, 1.4), buttons: samsungButtons(146.3) }),
  phone({ id: 'samsung-galaxy-s23-fe', brand: S, model: 'Galaxy S23 FE', year: 2023, W: 76.5, H: 158.0, T: 8.2, R: 10, e: 1.8, cam: sRings(13.5, 12.5, 1.5), buttons: samsungButtons(158.0) }),
  phone({ id: 'samsung-galaxy-s22-ultra', brand: S, model: 'Galaxy S22 Ultra', year: 2022, W: 77.9, H: 163.3, T: 8.9, R: 6, e: 3.5, cam: ultraRings(13, 15, 1.5), buttons: samsungButtons(163.3), bottom: ultraBottom(77.9) }),
  phone({ id: 'samsung-galaxy-s22-plus', brand: S, model: 'Galaxy S22+', year: 2022, W: 75.8, H: 157.4, T: 7.6, R: 10, e: 1.6, cam: contour(11, 12.5, 22, 46, 1.4), buttons: samsungButtons(157.4) }),
  phone({ id: 'samsung-galaxy-s22', brand: S, model: 'Galaxy S22', year: 2022, W: 70.6, H: 146.0, T: 7.6, R: 9.5, e: 1.6, cam: contour(10.5, 12, 21.5, 44.5, 1.3), buttons: samsungButtons(146.0) }),
  phone({ id: 'samsung-galaxy-s21-ultra', brand: S, model: 'Galaxy S21 Ultra', year: 2021, W: 75.6, H: 165.1, T: 8.9, R: 10, e: 3.5,
    // large contour-cut housing holding four lenses, flash and laser AF
    cam: { island: [0.4, 38, 0.4, 58, 9], bump: 2.3, plateau: 1.6, lenses: [[12, 13, 13.5], [12, 29.5, 13.5], [12, 46, 13.5], [28.5, 44, 11]], flash: [[28.5, 12.5, 4.5]], sensors: [[28.5, 21, 4]] },
    buttons: samsungButtons(165.1) }),
  phone({ id: 'samsung-galaxy-s21-plus', brand: S, model: 'Galaxy S21+', year: 2021, W: 75.6, H: 161.5, T: 7.8, R: 10, e: 2.5, cam: contour(11.5, 13, 23, 47, 1.3), buttons: samsungButtons(161.5) }),
  phone({ id: 'samsung-galaxy-s21', brand: S, model: 'Galaxy S21', year: 2021, W: 71.2, H: 151.7, T: 7.9, R: 10, e: 2.5, cam: contour(11, 12.5, 22, 46, 1.3), buttons: samsungButtons(151.7) }),
  // A-series: A36 / A56 group the rings on a raised vertical "key island"; earlier models use separate rings
  phone({ id: 'samsung-galaxy-a56', brand: S, model: 'Galaxy A56', year: 2025, W: 77.5, H: 162.2, T: 7.4, R: 10, e: 1.4,
    cam: { island: [6, 23, 5.5, 52.5, 8.5], bump: 1.8, plateau: 1.2, lenses: [[14.5, 14, 12.5], [14.5, 29, 12.5], [14.5, 44, 11]], flash: [[28.5, 14, 4.5]] }, buttons: samsungButtons(162.2) }),
  phone({ id: 'samsung-galaxy-a36', brand: S, model: 'Galaxy A36', year: 2025, W: 78.2, H: 162.9, T: 7.4, R: 10, e: 1.4,
    cam: { island: [6, 23, 5.5, 52.5, 8.5], bump: 1.6, plateau: 1.1, lenses: [[14.5, 14, 12.5], [14.5, 29, 12.5], [14.5, 44, 11]], flash: [[28.5, 14, 4.5]] }, buttons: samsungButtons(162.9) }),
  phone({ id: 'samsung-galaxy-a16', brand: S, model: 'Galaxy A16', year: 2024, W: 77.9, H: 164.4, T: 7.9, R: 10, e: 1.6, cam: sRings(14, 12, 1.6, 14, 14.5), buttons: samsungButtons(164.4) }),
  phone({ id: 'samsung-galaxy-a55', brand: S, model: 'Galaxy A55', year: 2024, W: 77.4, H: 161.1, T: 8.2, R: 10, e: 1.6, cam: sRings(13.5, 12, 1.2), buttons: samsungButtons(161.1) }),
  phone({ id: 'samsung-galaxy-a35', brand: S, model: 'Galaxy A35', year: 2024, W: 78.0, H: 161.7, T: 8.2, R: 10, e: 1.6, cam: sRings(13.5, 12, 1.2), buttons: samsungButtons(161.7) }),
  phone({ id: 'samsung-galaxy-a54', brand: S, model: 'Galaxy A54', year: 2023, W: 76.7, H: 158.2, T: 8.2, R: 10, e: 1.6, cam: sRings(13.5, 12, 1.2), buttons: samsungButtons(158.2) }),
].map(withAccessoryGuide);

const G = 'Google';
/** Pixel 9 / 10: horizontal pill-shaped "visor" island (not edge to edge); lenses left/centre, flash + sensors on the right. */
const pixelVisor = (W: number, lenses: number, bump: number, top = 15): CamSpec => {
  const x0 = 9, x1 = W - 9, h = 19;
  // 13.5 mm lens pitch with the flash / sensor stack 8 mm from the visor end. The earlier estimate (13 mm pitch,
  // stack at x1 − 11) made the third lens overlap the flash on 72 mm-wide models, which is physically impossible.
  const lx = [x0 + 9.5, x0 + 23, x0 + 36.5].slice(0, lenses);
  return { island: [x0, x1, top, top + h, h / 2], bump, plateau: bump - 0.8, lenses: lx.map((x, i) => [x, top + h / 2, i === 0 ? 13 : 12] as [number, number, number]),
    flash: [[x1 - 8, top + h / 2 - 3.2, 4]], sensors: [[x1 - 8, top + h / 2 + 3.2, 3.5]] };
};
/** Pixel 7 / 8 (+ a): full-width camera bar; lenses sit in a recessed window on the bar. */
const pixelBar = (W: number, top: number, h: number, lenses: number, bump: number): CamSpec => {
  const lx = [14, 26.5, 39].slice(0, lenses);
  return { island: [0.4, W - 0.4, top, top + h, h / 2.2], bump, plateau: bump - 0.6, lenses: lx.map((x) => [x, top + h / 2, Math.min(12, h - 3)] as [number, number, number]),
    flash: [[W - 15, top + h / 2, 4.2]] };
};

export const googlePhones: PhoneProfile[] = [
  phone({ id: 'google-pixel-10-pro-xl', brand: G, model: 'Pixel 10 Pro XL', year: 2025, W: 76.6, H: 162.8, T: 8.5, R: 12, e: 2, cam: pixelVisor(76.6, 3, 3.1, 16), buttons: pixelButtons(162.8), magnet: true }),
  phone({ id: 'google-pixel-10-pro', brand: G, model: 'Pixel 10 Pro', year: 2025, W: 72.0, H: 152.8, T: 8.6, R: 11, e: 2, cam: pixelVisor(72.0, 3, 3.1, 15), buttons: pixelButtons(152.8), magnet: true }),
  phone({ id: 'google-pixel-10', brand: G, model: 'Pixel 10', year: 2025, W: 72.0, H: 152.8, T: 8.6, R: 11, e: 2, cam: pixelVisor(72.0, 3, 2.9, 15), buttons: pixelButtons(152.8), magnet: true }),
  phone({ id: 'google-pixel-9-pro-xl', brand: G, model: 'Pixel 9 Pro XL', year: 2024, W: 76.6, H: 162.8, T: 8.5, R: 12, e: 2, cam: pixelVisor(76.6, 3, 3.0, 16), buttons: pixelButtons(162.8) }),
  phone({ id: 'google-pixel-9-pro', brand: G, model: 'Pixel 9 Pro', year: 2024, W: 72.0, H: 152.8, T: 8.5, R: 11, e: 2, cam: pixelVisor(72.0, 3, 3.0, 15), buttons: pixelButtons(152.8) }),
  phone({ id: 'google-pixel-9', brand: G, model: 'Pixel 9', year: 2024, W: 72.0, H: 152.8, T: 8.5, R: 11, e: 2, cam: pixelVisor(72.0, 2, 2.8, 15), buttons: pixelButtons(152.8) }),
  phone({ id: 'google-pixel-9a', brand: G, model: 'Pixel 9a', year: 2025, W: 73.3, H: 154.7, T: 8.9, R: 11, e: 2.2,
    // two nearly flush lenses in a small horizontal pill window, flash beside it
    cam: { island: [7, 32, 7.5, 20.5, 6.5], bump: 0.6, plateau: 0.3, lenses: [[13.5, 14, 10.5], [25.5, 14, 10.5]], flash: [[38, 14, 4]] }, buttons: pixelButtons(154.7) }),
  phone({ id: 'google-pixel-8-pro', brand: G, model: 'Pixel 8 Pro', year: 2023, W: 76.5, H: 162.6, T: 8.8, R: 12, e: 2.4, cam: pixelBar(76.5, 19, 17, 3, 2.6), buttons: pixelButtons(162.6) }),
  phone({ id: 'google-pixel-8', brand: G, model: 'Pixel 8', year: 2023, W: 70.8, H: 150.5, T: 8.9, R: 11, e: 2.4, cam: pixelBar(70.8, 18.5, 15, 2, 2.3), buttons: pixelButtons(150.5) }),
  phone({ id: 'google-pixel-8a', brand: G, model: 'Pixel 8a', year: 2024, W: 72.7, H: 152.1, T: 8.9, R: 12, e: 2.6, cam: pixelBar(72.7, 18, 14, 2, 1.8), buttons: pixelButtons(152.1) }),
  phone({ id: 'google-pixel-7-pro', brand: G, model: 'Pixel 7 Pro', year: 2022, W: 76.6, H: 162.9, T: 8.9, R: 12, e: 3.0, cam: pixelBar(76.6, 20, 18, 3, 2.7), buttons: pixelButtons(162.9) }),
  phone({ id: 'google-pixel-7', brand: G, model: 'Pixel 7', year: 2022, W: 73.2, H: 155.6, T: 8.7, R: 11, e: 2.4, cam: pixelBar(73.2, 19.5, 16, 2, 2.4), buttons: pixelButtons(155.6) }),
  phone({ id: 'google-pixel-7a', brand: G, model: 'Pixel 7a', year: 2023, W: 72.9, H: 152.0, T: 9.0, R: 11, e: 2.6, cam: pixelBar(72.9, 18.5, 14, 2, 2.0), buttons: pixelButtons(152.0) }),
];

const X = 'Xiaomi';
/** Ultra models: large circular island centred near the top, four lenses in a 2×2 grid, flash on the ring. */
const xUltra = (W: number, d: number, cy: number, bump: number): CamSpec => {
  const cx = W / 2, o = d * 0.21;
  return { island: [cx - d / 2, cx + d / 2, cy - d / 2, cy + d / 2, d / 2], bump, plateau: bump - 1.0,
    lenses: [[cx - o, cy - o, 13.5], [cx + o, cy - o, 13.5], [cx - o, cy + o, 13.5], [cx + o, cy + o, 13.5]], flash: [[cx, cy - d / 2 + 4.5, 4]] };
};
/** Square island at the top-left, three lenses + flash in a 2×2 grid. */
const xSquare = (s: number, d: number, bump: number, inset = 5.5): CamSpec => {
  const a = inset + s * 0.29, b = inset + s * 0.71;
  return { island: [inset, inset + s, inset, inset + s, s * 0.22], bump, plateau: bump - 0.8, lenses: [[a, a, d], [b, a, d], [a, b, d]], flash: [[b, b, 4.5]] };
};

export const xiaomiPhones: PhoneProfile[] = [
  phone({ id: 'xiaomi-15-ultra', brand: X, model: 'Xiaomi 15 Ultra', year: 2025, W: 75.3, H: 161.3, T: 9.35, R: 10, e: 2.5, cam: xUltra(75.3, 54, 35, 3.6), buttons: xiaomiButtons(161.3) }),
  phone({ id: 'xiaomi-15', brand: X, model: 'Xiaomi 15', year: 2024, W: 71.2, H: 152.3, T: 8.08, R: 9, e: 1.8, cam: xSquare(34, 12, 2.3), buttons: xiaomiButtons(152.3) }),
  phone({ id: 'xiaomi-14-ultra', brand: X, model: 'Xiaomi 14 Ultra', year: 2024, W: 75.3, H: 161.4, T: 9.2, R: 10, e: 2.5, cam: xUltra(75.3, 52, 34, 3.6), buttons: xiaomiButtons(161.4) }),
  phone({ id: 'xiaomi-14t-pro', brand: X, model: 'Xiaomi 14T Pro', year: 2024, W: 75.1, H: 160.4, T: 8.39, R: 10, e: 1.6, cam: xSquare(33, 11.5, 2.0), buttons: xiaomiButtons(160.4) }),
  phone({ id: 'xiaomi-14t', brand: X, model: 'Xiaomi 14T', year: 2024, W: 75.1, H: 160.5, T: 7.8, R: 10, e: 1.6, cam: xSquare(33, 11.5, 1.8), buttons: xiaomiButtons(160.5) }),
  phone({ id: 'xiaomi-14', brand: X, model: 'Xiaomi 14', year: 2023, W: 71.5, H: 152.8, T: 8.2, R: 9, e: 1.8, cam: xSquare(33, 12, 2.2), buttons: xiaomiButtons(152.8) }),
  phone({ id: 'xiaomi-13-pro', brand: X, model: 'Xiaomi 13 Pro', year: 2023, W: 74.6, H: 162.9, T: 8.38, R: 10, e: 3.0, cam: xSquare(40, 14.5, 2.6, 5), buttons: xiaomiButtons(162.9) }),
  phone({ id: 'xiaomi-13', brand: X, model: 'Xiaomi 13', year: 2022, W: 71.7, H: 152.8, T: 7.98, R: 9, e: 1.6, cam: xSquare(33, 12, 2.0), buttons: xiaomiButtons(152.8) }),
  phone({ id: 'redmi-note-14-pro-5g', brand: X, model: 'Redmi Note 14 Pro 5G', year: 2025, W: 74.4, H: 162.3, T: 8.4, R: 10, e: 2.4, cam: xSquare(33, 12, 1.8), buttons: xiaomiButtons(162.3) }),
  phone({ id: 'redmi-note-13-pro-plus', brand: X, model: 'Redmi Note 13 Pro+', year: 2024, W: 74.2, H: 161.4, T: 8.9, R: 10, e: 3.0,
    // tall rectangular island: large main lens on top, two small lenses + flash below
    cam: { island: [5.5, 32.5, 5.5, 42.5, 7], bump: 1.8, plateau: 1.1, lenses: [[19, 15.5, 15], [12.5, 33, 8], [25.5, 33, 8]], flash: [[19, 38.5, 4]] }, buttons: xiaomiButtons(161.4) }),
  phone({ id: 'redmi-note-13-pro', brand: X, model: 'Redmi Note 13 Pro', year: 2024, W: 74.2, H: 161.2, T: 7.98, R: 10, e: 1.6,
    cam: { island: [5.5, 31.5, 5.5, 41.5, 6], bump: 1.5, plateau: 0.9, lenses: [[18.5, 15.5, 14], [12.5, 32.5, 8], [24.5, 32.5, 8]], flash: [[18.5, 38, 4]] }, buttons: xiaomiButtons(161.2) }),
];

const O = 'OnePlus';
/** OnePlus 11 / 12 / 13: circular island offset to the left with three lenses; flash outside to the right of the circle. */
const opCircle = (d: number, cx: number, cy: number, bump: number): CamSpec => {
  const r = d * 0.23;
  return { island: [cx - d / 2, cx + d / 2, cy - d / 2, cy + d / 2, d / 2], bump, plateau: bump - 1.2,
    lenses: [[cx - r, cy - r, 12.5], [cx + r, cy - r, 12.5], [cx - r, cy + r, 12.5]], flash: [[cx + d / 2 + 5, cy - 4, 4.5]] };
};

export const oneplusPhones: PhoneProfile[] = [
  phone({ id: 'oneplus-13', brand: O, model: 'OnePlus 13', year: 2025, W: 76.5, H: 162.9, T: 8.5, R: 11, e: 1.6, cam: opCircle(44, 26.5, 29, 3.0), buttons: oneplusButtons(162.9),
    note: 'Depth 8.5 mm is the Midnight Ocean (vegan leather) version; glass finishes are slightly thicker.' }),
  phone({ id: 'oneplus-13r', brand: O, model: 'OnePlus 13R', year: 2025, W: 75.8, H: 161.7, T: 8.0, R: 10, e: 1.6,
    cam: { island: [5, 41, 5, 45, 10], bump: 2.0, plateau: 1.2, lenses: [[15, 15, 12.5], [31, 15, 12.5], [15, 33, 11]], flash: [[31, 33, 4.5]] }, buttons: oneplusButtons(161.7) }),
  phone({ id: 'oneplus-13s', brand: O, model: 'OnePlus 13s', year: 2025, W: 71.7, H: 150.8, T: 8.15, R: 10, e: 1.6,
    cam: { island: [5, 45, 5, 27, 11], bump: 2.0, plateau: 1.2, lenses: [[16, 16, 12.5], [30, 16, 12]], flash: [[40.5, 16, 4]] }, buttons: oneplusButtons(150.8, 'action'),
    note: 'Plus Key on the left instead of the Alert Slider.' }),
  phone({ id: 'oneplus-12', brand: O, model: 'OnePlus 12', year: 2024, W: 75.8, H: 164.3, T: 9.15, R: 10, e: 3.0, cam: opCircle(40, 24, 31, 2.8), buttons: oneplusButtons(164.3) }),
  phone({ id: 'oneplus-12r', brand: O, model: 'OnePlus 12R', year: 2024, W: 75.3, H: 163.3, T: 8.8, R: 10, e: 3.0, cam: opCircle(40, 24, 30, 2.6), buttons: oneplusButtons(163.3) }),
  phone({ id: 'oneplus-11', brand: O, model: 'OnePlus 11', year: 2023, W: 74.1, H: 163.1, T: 8.53, R: 10, e: 3.0, cam: opCircle(42, 25, 31, 2.4), buttons: oneplusButtons(163.1) }),
  phone({ id: 'oneplus-nord-4', brand: O, model: 'OnePlus Nord 4', year: 2024, W: 75.0, H: 162.6, T: 8.0, R: 10, e: 1.6,
    // two lens rings side by side in a horizontal glass strip, flash at the right end
    cam: { island: [6, 43, 7, 22, 7.5], bump: 1.4, plateau: 0.8, lenses: [[14, 14.5, 11.5], [27, 14.5, 10]], flash: [[37.5, 14.5, 4]] }, buttons: oneplusButtons(162.6) }),
];

const M = 'Motorola';
/** Edge 50 family: rectangular island with three lenses in a vertical column, flash on the island beside them. */
const motoIsland = (bump: number): CamSpec => ({
  island: [5, 33, 5, 51, 8], bump, plateau: bump - 0.6, lenses: [[14, 14, 12], [14, 28, 12], [14, 42, 11]], flash: [[26.5, 14, 4.2]], sensors: [[26.5, 22, 3.5]],
});
export const motorolaPhones: PhoneProfile[] = [
  phone({ id: 'motorola-edge-50-ultra', brand: M, model: 'Edge 50 Ultra', year: 2024, W: 72.4, H: 161.1, T: 8.6, R: 10, e: 3.0, cam: motoIsland(1.8), buttons: motorolaButtons(161.1) }),
  phone({ id: 'motorola-edge-50', brand: M, model: 'Edge 50', year: 2024, W: 72.4, H: 160.8, T: 7.8, R: 10, e: 3.0, cam: motoIsland(1.6), buttons: motorolaButtons(160.8) }),
];

const Y = 'Sony';
export const sonyPhones: PhoneProfile[] = [
  phone({ id: 'sony-xperia-1-vi', brand: Y, model: 'Xperia 1 VI', year: 2024, W: 74, H: 162, T: 8.2, R: 6, e: 1.2,
    // narrow vertical strip with three lenses; flash and sensor below the strip
    cam: { island: [4.5, 18.5, 4.5, 49, 6], bump: 1.4, plateau: 0.8, lenses: [[11.5, 12.5, 10.5], [11.5, 26.75, 10.5], [11.5, 41, 10.5]], flash: [[11.5, 54.5, 4]], sensors: [[11.5, 61, 3.5]] },
    buttons: sonyButtons(162) }),
];
