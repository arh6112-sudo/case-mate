/**
 * Material-aware construction rules.
 *
 *   The phone determines the dimensions, the material determines the construction,
 *   the printer determines the manufacturing constraints, the user determines the design.
 *
 * This module turns (design, phone, material) into a ResolvedConstruction. It is pure logic,
 * so the same rules drive geometry generation, validation and the UI explanations.
 */
import { DEFAULT_FIT, type Design } from '@/types/design';
import type { MaterialProfile, PhoneProfile } from '@/types/profiles';
import type { ResolvedConstruction, SpringArm } from '@/types/engine';
import { MIN_RIGID_ENGAGEMENT, PRINT_TOLERANCE } from '../validation/mechanics';
import { planSpringArms } from './springArms';
import { mapCorners, maxCorner, sameCorners, type Corners } from './shapes';

/** The phone's plan-view radius per corner (custom phones may differ per corner). */
export const phoneCorners = (phone: PhoneProfile): Corners => phone.body.corners ?? sameCorners(phone.body.cornerRadius);
/** Rounding of the screen-side and back-side perimeter edges of the phone. */
export const phoneEdges = (phone: PhoneProfile) => ({ front: phone.body.frontEdge ?? phone.body.edgeRadius, back: phone.body.backEdge ?? phone.body.edgeRadius });

/** lips on the straight ends: share of the strain limit the end wall may use while the phone goes in */
const INSERTION_SHARE = 0.83;
/** share allowed where less would not even reach the overlap wanted (the limit the lip on all corners was built to) */
const INSERTION_SHARE_MAX = 0.95;
/** overlap wanted on a phone that has moved to the other end (mm) */
const END_HOLD = 0.2;

export interface Dimensions {
  W: number; H: number; T: number; R: number; e: number;
  /** smallest radial clearance per side (used for fit checks) */
  c: number;
  /** per-side clearance across the width / along the length / over the thickness */
  cx: number; cy: number; cz: number;
  /** height of the cavity (phone thickness + Z clearance + screen protector allowance) */
  zCav: number;
  /** cavity outer size (incl. clearance + shrink compensation) */
  Wc: number; Hc: number;
  Wo: number; Ho: number; Ro: number;
  B: number; t: number;
  /** top of the case */
  zTop: number;
  /** effective lip overhang after material limits */
  lipOverhang: number;
  shrink: number;
  /**
   * Exact shell (custom phones may have a different radius per corner and a different wall per side). Wo / Ho / Ro above
   * stay the SYMMETRIC conservative values (thinnest walls, largest radius) used for keep-out areas; the shell and every
   * feature cut through a wall use these.
   */
  corners: Corners;
  cavityCorners: Corners;
  outerCorners: Corners;
  walls: { left: number; right: number; top: number; bottom: number };
  /** outer faces, front frame: x = -xL … xR, y = -yB … yT */
  xL: number; xR: number; yT: number; yB: number;
  /** cavity edge rounding at the back (floor) and at the screen side */
  eBack: number; eFront: number;
}

export function computeDimensions(design: Design, phone: PhoneProfile, material: MaterialProfile, rigid: boolean): Dimensions {
  const { width: W, height: H, thickness: T, edgeRadius: e } = phone.body;
  const corners = phoneCorners(phone);
  const R = phone.body.corners ? maxCorner(corners) : phone.body.cornerRadius;
  const p = design.params;
  const f = design.fit ?? DEFAULT_FIT;
  const base = material.fitClearance + p.clearanceAdjust;
  // Precision Fit: independent per-side clearances plus the printer's dimensional compensation (XY only).
  const cx = Math.max(0, base + f.clearanceX + f.printerCompensation);
  const cy = Math.max(0, base + f.clearanceY + f.printerCompensation);
  const cz = Math.max(0, base + f.clearanceZ);
  const c = Math.min(cx, cy);
  const shrink = (f.shrinkageOverride ?? material.shrinkage) / 100;
  const Wc = (W + 2 * cx) * (1 + shrink);
  const Hc = (H + 2 * cy) * (1 + shrink);
  const zCav = T + cz + f.screenProtector;
  const sh = design.shell;
  const walls = { left: sh?.walls?.left ?? p.wall, right: sh?.walls?.right ?? p.wall, top: sh?.walls?.top ?? p.wall, bottom: sh?.walls?.bottom ?? p.wall };
  // the long walls carry the lip strain: the thicker one decides (validation/mechanics.ts)
  const t = sh?.walls ? Math.max(walls.left, walls.right) : p.wall;
  const tMin = Math.min(walls.left, walls.right, walls.top, walls.bottom);
  const B = p.back;
  const lipAuto = design.construction.lip === 'auto';
  const zTop = zCav + p.screenLip;
  // Automatic rigid lip: also keep the wall bending strain (1.5·t·o/L², see validation/mechanics.ts) within the material's
  // limit, which a fixed overhang exceeds on thin phones and thick walls.
  const strainLimit = Math.floor(((0.95 * material.allowableStrain * zTop * zTop) / (1.5 * t)) * 100) / 100;
  const lipOverhang = rigid && lipAuto ? Math.min(p.lipOverhang, material.maxLipOverhang, strainLimit) : p.lipOverhang;
  const extra = sh?.innerCornerExtra ?? 0;
  const cavityCorners = mapCorners(corners, (r) => r + c + extra);
  const outerCorners = sh?.outerCorner !== undefined ? sameCorners(sh.outerCorner) : mapCorners(cavityCorners, (r) => r - extra + tMin);
  const edges = phoneEdges(phone);
  return {
    W, H, T, R, e, c, cx, cy, cz, zCav, Wc, Hc,
    Wo: Wc + 2 * (sh?.walls ? tMin : t), Ho: Hc + 2 * (sh?.walls ? tMin : t), Ro: (sh?.outerCorner !== undefined ? Math.max(sh.outerCorner, R + c + tMin) : R + c + (sh?.walls ? tMin : t)) + extra,
    B, t,
    zTop,
    lipOverhang,
    shrink,
    corners, cavityCorners, outerCorners, walls,
    xL: Wc / 2 + walls.left, xR: Wc / 2 + walls.right, yT: Hc / 2 + walls.top, yB: Hc / 2 + walls.bottom,
    eBack: Math.min(edges.back + c, 3), eFront: Math.min(edges.front + c, 3),
  };
}

const VOLUME_KINDS = new Set(['volume-up', 'volume-down', 'volume-rocker']);
const POWER_KINDS = new Set(['power']);

export function buttonSpans(phone: PhoneProfile, kinds: Set<string>) {
  const H = phone.body.height;
  const spans: { side: 'left' | 'right'; y0: number; y1: number }[] = [];
  for (const side of ['left', 'right'] as const) {
    const bs = phone.buttons.filter((b) => b.side === side && kinds.has(b.kind));
    if (!bs.length) continue;
    const y0 = Math.min(...bs.map((b) => H / 2 - b.fromTop - b.length / 2));
    const y1 = Math.max(...bs.map((b) => H / 2 - b.fromTop + b.length / 2));
    spans.push({ side, y0, y1 });
  }
  return spans;
}

export function resolveConstruction(design: Design, phone: PhoneProfile, material: MaterialProfile): { resolved: ResolvedConstruction; dims: Dimensions } {
  const k = design.construction;
  const notes: string[] = [];
  const fromMaterial = k.mode === 'auto';
  const mode: 'flexible' | 'rigid' = k.mode === 'auto' ? (material.flexibility === 'flexible' ? 'flexible' : 'rigid') : k.mode;
  if (fromMaterial) {
    notes.push(
      mode === 'flexible'
        ? `${material.name} is flexible: closed frame, flexible button covers and a continuous retaining lip.`
        : `${material.name} is ${material.flexibility}: rigid construction mode with installation/removal relief.`,
    );
  } else if (mode === 'flexible' && material.flexibility !== 'flexible') {
    notes.push(`Flexible construction forced on ${material.name}. The phone may not install without cracking the case.`);
  }

  const rigid = mode === 'rigid';
  let dims = computeDimensions(design, phone, material, rigid);
  const fit = design.fit ?? DEFAULT_FIT;
  if (fit.clearanceX || fit.clearanceY || fit.clearanceZ || fit.printerCompensation) notes.push(`Precision fit: ${dims.cx.toFixed(2)} / ${dims.cy.toFixed(2)} / ${dims.cz.toFixed(2)} mm per side (X / Y / Z).`);
  if (fit.screenProtector > 0) notes.push(`${fit.screenProtector.toFixed(2)} mm allowed for a screen protector under the lip.`);
  if (dims.shrink > 0) notes.push(`Cavity scaled by +${(dims.shrink * 100).toFixed(1)}% to compensate ${material.name} shrinkage.`);

  const buttons: 'covers' | 'cutouts' = k.buttons === 'auto' ? (rigid ? 'cutouts' : 'covers') : k.buttons;
  if (k.buttons === 'auto') notes.push(rigid ? 'Open button slots (rigid walls cannot act as button covers).' : 'Flexible button covers.');

  const lip: ResolvedConstruction['lip'] =
    k.lip === 'auto' ? (rigid ? (material.flexibility === 'semi-rigid' ? 'interrupted' : 'partial') : 'continuous') : k.lip;

  let relief: ResolvedConstruction['relief'] = k.relief.position === 'auto' ? (rigid ? 'volume' : 'none') : k.relief.position;
  const volSpans = buttonSpans(phone, VOLUME_KINDS);
  const pwrSpans = buttonSpans(phone, POWER_KINDS);
  if (relief === 'volume' && !volSpans.length) relief = pwrSpans.length ? 'power' : 'none';
  if (relief === 'power' && !pwrSpans.length) relief = volSpans.length ? 'volume' : 'none';

  const raw = relief === 'volume' ? volSpans : relief === 'power' ? pwrSpans : relief === 'both' ? [...volSpans, ...pwrSpans] : [];
  // merge overlapping spans on the same side (e.g. power + volume on the same edge)
  const merged: typeof raw = [];
  for (const s of [...raw].sort((a, b) => a.y0 - b.y0)) {
    const m = k.relief.margin;
    const span = { side: s.side, y0: s.y0 - m, y1: s.y1 + m };
    const prev = merged.find((x) => x.side === span.side && span.y0 <= x.y1 + 4);
    if (prev) prev.y1 = Math.max(prev.y1, span.y1);
    else merged.push(span);
  }
  // keep spans out of the plan-view corner radius so the corners stay closed
  const limit = phone.body.height / 2 - dims.R - 4;
  const zFrom = dims.zTop - k.relief.depth * dims.zTop;
  const reliefSpans = merged
    .map((s) => ({ side: s.side, y0: Math.max(-limit, s.y0), y1: Math.min(limit, s.y1), zFrom }))
    .filter((s) => s.y1 - s.y0 > 4);
  if (reliefSpans.length) {
    notes.push(`Removal relief at the ${relief === 'both' ? 'volume and power buttons' : relief + ' buttons'} (${reliefSpans.map((s) => (s.y1 - s.y0).toFixed(0) + ' mm').join(', ')}).`);
  }
  if (lip === 'partial') notes.push(k.lip === 'auto' && material.flexibility === 'rigid' ? 'Retaining lip on the straight ends only: corners cannot bend out of the way of the phone. Put the bottom end in first, then press the top end down.' : 'Partial retaining lip: retained at the ends and corners, straight walls along the long sides.');

  // Hard materials (docs/PLA-RETENTION.md). The bottom end slides under its lip first, so the top wall only has to bend by what
  // the length play does not give: overhang - play + print tolerance. That allows a slightly higher lip on the two ends where
  // the old one would have left almost nothing, at no more strain than the strain limit already in use.
  const cornerRelief = rigid && material.flexibility === 'rigid' && k.lip === 'auto' && lip === 'partial';
  let springArms: SpringArm[] | undefined;
  if (cornerRelief) {
    const gap = Math.max(dims.cx, dims.cy);
    const reach = (share: number) => {
      const travel = (0.95 * material.allowableStrain * share * dims.zTop ** 2) / (1.5 * dims.t);
      return Math.min(design.params.lipOverhang, material.maxLipOverhang, Math.floor((travel + dims.cy - PRINT_TOLERANCE) * 100) / 100);
    };
    const wanted = gap + END_HOLD;
    if (dims.lipOverhang < wanted) dims = { ...dims, lipOverhang: Math.max(dims.lipOverhang, Math.min(wanted, reach(INSERTION_SHARE)), Math.min(gap + MIN_RIGID_ENGAGEMENT, reach(INSERTION_SHARE_MAX))) };
    if (k.retention === 'spring-arms') {
      springArms = planSpringArms(design, phone, material, dims, reliefSpans) ?? undefined;
      notes.push(springArms ? `Spring arms in both long walls (${springArms[0].length} mm, hook ${springArms[0].overhang.toFixed(2)} mm), experimental: repeated bending can wear them out.` : 'No room for spring arms in both long walls; the lips on the ends hold the phone alone.');
    }
  }

  if (rigid && k.lip === 'auto' && dims.lipOverhang < design.params.lipOverhang) {
    notes.push(`Lip overhang limited to ${dims.lipOverhang.toFixed(2)} mm for ${material.name}.`);
  }

  return {
    resolved: { ...(cornerRelief ? { cornerRelief } : {}), ...(springArms ? { springArms } : {}), mode, modeSource: fromMaterial ? 'material' : 'user', buttons, lip, relief: reliefSpans.length ? relief : 'none', clearance: dims.c, notes, reliefSpans },
    dims,
  };
}
