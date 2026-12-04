/**
 * CONTRACT STUB (owner: geometry workstream). Pure TypeScript, no WASM: runs in the UI thread for instant
 * validation and valid-range calculation, and in the worker where engine/geometry/case.ts cuts exactly
 * `opening.outline` (so analysis, 2D drawing, 3D model and exports share one geometry).
 *
 * The signatures below are the agreed interface; the implementation replaces this stub.
 */
import type { CameraShape, Design } from '@/types/design';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import type { CameraComponent, CameraLayoutResult, CameraOpeningField, ValueRange } from '@/types/camera';

/** Physical camera hardware of a phone profile with stable ids ('module', 'lens-1', 'flash-1', ...). */
export function cameraComponents(phone: PhoneProfile): CameraComponent[] {
  void phone;
  return [];
}

/** Openings + conflicts for a design. Deterministic and cheap (called on every edit). */
export function resolveCameraLayout(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null): CameraLayoutResult {
  void design; void material; void printer;
  return { components: cameraComponents(phone), openings: [], conflicts: [], minWall: 0.8, minWallBasis: 'stub', valid: true };
}

/** Allowed range of one opening field given all other openings, the back edge and the min wall. */
export function cameraFieldRange(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null, openingId: string, field: CameraOpeningField): ValueRange {
  void design; void phone; void material; void printer; void openingId; void field;
  return { min: 0, max: 100 };
}

/** Which global camera shapes can be built for this phone / design without conflicts. */
export function cameraShapeAvailability(design: Design, phone: PhoneProfile, material: MaterialProfile, printer: PrinterProfile | null): Record<CameraShape, { available: boolean; reason?: string }> {
  void design; void phone; void material; void printer;
  const ok = { available: true };
  return { match: ok, rectangle: ok, square: ok, circle: ok, pill: ok, triangle: ok, hexagon: ok };
}
