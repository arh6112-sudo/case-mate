import type { Design, CaseRegion } from './design';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from './profiles';
import type { CameraLayoutResult } from './camera';
import type { AssemblyExport, AssemblyResult } from './assembly';

export interface EngineInput {
  design: Design;
  phone: PhoneProfile;
  material: MaterialProfile;
  printer: PrinterProfile | null;
  /** fonts keyed by `${fontId}-${weight}` → raw font file bytes */
  fonts: Record<string, ArrayBuffer>;
  quality: 'preview' | 'final';
}

export interface MeshData {
  /** xyz triplets */
  positions: Float32Array;
  /** per-vertex normals (render meshes only) */
  normals?: Float32Array;
  indices: Uint32Array;
}

export type PartRole = 'body' | 'accent' | 'inlay' | 'emboss' | 'phone' | 'helper';

export interface Part {
  id: string;
  role: PartRole;
  /** region the part maps to for selection */
  region?: CaseRegion;
  layerId?: string;
  /** multipart construction: the separate physical component this part is (absent = main body) */
  componentId?: string;
  color: string;
  /** included in printable exports */
  printable: boolean;
  label: string;
  mesh: MeshData;
}

/** Resolved, material-aware construction (what the engine actually built). */
export interface ResolvedConstruction {
  mode: 'flexible' | 'rigid';
  modeSource: 'material' | 'user';
  buttons: 'covers' | 'cutouts';
  lip: 'continuous' | 'partial' | 'interrupted';
  relief: 'none' | 'volume' | 'power' | 'both';
  clearance: number;
  notes: string[];
  /** open relief sections along the sidewalls (front frame) */
  reliefSpans: { side: 'left' | 'right'; y0: number; y1: number; zFrom: number }[];
  /** hard materials: the lip stays on the straight ends only, because corners cannot bend out of the phone's way */
  cornerRelief?: boolean;
  /** spring arms in the long walls, only on request (construction.retention); see engine/geometry/springArms.ts */
  springArms?: SpringArm[];
}

/** A piece of the long side wall cut free as a spring, root at y0, hook at the free end (front frame, mm). */
export interface SpringArm {
  side: 'left' | 'right';
  /** whole cut: root (y0) to the far side of the free-end slit (y1) */
  y0: number;
  y1: number;
  hookY0: number;
  hookY1: number;
  /** free bending length, root to hook */
  length: number;
  /** hook reach over the edge of a centred phone */
  overhang: number;
  /** hook overlap left when the phone sits against the opposite wall */
  hold: number;
  /** calculated root strain with the hook pushed fully aside */
  strain: number;
  /** calculated sideways force (N) to push the hook off the phone by `hold` */
  force: number;
}

export type CheckStatus = 'pass' | 'review' | 'fail' | 'info';

export interface Fix {
  label: string;
  /** a JSON-merge style patch applied to the design */
  patch: DesignPatch;
}

export type DesignPatch =
  | { kind: 'params'; values: Partial<Design['params']> }
  | { kind: 'construction'; values: Partial<Omit<Design['construction'], 'relief'>> & { relief?: Partial<Design['construction']['relief']> } }
  | { kind: 'layer'; id: string; values: Record<string, unknown> };

export interface Check {
  id: string;
  group: 'geometry' | 'manufacturing' | 'mechanical' | 'material';
  label: string;
  status: CheckStatus;
  detail: string;
  /** computed = derived from geometry/model, never from physical testing */
  basis: 'geometry' | 'model' | 'profile';
  fixes?: Fix[];
}

export interface GeometryStats {
  bbox: { min: [number, number, number]; max: [number, number, number] };
  volume: number; // mm³
  surfaceArea: number;
  triangles: number;
  bodies: number;
  genus: number;
  timeMs: number;
  overhangArea: number;
  massGrams: number;
}

/**
 * Semantic metadata of a non-camera opening the engine cut (or a cover it added), as an axis-aligned box in the
 * front frame. Ids follow types/drawing.ts ('btn:<id>', 'port:<id>', 'relief:left', 'acc:<id>').
 */
export interface FeatureBox {
  id: string;
  kind: 'button-opening' | 'button-cover' | 'port-opening' | 'relief-slot' | 'accessory';
  label: string;
  side: 'left' | 'right' | 'top' | 'bottom' | 'back';
  min: [number, number, number];
  max: [number, number, number];
  /** corner / edge radius of the cut where relevant */
  radius?: number;
}

export interface EngineResult {
  parts: Part[];
  /** camera openings exactly as cut (same object resolveCameraLayout returns for this design) */
  camera?: CameraLayoutResult;
  /** button / port / relief / accessory features as cut */
  features?: FeatureBox[];
  /** multipart construction (only when design.assembly.enabled) */
  assembly?: AssemblyResult;
  construction: ResolvedConstruction;
  checks: Check[];
  stats: GeometryStats;
  warnings: string[];
}

export interface ExportMeshes {
  /** union of all printable parts */
  combined: MeshData;
  /** printable parts merged per colour, mutually disjoint */
  groups: { color: string; name: string; mesh: MeshData }[];
  /** multipart construction (only when design.assembly.enabled): every physical component on its own */
  assembly?: AssemblyExport;
}
