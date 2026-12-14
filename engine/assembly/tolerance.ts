/**
 * Component-to-case tolerances. Separate from the phone-to-case fit (design.fit, engine/geometry/construction.ts), and
 * never applied to phone hardware dimensions. Every default is an engineering starting point, NOT a tested value.
 */
import type { ComponentOverride, Design } from '@/types/design';
import type { MaterialProfile } from '@/types/profiles';
import type { AttachmentMethod, ComponentTolerance } from '@/types/assembly';

/** per-side assembly clearance (mm) by stiffness of the pair */
export const CLEARANCE = { rigid: 0.15, flexible: 0.08 } as const;
/** gap between a captured flange and the phone's back (mm) */
export const AXIAL = 0.1;
/** radial bead of the snap joint (mm); only used with a flexible body */
export const SNAP_BEAD = 0.3;

export function resolveTolerance(design: Design, body: MaterialProfile, part: MaterialProfile, size: number, method: AttachmentMethod, ov: ComponentOverride = {}): ComponentTolerance {
  const flexible = body.flexibility === 'flexible' || part.flexibility === 'flexible';
  const assembly = ov.clearance ?? (flexible ? CLEARANCE.flexible : CLEARANCE.rigid);
  const printer = design.fit?.printerCompensation ?? 0;
  // both parts shrink; only a body that shrinks MORE than the part closes the gap
  const shrinkage = Math.max(0, ((body.shrinkage - part.shrinkage) / 100) * (size / 2));
  return {
    assembly, printer, shrinkage, radial: Math.max(0.02, assembly + printer + shrinkage), axial: AXIAL,
    interference: method === 'snap' ? SNAP_BEAD : 0,
    basis: `${ov.clearance !== undefined ? 'User-set clearance' : `${flexible ? 'Flexible' : 'Rigid'} pair default`} (${body.name} body, ${part.name} part). Not physically verified.`,
  };
}
