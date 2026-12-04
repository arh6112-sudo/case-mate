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

export function guardEdit(before: Design, after: Design): EditResult {
  const ctx = (d: Design) => [findPhone(d.phoneId), findMaterial(d.materialId), findPrinter(d.printerId)] as const;
  const a = resolveCameraLayout(before, ...ctx(before));
  const b = resolveCameraLayout(after, ...ctx(after));
  const old = new Set(a.conflicts.filter((c) => c.severity === 'error').map((c) => c.id));
  const added = b.conflicts.filter((c) => c.severity === 'error' && !old.has(c.id));
  if (!added.length) return { ok: true };
  return { ok: false, error: added[0].message, conflicts: added.map((c) => c.id) };
}
