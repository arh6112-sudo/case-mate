/**
 * Edit guard: every committed edit (dimension edits, camera controls) passes through here.
 * An edit is rejected when it INTRODUCES an error-level camera conflict (new overlap, wall below the
 * manufacturable minimum, opening off the back, ...). Pre-existing conflicts never block unrelated edits,
 * so a design loaded with a problem can still be repaired step by step. The last valid design is kept.
 */
import type { Design } from '@/types/design';
import type { EditResult } from '@/types/drawing';
import { findMaterial, findPhone, findPrinter } from '@/data/registry';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { resolveConstruction } from '@/engine/geometry/construction';
import { analyzeMechanics } from '@/engine/validation/mechanics';
import { openingProblems } from '@/engine/validation/openings';

export function guardEdit(before: Design, after: Design): EditResult {
  const ctx = (d: Design) => [findPhone(d.phoneId), findMaterial(d.materialId), findPrinter(d.printerId)] as const;
  const a = resolveCameraLayout(before, ...ctx(before));
  const b = resolveCameraLayout(after, ...ctx(after));
  const old = new Set(a.conflicts.filter((c) => c.severity === 'error').map((c) => c.id));
  const added = b.conflicts.filter((c) => c.severity === 'error' && !old.has(c.id));
  if (added.length) return { ok: false, error: added[0].message, conflicts: added.map((c) => c.id) };
  const [phone, material] = ctx(after);
  const had = new Set(openingProblems(before, ...(ctx(before).slice(0, 2) as [typeof phone, typeof material])).map((p) => p.id));
  const opening = openingProblems(after, phone, material).find((p) => !had.has(p.id));
  if (opening) return { ok: false, error: opening.message, conflicts: [opening.id] };
  return guardHold(before, after);
}

/** Rigid cases: an edit (clearance, wall, openings, relief) must not take away what holds the phone. */
function guardHold(before: Design, after: Design): EditResult {
  if (before.phoneId !== after.phoneId || before.materialId !== after.materialId) return { ok: true }; // a new phone or material is judged by the checks
  const state = (d: Design) => {
    const phone = findPhone(d.phoneId), material = findMaterial(d.materialId);
    const { resolved, dims } = resolveConstruction(d, phone, material);
    const hold = analyzeMechanics(d, phone, material, findPrinter(d.printerId), dims, resolved).checks.find((c) => c.id === 'mech-hold');
    return { arms: !!resolved.springArms, hold };
  };
  const b = state(after);
  if (!b.hold) return { ok: true };
  const a = state(before);
  if (b.hold.status === 'fail' && a.hold?.status !== 'fail') return { ok: false, error: b.hold.detail, conflicts: ['mech-hold'] };
  if (a.arms && after.construction.retention === 'spring-arms' && !b.arms) return { ok: false, error: 'This leaves no room for the spring arms. Make the opening smaller, or set the retention back to fixed lips first.', conflicts: ['mech-arms'] };
  return { ok: true };
}
