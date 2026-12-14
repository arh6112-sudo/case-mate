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

/** with spring arms the end wall is kept to this share of the strain limit while the phone goes in */
const INSERTION_SHARE = 0.83;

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
}

export function computeDimensions(design: Design, phone: PhoneProfile, material: MaterialProfile, rigid: boolean): Dimensions {
  const { width: W, height: H, thickness: T, cornerRadius: R, edgeRadius: e } = phone.body;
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
  const t = p.wall;
  const B = p.back;
  const lipAuto = design.construction.lip === 'auto';
  const zTop = zCav + p.screenLip;
  // Automatic rigid lip: also keep the wall bending strain (1.5·t·o/L², see validation/mechanics.ts) within the material's
  // limit, which a fixed overhang exceeds on thin phones and thick walls.
  const strainLimit = Math.floor(((0.95 * material.allowableStrain * zTop * zTop) / (1.5 * t)) * 100) / 100;
  const lipOverhang = rigid && lipAuto ? Math.min(p.lipOverhang, material.maxLipOverhang, strainLimit) : p.lipOverhang;
  return {
    W, H, T, R, e, c, cx, cy, cz, zCav, Wc, Hc,
    Wo: Wc + 2 * t, Ho: Hc + 2 * t, Ro: R + c + t,
    B, t,
    zTop,
    lipOverhang,
    shrink,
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
  const limit = phone.body.height / 2 - phone.body.cornerRadius - 4;
  const zFrom = dims.zTop - k.relief.depth * dims.zTop;
  const reliefSpans = merged
    .map((s) => ({ side: s.side, y0: Math.max(-limit, s.y0), y1: Math.min(limit, s.y1), zFrom }))
    .filter((s) => s.y1 - s.y0 > 4);
  if (reliefSpans.length) {
    notes.push(`Removal relief at the ${relief === 'both' ? 'volume and power buttons' : relief + ' buttons'} (${reliefSpans.map((s) => (s.y1 - s.y0).toFixed(0) + ' mm').join(', ')}).`);
  }
  if (lip === 'partial') notes.push('Partial retaining lip: retained at the ends and corners, straight walls along the long sides.');

  // Brittle materials: where the fixed lip keeps less than MIN_RIGID_ENGAGEMENT on a phone that has slid to one side, spring
  // arms in the long walls take over the hold. Not when the fixed lip can miss the phone altogether: then the ends are not
  // held at all and the design stays refused (check 'mech-hold').
  const overlap = dims.lipOverhang - Math.max(dims.cx, dims.cy);
  let springArms: SpringArm[] | undefined;
  if (rigid && material.flexibility === 'rigid' && k.lip === 'auto' && overlap > 0.005 && overlap < MIN_RIGID_ENGAGEMENT) {
    springArms = planSpringArms(design, phone, material, dims, reliefSpans) ?? undefined;
    if (springArms) notes.push(`Spring arms in both long walls (${springArms[0].length} mm, hook ${springArms[0].overhang.toFixed(2)} mm) hold the phone; the lip stays on the straight ends. Insert the bottom end first, then press the top end down.`);
    if (springArms) {
      // End lips with arms: the bottom end slides under its lip, so the top wall only bends by what the length play does not
      // give (overhang - play + print tolerance). Same strain limit as before, applied to that travel.
      const travel = (0.95 * material.allowableStrain * INSERTION_SHARE * dims.zTop ** 2) / (1.5 * dims.t);
      const o = Math.min(design.params.lipOverhang, material.maxLipOverhang, Math.floor((travel + dims.cy - PRINT_TOLERANCE) * 100) / 100);
      dims = { ...dims, lipOverhang: Math.max(dims.lipOverhang, o) };
    } else notes.push('No room for spring arms in both long walls; the hold relies on the small lip alone.');
  }

  if (rigid && k.lip === 'auto' && dims.lipOverhang < design.params.lipOverhang) {
    notes.push(`Lip overhang limited to ${dims.lipOverhang.toFixed(2)} mm for ${material.name}.`);
  }

  return {
    resolved: { ...(springArms ? { springArms } : {}), mode, modeSource: fromMaterial ? 'material' : 'user', buttons, lip, relief: reliefSpans.length ? relief : 'none', clearance: dims.c, notes, reliefSpans },
    dims,
  };
}
