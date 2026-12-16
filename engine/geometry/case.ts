/**
 * Parametric, material-aware case generation with Manifold (exact mesh booleans).
 * Must be called inside `scoped()`; returns live Manifold objects owned by that scope.
 */
import { ARM, notchPosition } from './springArms';
import { buttonOpening, portOpening } from './openings';
import type { CS, M, Wasm } from './manifold';
import { box, mapCorners, prism, roundedSlab, rrect, rrectCorners, sideSlotX, sideSlotY, QUALITY, type Quality, type Vec2 } from './shapes';
import { CONTOUR_GROW, layoutExtras, resolveCameraLayoutForDims, hwPoly, isFurtherIsland } from '@/engine/camera/layout';
import { cameraTop, lensLayout } from './camera';
import { circlePoly, insetConvex, offsetConvex, rrectPoly, signedDistConvex } from '@/engine/camera/geom2d';
import type { CameraLayoutResult } from '@/types/camera';
import type { Dimensions } from './construction';
import type { Design, ImageLayer, Layer, QRLayer, ShapeLayer, TextLayer } from '@/types/design';
import { localToFront, qrPolygons, shapeOutline } from './vector';
import type { PhoneProfile } from '@/types/profiles';
import type { ResolvedConstruction } from '@/types/engine';
import { textToPolygons, getFont, type Poly } from '@/engine/text/text';
import { imageToRegions } from '@/engine/images/raster';
import { fontKey } from '@/data/fonts';
import { magnetGuideWarnings, magnetRecessRadii } from '@/engine/validation/magnetGuide';
import { planAssembly, type AssemblyPlan } from '@/engine/assembly/plan';
import type { MaterialProfile, PrinterProfile } from '@/types/profiles';
import { FIELD_PATTERNS, PATTERN_INFO, cleanRegion, dropSlivers, dotGrid, hexCells, patternRegion as makePattern, stripes } from './patterns';

export interface BuiltPart {
  id: string;
  role: 'body' | 'accent' | 'inlay' | 'emboss' | 'phone' | 'helper';
  region?: 'camera' | 'buttons' | 'relief' | 'case' | 'back';
  layerId?: string;
  /** multipart: separate physical component (absent = main body) */
  componentId?: string;
  color: string;
  printable: boolean;
  label: string;
  m: M;
}

export interface LayerReport {
  id: string;
  name: string;
  mode: string;
  /** 2D region actually used (front frame) */
  region: CS | null;
  requestedArea: number;
  clippedArea: number;
  conflictArea: number;
  effectiveDepth: number;
  heightMm?: number;
  /** text | relief | silhouette | multicolor | shape | qr */
  kind?: string;
  /** QR module size (mm) */
  moduleMm?: number;
}

export interface CaseBuild {
  parts: BuiltPart[];
  /** the complete printable solid (all printable parts, inlays filled); in multipart construction the MAIN BODY only */
  combined: M;
  layerReports: LayerReport[];
  /** front-frame 2D region of every opening through the back */
  backOpenings: CS;
  /** deepest recess cut into the floor from either side (mm) */
  maxFloorRecess: number;
  cameraLipHeight: number;
  /** area of the chosen camera shape that had to be trimmed to stay on the flat back (mm²) */
  cameraClippedArea: number;
  cameraSeparate: boolean;
  /** depth of the inner camera pocket (separate-lens mode), 0 otherwise */
  cameraPocketDepth: number;
  /** the camera layout the openings were cut from */
  camera: CameraLayoutResult;
  /** multipart construction plan (only when enabled) */
  assembly?: AssemblyPlan;
  /** every raised camera contour, measured on the finished solids (see measureContours) */
  cameraContours: ContourReport[];
  warnings: string[];
}

/** A raised camera contour as it came out of the solids: how much of a two-line-wide ring next to its openings is material. */
export interface ContourReport {
  id: string;
  label: string;
  /** share of the ring band (0.05–0.8 mm from the openings) that is material at the base of the contour, 0..1 */
  coverage: number;
  /** same at the top of the contour; lower where it is bevelled for a flash */
  topCoverage: number;
  /** the band is complete around the opening(s): coverage ≥ CONTOUR_COMPLETE */
  closed: boolean;
  /** how far the case outline grows locally to carry the contour next to the edge (mm), 0 when it fits */
  growth: number;
  height: number;
}
/** share of the ring band that must be material for a contour to count as closed */
export const CONTOUR_COMPLETE = 0.98;

interface Ctx {
  wasm: Wasm;
  q: Quality;
  d: Dimensions;
  design: Design;
  phone: PhoneProfile;
  k: ResolvedConstruction;
}

const MIN_FLOOR = 0.6;
/** how far the shoulder under a separate camera part may stand out past the case outline (mm); see CONTOUR_GROW */
const SHOULDER_GROW = 1.8;

function csFromPolys(wasm: Wasm, polys: Poly[], fill: 'NonZero' | 'EvenOdd' = 'NonZero'): CS {
  if (!polys.length) return emptyCS(wasm);
  return wasm.CrossSection.ofPolygons(polys as unknown as Vec2[][], fill);
}

/** Empty cross-section. Zero-size primitives and empty polygon lists are rejected by Manifold, so subtract a shape from itself. */
function emptyCS(wasm: Wasm): CS {
  const sq = wasm.CrossSection.square(1);
  return sq.subtract(sq);
}


/** flat region of the back (inside the rounded bottom edge) */
function flatBack(c: Ctx, eb: number): CS {
  const { Wo, Ho, Ro } = c.d;
  return rrect(c.wasm, Wo - 2 * eb - 0.4, Ho - 2 * eb - 0.4, Math.max(1, Ro - eb), c.q);
}

interface LayerRegions { regions: { cs: CS; color: string; level: number }[]; heightMm?: number; kind: string; reserve?: CS; moduleMm?: number }

function buildLayerRegions(c: Ctx, layer: Layer, fonts: Record<string, ArrayBuffer>, quality: 'preview' | 'final', warnings: string[]): LayerRegions {
  const { wasm } = c;
  if (layer.type === 'shape') {
    const sh = layer as ShapeLayer;
    let local = csFromPolys(wasm, shapeOutline(sh));
    if (sh.stroke > 0 && sh.shape !== 'line') local = local.offset(sh.stroke / 2, 'Round', 2, c.q.circle).subtract(local.offset(-sh.stroke / 2, 'Round', 2, c.q.circle));
    const polys = localToFront(local.toPolygons() as unknown as Poly[], sh.position, sh.rotation);
    return { kind: 'shape', heightMm: sh.height, regions: [{ cs: csFromPolys(wasm, polys), color: sh.color, level: 1 }] };
  }
  if (layer.type === 'qr') {
    const qr = layer as QRLayer;
    try {
      const g = qrPolygons(qr);
      const feature = cleanRegion(wasm, csFromPolys(wasm, localToFront(g.feature, qr.position, qr.rotation)), 0.03, 0.01);
      const reserve = csFromPolys(wasm, localToFront([g.reserve], qr.position, qr.rotation));
      return { kind: 'qr', heightMm: qr.size, moduleMm: g.moduleMm, reserve, regions: [{ cs: feature, color: qr.color, level: 1 }] };
    } catch (e) {
      warnings.push(`QR code "${qr.name}" could not be encoded (${(e as Error).message || 'content too long for a QR code'}).`);
      return { regions: [], kind: 'qr' };
    }
  }
  if (layer.type === 'text') {
    const t = layer as TextLayer;
    if (!t.text.trim()) return { regions: [], kind: 'text' };
    const key = fontKey(t.fontId, t.weight);
    const buf = fonts[key];
    if (!buf) {
      warnings.push(`Font ${key} not loaded; text layer "${t.name}" skipped.`);
      return { regions: [], kind: 'text' };
    }
    const polys = textToPolygons(getFont(key, buf), t, quality);
    return { regions: [{ cs: csFromPolys(wasm, polys), color: t.color, level: 1 }], kind: 'text' };
  }
  const img = layer as ImageLayer;
  const r = imageToRegions(img);
  const simplify = (cs: CS) => cs.simplify(0.05);
  if (r.kind === 'relief') {
    return { kind: 'relief', heightMm: r.heightMm, regions: r.regions.map((reg, i) => ({ cs: simplify(csFromPolys(wasm, reg.polys)), color: reg.color, level: (i + 1) / r.regions.length })) };
  }
  return { kind: r.kind, heightMm: r.heightMm, regions: r.regions.map((reg) => ({ cs: simplify(csFromPolys(wasm, reg.polys)), color: reg.color, level: 1 })) };
}

export function buildCase(
  wasm: Wasm,
  q: Quality,
  design: Design,
  phone: PhoneProfile,
  d: Dimensions,
  k: ResolvedConstruction,
  fonts: Record<string, ArrayBuffer>,
  quality: 'preview' | 'final',
  /** camera layout (resolveCameraLayout); computed from the dimensions when omitted */
  cameraLayout?: CameraLayoutResult,
  /** needed for multipart construction (attachment and tolerance rules); without it the case is built in one piece */
  profiles?: { material: MaterialProfile; printer: PrinterProfile | null },
): CaseBuild {
  const c: Ctx = { wasm, q, d, design, phone, k };
  const p = design.params;
  const a = design.appearance;
  const warnings: string[] = [];
  const { W, H, T, R, e, c: clr, Wc, Hc, Wo, Ho, Ro, B, t, zTop } = d;
  const edgeRound = design.shell?.edgeRound;
  const ebOuter = p.edgeShape === 'flat' ? 0.3 : edgeRound ?? Math.min(B + 1.2, 2.4);
  const etOuter = p.edgeShape === 'flat' ? 0.3 : edgeRound !== undefined ? Math.min(edgeRound, p.screenLip + t * 0.5) : Math.min(1.2, p.screenLip + t * 0.5);
  /** custom phones: radius per corner, wall per side, separate front / back edges; every other phone keeps the uniform shell */
  const exact = !!(design.shell || phone.body.corners || phone.body.frontEdge !== undefined || phone.body.backEdge !== undefined);

  // ---------- Shell ----------
  const outer = exact
    ? roundedSlab(wasm, q, { w: 0, h: 0, r: 0, box: [-d.xL, d.xR, -d.yB, d.yT], corners: d.outerCorners, z0: -B, z1: zTop, eb: ebOuter, et: etOuter, profile: p.edgeShape })
    : roundedSlab(wasm, q, { w: Wo, h: Ho, r: Ro, z0: -B, z1: zTop, eb: ebOuter, et: etOuter, profile: p.edgeShape });
  const cavity = exact
    ? roundedSlab(wasm, q, { w: 0, h: 0, r: 0, box: [-Wc / 2, Wc / 2, -Hc / 2, Hc / 2], corners: d.cavityCorners, z0: 0, z1: d.zCav, eb: d.eBack, et: d.eFront, profile: 'rounded' })
    : roundedSlab(wasm, q, { w: Wc, h: Hc, r: R + clr, z0: 0, z1: d.zCav, eb: Math.min(e + clr, 3), et: Math.min(e + clr, 3), profile: 'rounded' });
  /** real outer outline of the case (a radius per corner and a wall per side on custom phones), grown by `g` */
  const caseOutline = (g: number, quality: Quality = q) => rrectCorners(wasm, -d.xL - g, d.xR + g, -d.yB - g, d.yT + g, mapCorners(d.outerCorners, (r) => Math.max(0.05, r + g)), quality);
  const ov = d.lipOverhang;
  // Corner radius deliberately NOT concentric with the cavity's hull slices (R - ov would share arc
  // centres and vertex rays with them, making the boolean cut exactly along hull edges → pinches).
  const openingFull = prism(exact
    ? rrectCorners(wasm, -W / 2 + ov, W / 2 - ov, -H / 2 + ov, H / 2 - ov, mapCorners(d.corners, (r) => Math.max(1, r - ov * 0.6 + 0.137)), q)
    : rrect(wasm, W - 2 * ov, H - 2 * ov, Math.max(1, R - ov * 0.6 + 0.137), q), T * 0.5, zTop + 1);
  // Hooks of the spring arms: wall material kept beyond the normal lip, with a 45° lead-in on top for the phone.
  const arms = k.springArms ?? [];
  const hooks = arms.length
    ? wasm.Manifold.union(arms.map((arm) => {
      const sg = arm.side === 'right' ? 1 : -1;
      const tip = W / 2 - arm.overhang, lead = Math.min(0.5, (zTop - d.zCav) * 0.6), out = Wc / 2 + 0.0137;
      const pts = ([[tip, T * 0.45], [out, T * 0.45], [out, zTop + 2], [tip + lead, zTop + 2], [tip + lead, zTop], [tip, zTop - lead]] as [number, number][]).map(([x, z]): [number, number] => [sg * x, z]);
      const cs = wasm.CrossSection.ofPolygons([sg > 0 ? pts : pts.reverse()]);
      // the profile lies in x/z: extrude, then turn the extrusion axis onto y
      return cs.extrude(arm.hookY1 - arm.hookY0).rotate([90, 0, 0]).translate([0, arm.hookY1, 0]);
    }))
    : null;
  const opening = hooks ? openingFull.subtract(hooks) : openingFull;

  const cuts: M[] = [cavity, opening];
  const adds: M[] = [];
  const helpers: BuiltPart[] = [];
  let maxFloorRecess = 0;

  // ---------- Camera ----------
  // All camera openings come from the camera layout (engine/camera/layout.ts): the SAME polygons that the
  // validation, the 2D drawing and the UI use. Each opening is cut independently; overlapping openings are an
  // error conflict reported by the layout (never merged implicitly here). Single opening mode: the module
  // opening (chosen shape, trimmed at the flat back) with a raised lip. Separate mode: the module sits in an
  // inner pocket under a raised plate and every lens / flash / sensor gets its own hole through it.
  const cam = phone.camera;
  const separateLenses = p.cameraOpening === 'separate';
  /** camera lens protector allowance (Precision Fit): raises the lip / pocket and widens lens holes */
  const camProt = design.fit?.cameraProtector ?? 0;
  const layout = cameraLayout ?? resolveCameraLayoutForDims(design, phone, d);
  const lx = layoutExtras(layout);
  /** back-frame polygon → front-frame cross-section (x = -u) */
  const csOf = (o: Vec2[]): CS => (o.length >= 3 ? wasm.CrossSection.ofPolygons([o.map(([u, v]) => [-u, v] as Vec2).reverse()] as unknown as Vec2[][], 'NonZero') : emptyCS(wasm));
  const unionCS = (list: CS[]): CS => (list.length ? wasm.CrossSection.union(list) : emptyCS(wasm));
  // Openings that reach past the flat back (a module hugging the edge) cross the shell's tessellated edge rounding;
  // they are grown by an off-grid 0.0173 mm so their walls never land on existing hull edges (non-manifold slivers).
  const flatSafe = flatBack(c, ebOuter).offset(-0.3137, 'Round');
  let camHoleCS = unionCS(layout.openings.map((o) => {
    const cs = csOf(o.outline);
    return cs.subtract(flatSafe).isEmpty() ? cs : cs.offset(0.0173, 'Round', 2, q.circle);
  }));
  const openingCut = prism(camHoleCS, -B - 20, 0.5);
  cuts.push(openingCut);
  /** what the camera occupies on the inside of the back (keep-out for the magnet recess) */
  let cameraInner: CS = camHoleCS;
  let cameraLipHeight = lx.lipHeight ?? 0;
  let cameraClippedArea = separateLenses ? 0 : lx.trimmedArea ?? 0;
  let pocketDepth = 0;
  /** outline of the raised lip / plate; also the keep-out area for patterns and layers */
  const moduleLike = [...layout.openings.filter((o) => o.kind === 'module' || (o.kind === 'combined' && o.surround)), ...(lx.plate ? [lx.plate] : [])];
  let surroundOutline = unionCS(moduleLike.map((o) => csOf(o.surround?.outline ?? offsetConvex(lx.raw?.[o.id] ?? o.outline, p.cameraRingWidth))));
  let islandPocket: CS | null = null;
  /** outlines of the inner pocket(s), for the contour check */
  let pocketOutlines: Vec2[][] = [];
  if (separateLenses) {
    // island phones: the whole plate sits in one pocket; ring phones: one round pocket per lens (same polygon
    // generator as the holes, so a pocket equal to its hole is the identical polygon, never a near-coincident one)
    const g = Math.min(p.cameraClearance, 0.6);
    const pocketPolys = cam.layout === 'rings'
      ? layout.components.filter((m) => m.kind === 'lens' && !(phone.backFeatures ?? []).some((f) => f.kind === 'lens' && f.u === m.center[0] && f.v === m.center[1]))
        .filter((l) => !l.moduleId || l.moduleId === 'module')
        .map((l) => (l.shape === 'circle' ? circlePoly(l.center[0], l.center[1], l.width / 2 + g + camProt) : hwPoly(l, g + camProt)))
      : [cam.shape === 'ellipse' || cam.rotation ? hwPoly(layout.components.find((x) => x.id === 'module')!, g) : rrectPoly(cam.u, cam.v, cam.width + 2 * g, cam.height + 2 * g, cam.cornerRadius + g, 0)];
    pocketOutlines = pocketPolys;
    const pocket = unionCS(pocketPolys.map(csOf));
    islandPocket = pocket;
    pocketDepth = cameraTop(cam) + camProt + 0.2;
    cuts.push(prism(pocket, -pocketDepth, 0.5));
    cameraInner = pocket.add(camHoleCS);
    if (pocketDepth > B - 0.3) cameraClippedArea = pocket.subtract(surroundOutline).area();
  }
  // ---------- Multipart construction: separate camera components and the pockets that receive them ----------
  let assembly: AssemblyPlan | undefined;
  if (design.assembly?.enabled && profiles) {
    const cavityEdge = Math.min(e + clr, 3) + 0.2;
    // Which parts exist and how they are joined is decided on the curves of the exported case in the preview as well. With the
    // coarser preview curves a borderline part could be glued in the preview and missing, or pushed in from inside, in the files.
    const fine = QUALITY.final;
    assembly = planAssembly({
      wasm, q: fine, design, phone, d, ...profiles, layout, holes: camHoleCS, csOf,
      lipClip: flatBack({ ...c, q: fine }, ebOuter).offset(-0.5371, 'Round'),
      contourClip: caseOutline(CONTOUR_GROW, fine),
      shoulderClip: caseOutline(SHOULDER_GROW, fine),
      cavity: (() => {
        const x = Math.min(Wc / 2 - 0.05, W / 2 - ov), y = Math.min(Hc / 2 - 0.05, H / 2 - ov);
        return rrectCorners(wasm, -x, x, -y, y, mapCorners(d.corners, (r) => Math.max(1, Math.min(r + clr - 0.05, r - ov * 0.6))), fine);
      })(),
      cavityFillet: d.eBack,
      floor: rrect(wasm, Wc - 2 * cavityEdge, Hc - 2 * cavityEdge, Math.max(1, R + clr - cavityEdge) + 0.613, fine),
      islandPocket, pocketDepth,
    });
    if (assembly.components.length) {
      // the widened hole replaces the plain opening cut (cutting both would leave near-coincident walls)
      cuts.splice(cuts.indexOf(openingCut), 1, ...assembly.bodyCuts);
      camHoleCS = assembly.throughHole;
      cameraInner = cameraInner.add(assembly.footprint);
      surroundOutline = surroundOutline.add(assembly.footprint);
      cameraLipHeight = assembly.lipHeight ?? cameraLipHeight;
    }
  }
  /** raised contours that stay in the body (the others are separate parts) */
  const integrated = moduleLike.filter((o) => o.surround && o.surround.height > 0.05 && !assembly?.replaced.has(o === lx.plate ? 'plate' : o.id));
  const edgeBreaks: M[] = [];
  // optional per-opening edge break (individual mode): a 45° chamfer around round openings at the outer surface
  for (const o of layout.openings) {
    const er = design.camera?.adjust === 'individual' ? design.camera.openings?.[o.id.replace(/^cam:/, '')]?.edgeRadius ?? 0 : 0;
    if (er <= 0.05 || o.shape !== 'circle' || !o.diameter) continue;
    const r = o.diameter / 2;
    const onLip = separateLenses || o.kind === 'module' || o.kind === 'combined';
    const zs = -B - (onLip ? cameraLipHeight : 0) - (o.surround && separateLenses ? o.surround.height : 0);
    edgeBreaks.push(wasm.Manifold.cylinder(er + 0.05, r + er + 0.05, r - 0.013, q.circle).translate([-o.center[0], o.center[1], zs - 0.05]));
  }
  cuts.push(...edgeBreaks);
  // The raised rim is bevelled where it would stand in the 45° cone of light of a flash beside it (separate parts get the same
  // bevel in assembly/plan.ts). Above the back only, so the flash opening keeps its size.
  if (integrated.length) for (const f of layout.components.filter((x) => x.kind === 'flash')) {
    const far = cameraLipHeight + B + 3, k = Math.tan((45.5 * Math.PI) / 180);
    const cone = wasm.Manifold.cylinder(far, far * k, 0.01, q.circle).translate([-f.center[0], f.center[1], -f.protrusion - far]);
    cuts.push(cone.intersect(box(wasm, [-200, -200, -60], [200, 200, -B - 0.05])));
  }

  // ---------- Shoulder under camera contours next to the edge of the case ----------
  // A camera island close to the edge of the phone leaves its contour standing over the rounded edge of the back. Under the
  // contour the rounding is filled up to a full-thickness shoulder, so the ring stays closed and stands on solid case all
  // round; where the contour is wider than the space to the outside of the case, the shoulder grows past the outline by at
  // most CONTOUR_GROW (contour) / SHOULDER_GROW (pocket of a separate part), tapering back into the side wall. Contours that
  // stand on the flat back get no shoulder, so those cases are unchanged.
  // Both kinds can occur together: a contour that stays in the body, and separate parts beside it.
  const shoulderAreas: CS[] = [
    ...(assembly?.components.length && !assembly.shoulder.isEmpty() ? assembly.shoulder.decompose() : []),
    ...integrated.map((o) => csOf(o.surround!.outline).offset(0.0173, 'Round', 2, q.circle)),
  ];
  const flatInner = flatBack(c, ebOuter).offset(-0.3137, 'Round');
  let shoulderGrowth = 0;
  for (const area of shoulderAreas) {
    const S = area.hull();
    if (S.subtract(flatInner).isEmpty()) continue;
    const inside = S.intersect(caseOutline(-0.0137));
    const zTopS = -B + Math.max(ebOuter, 0.6) + 0.25;
    adds.push(wasm.Manifold.hull([prism(S, -B + 0.0137, -B + 0.6), prism(inside.isEmpty() ? S : inside, zTopS - 0.02, zTopS)]));
    // how far it stands out past the case outline (0.05 mm steps)
    for (let g = shoulderGrowth; g < SHOULDER_GROW + 0.05 && S.subtract(caseOutline(g, QUALITY.final)).area() > 0.01; g += 0.05) shoulderGrowth = Math.round((g + 0.05) * 100) / 100;
  }

  // ---------- Back openings (bumper / lattice) ----------
  let backOpenings: CS = camHoleCS;
  const camBottom = surroundOutline.bounds().min[1];
  if (design.style === 'bumper' || design.style === 'lattice') {
    const rim = design.style === 'bumper' ? p.bumperRim : 6;
    const yTop = Math.min(Hc / 2 - rim, camBottom - 4);
    const yBot = -Hc / 2 + rim;
    if (yTop - yBot > 10) {
      const region = rrect(wasm, Wc - 2 * rim, yTop - yBot, design.style === 'bumper' ? 6 : 3, q, 0, (yTop + yBot) / 2);
      const holes = design.style === 'bumper' ? region : hexCells(wasm, p.patternScale / 2, p.patternScale / 2 - 0.9, Math.max(Wc, Hc) / 2).intersect(region);
      cuts.push(prism(holes, -B - 1, 0.5));
      backOpenings = backOpenings.add(holes);
    }
  }

  // ---------- Spring arms: keep text, patterns and slots off the floor slots and the arm's foot ----------
  for (const arm of k.springArms ?? []) {
    const sg = arm.side === 'right' ? 1 : -1;
    const x0 = Wc / 2 - ARM.foot - ARM.slot - 0.5, x1 = Math.max(d.xL, d.xR) + 0.5;
    backOpenings = backOpenings.add(wasm.CrossSection.square([x1 - x0, arm.y1 - arm.y0 + 1], true).translate([sg * (x0 + x1) / 2, (arm.y0 + arm.y1) / 2]));
  }

  // ---------- Accessories: strap slots (through the back) ----------
  const accessories = (design.accessories ?? []).filter((x) => x.visible);
  for (const acc of accessories) {
    if (acc.kind !== 'strap-slots') continue;
    const len = acc.strapWidth + 1;
    const off = acc.bridge / 2 + acc.slotWidth / 2;
    const slots = rrect(wasm, len, acc.slotWidth, acc.slotWidth / 2, q, 0, acc.v + off).add(rrect(wasm, len, acc.slotWidth, acc.slotWidth / 2, q, 0, acc.v - off));
    const safe = flatBack(c, ebOuter).offset(-3, 'Round');
    const fits = slots.subtract(safe).isEmpty() && slots.intersect(backOpenings.offset(2, 'Round')).isEmpty();
    if (!fits) { warnings.push('Strap slots overlap the camera, another opening or the edge of the back; move them or make them smaller.'); continue; }
    cuts.push(prism(slots, -B - 1, 0.5));
    backOpenings = backOpenings.add(slots);
  }

  // ---------- Buttons ----------
  const reliefCovers = (side: 'left' | 'right', y: number) => k.reliefSpans.some((s) => s.side === side && y >= s.y0 && y <= s.y1);
  const buttonCuts: M[] = [];
  const nubs: M[] = [];
  for (const b of phone.buttons) {
    const { length: openLen, height: hz } = buttonOpening(design, phone, b, d);
    const zc = b.fromBack ?? T / 2;
    const slotR = (len: number, h: number) => (b.cornerRadius !== undefined ? Math.max(0.05, Math.min(b.cornerRadius + (len - b.length) / 2, len / 2, h / 2) - 0.01) : Math.min(h, len) / 2 - 0.01);
    if (b.side === 'top' || b.side === 'bottom') {
      // buttons in the end walls are always open slots: an end wall cannot flex as a cover
      const top = b.side === 'top';
      buttonCuts.push(sideSlotY(wasm, q, { y0: top ? Hc / 2 - 1 : -d.yB - 1, y1: top ? d.yT + 1 : -Hc / 2 + 1, xc: -W / 2 + b.fromTop, zc, len: openLen, hz, r: slotR(openLen, hz) }));
      continue;
    }
    const s = b.side === 'right' ? 1 : -1;
    const yc = H / 2 - b.fromTop;
    if (reliefCovers(b.side, yc)) continue; // already fully open
    const covered = b.construction === 'cover' ? true : b.construction === 'cutout' ? false : k.buttons !== 'cutouts';
    if (!covered) {
      const x0 = s > 0 ? Wc / 2 - 1 : -d.xL - 1;
      buttonCuts.push(sideSlotX(wasm, q, { x0, x1: x0 + (s > 0 ? d.walls.right : d.walls.left) + 2, yc, zc, len: openLen, hz, r: slotR(openLen, hz) }));
    } else {
      const skin = Math.max(0.8, t * 0.45);
      const pocket = t - skin;
      if (pocket > 0.1) {
        const x0 = s > 0 ? Wc / 2 - 0.5 : -Wc / 2 - pocket;
        buttonCuts.push(sideSlotX(wasm, q, { x0, x1: x0 + pocket + 0.5, yc, zc: T / 2, len: openLen - 1, hz: hz - 0.6, r: (hz - 0.6) / 2 - 0.01 }));
      }
      // Raised, bevelled pad covering the whole button: a full-size base step plus a smaller crown,
      // limited to the flat part of the outer wall so it never runs onto the rounded edges.
      const flatLo = -B + ebOuter, flatHi = zTop - etOuter;
      const padH = Math.max(1.6, Math.min(b.height + 1.2, 2 * Math.min(T / 2 - flatLo, flatHi - T / 2) - 0.3));
      const padL = openLen;
      const base = s > 0 ? d.xR - 0.3 : -d.xL - 0.5;
      nubs.push(sideSlotX(wasm, q, { x0: base, x1: base + 0.8, yc, zc: T / 2, len: padL, hz: padH, r: padH / 2 - 0.01 }));
      const crown = s > 0 ? d.xR + 0.4 : -d.xL - 0.85;
      nubs.push(sideSlotX(wasm, q, { x0: crown, x1: crown + 0.45, yc, zc: T / 2, len: padL - 1.2, hz: padH - 0.8, r: (padH - 0.8) / 2 - 0.01 }));
    }
  }
  cuts.push(...buttonCuts);

  // ---------- Bottom ports ----------
  for (const f of phone.bottom) {
    const o = portOpening(design, phone, f, d);
    const side = f.side ?? 'bottom';
    const zc = f.fromBack ?? T / 2;
    const round = f.shape === 'circle';
    const len = round ? Math.max(o.length, o.height) : o.length, hz = round ? len : o.height;
    const r = round ? len / 2 - 0.01 : f.shape === 'rect' ? 0.3 : f.shape === 'rounded-rect' && f.cornerRadius !== undefined ? Math.max(0.05, Math.min(f.cornerRadius + (len - f.width) / 2, len / 2, hz / 2) - 0.01) : Math.min(hz, len) / 2 - 0.01;
    if (side === 'left' || side === 'right') {
      const x0 = side === 'right' ? Wc / 2 - 1 : -d.xL - 1;
      cuts.push(sideSlotX(wasm, q, { x0, x1: x0 + (side === 'right' ? d.walls.right : d.walls.left) + 2, yc: f.x, zc, len, hz, r }));
      continue;
    }
    const top = side === 'top';
    cuts.push(sideSlotY(wasm, q, { y0: top ? Hc / 2 - 1 : -d.yB - 1, y1: top ? d.yT + 1 : -Hc / 2 + 1, xc: f.x, zc, len, hz, r }));
    if (f.kind === 'usb-c' || f.kind === 'lightning') {
      // counterbore for cable overmolds (12.5 × 6.5 mm typical USB-C plug housing)
      const cb = Math.min(6.5, T + clr + B - 0.8);
      const wall = top ? d.walls.top : d.walls.bottom;
      cuts.push(top
        ? sideSlotY(wasm, q, { y0: d.yT - Math.max(0.4, wall - 0.8), y1: d.yT + 1, xc: f.x, zc, len: 12.5, hz: cb, r: cb / 2 - 0.01 })
        : sideSlotY(wasm, q, { y0: -d.yB - 1, y1: -d.yB + Math.max(0.4, wall - 0.8), xc: f.x, zc, len: 12.5, hz: cb, r: cb / 2 - 0.01 }));
    }
  }

  // ---------- Rigid construction: relief, lip, notch, reinforcement ----------
  // 'continuous' keeps a bridge of the retaining lip over the relief (the slot stops below the screen
  // plane); 'interrupted' / 'partial' cut the lip open at the relief so the phone can tilt out.
  const zTopCut = k.lip === 'continuous' ? Math.max(T - 0.3, 0) : zTop + 3;
  for (const s of k.reliefSpans) {
    const sg = s.side === 'right' ? 1 : -1;
    const len = s.y1 - s.y0;
    const hz = Math.max(2, zTopCut - s.zFrom);
    const x0 = sg > 0 ? Wc / 2 - 1.5 : -d.xL - 1;
    const slot = sideSlotX(wasm, q, { x0, x1: x0 + t + 2.5, yc: (s.y0 + s.y1) / 2, zc: s.zFrom + hz / 2, len, hz, r: Math.min(design.construction.relief.edgeRadius, len / 2 - 0.1, hz / 2 - 0.1) });
    cuts.push(slot);
    helpers.push({ id: `relief-${s.side}-${s.y0.toFixed(0)}`, role: 'helper', region: 'relief', color: '#ff7a1a', printable: false, label: 'Removal relief', m: slot.intersect(box(wasm, [sg > 0 ? Wc / 2 : -d.xL, -Ho, -B], [sg > 0 ? d.xR : -Wc / 2, Ho, zTop])) });
    if (design.construction.relief.reinforcement) {
      for (const yEnd of [s.y0 - 4, s.y1 + 4]) {
        const rx0 = sg > 0 ? d.xR - 0.4 : -d.xL - 0.8;
        adds.push(sideSlotX(wasm, q, { x0: rx0, x1: rx0 + 1.2, yc: yEnd, zc: (Math.max(0, s.zFrom - 1) + zTop - 0.6) / 2, len: 7, hz: Math.max(2, zTop - 0.6 - Math.max(0, s.zFrom - 1)), r: 1 }));
      }
    }
  }
  if (k.lip === 'partial') {
    const keep = R + 8;
    if (k.cornerRelief) {
      // the corners cannot bend, so the lip stays only where the ends are straight; the hooks of spring arms stay
      const inner = rrect(wasm, Wc + 0.0137, Hc + 0.0137, R + clr + 0.0731, q);
      const ends = wasm.CrossSection.square([W - 2 * R, Ho + 4], true);
      const sides = wasm.CrossSection.square([Wo + 4, 2 * (H / 2 - keep)], true);
      const free = prism(inner.subtract(ends.subtract(sides)), T * 0.4, zTop + 1);
      cuts.push(hooks ? free.subtract(hooks) : free);
    } else if (H / 2 - keep > 5) cuts.push(box(wasm, [-Wc / 2, -(H / 2 - keep), T * 0.4], [Wc / 2, H / 2 - keep, zTop + 1]));
  }
  for (const arm of arms) {
    // slot through the floor beside the wall (a strip of floor stays with the arm, so it prints from the bed), rounded
    // at the root, and a slit through the wall at the free end
    const sg = arm.side === 'right' ? 1 : -1;
    const xs = Wc / 2 - ARM.foot - ARM.slot / 2 - 0.0137; // not on the line where the cavity's floor rounding starts
    const yf = arm.y1 - ARM.slit;
    // the slot ends inside the slit and the slit reaches a little past the slot: no shared faces between the two cuts
    const slot = wasm.CrossSection.square([ARM.slot, arm.y1 - 0.31 - arm.y0 - ARM.rootRadius], false).translate([sg * xs - ARM.slot / 2, arm.y0 + ARM.rootRadius])
      .add(wasm.CrossSection.circle(ARM.rootRadius, q.circle).translate([sg * xs, arm.y0 + ARM.rootRadius]));
    const floorCut = prism(slot, -B - 1, T * 0.4);
    const xi = xs - ARM.slot / 2 - 0.17, xo = Math.max(d.xL, d.xR) + 2;
    const slit = box(wasm, [sg > 0 ? xi : -xo, yf, -B - 1], [sg > 0 ? xo : -xi, arm.y1, zTop + 1]);
    cuts.push(floorCut, slit);
    helpers.push({ id: `arm-${arm.side}`, role: 'helper', region: 'relief', color: '#ff7a1a', printable: false, label: 'Spring arm slot', m: floorCut.add(slit).intersect(box(wasm, [-Wo / 2, -Ho, -B], [Wo / 2, Ho, zTop])) });
  }
  const notchAt = k.mode === 'rigid' && design.construction.relief.notch ? notchPosition(design, phone, k) : null;
  if (notchAt) {
    // finger notch on the side opposite the (first) relief, avoiding buttons and spring arms on that side
    const { side, y } = notchAt;
    const sg = side === 'right' ? 1 : -1;
    const w = design.construction.relief.notchWidth;
    const dip = Math.min(w / 2, zTop - T * 0.45);
    const notch = wasm.Manifold.cylinder(t + 4, 1, 1, q.circle, true).scale([dip, w / 2, 1]).rotate([0, 90, 0]).translate([sg * ((sg > 0 ? d.xR : d.xL) - (sg > 0 ? d.walls.right : d.walls.left) / 2), y, zTop]);
    cuts.push(notch);
    helpers.push({ id: 'notch', role: 'helper', region: 'relief', color: '#ff7a1a', printable: false, label: 'Removal notch', m: notch.intersect(box(wasm, [-Wo, -Ho, -B], [Wo, Ho, zTop])) });
  }

  // ---------- Grip ribs ----------
  if (p.grip === 'ribs') {
    const busy = [...phone.buttons.filter((b) => b.side === 'left' || b.side === 'right').map((b) => ({ side: b.side, y0: H / 2 - b.fromTop - b.length / 2 - 3, y1: H / 2 - b.fromTop + b.length / 2 + 3 })), ...k.reliefSpans.map((s) => ({ side: s.side, y0: s.y0 - 6, y1: s.y1 + 6 })), ...arms.map((s) => ({ side: s.side, y0: s.y0 - 2, y1: s.y1 + 2 }))];
    for (const side of ['left', 'right'] as const) {
      const sg = side === 'right' ? 1 : -1;
      for (let y = -H / 3; y <= H / 3; y += 2.6) {
        if (busy.some((b) => b.side === side && y >= b.y0 && y <= b.y1)) continue;
        const x0 = sg > 0 ? d.xR - 0.45 : -d.xL - 1;
        cuts.push(box(wasm, [x0, y - 0.55, T * 0.2], [x0 + 1.45, y + 0.55, T * 0.8]));
      }
    }
  }

  // ---------- Magnet ring recess (inside of the back) ----------
  if (p.magnetRecessDepth > 0 && design.style !== 'bumper' && design.style !== 'lattice') {
    const [mu, mv] = phone.magnetCenter ?? [0, 0];
    const depth = Math.min(p.magnetRecessDepth, B - MIN_FLOOR);
    if (depth > 0.1) {
      // sized from the manufacturer's magnet + shield envelope when the profile has an accessory guide
      const { rIn, rOut } = magnetRecessRadii(phone);
      const ring = wasm.CrossSection.circle(rOut, q.circle).subtract(wasm.CrossSection.circle(rIn, q.circle)).translate([-mu, mv]);
      cuts.push(prism(ring.subtract(cameraInner.offset(1.5, 'Round')), -depth, 0.5));
      maxFloorRecess = Math.max(maxFloorRecess, depth);
    }
    if (depth < p.magnetRecessDepth) warnings.push(`Magnet recess limited to ${depth.toFixed(2)} mm to keep a ${MIN_FLOOR} mm floor.`);
    warnings.push(...magnetGuideWarnings(phone, B, Math.max(0, depth)));
  }

  // ---------- Positive features (accents, embosses, inlays) ----------
  // Every positive keeps an `exact` shape (its own coloured part, disjoint from the body) and an
  // `overlap` shape (extends into the body) used when it is merged with the body or into the combined
  // printable solid. The combined solid is built as ONE union of uncut positives followed by ONE
  // subtraction, so separately cut walls never coincide (no sliver / pinch edges in STL exports).
  const positives: Positive[] = [];
  const inlayCuts: M[] = [];
  const primary = a.primary.toLowerCase();

  // Single opening: a lip ring around each module-like opening whose inner edge extends 0.5 mm into the hole (the hole
  // cutter trims it, so no faces coincide). Separate lenses: a full plate over the pocket (the holes are cut through
  // it), plus optional per-lens rings standing higher. Surround outlines are already clipped to the flat back.
  const camColor = a.accentTargets.camera ? a.accent : a.primary;
  /** raised camera contours as designed, checked against the finished solids at the end (measureContours) */
  const intended: Intended[] = [];
  /** one hole per lens: the plate closes the pocket, so material around the holes starts above it; around the pocket stands a wall */
  const plateBase = () => -Math.max(B, pocketDepth);
  const intendPocketWall = () => { if (pocketDepth > B + 0.1) intended.push({ id: 'camera-pocket', label: 'Camera pocket wall', openings: pocketOutlines.map((outline, i) => ({ ...layout.openings[0], id: `pocket-${i}`, outline })), top: -pocketDepth, base: -B, alone: true }); };
  if (separateLenses && !assembly?.replaced.has('plate') && lx.plate?.surround && cameraLipHeight > 0.05) {
    const plateCS = csOf(lx.plate.surround.outline).simplify(0.01);
    positives.push({ id: 'camera-ring', role: 'accent', region: 'camera', label: 'Camera surround', color: camColor,
      exact: prism(plateCS, -B - cameraLipHeight, -B), overlap: prism(plateCS, -B - cameraLipHeight, -B + 0.4) });
    intended.push({ id: 'camera-ring', label: 'Camera surround', openings: layout.openings.filter((o) => signedDistConvex(o.center, lx.plate!.outline) < 0), top: -B - cameraLipHeight, base: plateBase() });
    intendPocketWall();
  }
  let ringsDone: CS = emptyCS(wasm);
  for (const o of layout.openings) {
    if (!o.surround || o.surround.height <= 0.05 || assembly?.replaced.has(o.id)) continue;
    const further = isFurtherIsland(o.id);
    // the ring is a constant width around the opening as it is cut (layout.ts); it reaches 0.5 mm into the hole, whose cutter trims it
    const inner = csOf(insetConvex(o.outline, 0.5));
    let ringCS = csOf(o.surround.outline).subtract(inner).simplify(0.01);
    if (phone.extraIslands?.length) { ringCS = ringCS.subtract(ringsDone.offset(0.011, 'Round', 2, q.circle)); ringsDone = ringsDone.add(ringCS); } // contours of neighbouring islands share no volume
    if (ringCS.isEmpty()) continue;
    const z0 = separateLenses && !further ? -B - cameraLipHeight - o.surround.height : -B - o.surround.height;
    const zt = separateLenses && !further ? -B - cameraLipHeight : -B;
    const solo = o.kind !== 'module' && o.kind !== 'combined';
    positives.push({ id: o.kind === 'module' && !further ? 'camera-ring' : `camera-ring-${o.id.replace(/^cam:/, '')}`, role: 'accent', region: 'camera',
      label: solo ? 'Lens ring' : 'Camera lip', color: camColor, exact: prism(ringCS, z0, zt), overlap: prism(ringCS, z0, zt + 0.4) });
    intended.push({ id: o.id, label: solo ? `${lx.labels?.[o.id] ?? o.id} ring` : 'Camera lip', openings: [o], top: z0, base: zt });
  }
  if (nubs.length) {
    const raw = wasm.Manifold.union(nubs);
    positives.push({ id: 'button-covers', role: 'accent', region: 'buttons', label: 'Button covers', color: a.accentTargets.buttons ? a.accent : a.primary, exact: raw.subtract(outer), overlap: raw });
  }

  // ---------- Layers (text/images) ----------
  const flat = flatBack(c, ebOuter);
  const usable = flat.subtract(backOpenings.offset(0.8, 'Round')).subtract(surroundOutline);
  const layerReports: LayerReport[] = [];
  let occupied: CS = emptyCS(wasm);
  const ordered = [...design.layers].reverse(); // topmost layer first wins overlaps
  for (const layer of ordered) {
    if (!layer.visible || layer.mode === 'visual') continue;
    const built = buildLayerRegions(c, layer, fonts, quality, warnings);
    if (!built.regions.length) continue;
    const allRegion = wasm.CrossSection.union(built.regions.map((r) => r.cs));
    const requestedArea = allRegion.area();
    const conflictArea = allRegion.intersect(backOpenings).area();
    const maxDepth = layer.mode === 'emboss' ? layer.depth : Math.min(layer.depth, B - MIN_FLOOR);
    if (maxDepth < layer.depth - 1e-6) warnings.push(`"${layer.name}": depth limited to ${maxDepth.toFixed(2)} mm to keep a ${MIN_FLOOR} mm floor.`);
    let used: CS = emptyCS(wasm);
    built.regions.forEach((reg, i) => {
      const cs = reg.cs.intersect(usable).subtract(occupied);
      if (cs.isEmpty()) return;
      used = used.add(cs);
      const depth = built.kind === 'relief' ? maxDepth * reg.level : maxDepth;
      const id = `${layer.id}-${i}`;
      const label = `${layer.name}${built.regions.length > 1 ? ` · ${built.kind === 'relief' ? 'level' : 'colour'} ${i + 1}` : ''}`;
      if (layer.mode === 'engrave' || (layer.mode === 'inlay' && built.kind === 'relief')) {
        // engraved relief levels are nested (darker ⊂ lighter): the union of cuts steps deeper where darker
        cuts.push(prism(cs, -B - 1, -B + depth));
        maxFloorRecess = Math.max(maxFloorRecess, depth);
      } else if (layer.mode === 'inlay') {
        if (reg.color.toLowerCase() === primary) {
          warnings.push(`"${label}" has the same colour as the case; the inlay has no visible effect.`);
          return;
        }
        inlayCuts.push(prism(cs, -B - 1, -B + depth));
        positives.push({ id, role: 'inlay', layerId: layer.id, label, color: reg.color, exact: prism(cs, -B, -B + depth), overlap: prism(cs, -B, -B + depth), inlay: true });
        maxFloorRecess = Math.max(maxFloorRecess, depth);
      } else {
        const z0 = built.kind === 'relief' ? -B - maxDepth * reg.level : -B - depth;
        const zt = built.kind === 'relief' ? -B - maxDepth * (reg.level - 1 / built.regions.length) : -B;
        positives.push({ id, role: 'emboss', layerId: layer.id, label, color: reg.color, exact: prism(cs, z0, zt), overlap: prism(cs, z0, zt + 0.3) });
      }
    });
    const usedArea = used.area();
    occupied = occupied.add(used.offset(0.01, 'Miter'));
    // QR codes also keep their quiet zone free of patterns and textures
    if (built.reserve) occupied = occupied.add(built.reserve.intersect(usable));
    const reserveClipped = built.reserve ? Math.max(0, built.reserve.area() - built.reserve.intersect(usable).area()) : 0;
    layerReports.push({ id: layer.id, name: layer.name, mode: layer.mode, kind: built.kind, region: used, requestedArea, clippedArea: Math.max(0, requestedArea - usedArea) + reserveClipped, conflictArea, effectiveDepth: maxDepth, heightMm: built.heightMm, moduleMm: built.moduleMm });
  }

  // ---------- Decorative pattern & physical texture (back) ----------
  const decoRegion = flat.offset(-(p.patternBorder ?? 3) - 0.0113, 'Round').subtract(surroundOutline.offset(2.5, 'Round')).subtract(backOpenings.offset(2, 'Round')).subtract(occupied.offset(1.2, 'Round'));
  const extent = Math.max(Wo, Ho) / 2 + 10;
  let patternRegion: CS | null = null;
  if (p.pattern !== 'none' && design.style !== 'lattice') {
    const info = PATTERN_INFO[p.pattern];
    const pat = makePattern(wasm, q, p.pattern, { scale: p.patternScale, line: p.patternLine ?? 0.9, rotation: p.patternRotation ?? 0, seed: p.patternSeed ?? 7, extent });
    let mode = p.patternMode;
    if (mode === 'perforate' && !info.network) {
      warnings.push(`${info.label} is not a connected web, so it cannot be perforated without loose pieces; it is engraved instead.`);
      mode = 'engrave';
    }
    patternRegion = cleanRegion(wasm, pat.intersect(decoRegion), 0.05, 0.4, FIELD_PATTERNS.has(p.pattern) ? 4 : 12);
    const wanted = p.patternDepth ?? 0.6;
    const depth = Math.min(wanted, B - MIN_FLOOR);
    if (mode !== 'emboss' && mode !== 'perforate' && depth < wanted - 1e-6) warnings.push(`Pattern depth limited to ${depth.toFixed(2)} mm to keep a ${MIN_FLOOR} mm floor.`);
    const color = a.accentTargets.pattern ? a.accent : a.primary;
    if (mode === 'perforate') {
      // holes are the cells between the web lines, kept off the cavity's floor fillet; slivers are dropped
      const fil = Math.min(e + clr, 3) + 1.2;
      const safe = rrect(wasm, Wc - 2 * fil, Hc - 2 * fil, Math.max(1, R + clr - fil) + 0.613, q);
      const cells = cleanRegion(wasm, decoRegion.subtract(pat).intersect(safe)).decompose().filter((h) => h.area() >= 3);
      if (cells.length) {
        const holes = wasm.CrossSection.union(cells);
        cuts.push(prism(holes, -B - 1, 0.5));
        backOpenings = backOpenings.add(holes);
        patternRegion = holes;
      }
    } else if (mode === 'engrave' || (mode === 'inlay' && color.toLowerCase() === primary)) {
      cuts.push(prism(patternRegion, -B - 1, -B + depth));
      maxFloorRecess = Math.max(maxFloorRecess, depth);
    } else if (mode === 'inlay') {
      inlayCuts.push(prism(patternRegion, -B - 1, -B + depth));
      positives.push({ id: 'pattern', role: 'inlay', region: 'back', label: 'Pattern', color, exact: prism(patternRegion, -B, -B + depth), overlap: prism(patternRegion, -B, -B + depth), inlay: true });
      maxFloorRecess = Math.max(maxFloorRecess, depth);
    } else {
      const h = Math.min(wanted, 1.5);
      positives.push({ id: 'pattern', role: 'accent', region: 'back', label: 'Pattern', color, exact: prism(patternRegion, -B - h, -B), overlap: prism(patternRegion, -B - h, -B + 0.3) });
    }
  }
  if (p.texture !== 'none') {
    const tex =
      p.texture === 'ribs' ? stripes(wasm, 0, 3, 1.2, extent)
        : p.texture === 'dots' ? dotGrid(wasm, 3, 1.4, extent, 12)
          : stripes(wasm, 60, 3.5, 0.8, extent).add(stripes(wasm, -60, 3.5, 0.8, extent));
    const depth = Math.min(p.textureDepth, B - MIN_FLOOR);
    let region = tex.intersect(decoRegion);
    if (patternRegion) region = region.subtract(patternRegion.offset(0.6, 'Round'));
    cuts.push(prism(region, -B - 1, -B + depth));
    maxFloorRecess = Math.max(maxFloorRecess, depth);
  }

  // ---------- Corner reinforcement (rugged bumpers) ----------
  if (p.cornerReinforcement > 0.05) {
    const cr = p.cornerReinforcement;
    // radius offset so the corner arcs are not concentric with the shell's (avoids coincident hull edges on the bed plane)
    const big = exact
      ? roundedSlab(wasm, q, { w: 0, h: 0, r: 0, box: [-d.xL - cr, d.xR + cr, -d.yB - cr, d.yT + cr], corners: mapCorners(d.outerCorners, (r) => r + cr * 1.35 + 0.11), z0: -B, z1: zTop, eb: ebOuter + cr * 0.5, et: etOuter + cr * 0.3, profile: p.edgeShape })
      : roundedSlab(wasm, q, { w: Wo + 2 * cr, h: Ho + 2 * cr, r: Ro + cr * 1.35 + 0.11, z0: -B, z1: zTop, eb: ebOuter + cr * 0.5, et: etOuter + cr * 0.3, profile: p.edgeShape });
    const s = Ro + 7.0137; // irrational-ish offset: box faces must not land on the shell's hull vertices
    const { xL, xR, yT, yB } = d, fx = exact ? 2 * Math.max(xL, xR) : Wo, fy = exact ? 2 * Math.max(yT, yB) : Ho;
    const corners = wasm.Manifold.union([
      box(wasm, [xR - s, yT - s, -B - 1], [fx, fy, zTop + 1]),
      box(wasm, [-fx, yT - s, -B - 1], [-xL + s, fy, zTop + 1]),
      box(wasm, [xR - s, -fy, -B - 1], [fx, -yB + s, zTop + 1]),
      box(wasm, [-fx, -fy, -B - 1], [-xL + s, -yB + s, zTop + 1]),
    ]);
    const raw = big.intersect(corners);
    positives.push({ id: 'bumpers', role: 'accent', region: 'case', label: 'Corner bumpers', color: a.accentTargets.bumpers ? a.accent : a.primary, exact: raw.subtract(outer), overlap: raw });
  }

  // ---------- Assemble ----------
  // ---------- Accessories: lanyard tab (flat loop on the bed plane, so it prints without supports) ----------
  for (const acc of accessories) {
    if (acc.kind !== 'lanyard-tab') continue;
    const sx = acc.anchor === 'left' ? 1 : -1; // back-frame left = front-frame +x
    const w = acc.hole + 6;
    const x = sx * ((sx > 0 ? d.xR : d.xL) - Math.max(Ro, w / 2 + 2));
    // The tab must not share the shell's flat bottom face (coplanar overlap -> non-manifold edges): with a rounded
    // bottom edge it ends inside the rounding; with a flat edge it is lifted by a negligible 0.014 mm instead.
    const rounded = ebOuter > 1;
    const overlap = rounded ? ebOuter * 0.7 + 0.0137 : 4;
    const z0 = rounded ? -B : -B + 0.0137;
    const th = Math.min(acc.thickness, B + zTop - 0.5);
    const tab = rrect(wasm, w, acc.length + overlap, Math.min(w / 2, 3), q, x, -d.yB - acc.length / 2 + overlap / 2);
    const hole = wasm.CrossSection.circle(acc.hole / 2, q.circle).translate([x, -d.yB - acc.length + acc.hole / 2 + 2]);
    adds.push(prism(tab.subtract(hole), z0, -B + th));
    helpers.push({ id: `acc-${acc.id}`, role: 'helper', region: 'case', color: '#3a6df0', printable: false, label: 'Lanyard hole', m: prism(hole, -B - 0.2, -B + th + 0.2) });
  }

  const bodyPos: M[] = [outer, ...adds];
  const separate: Positive[] = [];
  for (const pos of positives) {
    if (!pos.inlay && pos.color.toLowerCase() === primary) bodyPos.push(pos.overlap);
    else separate.push(pos);
  }
  const cutSolid = wasm.Manifold.union(cuts);
  const cutWithInlays = inlayCuts.length ? cutSolid.add(wasm.Manifold.union(inlayCuts)) : cutSolid;
  const bodyUnion = wasm.Manifold.union(bodyPos);
  const body = bodyUnion.subtract(cutWithInlays);

  const parts: BuiltPart[] = [{ id: 'body', role: 'body', region: 'case', color: a.primary, printable: true, label: 'Case body', m: body }];
  for (const pos of separate) {
    const m = pos.inlay ? pos.exact : pos.exact.subtract(cutWithInlays);
    if (m.isEmpty()) continue;
    parts.push({ id: pos.id, role: pos.role, region: pos.region, layerId: pos.layerId, color: pos.color, printable: true, label: pos.label, m });
  }
  for (const ac of assembly?.components ?? []) {
    if (edgeBreaks.length) ac.m = ac.m.subtract(wasm.Manifold.union(edgeBreaks));
    if (!ac.m.isEmpty()) parts.push({ id: `component-${ac.id}`, role: 'accent', region: 'camera', componentId: ac.id, color: ac.color, printable: true, label: ac.name, m: ac.m });
  }
  parts.push(...helpers);

  // single solid for STL / validation: inlay regions stay solid, everything else cut once
  const nonInlay = separate.filter((s) => !s.inlay).map((s) => s.overlap);
  const combined = (nonInlay.length ? bodyUnion.add(wasm.Manifold.union(nonInlay)) : bodyUnion).subtract(cutSolid);

  // ---------- Phone (visual reference only) ----------
  const pb = phone.body;
  const phoneBody = exact || pb.sideCurve || pb.screenCurve
    ? roundedSlab(wasm, q, { w: W, h: H, r: R, corners: d.corners, z0: 0, z1: T, eb: pb.backEdge ?? e, et: pb.frontEdge ?? e, profile: 'rounded', bulge: pb.sideCurve, topLongExtra: pb.screenCurve })
    : roundedSlab(wasm, q, { w: W, h: H, r: R, z0: 0, z1: T, eb: e, et: e, profile: 'rounded' });
  // camera island plateau + individual lens rings reaching the full bump height (visual)
  const rings = cam.layout === 'rings';
  const plateau = rings ? 0 : cam.plateau ?? (cam.bump > 1 ? cam.bump - 0.6 : cam.bump);
  const shaped = !!phone.extraIslands?.length || !!cam.shape || !!cam.rotation || [...(cam.lenses ?? [])].some((l) => l.shape && l.shape !== 'circle');
  const bump = shaped
    ? wasm.Manifold.union(layout.components.filter((x) => (x.kind === 'module' || x.kind === 'lens') && x.protrusion > 0.05).map((x) => prism(csOf(hwPoly(x)), -x.protrusion, x.kind === 'lens' ? -0.011 : 0.01)))
    : cam.bump > 0.05
    ? wasm.Manifold.union([
      ...(plateau > 0.01 ? [prism(rrect(wasm, cam.width, cam.height, cam.cornerRadius, q, -cam.u, cam.v), -plateau, 0.01)] : []),
      ...lensLayout(cam).map((l) => prism(wasm.CrossSection.circle(l.d / 2, q.circle).translate([-l.u, l.v]), -cam.bump, plateau > 0.01 ? -plateau + 0.01 : 0.01)),
    ])
    : null;
  // the phone's own side buttons (visual), so cutouts and covers line up with something real
  const phoneButtons = phone.buttons.filter((x) => x.side === 'left' || x.side === 'right').map((b) => {
    const s = b.side === 'right' ? 1 : -1;
    const bh = Math.min(b.height, T - 2 * e + 0.6);
    const x0 = s > 0 ? W / 2 - 0.4 : -W / 2 - 0.45;
    return sideSlotX(wasm, q, { x0, x1: x0 + 0.85, yc: H / 2 - b.fromTop, zc: T / 2, len: b.length, hz: Math.max(1, bh), r: Math.max(1, bh) / 2 - 0.01 });
  });
  const phoneSolid = wasm.Manifold.union([phoneBody, ...(bump ? [bump] : []), ...phoneButtons]);
  parts.push({ id: 'phone', role: 'phone', color: '#1c1d21', printable: false, label: `${phone.brand} ${phone.model}`, m: phoneSolid });

  // Collapse sub-micron edges left by tiny clipped slivers (patterns, text near openings). Manifold keeps the mesh
  // manifold, but such edges collapse into duplicate vertices once positions are stored as float32 (STL / 3MF).
  const EPS = 0.005;
  const MIN_BODY = 1e-3; // mm³
  // Bodies without volume (a texture cut grazing a pattern edge can leave a 0.02 mm sliver) are not material: they are
  // dropped instead of counting as a part that floats free of the case.
  const solid = (m: M) => { const all = m.decompose(); const keep = all.filter((x) => x.volume() >= MIN_BODY); return keep.length === all.length ? m : wasm.Manifold.compose(keep); };
  for (const part of parts) if (part.printable) part.m = solid(part.m.simplify(EPS));
  for (const ac of assembly?.components ?? []) ac.m = parts.find((x) => x.componentId === ac.id)?.m ?? ac.m;
  for (const ac of assembly?.components ?? []) {
    if (ac.height <= 0.05) continue;
    const ids = new Set(ac.openingIds);
    // a secondary contour stands up around its lenses only; next to a flash or sensor in the same part it stays flush
    const own = layout.openings.filter((o) => ids.has(o.id) && (ac.type !== 'secondary-contour' || o.kind === 'lens' || o.kind === 'combined' || o.kind === 'module'));
    const bb = ac.m.boundingBox();
    const plate = separateLenses && ac.type !== 'secondary-contour';
    if (own.length) intended.push({ id: ac.id, label: ac.name, openings: own, top: bb.min[2], base: plate ? plateBase() : -B, part: true, back: B });
    if (plate && ac.type === 'main-contour') intendPocketWall();
  }
  const finished = [combined, ...(assembly?.components.map((x) => x.m) ?? [])];
  const cameraContours = measureContours(wasm, finished.length > 1 ? wasm.Manifold.union(finished) : finished[0], intended, layout.openings, csOf, shoulderGrowth, layout.components.filter((x) => x.kind === 'flash'));
  return { parts, assembly, combined: solid(combined.simplify(EPS)), layerReports, backOpenings, maxFloorRecess, cameraLipHeight, cameraClippedArea, cameraSeparate: separateLenses, cameraPocketDepth: pocketDepth, camera: layout, cameraContours, warnings };
}

interface Positive {
  id: string;
  role: BuiltPart['role'];
  region?: BuiltPart['region'];
  layerId?: string;
  label: string;
  color: string;
  exact: M;
  overlap: M;
  inlay?: boolean;
}

export interface Intended { id: string; label: string; openings: CameraLayoutResult['openings']; top: number; base: number;
  /** the openings are not part of the layout: count the whole band, whatever layout opening lies next to it */
  alone?: boolean;
  /** a separate part, and the thickness of the back it stands on */
  part?: boolean; back?: number }

/**
 * Checks that every raised camera contour exists in the finished solids as designed: a band two printed lines wide (0.05 to
 * 0.8 mm from the openings it surrounds) must be material all round, at the base of the contour and at its top. Space a
 * neighbouring opening needs (up to 1.1 mm around it) is not counted. A watertight mesh alone does not show a missing piece.
 */
export function measureContours(wasm: Wasm, solid: M, list: Intended[], all: CameraLayoutResult['openings'], csOf: (o: Vec2[]) => CS, growth: number, flashes: CameraLayoutResult['components'] = []): ContourReport[] {
  return list.map((c) => {
    const own = wasm.CrossSection.union(c.openings.map((o) => csOf(o.outline)));
    const ids = new Set(c.openings.map((o) => o.id));
    const others = all.filter((o) => !ids.has(o.id) && o.kind !== 'microphone').map((o) => csOf(o.outline).offset(1.1, 'Round', 2, 48));
    let band = own.offset(0.8, 'Round', 2, 72).subtract(own.offset(0.05, 'Round', 2, 72));
    if (others.length && !c.alone) band = band.subtract(wasm.CrossSection.union(others));
    const h = c.base - c.top;
    const at = (z: number, ring = band) => { const total = ring.area(); return total > 0.01 ? solid.slice(z).intersect(ring).area() / total : 1; };
    // a plate with one hole per lens can have the flash hole in it: the 45° bevel for its light is cut on purpose. Beside a
    // single opening the cone is still inside the flash hole at this height, so it hides nothing there.
    const zb = c.base - Math.min(0.3, h / 2);
    // Separate parts are bevelled from the edge of the flash hole (assembly/plan.ts), the body from its centre.
    const lit = flashes.map((f) => {
      const hole = all.find((o) => o.kind === 'flash' && o.componentIds.includes(f.id));
      const edge = hole && c.part ? Math.max(hole.width, hole.height) / 2 + (-zb - c.back!) * 1.03 + 0.04 : 0;
      return wasm.CrossSection.circle(Math.max(0.01, (-zb - f.protrusion) * 1.03, edge), 48).translate([-f.center[0], f.center[1]]);
    });
    const coverage = at(zb, lit.length ? band.subtract(wasm.CrossSection.union(lit)) : band), topCoverage = at(c.top + Math.min(0.1, h / 4));
    return { id: c.id, label: c.label, coverage, topCoverage, closed: coverage >= CONTOUR_COMPLETE, growth, height: h };
  });
}
