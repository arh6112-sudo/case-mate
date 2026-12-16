/**
 * SHARED CONTRACT: camera hardware components, case openings, conflicts.
 *
 * Owner: geometry engine (engine/camera/*). Consumers: engine/geometry/case.ts, 2D drawing, UI panels, tests.
 * Change only by agreement (see docs/CONTRACT.md).
 *
 * Two separate things:
 *  - CameraComponent = PHYSICAL phone hardware (lens, flash, sensor, mic, raised module). Comes from the phone
 *    profile only. Never changed by case customisation.
 *  - CameraOpening   = the CASE opening cut for one or more components. Derived from the design (global params +
 *    per-opening overrides + intentional combined groups). Its `outline` is the EXACT polygon the engine cuts,
 *    so validation, the 2D drawing, the 3D model and the exports all use the same geometry.
 *
 * Coordinates: back frame (looking at the BACK of the phone), +u right, +v up, origin at the phone centre, mm.
 * Front frame x = -u, y = v.
 */

export type Vec2 = [number, number];

export type CameraComponentKind = 'lens' | 'flash' | 'sensor' | 'microphone' | 'module';

export interface CameraComponent {
  /** stable within one phone profile: 'module' ('module-2' ... for further islands), 'lens-1', 'lens-2', 'flash-1', 'sensor-1', 'mic-1' */
  id: string;
  kind: CameraComponentKind;
  shape: 'circle' | 'rounded-rect' | 'ellipse';
  /** back-frame centre */
  center: Vec2;
  width: number;
  height: number;
  cornerRadius: number;
  /** degrees, counter-clockwise in the back frame */
  rotation: number;
  /** how far the component stands proud of the phone back (mm) */
  protrusion: number;
  /** 'module' when the component sits on the raised camera island */
  moduleId?: string;
  /** extra margin around the component that a case must keep clear (mm), e.g. flash light cone, sensor window */
  keepOut: number;
  /** position or size is an estimate (profile not dimension-verified for this component) */
  estimated: boolean;
}

export type CameraOpeningKind = 'module' | 'lens' | 'flash' | 'sensor' | 'microphone' | 'combined';

export interface CameraOpening {
  /** 'cam:<componentId>' (e.g. 'cam:lens-1', 'cam:module') or 'cam:combined-<n>' */
  id: string;
  componentIds: string[];
  kind: CameraOpeningKind;
  shape: 'circle' | 'rounded-rect' | 'pill' | 'polygon';
  /** back-frame centre of the opening (hardware centre + user offset) */
  center: Vec2;
  width: number;
  height: number;
  /** circles only */
  diameter?: number;
  cornerRadius: number;
  rotation: number;
  /** smallest distance between the opening boundary and its own hardware (mm) */
  clearance: number;
  /** EXACT back-frame outline cut through the back (CCW, closed implicitly) */
  outline: Vec2[];
  /** raised surround / lip around this opening, if any */
  surround?: { width: number; height: number; outline: Vec2[] };
  /** override fields that differ from the global settings */
  overridden: string[];
}

export type CameraConflictKind =
  | 'opening-overlap'      // two openings intersect (would merge)
  | 'min-wall'             // material between two openings thinner than the manufacturable minimum
  | 'surround-overlap'     // raised surrounds collide / leave an unprintable sliver
  | 'edge'                 // opening or surround runs off the flat back / into the case edge
  | 'keepout'              // case material inside a flash / sensor / lens keep-out region
  | 'enclosure'            // opening does not fully clear its own hardware
  | 'hardware-overlap';    // the PROFILE itself has overlapping hardware (data problem)

export interface CameraConflict {
  id: string;
  kind: CameraConflictKind;
  severity: 'error' | 'warning';
  /** affected opening ids (or component ids for hardware-overlap) */
  openings: string[];
  /** measured separation / clearance (mm, negative = overlap) */
  gap: number;
  /** required minimum (mm) */
  required: number;
  /** back-frame point where the conflict is (for highlighting) */
  location: Vec2;
  message: string;
}

export interface CameraLayoutResult {
  components: CameraComponent[];
  openings: CameraOpening[];
  conflicts: CameraConflict[];
  /** required minimum separating material between openings (mm) for this printer / nozzle / material */
  minWall: number;
  /** human-readable basis of minWall (rule used; not a proof of strength) */
  minWallBasis: string;
  /** true when there is no 'error' conflict */
  valid: boolean;
}

export interface ValueRange {
  min: number;
  max: number;
  /** why the limit exists (e.g. 'touches lens-2 (min wall 0.9 mm)') */
  reason?: string;
}

/** Fields of an opening that a dimension or a control can edit. */
export type CameraOpeningField = 'diameter' | 'width' | 'height' | 'clearance' | 'offsetU' | 'offsetV' | 'rotation' | 'cornerRadius' | 'protection' | 'surroundWidth';
