/**
 * SHARED CONTRACT: 2D engineering drawing, features and dimensions.
 *
 * Owner: drawing workstream (engine/drawing/*, components/drawing/*). Consumers: UI, store, tests.
 *
 * The drawing is NOT a separate geometry model. Projections are computed from the engine's manufacturing meshes
 * (EngineResult.parts with printable === true); semantic dimensions come from the same resolved values the engine
 * used to build them (resolveConstruction dims, resolveCameraLayout openings, ResolvedConstruction relief spans).
 * Every DRIVING dimension is bound to exactly one design path; editing it goes through store.setValue(), which
 * validates, commits one undo step and lets the geometry worker regenerate. No dimension stores its own value.
 *
 * Coordinates: front frame, mm (see docs/ARCHITECTURE.md).
 */
import type { ValueRange } from './camera';

export type Vec3 = [number, number, number];

/** Standard views. Projection arrangement (first / third angle) only changes where views are PLACED on the sheet. */
export type ViewId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'iso';
export type ProjectionConvention = 'first-angle' | 'third-angle';

export type FeatureKind =
  | 'shell' | 'cavity' | 'lip' | 'camera-opening' | 'camera-surround' | 'button-opening' | 'button-cover'
  | 'port-opening' | 'relief-slot' | 'accessory' | 'layer';

/**
 * Stable feature ids (shared by 3D selection, 2D selection, dimensions and the properties panel):
 *   'shell', 'cavity', 'lip', 'cam:<componentId>' | 'cam:combined-<n>', 'btn:<buttonId>', 'port:<bottomFeatureId>',
 *   'relief:left' | 'relief:right', 'acc:<accessoryId>', 'layer:<layerId>'
 */
export interface FeatureInfo {
  id: string;
  kind: FeatureKind;
  label: string;
}

export type DimCategory = 'overall' | 'cavity' | 'walls' | 'camera' | 'buttons' | 'ports' | 'relief' | 'lip' | 'fit' | 'accessories' | 'parts' | 'phone';

/**
 * Linear binding of a displayed value to one design parameter:
 *   parameter = (displayed - offset) / scale
 * e.g. overall width  W_case = W_phone + 2·(clearance + wall) → path 'params.wall', scale 2, offset W_phone + 2·clearance.
 */
export interface DimensionBinding {
  /** DesignPath, see engine/designPath.ts (e.g. 'params.wall', 'camera.openings.lens-1.diameter') */
  path: string;
  scale: number;
  offset: number;
  /** allowed DISPLAYED range (already includes geometric constraints such as neighbouring openings) */
  range: ValueRange;
  /** which parameter the edit changes, in words (shown when several parameters influence the dimension) */
  changes: string;
}

export interface DimensionDef {
  /** stable: '<featureId>:<quantity>', e.g. 'cam:lens-1:diameter', 'shell:width', 'walls:side' */
  id: string;
  featureId?: string;
  category: DimCategory;
  role: 'driving' | 'reference';
  kind: 'linear' | 'diameter' | 'radius';
  label: string;
  /** mm */
  value: number;
  /** decimals shown */
  precision: number;
  /** measured points (front frame). linear: a→b; diameter/radius: a = centre, b = point on the circle */
  a: Vec3;
  b: Vec3;
  /** views this dimension is annotated in */
  views: ViewId[];
  /** driving dimensions only */
  binding?: DimensionBinding;
  /** reference dimensions: why it cannot be edited here (e.g. 'Phone hardware: edit in the custom phone editor') */
  readOnlyReason?: string;
}

/** Result of committing an edit through store.setValue(). */
export type EditResult =
  | { ok: true }
  | { ok: false; error: string; /** nearest allowed value, when calculable */ limit?: number; conflicts?: string[] };
