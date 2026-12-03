/**
 * Parametric, material-aware case generation with Manifold (exact mesh booleans).
 * Must be called inside `scoped()`; returns live Manifold objects owned by that scope.
 */
import type { CS, M, Wasm } from './manifold';
import { box, prism, roundedSlab, rrect, sideSlotX, sideSlotY, type Quality, type Vec2 } from './shapes';
import { cameraOutline, lensHolesCS, lensLayout } from './camera';
import type { Dimensions } from './construction';
import type { Design, ImageLayer, Layer, QRLayer, ShapeLayer, TextLayer } from '@/types/design';
import { localToFront, qrPolygons, shapeOutline } from './vector';
import type { PhoneProfile } from '@/types/profiles';
import type { ResolvedConstruction } from '@/types/engine';
import { textToPolygons, getFont, type Poly } from '@/engine/text/text';
import { imageToRegions } from '@/engine/images/raster';
import { fontKey } from '@/data/fonts';
import { FIELD_PATTERNS, PATTERN_INFO, cleanRegion, dropSlivers, dotGrid, hexCells, patternRegion as makePattern, stripes } from './patterns';

export interface BuiltPart {
  id: string;
  role: 'body' | 'accent' | 'inlay' | 'emboss' | 'phone' | 'helper';
  region?: 'camera' | 'buttons' | 'relief' | 'case' | 'back';
  layerId?: string;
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
  /** the complete printable solid (all printable parts, inlays filled) */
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
  warnings: string[];
}

interface Ctx {
  wasm: Wasm;
  q: Quality;
  d: Dimensions;
  design: Design;
  phone: PhoneProfile;
  k: ResolvedConstruction;
}

const MIN_FLOOR = 0.6;

function csFromPolys(wasm: Wasm, polys: Poly[], fill: 'NonZero' | 'EvenOdd' = 'NonZero'): CS {
  if (!polys.length) return emptyCS(wasm);
  return wasm.CrossSection.ofPolygons(polys as unknown as Vec2[][], fill);
}

/** Empty cross-section. Zero-size primitives and empty polygon lists are rejected by Manifold, so subtract a shape from itself. */
function emptyCS(wasm: Wasm): CS {
  const sq = wasm.CrossSection.square(1);
  return sq.subtract(sq);
}

/** front-frame camera rectangle grown by `grow` */
function cameraCS(c: Ctx, grow: number): CS {
  const cam = c.phone.camera;
  return rrect(c.wasm, cam.width + 2 * grow, cam.height + 2 * grow, cam.cornerRadius + grow, c.q, -cam.u, cam.v);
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
): CaseBuild {
  const c: Ctx = { wasm, q, d, design, phone, k };
  const p = design.params;
  const a = design.appearance;
  const warnings: string[] = [];
  const { W, H, T, R, e, c: clr, Wc, Hc, Wo, Ho, Ro, B, t, zTop } = d;
  const ebOuter = p.edgeShape === 'flat' ? 0.3 : Math.min(B + 1.2, 2.4);
  const etOuter = p.edgeShape === 'flat' ? 0.3 : Math.min(1.2, p.screenLip + t * 0.5);

  // ---------- Shell ----------
  const outer = roundedSlab(wasm, q, { w: Wo, h: Ho, r: Ro, z0: -B, z1: zTop, eb: ebOuter, et: etOuter, profile: p.edgeShape });
  const cavity = roundedSlab(wasm, q, { w: Wc, h: Hc, r: R + clr, z0: 0, z1: d.zCav, eb: Math.min(e + clr, 3), et: Math.min(e + clr, 3), profile: 'rounded' });
  const ov = d.lipOverhang;
  // Corner radius deliberately NOT concentric with the cavity's hull slices (R - ov would share arc
  // centres and vertex rays with them, making the boolean cut exactly along hull edges → pinches).
  const opening = prism(rrect(wasm, W - 2 * ov, H - 2 * ov, Math.max(1, R - ov * 0.6 + 0.137), q), T * 0.5, zTop + 1);

  const cuts: M[] = [cavity, opening];
  const adds: M[] = [];
  const helpers: BuiltPart[] = [];
  let maxFloorRecess = 0;

  // ---------- Camera ----------
  // Single opening: the chosen shape (always enclosing island + clearance) is cut through the back and a
  // raised lip follows it. Separate lenses: the island sits in an inner pocket and only the lenses are
  // opened; where the back is too thin to cover the pocket, a raised surround plate is added outside.
  const cam = phone.camera;
  const shape = p.cameraShape ?? 'match';
  const separateLenses = p.cameraOpening === 'separate';
  /** camera lens protector allowance (Precision Fit): raises the lip / pocket and widens lens holes */
  const camProt = design.fit?.cameraProtector ?? 0;
  const flatSafe = flatBack(c, ebOuter).offset(-0.3137, 'Round');
  // the raised lip/plate is clipped to a DIFFERENT boundary than the opening, so their trimmed walls never
  // coincide (coincident walls produce non-manifold edges in the exported mesh)
  const lipClip = flatBack(c, ebOuter).offset(-0.5371, 'Round');
  const islandClear = cameraCS(c, p.cameraClearance);
  const openingOutline = shape === 'match' ? islandClear : cameraOutline(wasm, q, cam, shape, p.cameraClearance, p.cameraCornerRadius);
  /** outline of the raised lip / surround; also the keep-out area for patterns and layers */
  const surroundOutline = shape === 'match' ? cameraCS(c, p.cameraClearance + p.cameraRingWidth) : openingOutline.offset(p.cameraRingWidth, 'Round', 2, q.circle);
  let camHoleCS: CS;
  /** what the camera occupies on the inside of the back (keep-out for the magnet recess) */
  let cameraInner: CS;
  let cameraLipHeight: number;
  let cameraClippedArea = 0;
  let pocketDepth = 0;
  if (!separateLenses) {
    // never cut into the rounded edge, but always keep the island itself clear
    // Trim large shapes so they stop before the cavity's floor fillet (where the floor curves up to hug the
    // phone's rounded back edge): cutting into it leaves paper-thin, non-manifold slivers. The trim corners
    // are also not concentric with the shell's (shared arc centres cut along existing hull edges).
    const fil = Math.min(e + clr, 3) + 0.4;
    const holeClip = rrect(wasm, Wc - 2 * fil, Hc - 2 * fil, Math.max(1, R + clr - fil) + 0.613, q);
    // the island is kept fully open even past the trim line; its outline is grown by an off-grid epsilon so the
    // seam between trim line and island never coincides with existing hull edges (non-manifold slivers)
    camHoleCS = shape === 'match' ? islandClear : openingOutline.intersect(holeClip).add(islandClear.offset(0.0173, 'Round', 2, q.circle));
    cameraClippedArea = Math.max(0, openingOutline.area() - camHoleCS.area());
    cuts.push(prism(camHoleCS, -B - 20, 0.5));
    cameraInner = camHoleCS;
    cameraLipHeight = Math.max(0, cam.bump + camProt - B + p.cameraProtection);
  } else {
    // island phones: the whole plate sits in one pocket; ring phones: one round pocket per lens
    const pocket = cam.layout === 'rings'
      ? lensHolesCS(wasm, q, lensLayout(cam), Math.min(p.cameraClearance, 0.6) + camProt)
      : cameraCS(c, Math.min(p.cameraClearance, 0.6));
    pocketDepth = cam.bump + camProt + 0.2;
    cuts.push(prism(pocket, -pocketDepth, 0.5));
    camHoleCS = lensHolesCS(wasm, q, lensLayout(cam), camProt > 0 ? 1.0 : 0.6);
    cuts.push(prism(camHoleCS, -B - 20, 0.5));
    cameraInner = pocket.add(camHoleCS);
    // plate thick enough to leave 0.8 mm over the pocket, plus the user's lens protection
    cameraLipHeight = Math.max(0, pocketDepth + 0.8 - B) + p.cameraProtection;
    if (pocketDepth > B - 0.3) cameraClippedArea = pocket.subtract(surroundOutline.intersect(lipClip)).area();
  }

  // ---------- Flash / sensor / rear-mic openings ----------
  // Features outside the camera opening get their own round hole, so the case never covers a flash or sensor.
  const feats = phone.backFeatures ?? [];
  if (feats.length) {
    const featCS = wasm.CrossSection.union(feats.map((f) => wasm.CrossSection.circle(f.d / 2 + (f.kind === 'microphone' ? 0.6 : 0.5), q.circle).translate([-f.u, f.v])));
    const outside = featCS.subtract(camHoleCS.offset(0.05, 'Round'));
    if (outside.area() > 0.5) {
      cuts.push(prism(featCS, -B - 20, 0.5));
      camHoleCS = camHoleCS.add(featCS);
      cameraInner = cameraInner.add(featCS);
    }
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
    const s = b.side === 'right' ? 1 : -1;
    const yc = H / 2 - b.fromTop;
    if (reliefCovers(b.side, yc)) continue; // already fully open
    const hz = Math.min(b.height + 1.6, T + clr - 0.6);
    if (k.buttons === 'cutouts') {
      const x0 = s > 0 ? Wc / 2 - 1 : -Wo / 2 - 1;
      buttonCuts.push(sideSlotX(wasm, q, { x0, x1: x0 + t + 2, yc, zc: T / 2, len: b.length + 2, hz, r: hz / 2 - 0.01 }));
    } else {
      const skin = Math.max(0.8, t * 0.45);
      const pocket = t - skin;
      if (pocket > 0.1) {
        const x0 = s > 0 ? Wc / 2 - 0.5 : -Wc / 2 - pocket;
        buttonCuts.push(sideSlotX(wasm, q, { x0, x1: x0 + pocket + 0.5, yc, zc: T / 2, len: b.length + 1, hz: hz - 0.6, r: (hz - 0.6) / 2 - 0.01 }));
      }
      // Raised, bevelled pad covering the whole button: a full-size base step plus a smaller crown,
      // limited to the flat part of the outer wall so it never runs onto the rounded edges.
      const flatLo = -B + ebOuter, flatHi = zTop - etOuter;
      const padH = Math.max(1.6, Math.min(b.height + 1.2, 2 * Math.min(T / 2 - flatLo, flatHi - T / 2) - 0.3));
      const padL = b.length + 2;
      const base = s > 0 ? Wo / 2 - 0.3 : -Wo / 2 - 0.5;
      nubs.push(sideSlotX(wasm, q, { x0: base, x1: base + 0.8, yc, zc: T / 2, len: padL, hz: padH, r: padH / 2 - 0.01 }));
      const crown = s > 0 ? Wo / 2 + 0.4 : -Wo / 2 - 0.85;
      nubs.push(sideSlotX(wasm, q, { x0: crown, x1: crown + 0.45, yc, zc: T / 2, len: padL - 1.2, hz: padH - 0.8, r: (padH - 0.8) / 2 - 0.01 }));
    }
  }
  cuts.push(...buttonCuts);

  // ---------- Bottom ports ----------
  for (const f of phone.bottom) {
    const hz = Math.min(f.height + 1.2, T + clr - 0.4);
    cuts.push(sideSlotY(wasm, q, { y0: -Ho / 2 - 1, y1: -Hc / 2 + 1, xc: f.x, zc: T / 2, len: f.width + 1.6, hz, r: hz / 2 - 0.01 }));
    if (f.kind === 'usb-c') {
      // counterbore for cable overmolds (12.5 × 6.5 mm typical USB-C plug housing)
      const cb = Math.min(6.5, T + clr + B - 0.8);
      cuts.push(sideSlotY(wasm, q, { y0: -Ho / 2 - 1, y1: -Ho / 2 + Math.max(0.4, t - 0.8), xc: f.x, zc: T / 2, len: 12.5, hz: cb, r: cb / 2 - 0.01 }));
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
    const x0 = sg > 0 ? Wc / 2 - 1.5 : -Wo / 2 - 1;
    const slot = sideSlotX(wasm, q, { x0, x1: x0 + t + 2.5, yc: (s.y0 + s.y1) / 2, zc: s.zFrom + hz / 2, len, hz, r: Math.min(design.construction.relief.edgeRadius, len / 2 - 0.1, hz / 2 - 0.1) });
    cuts.push(slot);
    helpers.push({ id: `relief-${s.side}-${s.y0.toFixed(0)}`, role: 'helper', region: 'relief', color: '#ff7a1a', printable: false, label: 'Removal relief', m: slot.intersect(box(wasm, [sg > 0 ? Wc / 2 : -Wo / 2, -Ho, -B], [sg > 0 ? Wo / 2 : -Wc / 2, Ho, zTop])) });
    if (design.construction.relief.reinforcement) {
      for (const yEnd of [s.y0 - 4, s.y1 + 4]) {
        const rx0 = sg > 0 ? Wo / 2 - 0.4 : -Wo / 2 - 0.8;
        adds.push(sideSlotX(wasm, q, { x0: rx0, x1: rx0 + 1.2, yc: yEnd, zc: (Math.max(0, s.zFrom - 1) + zTop - 0.6) / 2, len: 7, hz: Math.max(2, zTop - 0.6 - Math.max(0, s.zFrom - 1)), r: 1 }));
      }
    }
  }
  if (k.lip === 'partial') {
    const keep = R + 8;
    if (H / 2 - keep > 5) cuts.push(box(wasm, [-Wc / 2, -(H / 2 - keep), T * 0.4], [Wc / 2, H / 2 - keep, zTop + 1]));
  }
  if (k.mode === 'rigid' && design.construction.relief.notch) {
    // finger notch on the side opposite the (first) relief, avoiding buttons on that side
    const reliefSide = k.reliefSpans[0]?.side ?? 'left';
    const side: 'left' | 'right' = k.relief === 'both' ? reliefSide : reliefSide === 'left' ? 'right' : 'left';
    const sg = side === 'right' ? 1 : -1;
    const busy = phone.buttons.filter((b) => b.side === side).map((b) => [H / 2 - b.fromTop - b.length / 2 - 4, H / 2 - b.fromTop + b.length / 2 + 4]);
    const w = design.construction.relief.notchWidth;
    const candidates = [-H * 0.18, -H * 0.3, H * 0.05, -H * 0.05];
    const y = candidates.find((cy) => busy.every(([lo, hi]) => cy + w / 2 < lo || cy - w / 2 > hi)) ?? -H * 0.3;
    const dip = Math.min(w / 2, zTop - T * 0.45);
    const notch = wasm.Manifold.cylinder(t + 4, 1, 1, q.circle, true).scale([dip, w / 2, 1]).rotate([0, 90, 0]).translate([sg * (Wo / 2 - t / 2), y, zTop]);
    cuts.push(notch);
    helpers.push({ id: 'notch', role: 'helper', region: 'relief', color: '#ff7a1a', printable: false, label: 'Removal notch', m: notch.intersect(box(wasm, [-Wo, -Ho, -B], [Wo, Ho, zTop])) });
  }

  // ---------- Grip ribs ----------
  if (p.grip === 'ribs') {
    const busy = [...phone.buttons.map((b) => ({ side: b.side, y0: H / 2 - b.fromTop - b.length / 2 - 3, y1: H / 2 - b.fromTop + b.length / 2 + 3 })), ...k.reliefSpans.map((s) => ({ side: s.side, y0: s.y0 - 6, y1: s.y1 + 6 }))];
    for (const side of ['left', 'right'] as const) {
      const sg = side === 'right' ? 1 : -1;
      for (let y = -H / 3; y <= H / 3; y += 2.6) {
        if (busy.some((b) => b.side === side && y >= b.y0 && y <= b.y1)) continue;
        const x0 = sg > 0 ? Wo / 2 - 0.45 : -Wo / 2 - 1;
        cuts.push(box(wasm, [x0, y - 0.55, T * 0.2], [x0 + 1.45, y + 0.55, T * 0.8]));
      }
    }
  }

  // ---------- Magnet ring recess (inside of the back) ----------
  if (p.magnetRecessDepth > 0 && design.style !== 'bumper' && design.style !== 'lattice') {
    const [mu, mv] = phone.magnetCenter ?? [0, 0];
    const depth = Math.min(p.magnetRecessDepth, B - MIN_FLOOR);
    if (depth > 0.1) {
      const ring = wasm.CrossSection.circle(28.5, q.circle).subtract(wasm.CrossSection.circle(22.5, q.circle)).translate([-mu, mv]);
      cuts.push(prism(ring.subtract(cameraInner.offset(1.5, 'Round')), -depth, 0.5));
      maxFloorRecess = Math.max(maxFloorRecess, depth);
    }
    if (depth < p.magnetRecessDepth) warnings.push(`Magnet recess limited to ${depth.toFixed(2)} mm to keep a ${MIN_FLOOR} mm floor.`);
  }

  // ---------- Positive features (accents, embosses, inlays) ----------
  // Every positive keeps an `exact` shape (its own coloured part, disjoint from the body) and an
  // `overlap` shape (extends into the body) used when it is merged with the body or into the combined
  // printable solid. The combined solid is built as ONE union of uncut positives followed by ONE
  // subtraction, so separately cut walls never coincide (no sliver / pinch edges in STL exports).
  const positives: Positive[] = [];
  const inlayCuts: M[] = [];
  const primary = a.primary.toLowerCase();

  if (cameraLipHeight > 0.05) {
    // Single opening: a lip ring whose inner edge extends 0.5 mm into the hole (the hole cutter trims it, so
    // no faces coincide). Separate lenses: a full plate over the pocket (the lens holes are cut through it).
    // Both are clipped to the flat part of the back so they never run onto the rounded edge or a corner bumper.
    const inner = shape === 'match' ? cameraCS(c, Math.max(0.05, p.cameraClearance - 0.5)) : openingOutline.offset(-0.5, 'Round', 2, q.circle);
    const ringCS = (separateLenses ? surroundOutline : surroundOutline.subtract(inner)).intersect(lipClip).simplify(0.01);
    positives.push({ id: 'camera-ring', role: 'accent', region: 'camera', label: separateLenses ? 'Camera surround' : 'Camera lip', color: a.accentTargets.camera ? a.accent : a.primary,
      exact: prism(ringCS, -B - cameraLipHeight, -B), overlap: prism(ringCS, -B - cameraLipHeight, -B + 0.4) });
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
    const big = roundedSlab(wasm, q, { w: Wo + 2 * cr, h: Ho + 2 * cr, r: Ro + cr * 1.35 + 0.11, z0: -B, z1: zTop, eb: ebOuter + cr * 0.5, et: etOuter + cr * 0.3, profile: p.edgeShape });
    const s = Ro + 7.0137; // irrational-ish offset: box faces must not land on the shell's hull vertices
    const corners = wasm.Manifold.union([
      box(wasm, [Wo / 2 - s, Ho / 2 - s, -B - 1], [Wo, Ho, zTop + 1]),
      box(wasm, [-Wo, Ho / 2 - s, -B - 1], [-Wo / 2 + s, Ho, zTop + 1]),
      box(wasm, [Wo / 2 - s, -Ho, -B - 1], [Wo, -Ho / 2 + s, zTop + 1]),
      box(wasm, [-Wo, -Ho, -B - 1], [-Wo / 2 + s, -Ho / 2 + s, zTop + 1]),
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
    const x = sx * (Wo / 2 - Math.max(Ro, w / 2 + 2));
    // The tab must not share the shell's flat bottom face (coplanar overlap -> non-manifold edges): with a rounded
    // bottom edge it ends inside the rounding; with a flat edge it is lifted by a negligible 0.014 mm instead.
    const rounded = ebOuter > 1;
    const overlap = rounded ? ebOuter * 0.7 + 0.0137 : 4;
    const z0 = rounded ? -B : -B + 0.0137;
    const th = Math.min(acc.thickness, B + zTop - 0.5);
    const tab = rrect(wasm, w, acc.length + overlap, Math.min(w / 2, 3), q, x, -Ho / 2 - acc.length / 2 + overlap / 2);
    const hole = wasm.CrossSection.circle(acc.hole / 2, q.circle).translate([x, -Ho / 2 - acc.length + acc.hole / 2 + 2]);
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
  parts.push(...helpers);

  // single solid for STL / validation: inlay regions stay solid, everything else cut once
  const nonInlay = separate.filter((s) => !s.inlay).map((s) => s.overlap);
  const combined = (nonInlay.length ? bodyUnion.add(wasm.Manifold.union(nonInlay)) : bodyUnion).subtract(cutSolid);

  // ---------- Phone (visual reference only) ----------
  const phoneBody = roundedSlab(wasm, q, { w: W, h: H, r: R, z0: 0, z1: T, eb: e, et: e, profile: 'rounded' });
  // camera island plateau + individual lens rings reaching the full bump height (visual)
  const rings = cam.layout === 'rings';
  const plateau = rings ? 0 : cam.plateau ?? (cam.bump > 1 ? cam.bump - 0.6 : cam.bump);
  const bump = cam.bump > 0.05
    ? wasm.Manifold.union([
      ...(plateau > 0.01 ? [prism(rrect(wasm, cam.width, cam.height, cam.cornerRadius, q, -cam.u, cam.v), -plateau, 0.01)] : []),
      ...lensLayout(cam).map((l) => prism(wasm.CrossSection.circle(l.d / 2, q.circle).translate([-l.u, l.v]), -cam.bump, plateau > 0.01 ? -plateau + 0.01 : 0.01)),
    ])
    : null;
  // the phone's own side buttons (visual), so cutouts and covers line up with something real
  const phoneButtons = phone.buttons.map((b) => {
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
  for (const part of parts) if (part.printable) part.m = part.m.simplify(EPS);
  return { parts, combined: combined.simplify(EPS), layerReports, backOpenings, maxFloorRecess, cameraLipHeight, cameraClippedArea, cameraSeparate: separateLenses, cameraPocketDepth: pocketDepth, warnings };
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
