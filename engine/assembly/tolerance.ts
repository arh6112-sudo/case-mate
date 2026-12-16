/**
 * Component-to-case tolerances. Separate from the phone-to-case fit (design.fit, engine/geometry/construction.ts), and
 * never applied to phone hardware dimensions. Every default is an engineering starting point, NOT a tested value.
 */
import type { ComponentOverride, Design } from '@/types/design';
import type { MaterialProfile } from '@/types/profiles';
import type { AttachmentMethod, ComponentTolerance } from '@/types/assembly';

/** per-side assembly clearance (mm) by stiffness of the pair */
export const CLEARANCE = { rigid: 0.15, flexible: 0.08,
  /** a soft part in a hard body: it is squeezed while it goes in and drags along the wall, so it needs more room than a hard part in a soft body, which stretches */
  softInHard: 0.12,
  /** extra for plastics that warp while cooling (shrinkage from 0.5 %): the outline of a thin ring is less exact */
  warp: 0.03 } as const;
const WARP_FROM = 0.5;

/** Assembly clearance of a material pair and the reason for it. */
export function pairClearance(body: MaterialProfile, part: MaterialProfile): { clearance: number; why: string } {
  const soft = (m: MaterialProfile) => m.flexibility === 'flexible';
  const base = soft(body) ? { clearance: CLEARANCE.flexible, why: 'the soft body gives way' } : soft(part) ? { clearance: CLEARANCE.softInHard, why: 'a soft part in a hard body' } : { clearance: CLEARANCE.rigid, why: 'neither part gives way' };
  const warps = [body, part].filter((m) => m.shrinkage >= WARP_FROM);
  return warps.length ? { clearance: base.clearance + CLEARANCE.warp, why: `${base.why}; ${[...new Set(warps.map((m) => m.name))].join(' and ')} can warp` } : base;
}
/** gap between a captured flange and the phone's back (mm) */
export const AXIAL = 0.1;
/** radial bead of the snap joint (mm); only used with a flexible body */
export const SNAP_BEAD = 0.3;

export function resolveTolerance(design: Design, body: MaterialProfile, part: MaterialProfile, size: number, method: AttachmentMethod, ov: ComponentOverride = {}): ComponentTolerance {
  const pair = pairClearance(body, part);
  const assembly = ov.clearance ?? pair.clearance;
  const printer = design.fit?.printerCompensation ?? 0;
  // both parts shrink; only a body that shrinks MORE than the part closes the gap
  const shrinkage = Math.max(0, ((body.shrinkage - part.shrinkage) / 100) * (size / 2));
  return {
    assembly, printer, shrinkage, radial: Math.max(0.02, assembly + printer + shrinkage), axial: AXIAL,
    interference: method === 'snap' ? SNAP_BEAD : 0,
    basis: `${ov.clearance !== undefined ? 'User-set clearance' : `Calculated for this pair: ${pair.why}`} (${body.name} body, ${part.name} part). Not physically verified.`,
  };
}
