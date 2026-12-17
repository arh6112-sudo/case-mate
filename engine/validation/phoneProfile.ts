/**
 * Plausibility checks for user-entered phone profiles (custom phone editor, admin import).
 * Schema validation (types, positive numbers) is done by zod; this catches geometrically impossible
 * or implausible combinations. Passing these checks does NOT verify the dimensions.
 */
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import { lensLayout } from '@/engine/geometry/camera';
import { cameraComponents, componentLabel, hwPoly } from '@/engine/camera/layout';
import { bounds, containsConvex, separation } from '@/engine/camera/geom2d';
import { magnetRecessRadii } from './magnetGuide';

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
  const b0 = p.body;
  if (b0.corners) {
    const names = { tl: 'upper left', tr: 'upper right', bl: 'lower left', br: 'lower right' } as const;
    for (const k of Object.keys(names) as (keyof typeof names)[]) if (b0.corners[k] >= Math.min(W, H) / 2) errors.push(`The ${names[k]} corner radius (${b0.corners[k]} mm) must be smaller than half the width (${(W / 2).toFixed(1)} mm).`);
    if (b0.corners.tl + b0.corners.tr > W - 0.1 || b0.corners.bl + b0.corners.br > W - 0.1) errors.push('Two corner radii on the same end add up to more than the width.');
    if (b0.corners.tl + b0.corners.bl > H - 0.1 || b0.corners.tr + b0.corners.br > H - 0.1) errors.push('Two corner radii on the same side add up to more than the height.');
  }
  const fe = b0.frontEdge ?? e, be = b0.backEdge ?? e;
  if (fe + be > T - 0.2) errors.push(`Front edge (${fe} mm) and back edge (${be} mm) together must leave at least 0.2 mm of straight side on a ${T} mm thick phone.`);
  if ((b0.sideCurve ?? 0) > (T - fe - be) / 2 + 1) warnings.push('The side curvature is large compared with the straight part of the side; check the measurement.');
  if ((b0.screenCurve ?? 0) > 0) warnings.push('Curved screen: the retaining lip holds on the curved glass. Print a lip test piece before a whole case.');

  const c = p.camera;
  // islands may run to the edge (contour-cut housings, full-width camera bars) but not past it
  const shaped = usesShapes(p);
  if (!shaped && (Math.abs(c.u) + c.width / 2 > W / 2 + 0.01 || Math.abs(c.v) + c.height / 2 > H / 2 + 0.01)) errors.push('The camera island extends beyond the phone body. Check its position (centre, measured from the middle of the back) and size.');
  if (c.cornerRadius > Math.min(c.width, c.height) / 2) errors.push('Camera corner radius is larger than half the island size.');
  if (c.bump > 6) warnings.push(`A ${c.bump} mm camera bump is very large; measure from the flat back to the highest lens ring.`);
  if (!shaped) for (const [i, l] of lensLayout(c).entries()) {
    if (Math.abs(l.u - c.u) + l.d / 2 > c.width / 2 + 0.01 || Math.abs(l.v - c.v) + l.d / 2 > c.height / 2 + 0.01) errors.push(`Lens ${i + 1} lies outside the ${c.layout === 'rings' ? 'phone back' : 'camera island'}.`);
  }
  for (const f of p.backFeatures ?? []) {
    if (Math.abs(f.u) > W / 2 || Math.abs(f.v) > H / 2) errors.push(`The ${f.kind} opening lies outside the phone back.`);
  }
  errors.push(...hardwareErrors(p));

  const sideLen = (s: string) => (s === 'left' || s === 'right' ? H : W);
  /** every opening in the frame as an interval along its side (measured from the top / from the left edge) */
  const spans: { id: string; side: string; lo: number; hi: number; port: boolean }[] = [];
  for (const b of p.buttons) {
    const L = sideLen(b.side);
    if (b.fromTop - b.length / 2 < R * 0.3 || b.fromTop + b.length / 2 > L - R * 0.3) errors.push(`Button "${b.id}" runs into the corner (distance ${b.fromTop} mm, length ${b.length} mm, ${b.side} side).`);
    if (b.height > T - 0.5) errors.push(`Button "${b.id}" is taller (${b.height} mm) than the phone side.`);
    const zc = b.fromBack ?? T / 2;
    if (zc - b.height / 2 < 0.2 || zc + b.height / 2 > T - 0.2) errors.push(`Button "${b.id}" reaches past the front or back of the phone (centre ${zc} mm from the back, height ${b.height} mm).`);
    spans.push({ id: b.id, side: b.side, lo: b.fromTop - b.length / 2, hi: b.fromTop + b.length / 2, port: false });
  }
  for (const f of p.bottom) {
    const side = f.side ?? 'bottom';
    const along = side === 'left' || side === 'right';
    const half = (along ? H : W) / 2;
    const size = f.shape === 'circle' ? Math.max(f.width, f.height) : f.width;
    const h = f.shape === 'circle' ? size : f.height;
    // the S Pen silo of the Ultra models sits in the corner arc on the real phone (1:1 Samsung sheets): it may reach
    // further, but must still leave the outermost part of the corner standing
    const reach = f.kind === 'sim-tray' ? R * 0.4 : R * 0.5;
    if (Math.abs(f.x) + size / 2 > half - reach) errors.push(`${side === 'bottom' ? 'Bottom' : `${side[0].toUpperCase()}${side.slice(1)}`} opening "${f.id}" runs into the corner.`);
    if (h > T - 0.4) errors.push(`Opening "${f.id}" is taller than the phone side.`);
    const zc = f.fromBack ?? T / 2;
    if (zc - h / 2 < 0.1 || zc + h / 2 > T - 0.1) errors.push(`Opening "${f.id}" reaches past the front or back of the phone.`);
    // ports on the left / right are positioned from the middle (up positive): convert to "from the top"
    const c0 = along ? H / 2 - f.x : W / 2 + f.x;
    spans.push({ id: f.id, side, lo: c0 - size / 2, hi: c0 + size / 2, port: true });
  }
  for (const s of ['left', 'right', 'top', 'bottom']) {
    const list = spans.filter((x) => x.side === s).sort((a, b) => a.lo - b.lo);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i], gap = b.lo - a.hi;
      // port entries are CASE opening sizes (hardware + allowance), so touching ports simply merge into one cutout
      if (a.port && b.port) { if (gap < 0.5) warnings.push(`Openings "${a.id}" and "${b.id}" ${gap < 0 ? 'overlap' : `are only ${gap.toFixed(2)} mm apart`} on the ${s} side; the case cuts them as one opening.`); }
      else if (gap < 0.01) errors.push(`"${a.id}" and "${b.id}" overlap on the ${s} side.`);
    }
  }
  if (!p.buttons.length) warnings.push('No buttons defined. Rigid cases need button positions for the removal relief.');
  if (!p.bottom.some((f) => f.kind === 'usb-c')) warnings.push('No charging port defined; the bottom will stay closed.');
  const mr = magnetRecessRadii(p).rOut;
  if (p.magnetCenter && (Math.abs(p.magnetCenter[0]) + mr > W / 2 || Math.abs(p.magnetCenter[1]) + mr > H / 2)) warnings.push(`The magnet ring (${(2 * mr).toFixed(1)} mm) does not fit on the back at that position.`);
  if (p.verification !== 'demonstration' && p.custom) errors.push('Custom profiles cannot mark themselves as verified.');
  return { profile: p, errors, warnings };
}

/** Smallest physical gap between two separate pieces of camera hardware a profile may contain (mm). */
export const MIN_HARDWARE_GAP = 0.5;

export interface HardwarePart {
  id: string;
  kind: 'lens' | 'flash' | 'sensor' | 'microphone';
  /** back-frame centre and diameter */
  u: number; v: number; d: number;
  /** stands proud of the flat back (mm) */
  protrusion: number;
  /** listed in camera.lenses (on the island / in the ring cluster) rather than in backFeatures */
  primary: boolean;
}

/**
 * Camera hardware with stable component ids (docs/CONTRACT.md): lens-1..n in camera.lenses order, outside lenses
 * continue the lens numbering, then flash-1.., sensor-1.., mic-1... Explicit profile ids win.
 */
export function hardwareParts(p: PhoneProfile): HardwarePart[] {
  const c = p.camera;
  const out: HardwarePart[] = [];
  let n = 0;
  for (const l of c.lenses?.length ? c.lenses : lensLayout(c)) {
    n++;
    const x = l as { id?: string; protrusion?: number };
    out.push({ id: x.id ?? `lens-${n}`, kind: 'lens', u: l.u, v: l.v, d: l.d, protrusion: x.protrusion ?? c.bump, primary: true });
  }
  const count: Record<string, number> = { lens: n, flash: 0, sensor: 0, microphone: 0 };
  for (const f of p.backFeatures ?? []) {
    count[f.kind]++;
    const prefix = f.kind === 'microphone' ? 'mic' : f.kind;
    out.push({ id: f.id ?? `${prefix}-${count[f.kind]}`, kind: f.kind, u: f.u, v: f.v, d: f.d, protrusion: f.protrusion ?? (f.kind === 'lens' ? c.bump : 0), primary: false });
  }
  return out;
}

/** signed distance to a rounded rectangle centred at (cx, cy) */
function sdRRect(x: number, y: number, cx: number, cy: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  const qx = Math.abs(x - cx) - (w / 2 - rr), qy = Math.abs(y - cy) - (h / 2 - rr);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
}

/**
 * Physical plausibility of the camera hardware: separate parts must not overlap or touch, every part lies on the
 * flat back, ids are unique, and a part is either on the camera island or clearly beside it (never straddling its
 * edge). These are DATA errors: no case setting can fix them, so the profile has to be corrected.
 */
export function hardwareErrors(p: PhoneProfile): string[] {
  if (usesShapes(p)) return shapeErrors(p);
  const errors: string[] = [];
  const parts = hardwareParts(p);
  const { width: W, height: H, cornerRadius: R, edgeRadius: e } = p.body;
  const c = p.camera;
  const ids = new Set<string>();
  for (const a of parts) {
    if (ids.has(a.id)) errors.push(`Camera component id "${a.id}" is used twice.`);
    ids.add(a.id);
  }
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j];
      const gap = Math.hypot(a.u - b.u, a.v - b.v) - a.d / 2 - b.d / 2;
      if (gap < MIN_HARDWARE_GAP - 1e-6) errors.push(`${a.id} and ${b.id} ${gap < 0 ? `overlap by ${(-gap).toFixed(2)} mm` : `are only ${gap.toFixed(2)} mm apart`} (physically separate parts need ≥ ${MIN_HARDWARE_GAP} mm).`);
    }
  }
  // the island may run to the edge (contour-cut housings, full-width bars); individual parts must sit on the back
  const edge = Math.max(0.5, e * 0.5);
  for (const a of parts) {
    if (sdRRect(a.u, a.v, 0, 0, W, H, R) + a.d / 2 > -edge) errors.push(`${a.id} runs off the flat back (keep ≥ ${edge.toFixed(1)} mm from the body edge).`);
  }
  if (c.layout !== 'rings') {
    for (const a of parts) {
      if (a.primary) continue;
      const s = sdRRect(a.u, a.v, c.u, c.v, c.width, c.height, c.cornerRadius);
      const inside = s + a.d / 2 <= 0.01;
      const outside = s - a.d / 2 >= MIN_HARDWARE_GAP - 1e-6;
      if (a.kind === 'lens' && !outside) errors.push(`${a.id} is listed as an outside lens but overlaps the camera island.`);
      else if (!inside && !outside) errors.push(`${a.id} straddles the edge of the camera island; place it on the island or ≥ ${MIN_HARDWARE_GAP} mm beside it.`);
    }
  }
  return errors;
}

/** Further islands, or an outline other than circles and upright rounded rectangles: judged by the real outlines. */
export const usesShapes = (p: PhoneProfile) => !!p.extraIslands?.length || !!p.camera.shape || !!p.camera.rotation
  || [...(p.camera.lenses ?? []), ...(p.backFeatures ?? [])].some((x) => x.shape && x.shape !== 'circle');

/**
 * The same rules as hardwareErrors() for any outline, rotation and number of islands: nothing overlaps or touches, everything is
 * on the back, lenses are on their island, and loose parts are on an island or clearly beside it.
 */
function shapeErrors(p: PhoneProfile): string[] {
  const errors: string[] = [];
  const { width: W, height: H, edgeRadius: e } = p.body;
  const parts = cameraComponents(p).map((c) => ({ c, poly: hwPoly(c), name: c.kind === 'module' ? `Camera island ${c.id === 'module' ? 1 : c.id.slice(7)}` : componentLabel(c) }));
  const islands = parts.filter((x) => x.c.kind === 'module'), small = parts.filter((x) => x.c.kind !== 'module');
  for (const [i, x] of [p.camera, ...(p.extraIslands ?? [])].entries()) if (!x.shape && x.cornerRadius > Math.min(x.width, x.height) / 2 + 1e-6) errors.push(`The corner radius of camera island ${i + 1} is larger than half its size.`);
  const ids = new Set<string>();
  for (const x of small) { if (ids.has(x.c.id)) errors.push(`Camera component id "${x.c.id}" is used twice.`); ids.add(x.c.id); }
  const apart = (a: (typeof parts)[number], b: (typeof parts)[number]) => {
    const { gap } = separation(a.poly, b.poly);
    if (gap < MIN_HARDWARE_GAP - 1e-6) errors.push(`${a.name} and ${b.name} ${gap < 0 ? 'overlap' : `are only ${gap.toFixed(2)} mm apart`}; keep at least ${MIN_HARDWARE_GAP} mm between them.`);
  };
  islands.forEach((a, i) => islands.slice(i + 1).forEach((b) => apart(a, b)));
  small.forEach((a, i) => small.slice(i + 1).forEach((b) => apart(a, b)));
  const edge = Math.max(0.5, e * 0.5);
  for (const x of islands) { const b = bounds(x.poly); if (b.x0 < -W / 2 - 0.01 || b.x1 > W / 2 + 0.01 || b.y0 < -H / 2 - 0.01 || b.y1 > H / 2 + 0.01) errors.push(`${x.name} extends beyond the phone body.`); }
  for (const x of small) {
    const b = bounds(x.poly);
    if (b.x0 < -W / 2 + edge || b.x1 > W / 2 - edge || b.y0 < -H / 2 + edge || b.y1 > H / 2 - edge) errors.push(`${x.name} runs off the flat back (keep at least ${edge.toFixed(1)} mm from the edge of the phone).`);
    if (x.c.moduleId) { const m = islands.find((q) => q.c.id === x.c.moduleId)!; if (!containsConvex(m.poly, x.poly, 0.02)) errors.push(`${x.name} lies outside ${m.name.toLowerCase()}.`); continue; }
    for (const m of islands) {
      if (containsConvex(m.poly, x.poly, 0.02)) { if (x.c.kind === 'lens') errors.push(`${x.name} is listed as a lens beside the islands but lies on ${m.name.toLowerCase()}.`); continue; }
      if (separation(m.poly, x.poly).gap < MIN_HARDWARE_GAP - 1e-6) errors.push(`${x.name} straddles the edge of ${m.name.toLowerCase()}; place it on the island or at least ${MIN_HARDWARE_GAP} mm beside it.`);
    }
  }
  return errors;
}

/** How to measure each dimension; shown next to the fields in the editor. */
export const MEASURING_GUIDE: Record<string, string> = {
  body: 'Use digital callipers on the bare phone (no case, no protector). Measure width and height at the widest point and thickness at the frame, excluding the camera bump. Repeat 3 times and use the average.',
  corner: 'Corner radius: place the phone on paper, trace a corner, and fit a circle template or compare with radius gauges. Edge radius is the rounding of the side frame seen from the side.',
  camera: 'Camera position is the island centre measured from the centre of the back (right and up positive while looking at the back). Bump height: callipers from the flat back to the highest lens ring.',
  hardware: 'Each lens, flash, sensor and microphone is measured on its own: centre from the middle of the back (right and up positive while looking at the back), outer diameter of its ring or window, and how far it stands proud of the flat back. Separate parts must be at least 0.5 mm apart.',
  buttons: 'Button positions: distance from the TOP edge of the phone to the button centre, and button length along the side. Measure with the phone screen facing you.',
  ports: 'Port positions: horizontal distance from the phone centre to the opening centre, looking at the screen (right positive).',
};
