/**
 * Multipart assembly: the physical components a case is printed as. Produced only by engine/assembly from the same
 * manifolds that are previewed, drawn and exported (no second geometry engine).
 *
 * Coordinates: every component is modelled in the CASE FRAME (front frame, mm: x right seen from the screen, y up,
 * z = 0 at the phone's back, negative z outwards). `assembled` places it in the case; `print` lays it on the bed.
 */
import type { MeshData } from './engine';

export type ComponentType = 'main-body' | 'main-contour' | 'camera-ring' | 'flash-contour' | 'secondary-contour' | 'sensor-contour';

/**
 * captured: inserted from inside; an inner flange sits in a recess and the installed phone keeps it there.
 * snap:     inserted from outside; a small bead passes through the opening of a FLEXIBLE body.
 * bonded:   inserted from outside; located by a collar and held by adhesive.
 */
export type AttachmentMethod = 'captured' | 'snap' | 'bonded';

export interface ComponentTolerance {
  /** assembly clearance between component and case, per side (material pair, or the user's override) */
  assembly: number;
  /** printer dimensional compensation, per side (design.fit.printerCompensation) */
  printer: number;
  /** allowance for different shrinkage of the two materials, per side */
  shrinkage: number;
  /** resulting radial gap cut into the case, per side */
  radial: number;
  /** gap towards the phone / behind the component */
  axial: number;
  /** intended retaining interference (snap bead), per side; 0 for clearance joints */
  interference: number;
  basis: string;
}

export interface Attachment {
  method: AttachmentMethod;
  /** what the component is mounted in */
  host: string;
  insertFrom: 'inside' | 'outside';
  /** depth of the flange recess / collar hole (mm) */
  pocketDepth: number;
  /** case material left under the recess (mm) */
  ledge: number;
  /** radial overhang that retains the component (mm) */
  retention: number;
  /** dovetail keys that stop an open contour from sliding sideways */
  keys: number;
  /** the contour fully encloses its opening */
  closed: boolean;
  removable: boolean;
  needsAdhesive: boolean;
  instructions: string;
}

export interface ComponentCheck { id: string; label: string; status: 'pass' | 'review' | 'fail'; detail: string }

/** Row-major 3×4 affine transform (3MF order: m00 m01 m02 m10 ... m30 m31 m32). */
export type Transform = [number, number, number, number, number, number, number, number, number, number, number, number];

export interface AssemblyComponent {
  id: string;
  type: ComponentType;
  name: string;
  quantity: 1;
  /** camera openings / phone hardware it surrounds */
  openingIds: string[];
  hardwareIds: string[];
  materialId: string;
  color: string;
  /** case-frame size (mm) */
  size: [number, number, number];
  /** solid volume (mm³) */
  volume: number;
  massGrams: number;
  attachment: Attachment | null;
  tolerance: ComponentTolerance | null;
  /** current dimensional values (what the overrides replace) */
  width?: number;
  height?: number;
  checks: ComponentCheck[];
  status: 'pass' | 'review' | 'fail';
  exportable: boolean;
  /** case frame → assembled position (identity: components are modelled in place) */
  assembled: Transform;
  /** case frame → print orientation, z = 0 on the bed */
  print: Transform;
  /** view-only exploded offset along z (mm); never part of the geometry */
  explode: number;
}

export interface AssemblyResult {
  components: AssemblyComponent[];
  /** features that stay in the main body, and why */
  unavailable: { id: string; name: string; reason: string }[];
  notes: string[];
  /** every component is exportable */
  valid: boolean;
}

export interface AssemblyExport extends Omit<AssemblyResult, 'components'> {
  components: (AssemblyComponent & { mesh: MeshData; /** per-colour volumes of the component (main body with inlays) */ volumes: { color: string; mesh: MeshData }[] })[];
}
