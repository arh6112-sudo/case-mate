/**
 * Openings in the side walls must not run into each other, whatever the order of the edits and wherever the design comes
 * from (2D drawing, import, saved project). Judged on the feature boxes the builder cuts. The standard layout of a phone is
 * taken as given (some phones have buttons that share one opening): only what the design's own sizes cause is reported.
 */
import type { Design } from '@/types/design';
import type { MaterialProfile, PhoneProfile } from '@/types/profiles';
import type { Check, FeatureBox } from '@/types/engine';
import { createDefaultDesign } from '@/data/defaults';
import { resolveConstruction } from '@/engine/geometry/construction';
import { featureBoxes } from '@/engine/geometry/features';

/** wall kept between neighbouring openings (mm), as in engine/geometry/openings.ts */
const WEB = 1.2;
const EPS = 0.01;

/** free wall between neighbouring openings of one side, keyed by the pair */
function gaps(design: Design, phone: PhoneProfile, material: MaterialProfile): Map<string, { gap: number; a: FeatureBox; b: FeatureBox }> {
  const { resolved, dims } = resolveConstruction(design, phone, material);
  const out = new Map<string, { gap: number; a: FeatureBox; b: FeatureBox }>();
  const boxes = featureBoxes(design, phone, dims, resolved).filter((f) => f.kind !== 'accessory');
  for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    const axis = side === 'left' || side === 'right' ? 1 : 0;
    const row = boxes.filter((f) => f.side === side).sort((x, y) => x.min[axis] - y.min[axis]);
    row.forEach((a, i) => row.slice(i + 1).forEach((b) => out.set([a.id, b.id].sort().join(' + '), { gap: b.min[axis] - a.max[axis], a, b })));
  }
  return out;
}

export interface OpeningProblem { id: string; message: string }

export function openingProblems(design: Design, phone: PhoneProfile, material: MaterialProfile): OpeningProblem[] {
  const std = createDefaultDesign().construction.relief, r = design.construction.relief;
  const custom = !!Object.keys(design.openings ?? {}).length || r.margin !== std.margin || r.depth !== std.depth || r.notchWidth !== std.notchWidth;
  if (!custom) return [];
  const standard = gaps({ ...design, openings: undefined, construction: { ...design.construction, relief: { ...r, margin: std.margin, depth: std.depth, notchWidth: std.notchWidth } } }, phone, material);
  const out: OpeningProblem[] = [];
  for (const [id, { gap, a, b }] of gaps(design, phone, material)) {
    const allowed = Math.min(WEB, standard.get(id)?.gap ?? WEB);
    if (gap < allowed - EPS) out.push({ id: `openings:${id}`, message: `${a.label} and ${b.label.toLowerCase()} ${gap <= 0 ? 'overlap' : `leave only ${gap.toFixed(2)} mm of wall between them`}; at least ${WEB} mm must remain.` });
  }
  return out;
}

/** Blocks the export (group "geometry"); absent while the design uses the standard openings. */
export function openingCheck(design: Design, phone: PhoneProfile, material: MaterialProfile): Check[] {
  const p = openingProblems(design, phone, material);
  if (!p.length && !Object.keys(design.openings ?? {}).length) return [];
  return [{ id: 'openings', group: 'geometry', basis: 'geometry', label: 'Button and port openings', status: p.length ? 'fail' : 'pass', detail: p.length ? p.map((x) => x.message).join(' ') : `At least ${WEB} mm of wall remains between neighbouring openings.` }];
}
