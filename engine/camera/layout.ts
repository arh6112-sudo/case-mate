/**
 * Camera layout: phone hardware → case openings → conflicts.
 *
 * Pure TypeScript, no WASM: runs in the UI thread for instant validation and valid-range calculation, and in the
 * worker, where engine/geometry/case.ts cuts EXACTLY `opening.outline` (and builds surrounds from
 * `opening.surround.outline`). Analysis, 2D drawing, 3D model and exports therefore share one geometry.
 *
 * Rules (see docs/CAMERA-GEOMETRY.md):
 *  - Hardware (CameraComponent) comes only from the phone profile and is never moved by case settings.
 *  - Every opening is built independently. Two openings are NEVER merged implicitly: if they would touch or
 *    leave less than the manufacturable minimum wall, that is reported as an error conflict. Merging only
 *    happens through an intentional combined opening (design.camera.combined).
 *  - Single opening mode: one module opening of the chosen shape encloses the lens cluster (plus any back
 *    feature whose centre lies inside that shape); other back features get their own openings.
 *  - Separate mode: one opening per lens, flash, sensor and microphone; the module sits in an inner pocket
 *    under a raised plate (built by case.ts from the module surround).
 */
import { CAMERA_SHAPES, DEFAULT_CAMERA_DESIGN, type CameraOpeningOverride, type CameraShape, type Design } from '@/types/design';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import type { CameraComponent, CameraConflict, CameraLayoutResult, CameraOpening, CameraOpeningField, ValueRange, Vec2 } from '@/types/camera';
import { cameraTop, lensLayout } from '@/engine/geometry/camera';
import { computeDimensions, type Dimensions } from '@/engine/geometry/construction';
import { cornerOutline, mapCorners } from '@/engine/geometry/shapes';
import { SEG, area, bounds, circlePoly, clipConvex, containsConvex, convexHull, ellipsePoly, offsetConvex, roundConvex, rrectPoly, separation, signedDistConvex, transform } from './geom2d';

/** Minimum clearance any opening keeps to its own hardware (mm). Matches the override schema minimum. */
export const MIN_CLEARANCE = 0.05;
/** Default clearance of flash / sensor / mic / outside-lens openings (mm). */
const FEATURE_CLEARANCE: Record<string, number> = { flash: 0.5, sensor: 0.5, lens: 0.5, microphone: 0.6 };
/** fixed clearance of the shape that decides which back features belong to the module opening (the default clearance) */
const MEMBER_CLEARANCE = 0.8;
/** Fixed (material- and clearance-independent) web below which an outside lens joins the single module opening. */
const CROWDED_WEB = 1.0;
/**
 * Single opening mode: a back feature whose HARDWARE lies within this distance of the camera module hardware
 * belongs to the camera cluster and shares the single opening. Based on hardware only, so editing clearances
 * never changes which openings exist (no implicit merging on edit).
 */
export const CLUSTER_DISTANCE = 3.0;
/** Extra margin a raised surround should keep from these components (mm). */
const KEEP_OUT: Record<string, number> = { flash: 1.0, sensor: 0.5, lens: 0, microphone: 0, module: 0 };

type Ov = CameraOpeningOverride;

interface LensLike { u: number; v: number; d: number; id?: string; protrusion?: number; rotation?: number; shape?: 'circle' | 'ellipse' | 'rounded-rect' | 'pill'; w?: number; h?: number; cornerRadius?: number }
type Outline = Pick<CameraComponent, 'shape' | 'width' | 'height' | 'cornerRadius' | 'rotation'>;
/** size and outline of a lens, flash or sensor: a circle unless the profile says otherwise */
function partOutline(x: LensLike): Outline {
  if (!x.shape || x.shape === 'circle') return { shape: 'circle', width: x.d, height: x.d, cornerRadius: x.d / 2, rotation: x.rotation ?? 0 };
  const width = x.w ?? x.d, height = x.h ?? x.d, half = Math.min(width, height) / 2;
  return { shape: x.shape === 'ellipse' ? 'ellipse' : 'rounded-rect', width, height, rotation: x.rotation ?? 0, cornerRadius: x.shape === 'rounded-rect' ? Math.min(x.cornerRadius ?? half / 2, half) : half };
}
interface FeatLike extends LensLike { kind: 'flash' | 'sensor' | 'microphone' | 'lens' }

// ---------------------------------------------------------------- components

export function cameraComponents(phone: PhoneProfile): CameraComponent[] {
  const cam = phone.camera;
  const estimated = phone.verification === 'demonstration' || !!phone.custom;
  const out: CameraComponent[] = [];
  const island = cam.layout !== 'rings';
  if (island) {
    out.push({ id: 'module', kind: 'module', shape: cam.shape ?? 'rounded-rect', center: [cam.u, cam.v], width: cam.width, height: cam.height, cornerRadius: cam.cornerRadius, rotation: cam.rotation ?? 0,
      protrusion: cam.plateau ?? cam.bump, keepOut: 0, estimated });
  }
  const lenses = lensLayout(cam) as LensLike[];
  let n = 0;
  for (const l of lenses) {
    n++;
    out.push({ id: l.id ?? `lens-${n}`, kind: 'lens', center: [l.u, l.v], ...partOutline(l),
      protrusion: l.protrusion ?? cam.bump, moduleId: island ? 'module' : undefined, keepOut: 0, estimated: estimated || !cam.lenses?.length });
  }
  // further islands of a custom phone, each with its own lenses
  (phone.extraIslands ?? []).forEach((x, i) => {
    const moduleId = `module-${i + 2}`;
    out.push({ id: moduleId, kind: 'module', shape: x.shape ?? 'rounded-rect', center: [x.u, x.v], width: x.width, height: x.height, cornerRadius: x.cornerRadius, rotation: x.rotation ?? 0, protrusion: x.plateau ?? x.bump, keepOut: 0, estimated });
    for (const l of lensLayout(x) as LensLike[]) { n++; out.push({ id: l.id ?? `lens-${n}`, kind: 'lens', center: [l.u, l.v], ...partOutline(l), protrusion: l.protrusion ?? x.bump, moduleId, keepOut: 0, estimated }); }
  });
  const counters: Record<string, number> = { flash: 0, sensor: 0, microphone: 0 };
  for (const f of (phone.backFeatures ?? []) as FeatLike[]) {
    let id: string;
    if (f.kind === 'lens') id = f.id ?? `lens-${++n}`;
    else id = f.id ?? `${f.kind === 'microphone' ? 'mic' : f.kind}-${++counters[f.kind]}`;
    out.push({ id, kind: f.kind, center: [f.u, f.v], ...partOutline(f),
      protrusion: f.protrusion ?? (f.kind === 'lens' ? cam.bump : 0), keepOut: KEEP_OUT[f.kind] ?? 0, estimated });
  }
  return out;
}

/** outline of a piece of camera hardware, grown by `grow` (back frame) */
export const hwPoly = (c: CameraComponent, grow = 0): Vec2[] =>
  c.shape === 'ellipse' ? (grow ? offsetConvex(ellipsePoly(c.center[0], c.center[1], c.width / 2, c.height / 2, c.rotation), grow) : ellipsePoly(c.center[0], c.center[1], c.width / 2, c.height / 2, c.rotation))
    : c.shape === 'circle' ? circlePoly(c.center[0], c.center[1], c.width / 2 + grow) : rrectPoly(c.center[0], c.center[1], c.width + 2 * grow, c.height + 2 * grow, c.cornerRadius + grow, c.rotation);

export function componentLabel(c: Pick<CameraComponent, 'id' | 'kind'>): string {
  const m = /-(\d+)$/.exec(c.id);
  if (c.kind === 'module') return m ? `Camera module ${m[1]}` : 'Camera module';
  const name = { lens: 'Lens', flash: 'Flash', sensor: 'Sensor', microphone: 'Microphone' }[c.kind];
  return m ? `${name} ${m[1]}` : name;
}

// ---------------------------------------------------------------- context

interface Ctx {
  design: Design;
  phone: PhoneProfile;
  individual: boolean;
  separate: boolean;
  camProt: number;
  minWall: number;
  minWallBasis: string;
  /** flat part of the back openings may occupy (before the cavity floor fillet) */
  holeClip: Vec2[];
  /** boundary raised surrounds are clipped to */
  lipClip: Vec2[];
  /** boundary of the camera contour around the module / plate: the outer case outline, widened locally by up to CONTOUR_GROW */
  contourClip: Vec2[];
  /** the phone's own outline: no camera opening may extend past it (it would cut the side wall) */
  bodyClip: Vec2[];
  B: number;
}

export function minWallFor(material: MaterialProfile, printer: PrinterProfile | null): { minWall: number; basis: string } {
  const nozzle = printer?.nozzle ?? 0.4;
  const line = nozzle * 1.125;
  const byLines = 2 * line;
  const byMaterial = 0.5 * material.minWall;
  const minWall = Math.ceil(Math.max(byLines, byMaterial) * 20 - 1e-9) / 20;
  const basis = `${minWall.toFixed(2)} mm = max(two extrusion lines at ${nozzle} mm nozzle (${byLines.toFixed(2)} mm), half the ${material.name} minimum wall (${byMaterial.toFixed(2)} mm)). A manufacturing rule of thumb so the web prints as a continuous wall, not a proof of strength.`;
  return { minWall, basis };
}

function makeCtx(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null): Ctx {
  const rigid = design.construction.mode === 'rigid' || (design.construction.mode === 'auto' && material.flexibility !== 'flexible');
  const d = computeDimensions(design, phone, material, rigid);
  const mw = minWallFor(material, printer);
  return ctxFromDims(design, phone, d, mw.minWall, mw.basis);
}

function ctxFromDims(design: Design, phone: PhoneProfile, d: Dimensions, minWall: number, minWallBasis: string): Ctx {
  const p = design.params;
  // mirrors engine/geometry/case.ts (holeClip / lipClip) — symmetric about the origin, so identical in the back frame
  const fil = Math.min(d.e + d.c, 3) + 0.4;
  const holeClip = rrectPoly(0, 0, d.Wc - 2 * fil, d.Hc - 2 * fil, Math.max(1, d.R + d.c - fil) + 0.613, 0);
  const eb = p.edgeShape === 'flat' ? 0.3 : Math.min(d.B + 1.2, 2.4);
  const fw = d.Wo - 2 * eb - 0.4, fh = d.Ho - 2 * eb - 0.4, fr = Math.max(1, d.Ro - eb);
  const lipClip = rrectPoly(0, 0, fw - 2 * 0.5371, fh - 2 * 0.5371, Math.max(0.05, fr - 0.5371), 0);
  return {
    design, phone, individual: design.camera?.adjust === 'individual', separate: p.cameraOpening === 'separate',
    camProt: design.fit?.cameraProtector ?? 0, minWall, minWallBasis, holeClip, lipClip, contourClip: contourClipPoly(d), bodyClip: rrectPoly(0, 0, d.W, d.H, d.R, 0), B: d.B,
  };
}

/**
 * How far a camera contour may stand out past the case's outer outline (mm). A camera island that sits close to the edge of
 * the phone leaves less room than the contour width between its opening and the outside of the case; the contour is then kept
 * complete and the case grows locally by at most this much, on a shoulder that fills the rounded edge under it.
 */
export const CONTOUR_GROW = 1.2;
/** real outer case outline grown by `grow`, back frame (u = -x): custom phones can have a radius per corner and a wall per side */
export const caseOutlinePoly = (d: Dimensions, grow = 0): Vec2[] =>
  cornerOutline(-d.xL - grow, d.xR + grow, -d.yB - grow, d.yT + grow, mapCorners(d.outerCorners, (r) => r + grow), SEG).map(([x, y]): Vec2 => [-x, y]).reverse();
const contourClipPoly = (d: Dimensions) => caseOutlinePoly(d, CONTOUR_GROW);

/** the opening of a second, third ... camera island: one opening with its own raised contour in both opening modes */
export const isFurtherIsland = (openingId: string) => /^cam:module-\d+$/.test(openingId);
const ovFor = (ctx: Ctx, key: string): Ov => (ctx.individual ? ctx.design.camera?.openings?.[key] ?? {} : {});
const overriddenFields = (o: Ov) => Object.keys(o).filter((k) => (o as Record<string, unknown>)[k] !== undefined);

// ---------------------------------------------------------------- module shapes

/** Smallest apex-down isosceles triangle with its top edge on the hardware's top that encloses `pts`. */
function triangleAround(pts: Vec2[]): Vec2[] {
  const b = bounds(pts);
  const top = b.y1, cx = b.cx;
  let best: Vec2[] = [], bestA = Infinity;
  for (let i = 0; i <= 80; i++) {
    const hgt = b.h * (1.02 + i * 0.06);
    let half = 0;
    for (const [x, y] of pts) half = Math.max(half, (Math.abs(x - cx) * hgt) / Math.max(1e-6, y - (top - hgt)));
    if (half * hgt < bestA) { bestA = half * hgt; best = [[cx - half, top], [cx, top - hgt], [cx + half, top]].reverse() as Vec2[]; }
  }
  // make CCW
  return area(best) < 0 ? best.reverse() : best;
}

function hexagonAround(pts: Vec2[]): Vec2[] {
  const b = bounds(pts);
  let apothem = 0;
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 6) + (k * Math.PI) / 3;
    const nx = Math.cos(a), ny = Math.sin(a);
    for (const [x, y] of pts) apothem = Math.max(apothem, (x - b.cx) * nx + (y - b.cy) * ny);
  }
  const R = apothem / Math.cos(Math.PI / 6);
  return Array.from({ length: 6 }, (_, k) => [b.cx + R * Math.cos((k * Math.PI) / 3), b.cy + R * Math.sin((k * Math.PI) / 3)] as Vec2);
}

function stadiumAround(pts: Vec2[]): Vec2[] {
  const b = bounds(pts);
  const horizontal = b.w >= b.h;
  const s = (horizontal ? b.h : b.w) / 2;
  let a = 0;
  for (const [x, y] of pts) {
    const along = horizontal ? Math.abs(x - b.cx) : Math.abs(y - b.cy);
    const across = horizontal ? Math.abs(y - b.cy) : Math.abs(x - b.cx);
    a = Math.max(a, along - Math.sqrt(Math.max(0, s * s - across * across)));
  }
  const len = 2 * a + 2 * s;
  return horizontal ? rrectPoly(b.cx, b.cy, len, 2 * s, s, 0) : rrectPoly(b.cx, b.cy, 2 * s, len, s, 0);
}

/** Global shape enclosing the fitted outline `fit` (hardware + clearance). Always contains `fit`. */
function shapeAround(fit: Vec2[], shape: CameraShape, cornerRadius: number, fitCorner: number): Vec2[] {
  const build = (pts: Vec2[]): Vec2[] => {
    const b = bounds(pts);
    switch (shape) {
      case 'match': return pts;
      case 'rectangle':
      case 'square': {
        const w0 = shape === 'square' ? Math.max(b.w, b.h) : b.w, h0 = shape === 'square' ? Math.max(b.w, b.h) : b.h;
        const cr = Math.min(cornerRadius, Math.min(w0, h0) / 2 - 0.05);
        // a sharper-cornered outline needs the box enlarged slightly so the rounded corners still clear it
        const e = cr > fitCorner ? (cr - fitCorner) * (1 - Math.SQRT1_2) + 0.05 : 0;
        return rrectPoly(b.cx, b.cy, w0 + 2 * e, h0 + 2 * e, cr, 0);
      }
      case 'circle': {
        let R = 0;
        for (const [x, y] of pts) R = Math.max(R, Math.hypot(x - b.cx, y - b.cy));
        return circlePoly(b.cx, b.cy, R);
      }
      case 'pill': return stadiumAround(pts);
      case 'triangle': return roundConvex(triangleAround(pts), cornerRadius);
      case 'hexagon': return roundConvex(hexagonAround(pts), cornerRadius);
    }
  };
  // corner rounding can shave a rounded triangle / hexagon into the hardware: grow until it encloses `fit`
  let grow = 0, out = build(fit);
  for (let i = 0; i < 6 && !containsConvex(out, fit, 1e-4); i++) {
    let worst = 0;
    for (const q of fit) worst = Math.max(worst, signedDistConvex(q, out));
    grow += worst + 0.02;
    out = build(offsetConvex(fit, grow));
  }
  return out;
}

// ---------------------------------------------------------------- openings

interface Draft extends CameraOpening { label: string; raw: Vec2[]; trimmed: boolean; members: CameraComponent[]; lipHeight: number; ringWidth: number; protectionKey: string }

function circleOpening(ctx: Ctx, c: CameraComponent, defaultClear: number): Draft {
  const o = ovFor(ctx, c.id);
  const clear = o.clearance ?? defaultClear;
  const off = o.offset ?? [0, 0];
  const cx = c.center[0] + off[0], cy = c.center[1] + off[1];
  if (c.shape !== 'circle' && !o.shape && o.width === undefined && o.height === undefined && o.diameter === undefined) {
    // follows the outline of the hardware, at the same distance all round
    const turned = { ...c, center: [cx, cy] as Vec2, rotation: o.rotation ?? c.rotation }, outline = hwPoly(turned, clear);
    const width = c.width + 2 * clear, height = c.height + 2 * clear, cornerRadius = c.cornerRadius + clear;
    return {
      id: `cam:${c.id}`, componentIds: [c.id], kind: c.kind === 'module' ? 'module' : c.kind, shape: c.shape === 'ellipse' ? 'polygon' : cornerRadius >= Math.min(width, height) / 2 - 1e-6 ? 'pill' : 'rounded-rect',
      center: [cx, cy], width, height, diameter: undefined, cornerRadius, rotation: turned.rotation, clearance: clear, outline, overridden: overriddenFields(o),
      label: componentLabel(c), raw: outline, trimmed: false, members: [c], lipHeight: 0, ringWidth: 0, protectionKey: c.id,
    };
  }
  const shape = o.shape ?? (c.shape === 'circle' ? 'circle' : 'rounded-rect');
  const D = o.diameter ?? Math.max(c.width, c.height) + 2 * clear;
  let outline: Vec2[], width = D, height = D, cornerRadius = D / 2, diameter: number | undefined = D;
  if (shape === 'circle') outline = circlePoly(cx, cy, D / 2);
  else {
    width = o.width ?? (c.shape === 'circle' ? D : c.width + 2 * clear); height = o.height ?? (c.shape === 'circle' ? D : c.height + 2 * clear);
    cornerRadius = shape === 'pill' ? Math.min(width, height) / 2 : Math.min(o.cornerRadius ?? Math.min(width, height) / 4, Math.min(width, height) / 2);
    outline = rrectPoly(cx, cy, width, height, cornerRadius, o.rotation ?? (c.shape === 'circle' ? 0 : c.rotation));
    diameter = undefined;
  }
  return {
    id: `cam:${c.id}`, componentIds: [c.id], kind: c.kind === 'module' ? 'module' : c.kind, shape: shape === 'circle' ? 'circle' : shape === 'pill' ? 'pill' : 'rounded-rect',
    center: [cx, cy], width, height, diameter, cornerRadius, rotation: o.rotation ?? 0, clearance: clear, outline, overridden: overriddenFields(o),
    label: componentLabel(c), raw: outline, trimmed: false, members: [c], lipHeight: 0, ringWidth: 0, protectionKey: c.id,
  };
}

/** `key`: 'module' for the main island, 'module-2' ... for further ones, which are always one opening with its own raised contour */
function moduleOpening(ctx: Ctx, comps: CameraComponent[], cam: PhoneProfile['camera'] = ctx.phone.camera, key = 'module'): { draft: Draft; others: CameraComponent[] } {
  const { design } = ctx;
  const p = design.params;
  const main = key === 'module';
  const separate = ctx.separate && main;
  const cameraShape = main ? p.cameraShape ?? 'match' : 'match';
  const o = ovFor(ctx, key);
  const g = o.clearance ?? p.cameraClearance;
  const off = o.offset ?? [0, 0];
  const lenses = comps.filter((c) => c.kind === 'lens' && (cam.layout === 'rings' ? lensLayout(cam).some((l) => Math.abs(l.u - c.center[0]) < 1e-6 && Math.abs(l.v - c.center[1]) < 1e-6) : c.moduleId === key));
  const module = comps.find((c) => c.kind === 'module' && c.id === key);
  // fitted outline: island rounded rectangle, or the hull of the lens rings (ring phones: NOT the bounding box,
  // which would swallow flash / sensors between the rings)
  const fitHw = module ? hwPoly(module, g) : convexHull(lenses.flatMap((l) => hwPoly(l, g)));
  const fitCorner = module ? Math.min(module.cornerRadius + g, Math.min(module.width, module.height) / 2 + g) : Math.min(...lenses.map((l) => l.width / 2)) + g;
  let raw: Vec2[];
  let shape: CameraOpening['shape'];
  if (o.width !== undefined || o.height !== undefined || o.shape) {
    const b = bounds(fitHw);
    const w = o.width ?? b.w, h = o.height ?? b.h;
    const cr = o.shape === 'pill' ? Math.min(w, h) / 2 : Math.min(o.cornerRadius ?? fitCorner, Math.min(w, h) / 2);
    raw = o.shape === 'circle' ? circlePoly(b.cx, b.cy, Math.max(w, h) / 2) : rrectPoly(b.cx, b.cy, w, h, cr, o.rotation ?? 0);
    shape = o.shape === 'circle' ? 'circle' : o.shape === 'pill' ? 'pill' : 'rounded-rect';
  } else {
    raw = shapeAround(fitHw, cameraShape, o.cornerRadius ?? p.cameraCornerRadius, fitCorner);
    shape = module?.shape === 'ellipse' && cameraShape === 'match' ? 'polygon' : cameraShape === 'circle' ? 'circle' : cameraShape === 'pill' ? 'pill' : (cameraShape === 'match' && module) || cameraShape === 'rectangle' || cameraShape === 'square' ? 'rounded-rect' : 'polygon';
  }
  raw = transform(raw, off[0], off[1], 0);
  const fit = transform(fitHw, off[0], off[1], 0);
  // Membership reference: the same shape around the hardware at a FIXED clearance, so which back features join the
  // module does not change when the user changes the clearance (a feature never flips between joining and
  // conflicting as a slider moves). Explicitly sized modules use their own outline.
  const sized = o.width !== undefined || o.height !== undefined || !!o.shape;
  const refRaw = sized ? raw : transform(shapeAround(module ? hwPoly(module, MEMBER_CLEARANCE) : convexHull(lenses.flatMap((l) => hwPoly(l, MEMBER_CLEARANCE))), cameraShape, o.cornerRadius ?? p.cameraCornerRadius,
    module ? Math.min(module.cornerRadius + MEMBER_CLEARANCE, Math.min(module.width, module.height) / 2 + MEMBER_CLEARANCE) : Math.min(...lenses.map((l) => l.width / 2)) + MEMBER_CLEARANCE), off[0], off[1], 0);
  let memberRef = refRaw;
  const members = [...(module ? [module] : []), ...lenses];
  const others: CameraComponent[] = [];
  // In single mode a back feature whose centre lies inside the module opening belongs to the module: the
  // opening is extended to clear it fully (it was already open at its centre). Others get their own opening.
  // cluster membership is transitive: a feature next to a feature that joined also joins
  let clusterHw = convexHull(members.flatMap((m) => hwPoly(m)));
  for (let changed = true; changed && !separate;) {
    changed = false;
    for (const c of comps) {
      if (members.includes(c)) continue;
      const near = c.kind !== 'lens' && separation(hwPoly(c), clusterHw).gap < CLUSTER_DISTANCE;
      // an outside lens whose own opening would overlap the module, or leave less than a printable web next to it,
      // joins it: in single mode two openings that cannot both be printed are one opening (S26 Ultra lens 4 next to
      // the island + sensor ring, 1:1 Samsung sheet)
      const crowded = c.kind === 'lens' && separation(hwPoly(c, MEMBER_CLEARANCE), memberRef).gap < CROWDED_WEB;
      if (near || crowded || signedDistConvex(c.center, memberRef) < 0) {
        members.push(c);
        raw = convexHull([...raw, ...hwPoly(c, FEATURE_CLEARANCE[c.kind] ?? 0.5)]);
        memberRef = convexHull([...memberRef, ...hwPoly(c, FEATURE_CLEARANCE[c.kind] ?? 0.5)]);
        clusterHw = convexHull([...clusterHw, ...hwPoly(c)]);
        changed = true;
      }
    }
  }
  for (const c of comps) if (!members.includes(c)) others.push(c);
  let outline = raw, trimmed = false;
  if (!separate) {
    // trim at the flat back (never into the floor fillet) but always keep the hardware itself clear
    // D1: the clearance zone may not grow toward the side wall beyond the phone outline plus the default clearance
    // around the hardware (at large clearances it used to cut through the side wall). At the default clearance the
    // region contains the whole fitted outline, so default designs are unchanged; edge-hugging modules (Pixel bars,
    // S21 / S22 contour) keep the default clearance at the edge.
    const clipped = clipConvex(raw, ctx.holeClip);
    const edgeRegion = convexHull([...ctx.bodyClip, ...members.flatMap((m) => hwPoly(m, Math.min(g, MEMBER_CLEARANCE)))]);
    outline = convexHull([...clipped, ...clipConvex(fit, edgeRegion), ...members.flatMap((m) => hwPoly(m, MIN_CLEARANCE))]);
    trimmed = area(raw) - area(outline) > 0.5;
  }
  const b = bounds(outline);
  const protection = o.protection ?? p.cameraProtection;
  const sw = o.surroundWidth ?? p.cameraRingWidth;
  const lipHeight = separate
    ? Math.max(0, cameraTop(cam) + ctx.camProt + 0.2 + 0.8 - ctx.B) + protection
    : Math.max(0, cameraTop(cam) + ctx.camProt - ctx.B + protection);
  const draft: Draft = {
    id: `cam:${key}`, componentIds: members.map((m) => m.id), kind: 'module', shape, center: [b.cx, b.cy], width: b.w, height: b.h,
    diameter: shape === 'circle' ? b.w : undefined, cornerRadius: fitCorner, rotation: o.rotation ?? 0, clearance: g, outline, overridden: overriddenFields(o),
    label: main ? 'Camera module' : `Camera module ${key.slice(7)}`, raw, trimmed, members, lipHeight, ringWidth: sw, protectionKey: key,
  };
  return { draft, others };
}

function buildOpenings(ctx: Ctx, comps: CameraComponent[]): { openings: Draft[]; plate: Draft | null } {
  const p = ctx.design.params;
  const islands = ctx.phone.extraIslands ?? [];
  // hardware of further islands never joins the main opening; loose parts beside an island go to the island they are next to
  const ofExtra = (c: CameraComponent) => (c.kind === 'module' && c.id !== 'module') || (!!c.moduleId && c.moduleId !== 'module');
  const first = moduleOpening(ctx, islands.length ? comps.filter((c) => !ofExtra(c)) : comps);
  const mod = first.draft;
  let others = first.others;
  const extra: Draft[] = [];
  islands.forEach((x, i) => {
    const key = `module-${i + 2}`;
    const r = moduleOpening(ctx, [...comps.filter((c) => c.id === key || c.moduleId === key), ...others], x, key);
    extra.push(r.draft); others = r.others;
  });
  let openings: Draft[];
  let plate: Draft | null = null;
  if (!ctx.separate) {
    openings = [mod, ...extra, ...others.map((c) => circleOpening(ctx, c, FEATURE_CLEARANCE[c.kind] ?? 0.5))];
  } else {
    // separate holes hug each lens: global clearance up to 0.6 mm (+0.4 mm with a lens protector); per-opening
    // overrides in individual mode
    const lensClear = Math.min(p.cameraClearance, 0.6) + (ctx.camProt > 0 ? 0.4 : 0);
    plate = mod;
    const islandLenses = mod.members.filter((c) => c.kind === 'lens');
    openings = [...islandLenses.map((c) => circleOpening(ctx, c, lensClear)), ...extra, ...others.map((c) => circleOpening(ctx, c, FEATURE_CLEARANCE[c.kind] ?? 0.5))];
  }
  // intentional combined openings (design choice): members are cut as ONE opening enclosing them all
  const groups = ctx.design.camera?.combined ?? [];
  groups.forEach((g, i) => {
    const ids = new Set(g);
    const hit = openings.filter((o) => o.componentIds.some((c) => ids.has(c)));
    if (hit.length < 2) return;
    const key = `combined-${i + 1}`;
    const ov = ovFor(ctx, key);
    const outline = convexHull(hit.flatMap((o) => o.outline));
    const raw = convexHull(hit.flatMap((o) => o.raw));
    const b = bounds(outline);
    const hasModule = hit.find((o) => o.kind === 'module');
    const merged: Draft = {
      id: `cam:${key}`, componentIds: hit.flatMap((o) => o.componentIds), kind: 'combined', shape: 'polygon', center: [b.cx, b.cy], width: b.w, height: b.h,
      cornerRadius: 0, rotation: 0, clearance: Math.min(...hit.map((o) => o.clearance)), outline, overridden: overriddenFields(ov),
      label: `Combined opening ${i + 1}`, raw, trimmed: hit.some((o) => o.trimmed), members: hit.flatMap((o) => o.members),
      lipHeight: hasModule ? hasModule.lipHeight : 0, ringWidth: hasModule ? ov.surroundWidth ?? hasModule.ringWidth : 0, protectionKey: key,
    };
    if (hasModule && ov.protection !== undefined) merged.lipHeight = Math.max(0, merged.lipHeight - (ovFor(ctx, 'module').protection ?? p.cameraProtection) + ov.protection);
    openings = [...openings.filter((o) => !hit.includes(o)), merged];
  });
  return { openings, plate };
}

// ---------------------------------------------------------------- layout

/**
 * Openings + conflicts for a design. Deterministic and cheap (called on every edit).
 * `opts.focus` (internal, used by range searches) limits pairwise checks to conflicts involving that opening.
 */
export function resolveCameraLayout(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null, opts: { focus?: string } = {}): CameraLayoutResult {
  return layoutFor(makeCtx(effectiveCameraDesign(design, phone), phone, material, printer), opts.focus);
}

/** Layout from already-resolved case dimensions (geometry builder fallback when no layout is passed in). */
export function resolveCameraLayoutForDims(design: Design, phone: PhoneProfile, d: Dimensions, minWall = 0.9): CameraLayoutResult {
  return layoutFor(ctxFromDims(effectiveCameraDesign(design, phone), phone, d, minWall, `${minWall.toFixed(2)} mm (default; no material / printer given)`));
}

function layoutFor(ctx: Ctx, focus?: string): CameraLayoutResult {
  const { design, phone } = ctx;
  const components = cameraComponents(phone);
  const { openings: drafts, plate } = buildOpenings(ctx, components);
  const p = design.params;
  const conflicts: CameraConflict[] = [];
  const add = (c: CameraConflict) => conflicts.push(c);
  const f2 = (x: number) => x.toFixed(2);

  // surrounds
  for (const d of drafts) {
    if ((!ctx.separate || isFurtherIsland(d.id)) && d.lipHeight > 0.05 && d.ringWidth > 0.05) {
      // a closed ring around the opening as it is cut (not the untrimmed shape); next to the edge of the case it stands on a
      // shoulder that fills the rounded edge (engine/geometry/case.ts) instead of being cut off where the back starts to curve
      const outer = clipConvex(offsetConvex(d.outline, d.ringWidth), ctx.contourClip);
      if (outer.length >= 3) d.surround = { width: d.ringWidth, height: d.lipHeight, outline: outer };
    }
    if (ctx.separate && plate && d.kind === 'lens') {
      // per-lens raised ring on top of the plate when the opening asks for more protection than the plate gives
      const o = ovFor(ctx, d.componentIds[0]);
      const extra = o.protection !== undefined ? o.protection - p.cameraProtection : 0;
      if (extra > 0.05) {
        const sw = o.surroundWidth ?? Math.min(1.2, p.cameraRingWidth);
        d.surround = { width: sw, height: extra, outline: clipConvex(offsetConvex(d.outline, sw), ctx.lipClip) };
      }
    }
  }
  if (plate && plate.lipHeight > 0.05) {
    const outer = clipConvex(offsetConvex(plate.raw, plate.ringWidth), ctx.contourClip);
    if (outer.length >= 3) plate.surround = { width: plate.ringWidth, height: plate.lipHeight, outline: outer };
  }

  // opening ↔ opening
  for (let i = 0; i < drafts.length; i++) {
    for (let j = i + 1; j < drafts.length; j++) {
      const A = drafts[i], B = drafts[j];
      if (focus && A.id !== focus && B.id !== focus) continue;
      let gap: number, at: Vec2;
      // analytic shortcut only for untrimmed circles: a trimmed circle's centre/diameter no longer describe the
      // outline that is actually cut, so it is measured on the exact outline polygons instead
      if (A.diameter !== undefined && B.diameter !== undefined && A.shape === 'circle' && B.shape === 'circle' && !A.trimmed && !B.trimmed) {
        const dx = B.center[0] - A.center[0], dy = B.center[1] - A.center[1], dist = Math.hypot(dx, dy) || 1e-9;
        gap = dist - A.diameter / 2 - B.diameter / 2;
        const t = (A.diameter / 2 + Math.max(0, gap) / 2) / dist;
        at = [A.center[0] + dx * t, A.center[1] + dy * t];
      } else ({ gap, at } = separation(A.outline, B.outline));
      if (gap < 0) add({ id: `opening-overlap:${A.id}|${B.id}`, kind: 'opening-overlap', severity: 'error', openings: [A.id, B.id], gap, required: ctx.minWall, location: at,
        message: `${A.label} and ${B.label} openings overlap by ${f2(-gap)} mm and would merge. Make one of them smaller, or combine them into one opening on purpose.` });
      else if (gap < ctx.minWall - 1e-6) add({ id: `min-wall:${A.id}|${B.id}`, kind: 'min-wall', severity: 'error', openings: [A.id, B.id], gap, required: ctx.minWall, location: at,
        message: `Only ${f2(gap)} mm of material between ${A.label} and ${B.label}; at least ${f2(ctx.minWall)} mm is needed to print a continuous wall.` });
    }
  }

  // enclosure (opening must clear its own hardware) and edge (stay on the flat back)
  for (const d of drafts) {
    if (focus && d.id !== focus) continue;
    let clear = Infinity, worstAt: Vec2 = d.center;
    for (const m of d.members) {
      for (const q of hwPoly(m)) {
        const s = -signedDistConvex(q, d.outline);
        if (s < clear) { clear = s; worstAt = q; }
      }
    }
    d.clearance = Math.min(d.clearance, clear);
    if (clear < MIN_CLEARANCE - 1e-4)
      add({ id: `enclosure:${d.id}`, kind: 'enclosure', severity: 'error', openings: [d.id], gap: clear, required: MIN_CLEARANCE, location: worstAt,
        message: `${d.label} opening ${clear < 0 ? `cuts ${f2(-clear)} mm into` : `leaves only ${f2(clear)} mm around`} the phone hardware; it must clear it by at least ${MIN_CLEARANCE} mm.` });
    const moduleTrimmed = d.kind === 'module' || (d.kind === 'combined' && d.members.some((m) => m.kind === 'module' || m.moduleId));
    if (!(moduleTrimmed && (!ctx.separate || isFurtherIsland(d.id))) && !containsConvex(ctx.holeClip, d.outline, 1e-3)) {
      let worst = 0, at: Vec2 = d.center;
      for (const q of d.outline) { const s = signedDistConvex(q, ctx.holeClip); if (s > worst) { worst = s; at = q; } }
      add({ id: `edge:${d.id}`, kind: 'edge', severity: 'error', openings: [d.id], gap: -worst, required: 0, location: at,
        message: `${d.label} opening runs ${f2(worst)} mm past the flat part of the back into the curved edge.` });
    }
  }

  // raised surrounds next to flash / sensor openings
  const surrounds = [...drafts, ...(plate ? [plate] : [])].filter((d) => d.surround);
  for (const s of focus ? [] : surrounds) {
    for (const d of drafts) {
      if (d === s) continue;
      const comp = d.members[0];
      const keep = comp.kind === 'flash' || comp.kind === 'sensor' ? comp.keepOut : 0;
      if (!keep) continue;
      const { gap, at } = separation(s.surround!.outline, d.outline);
      if (gap < 0) add({ id: `keepout:${s.id}|${d.id}`, kind: 'keepout', severity: 'warning', openings: [s.id, d.id], gap, required: keep, location: at,
        message: `The raised ${s === plate ? 'camera plate' : `${s.label.toLowerCase()} surround`} rises ${gap < 0 ? 'around' : `${f2(gap)} mm from`} the ${d.label.toLowerCase()}; a wall that close can reflect flash light into the lenses or shade the sensor. Keep ${f2(keep)} mm clear or lower / narrow the surround.` });
    }
  }

  // phone profile data: physically overlapping hardware
  for (let i = 0; i < (focus ? 0 : components.length); i++) {
    for (let j = i + 1; j < components.length; j++) {
      const a = components[i], b = components[j];
      if (a.kind === 'module' || b.kind === 'module') continue;
      const gap = Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) - a.width / 2 - b.width / 2;
      if (gap < 0) add({ id: `hardware-overlap:${a.id}|${b.id}`, kind: 'hardware-overlap', severity: 'warning', openings: [a.id, b.id], gap, required: 0,
        location: [(a.center[0] + b.center[0]) / 2, (a.center[1] + b.center[1]) / 2],
        message: `Phone profile data: ${componentLabel(a)} and ${componentLabel(b)} overlap by ${f2(-gap)} mm, which a real phone cannot have. The profile positions are probably wrong; check them before printing.` });
    }
  }

  const strip = (d: Draft): CameraOpening => ({
    id: d.id, componentIds: d.componentIds, kind: d.kind, shape: d.shape, center: d.center, width: d.width, height: d.height, diameter: d.diameter,
    cornerRadius: d.cornerRadius, rotation: d.rotation, clearance: d.clearance, outline: d.outline, surround: d.surround, overridden: d.overridden,
  });
  const openings = drafts.map(strip);
  const result: CameraLayoutResult & CameraLayoutExtras = {
    components, openings, conflicts, minWall: ctx.minWall, minWallBasis: ctx.minWallBasis, valid: !conflicts.some((c) => c.severity === 'error'),
  };
  // extras (non-contract, additive): the separate-mode plate, display labels, trimmed module area
  if (plate) result.plate = strip(plate);
  result.labels = Object.fromEntries([...drafts, ...(plate ? [plate] : [])].map((d) => [d.id, d.label]));
  const mod = drafts.find((d) => (d.kind === 'module' && !isFurtherIsland(d.id)) || (d.kind === 'combined' && d.trimmed));
  result.trimmedArea = mod && mod.trimmed ? Math.max(0, area(mod.raw) - area(mod.outline)) : 0;
  result.raw = Object.fromEntries([...drafts, ...(plate ? [plate] : [])].map((d) => [d.id, d.raw]));
  const lipOwner = plate ?? drafts.find((d) => d.kind === 'module') ?? drafts.find((d) => d.kind === 'combined' && d.lipHeight > 0);
  result.lipHeight = lipOwner?.lipHeight ?? 0;
  result.separate = ctx.separate;
  return result;
}

/** Extras attached to the layout result (all optional, additive to the contract type). */
export interface CameraLayoutExtras {
  /** separate mode: the module draft whose surround is the raised plate over the inner pocket */
  plate?: CameraOpening;
  labels?: Record<string, string>;
  /** area of the module shape trimmed off at the flat-back boundary (mm²) */
  trimmedArea?: number;
  /** untrimmed outlines (before the flat-back trim) per opening id */
  raw?: Record<string, Vec2[]>;
  /** height of the module lip (single) or plate (separate) above the back (mm) */
  lipHeight?: number;
  separate?: boolean;
}
export const layoutExtras = (l: CameraLayoutResult) => l as CameraLayoutResult & CameraLayoutExtras;

// ---------------------------------------------------------------- ranges

const STATIC: Record<CameraOpeningField, [number, number]> = {
  diameter: [1, 60], width: [1, 90], height: [1, 120], clearance: [MIN_CLEARANCE, 3], offsetU: [-10, 10], offsetV: [-10, 10],
  rotation: [-180, 180], cornerRadius: [0, 30], protection: [0, 3], surroundWidth: [0, 4],
};

/** Override key ('lens-1', 'module', 'combined-2') of an opening id ('cam:lens-1'). */
export const overrideKey = (openingId: string) => openingId.replace(/^cam:/, '');

/** Current value of an opening field as the engine resolves it. */
export function currentFieldValue(layout: CameraLayoutResult, design: Design, openingId: string, field: CameraOpeningField): number | undefined {
  const o = layout.openings.find((x) => x.id === openingId) ?? layoutExtras(layout).plate;
  if (!o) return undefined;
  const ov = design.camera?.openings?.[overrideKey(openingId)] ?? {};
  switch (field) {
    case 'diameter': return o.diameter;
    case 'width': return o.width;
    case 'height': return o.height;
    case 'clearance': return ov.clearance ?? o.clearance;
    case 'offsetU': return ov.offset?.[0] ?? 0;
    case 'offsetV': return ov.offset?.[1] ?? 0;
    case 'rotation': return o.rotation;
    case 'cornerRadius': return o.cornerRadius;
    case 'protection': return ov.protection ?? design.params.cameraProtection;
    case 'surroundWidth': return o.surround?.width ?? ov.surroundWidth ?? design.params.cameraRingWidth;
  }
}

/** Design with one opening field set (individual mode switched on). */
/**
 * Combined-opening groups after combining `componentIds` on purpose (QA-021). Existing groups that share a member are
 * merged, and the group keeps absorbing any independent (non-module) opening that the merged cut-out would itself
 * overlap or leave too thin a wall to, so the offered "Combine" actually resolves the conflict instead of moving it.
 */
export function combineGroups(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null, componentIds: string[]): string[][] {
  let groups = design.camera?.combined ?? [];
  let ids = [...componentIds];
  for (let iter = 0; iter < 12; iter++) {
    const touching = groups.filter((g) => g.some((x) => ids.includes(x)));
    const merged = [...new Set([...ids, ...touching.flat()])];
    groups = [...groups.filter((g) => !touching.includes(g)), merged];
    const l = resolveCameraLayout({ ...design, camera: { ...(design.camera ?? DEFAULT_CAMERA_DESIGN), combined: groups } }, phone, material, printer);
    const mine = l.openings.find((o) => o.kind === 'combined' && merged.every((c) => o.componentIds.includes(c)));
    if (!mine) return groups;
    const byId = new Map(l.openings.map((o) => [o.id, o]));
    const extra = l.conflicts
      .filter((c) => c.severity === 'error' && ['opening-overlap', 'min-wall', 'surround-overlap'].includes(c.kind) && c.openings.includes(mine.id))
      .flatMap((c) => c.openings.filter((id) => id !== mine.id).map((id) => byId.get(id)))
      .filter((o): o is CameraOpening => !!o && o.kind !== 'module')
      .flatMap((o) => o.componentIds)
      .filter((c) => !merged.includes(c));
    if (!extra.length) return groups;
    ids = [...merged, ...extra];
  }
  return groups;
}

export function withField(design: Design, openingId: string, field: CameraOpeningField, value: number): Design {
  const key = overrideKey(openingId);
  const cur = design.camera?.openings?.[key] ?? {};
  let next: Ov;
  if (field === 'offsetU' || field === 'offsetV') {
    const off: [number, number] = [...(cur.offset ?? [0, 0])] as [number, number];
    off[field === 'offsetU' ? 0 : 1] = value;
    next = { ...cur, offset: off };
  } else next = { ...cur, [field]: value };
  return { ...design, camera: { adjust: 'individual', combined: design.camera?.combined ?? [], openings: { ...(design.camera?.openings ?? {}), [key]: next } } };
}

/**
 * Allowed range of one opening field given all other openings, the back edge and the minimum wall.
 * Found by bisection on the real layout (the same function that validates edits), from the current value
 * towards each static limit. `reason` names the conflict that stops the larger end.
 */
export function cameraFieldRange(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null, openingId: string, field: CameraOpeningField): ValueRange {
  const base = resolveCameraLayout(design, phone, material, printer);
  const cur = currentFieldValue(base, design, openingId, field);
  const [smin, smax] = STATIC[field];
  if (cur === undefined) return { min: smin, max: smax, reason: 'Not applicable to this opening.' };
  const errs = (v: number) => resolveCameraLayout(withField(design, openingId, field, v), phone, material, printer, { focus: openingId }).conflicts
    .filter((c) => c.severity === 'error' && c.openings.includes(openingId));
  const curErrs = errs(cur);
  // When the opening is already in conflict (QA-020), the allowed range is every value that does not make it worse:
  // no NEW error conflict (same rule as editGuard) and the worst shortfall does not grow. This keeps repair values
  // reachable instead of freezing the field at its invalid value.
  const shortfall = (es: CameraConflict[]) => es.reduce((m, c) => Math.min(m, c.gap - c.required), Infinity);
  const curIds = new Set(curErrs.map((c) => c.id));
  const curShort = shortfall(curErrs);
  const valid = curErrs.length === 0
    ? (v: number) => errs(v).length === 0
    : (v: number) => { const e = errs(v); return e.length === 0 || (e.every((c) => curIds.has(c.id)) && shortfall(e) >= curShort - 1e-9); };
  const edge = (to: number) => {
    if (valid(to)) return to;
    let lo = cur, hi = to;
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (valid(mid)) lo = mid; else hi = mid; }
    return lo;
  };
  const min = edge(smin), max = edge(smax);
  const r3 = (x: number, up: boolean) => (up ? Math.floor(x * 1000 + 1e-6) : Math.ceil(x * 1000 - 1e-6)) / 1000;
  if (curErrs.length) return { min: Math.min(r3(min, false), cur), max: Math.max(r3(max, true), cur), reason: `${curErrs[0].message} Values in this range do not make it worse; move toward the repairing side to fix it.` };
  const reason = max < smax - 1e-6 ? errs(max + Math.max(0.002, (smax - max) * 1e-3))[0]?.message : min > smin + 1e-6 ? errs(min - 0.002)[0]?.message : undefined;
  return { min: r3(min, false), max: r3(max, true), reason };
}

// ---------------------------------------------------------------- hardware signature (stale per-opening adjustments)

/**
 * Fingerprint of a phone's camera hardware (component ids, kinds, centres and sizes). Per-opening adjustments in
 * `design.camera` are keyed by component id ("lens-4"), and an id means different hardware on another phone or after
 * a profile correction. Adjustments are therefore stamped with the signature they were made for and dropped when it
 * no longer matches, rather than being applied to the wrong lens.
 */
export function cameraHardwareSignature(phone: PhoneProfile): string {
  return cameraComponents(phone).map((c) => `${c.id}:${c.kind}:${c.center.map((v) => v.toFixed(2)).join(',')}:${c.width.toFixed(2)}x${c.height.toFixed(2)}${c.shape === 'ellipse' || c.rotation ? `:${c.shape}:${c.rotation}` : ''}`).join('|');
}

const hasCameraEdits = (d: Design) => !!d.camera && (Object.keys(d.camera.openings ?? {}).length > 0 || (d.camera.combined ?? []).length > 0);

/** The design with stale camera adjustments removed (signature mismatch), as the layout must see it. */
export function effectiveCameraDesign(design: Design, phone: PhoneProfile): Design {
  const hw = design.camera?.hw;
  if (!hw || !hasCameraEdits(design) || hw === cameraHardwareSignature(phone)) return design;
  return { ...design, camera: { ...DEFAULT_CAMERA_DESIGN } };
}

/**
 * Normalises `design.camera` against the phone it is used with. Adjustments with a matching signature are kept;
 * a mismatching signature resets them. Unsigned adjustments are stamped (`'stamp'`, fresh edits in this session) or
 * dropped (`'drop'`, designs loaded from storage whose hardware they were made for is unknown).
 */
export function reconcileCameraDesign(design: Design, phone: PhoneProfile, unsigned: 'stamp' | 'drop'): Design {
  if (!hasCameraEdits(design)) return design;
  const sig = cameraHardwareSignature(phone);
  const hw = design.camera.hw;
  if (hw === sig) return design;
  if (hw || unsigned === 'drop') return { ...design, camera: { ...DEFAULT_CAMERA_DESIGN } };
  return { ...design, camera: { ...design.camera, hw: sig } };
}

// ---------------------------------------------------------------- availability

/** Which global camera shapes can be built for this phone / design without conflicts on the module opening. */
export function cameraShapeAvailability(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null): Record<CameraShape, { available: boolean; reason?: string }> {
  const out = {} as Record<CameraShape, { available: boolean; reason?: string }>;
  for (const s of CAMERA_SHAPES) {
    const d = { ...design, params: { ...design.params, cameraShape: s } };
    const l = resolveCameraLayout(d, phone, material, printer);
    const mod = l.openings.find((o) => o.id === 'cam:module' || (o.kind === 'combined' && o.componentIds.includes('lens-1')));
    const err = l.conflicts.find((c) => c.severity === 'error' && (!mod || c.openings.includes(mod.id)));
    const ex = layoutExtras(l);
    const rawArea = mod ? area(mod.outline) + (ex.trimmedArea ?? 0) : 0;
    const trimmedFrac = rawArea > 0 ? (ex.trimmedArea ?? 0) / rawArea : 0;
    if (err) out[s] = { available: false, reason: err.message };
    else if (trimmedFrac > 0.3) out[s] = { available: false, reason: `This shape is too large for the camera position: ${(trimmedFrac * 100).toFixed(0)}% of it would be cut off at the edge of the back.` };
    else out[s] = { available: true };
  }
  return out;
}

/** Whether single and separate opening modes are buildable without error conflicts (additive to the contract). */
export function cameraModeAvailability(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null): Record<'single' | 'separate', { available: boolean; reason?: string }> {
  const out = {} as Record<'single' | 'separate', { available: boolean; reason?: string }>;
  for (const m of ['single', 'separate'] as const) {
    const l = resolveCameraLayout({ ...design, params: { ...design.params, cameraOpening: m } }, phone, material, printer);
    const err = l.conflicts.find((c) => c.severity === 'error');
    out[m] = err ? { available: false, reason: err.message } : { available: true };
  }
  return out;
}
