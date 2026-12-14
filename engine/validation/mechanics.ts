/**
 * Mechanical fit estimates (installation, removal, retention, stress).
 *
 * These are simplified engineering models, NOT physical verification:
 *  - Continuous lip: the phone must stretch the lip around the corners → hoop strain ≈ o / R_corner.
 *  - Interrupted / partial lip: the remaining retaining walls bend like a cantilever fixed at the floor
 *    → max bending strain ≈ 1.5 · t · δ / L², with δ = lip overhang, t = wall, L = free wall height.
 * Results are compared with the material's indicative allowable repeated strain.
 */
import type { Design } from '@/types/design';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import type { Check, ResolvedConstruction } from '@/types/engine';
import type { Dimensions } from '@/engine/geometry/construction';
import { buttonOpening } from '@/engine/geometry/openings';

/** Rigid cases: overlap of lip and phone (mm) below which the hold is reported as marginal. Design rule, not a measurement. */
export const MIN_RIGID_ENGAGEMENT = 0.15;

/** assumed loss of fit gap from print inaccuracy when estimating insertion (mm) */
export const PRINT_TOLERANCE = 0.15;

export interface MechanicsResult {
  insertionStrain: number;
  allowable: number;
  mechanism: 'hoop' | 'bending';
  checks: Check[];
}

export function analyzeMechanics(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null, d: Dimensions, k: ResolvedConstruction): MechanicsResult {
  const checks: Check[] = [];
  const rel = design.construction.relief;
  const o = d.lipOverhang;
  const L = Math.max(2, d.zTop);
  const continuous = k.lip === 'continuous' && k.reliefSpans.length === 0;
  const hoop = o / Math.max(1, d.R + d.c);
  const bending = (1.5 * d.t * o) / (L * L) * (k.relief === 'both' ? 0.8 : 1);
  const mechanism = continuous ? 'hoop' : 'bending';
  // Lips on the ends only: the bottom end goes in first, so the top end only has to pass what the length play (minus the
  // print tolerance) does not give. The hooks of spring arms are pushed fully aside.
  const ends = !!k.cornerRelief;
  const arms = k.springArms ?? [];
  const endPass = Math.max(0.05, o - d.cy + PRINT_TOLERANCE);
  const armStrain = Math.max(0, ...arms.map((a) => a.strain));
  const strain = ends ? Math.max(armStrain, (1.5 * d.t * Math.min(o, endPass)) / (L * L)) : continuous ? Math.max(hoop, bending) : bending;
  const allow = material.allowableStrain;
  const ratio = strain / allow;
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const rigid = k.mode === 'rigid';

  // Insertion feasibility
  const suggestedOv = Math.max(0.2, Math.floor(((allow * 0.8 * L * L) / (1.5 * d.t)) * 20) / 20);
  checks.push({
    id: 'mech-insertion', group: 'mechanical', basis: 'model',
    label: 'Phone insertion feasibility',
    status: ratio <= 0.8 ? 'pass' : ratio <= 1 ? 'review' : 'fail',
    detail: `${ends ? `Bottom end first, then press the top end down: ${arms.length ? 'spring arms and end wall bend' : 'the end wall bends'} outward` : mechanism === 'hoop' ? 'Continuous lip: corners must stretch' : 'Retaining walls bend outward'} — estimated strain ${pct(strain)} vs ${pct(allow)} allowable for ${material.name} (${(ratio * 100).toFixed(0)}% of limit).`,
    fixes: ratio > 0.8
      ? [
          ...(continuous && rigid ? [{ label: 'Add removal relief at the volume buttons', patch: { kind: 'construction' as const, values: { relief: { position: 'volume' as const } } } }] : []),
          ...(continuous && rigid ? [{ label: 'Use a partial lip', patch: { kind: 'construction' as const, values: { lip: 'partial' as const } } }] : []),
          { label: `Reduce lip overhang to ${Math.min(o - 0.05, suggestedOv).toFixed(2)} mm`, patch: { kind: 'params' as const, values: { lipOverhang: Math.max(0, Math.min(o - 0.05, suggestedOv)) } } },
        ]
      : undefined,
  });

  // Crack risk (margin)
  checks.push({
    id: 'mech-crack', group: 'mechanical', basis: 'model',
    label: 'Risk of cracking during installation',
    status: ratio <= 0.6 ? 'pass' : ratio <= 1 ? 'review' : 'fail',
    detail: ratio <= 0.6 ? `Comfortable margin (${(ratio * 100).toFixed(0)}% of the allowable strain).` : `Low margin: repeated installation may crack or permanently deform ${material.name}.`,
  });

  // Removal
  const reliefLen = k.reliefSpans.reduce((s, r) => s + (r.y1 - r.y0), 0);
  const accessibleRelief = k.reliefSpans.some((r) => r.y1 - r.y0 >= 15) && rel.depth >= 0.4;
  const notch = rigid && rel.notch;
  checks.push({
    id: 'mech-removal', group: 'mechanical', basis: 'model',
    label: 'Phone removal feasibility',
    status: !rigid ? 'pass' : accessibleRelief ? 'pass' : notch ? 'review' : 'fail',
    detail: !rigid
      ? 'Flexible material: the lip can be peeled back from a corner.'
      : accessibleRelief
        ? `Open sidewall section (${reliefLen.toFixed(0)} mm) gives finger access to push the phone out.`
        : notch ? 'Only a finger notch is available; removal may be difficult.' : 'Rigid case without relief or notch: the phone cannot be levered out safely.',
    fixes: rigid && !accessibleRelief ? [{ label: 'Add relief at the volume buttons', patch: { kind: 'construction', values: { relief: { position: 'volume', depth: 1 } } } }] : undefined,
  });

  // Retention
  const P = 2 * (d.W + d.H);
  let lipLen = ends ? 2 * (d.W - 2 * d.R) : k.lip === 'partial' ? 2 * d.W + 4 * (d.R + 8) : P;
  if (!ends) lipLen -= reliefLen;
  const coverage = Math.max(0, lipLen / P);
  const minOv = rigid ? 0.3 : 0.5;
  // A rigid lip does not close onto the phone. The overhang is measured from the edge of a centred phone, but the phone can
  // slide by the fit gap: on the side it leaves, only the overhang minus the gap still covers it. At or below zero it is
  // free on that side and can tip out. Flexible cases are stretched on and keep the overhang rule.
  const gap = Math.max(d.cx, d.cy);
  const engagement = o - gap;
  checks.push({
    id: 'mech-retention', group: 'mechanical', basis: 'model',
    label: 'Retention after installation',
    status: o >= minOv && (coverage >= 0.3 || ends) ? 'pass' : o >= minOv * 0.6 && coverage >= 0.2 ? 'review' : 'fail',
    detail: `Lip overhang ${o.toFixed(2)} mm on ~${(coverage * 100).toFixed(0)}% of the perimeter${ends ? ` (both ends${arms.length ? ', plus a hooked spring arm in each long wall' : '; the long sides guide the phone but do not hold it'})` : k.lip === 'partial' ? ' (ends and corners)' : ''}.`,
    fixes: o < minOv ? [{ label: `Increase lip overhang to ${minOv} mm`, patch: { kind: 'params', values: { lipOverhang: minOv } } }] : undefined,
  });

  if (rigid) {
    // Where the two end lips are all there is, an overlap smaller than the print tolerance may not exist on a real print.
    const little = engagement < MIN_RIGID_ENGAGEMENT - 1e-6;
    const none = engagement <= 0.005 || (ends && !arms.length && little);
    checks.push({
      id: 'mech-hold', group: 'mechanical', basis: 'model',
      label: 'Lip overlap on the phone',
      status: none ? 'fail' : little ? 'review' : 'pass',
      detail: `Lip overhang ${o.toFixed(2)} mm; when the phone slides ${gap.toFixed(2)} mm to one side, ${engagement.toFixed(2)} mm of overlap is left on the other.`
        + (arms.length ? ` The spring arms keep ${Math.min(...arms.map((a) => a.hold)).toFixed(2)} mm there.` 
          : none ? ` ${engagement > 0.005 ? 'That is less than the print tolerance. ' : ''}The phone would not be held: choose a more flexible material than ${material.name} for ${phone.model}.` : little ? ' That is little; test the hold with a printed sample.' : ''),
    });
  }
  if (arms.length) {
    const a = arms[0];
    checks.push({
      id: 'mech-arms', group: 'mechanical', basis: 'model',
      label: 'Spring arms',
      // a calculation only: stays "review" until printed samples confirm it
      status: armStrain > allow ? 'fail' : 'review',
      detail: `${a.length} mm long, hook ${a.overhang.toFixed(2)} mm: calculated strain ${pct(armStrain)} of ${pct(allow)} allowable, about ${a.force.toFixed(0)} N sideways per arm to release. Not confirmed by a printed test yet; print the frame test piece first.`,
    });
  }

  // Lip interference with the screen
  checks.push({
    id: 'mech-lip', group: 'mechanical', basis: 'geometry',
    label: 'Retaining lip interference',
    status: o <= phone.body.edgeRadius + 1.2 ? 'pass' : 'review',
    detail: o <= phone.body.edgeRadius + 1.2 ? 'Lip stays on the curved edge of the phone.' : 'Lip reaches over the flat screen area; it may lift screen protectors.',
  });

  // Relief accessibility + stress concentration + sidewall integrity
  if (k.reliefSpans.length) {
    checks.push({
      id: 'mech-relief-access', group: 'mechanical', basis: 'geometry',
      label: 'Removal slot accessibility',
      status: accessibleRelief ? 'pass' : 'review',
      detail: accessibleRelief ? 'Slot is long and deep enough for a fingertip.' : 'Slot is short or shallow (≥ 15 mm long and ≥ 40% deep recommended).',
    });
    const minR = Math.max(1, d.t * 0.6);
    checks.push({
      id: 'mech-stress', group: 'mechanical', basis: 'model',
      label: 'Stress concentration around openings',
      status: !rigid || rel.edgeRadius >= minR ? 'pass' : 'review',
      detail: rel.edgeRadius >= minR ? `Slot corners rounded (${rel.edgeRadius.toFixed(1)} mm).` : `Sharp slot corners concentrate stress in rigid materials; use ≥ ${minR.toFixed(1)} mm.`,
      fixes: rigid && rel.edgeRadius < minR ? [{ label: `Round slot corners to ${minR.toFixed(1)} mm`, patch: { kind: 'construction', values: { relief: { edgeRadius: Math.ceil(minR * 10) / 10 } } } }] : undefined,
    });
  }
  const sides = (['left', 'right'] as const).map((side) => {
    const open = k.reliefSpans.filter((s) => s.side === side).reduce((a, s) => a + s.y1 - s.y0, 0)
      + (k.buttons === 'cutouts' ? phone.buttons.filter((b) => b.side === side).reduce((a, b) => a + buttonOpening(design, phone, b, d).length, 0) : 0);
    return open / d.H;
  });
  const worst = Math.max(...sides);
  checks.push({
    id: 'mech-sidewall', group: 'mechanical', basis: 'geometry',
    label: 'Structural integrity of remaining sidewalls',
    status: worst <= 0.45 ? 'pass' : worst <= 0.6 ? 'review' : 'fail',
    detail: `Up to ${(worst * 100).toFixed(0)}% of a long sidewall is open.${design.construction.relief.reinforcement && k.reliefSpans.length ? ' Slot ends are locally reinforced.' : ''}`,
  });

  // Button accessibility
  const blocked = phone.buttons.filter((b) => {
    const y = d.H / 2 - b.fromTop;
    const inRelief = k.reliefSpans.some((s) => s.side === b.side && y >= s.y0 && y <= s.y1);
    return !inRelief && k.buttons === 'covers' && rigid;
  });
  checks.push({
    id: 'mech-buttons', group: 'mechanical', basis: 'model',
    label: 'Button accessibility',
    status: blocked.length ? 'fail' : 'pass',
    detail: blocked.length ? `${blocked.length} button(s) sit behind rigid covers that cannot be pressed.` : k.buttons === 'covers' ? 'Flexible covers transmit button presses.' : 'All buttons are reachable through openings.',
    fixes: blocked.length ? [{ label: 'Use open button slots', patch: { kind: 'construction', values: { buttons: 'cutouts' } } }] : undefined,
  });

  // Tolerances
  const acc = printer?.accuracy ?? 0.15;
  const minClear = rigid ? acc + 0.05 : 0;
  checks.push({
    id: 'mech-tolerance', group: 'material', basis: 'profile',
    label: 'Material-specific fit tolerance',
    status: d.c >= minClear ? 'pass' : 'review',
    detail: `Clearance ${d.c.toFixed(2)} mm per side${d.shrink ? `, +${(d.shrink * 100).toFixed(1)}% shrink compensation` : ''}; printer accuracy ±${acc.toFixed(2)} mm${printer ? '' : ' (typical, no printer selected)'}.`,
    fixes: d.c < minClear ? [{ label: `Increase clearance to ${minClear.toFixed(2)} mm`, patch: { kind: 'params', values: { clearanceAdjust: Math.round((minClear - material.fitClearance) * 100) / 100 } } }] : undefined,
  });

  return { insertionStrain: strain, allowable: allow, mechanism, checks };
}
