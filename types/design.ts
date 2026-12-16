/**
 * The design document: everything the user controls. It is plain JSON, which is what
 * the undo/redo history, autosave, project files and the geometry worker all exchange.
 */
import { z } from 'zod';
import { phoneProfileSchema } from './profiles';

export const CASE_STYLES = ['slim', 'rugged', 'bumper', 'lattice', 'magnetic', 'designer'] as const;
export const caseStyleSchema = z.enum(CASE_STYLES);
export type CaseStyleId = z.infer<typeof caseStyleSchema>;

export const CAMERA_SHAPES = ['match', 'rectangle', 'square', 'circle', 'pill', 'triangle', 'hexagon'] as const;
export type CameraShape = (typeof CAMERA_SHAPES)[number];

/** Procedural back patterns. Network patterns form a connected web and can also be perforated. */
export const PATTERNS = [
  'none', 'hex', 'hexagonal', 'diamond', 'waves', 'voronoi', 'grid', 'ripple', 'dots', 'ribbed', 'striped',
  'kumiko', 'topographic', 'gyroid', 'carbon', 'artdeco', 'geometric',
] as const;
export type PatternId = (typeof PATTERNS)[number];

/** Visual finish (rendering only; never changes printed geometry). */
export const FINISHES = ['matte', 'satin', 'glossy', 'silk', 'metallic', 'marble', 'translucent'] as const;
export const finishSchema = z.enum(FINISHES);
export type Finish = z.infer<typeof finishSchema>;

const vec2 = z.tuple([z.number(), z.number()]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const caseParamsSchema = z.object({
  wall: z.number().min(0.6).max(4),
  back: z.number().min(0.8).max(4),
  /** how far the case rises above the screen plane */
  screenLip: z.number().min(0).max(2.5),
  /** inward retaining overhang over the phone edge (mm, measured from the phone's outer edge) */
  lipOverhang: z.number().min(0).max(3),
  /** extra clearance on top of the material recommendation (can be negative for a tighter fit) */
  clearanceAdjust: z.number().min(-0.3).max(0.6),
  cornerReinforcement: z.number().min(0).max(3),
  /** how far the camera lip rises beyond the lens surface */
  cameraProtection: z.number().min(0).max(2),
  cameraClearance: z.number().min(0.2).max(3),
  cameraRingWidth: z.number().min(0.8).max(4),
  /** outline of the camera opening; every shape is sized to enclose the camera island + clearance */
  cameraShape: z.enum(CAMERA_SHAPES).default('match'),
  /** one opening around the whole island, or a hole per lens (island sits in an inner pocket) */
  cameraOpening: z.enum(['single', 'separate']).default('single'),
  /** corner rounding for the angular shapes (rectangle, square, triangle, hexagon) */
  cameraCornerRadius: z.number().min(0).max(12).default(3),
  edgeShape: z.enum(['rounded', 'chamfer', 'flat']),
  grip: z.enum(['none', 'ribs']),
  pattern: z.enum(PATTERNS),
  patternScale: z.number().min(3).max(14),
  patternMode: z.enum(['inlay', 'engrave', 'emboss', 'perforate']),
  /** rotation of the pattern on the back (degrees) */
  patternRotation: z.number().min(-180).max(180).default(0),
  /** line / web thickness of the pattern (mm) */
  patternLine: z.number().min(0.4).max(3).default(0.9),
  /** relief depth of engraved / embossed / inlaid patterns (mm); limited by the back thickness */
  patternDepth: z.number().min(0.2).max(2).default(0.6),
  /** random seed for the procedural patterns (Voronoi, topographic) */
  patternSeed: z.number().int().min(0).max(9999).default(7),
  /** clear border kept between the pattern and the edge of the back (mm) */
  patternBorder: z.number().min(1).max(12).default(3),
  texture: z.enum(['none', 'ribs', 'dots', 'knurl']),
  textureDepth: z.number().min(0.2).max(1),
  magnetRecessDepth: z.number().min(0).max(1.5),
  bumperRim: z.number().min(4).max(20),
});
export type CaseParams = z.infer<typeof caseParamsSchema>;

export const constructionSchema = z.object({
  /** auto = derived from the material's flexibility (always active, even without a printer) */
  mode: z.enum(['auto', 'flexible', 'rigid']),
  buttons: z.enum(['auto', 'covers', 'cutouts']),
  lip: z.enum(['auto', 'continuous', 'partial', 'interrupted']),
  /** hard materials: 'spring-arms' adds flexing arms in the long walls (experimental, never chosen automatically) */
  retention: z.enum(['auto', 'spring-arms']).optional(),
  relief: z.object({
    position: z.enum(['auto', 'none', 'volume', 'power', 'both']),
    /** extra length beyond the button cluster on each end */
    margin: z.number().min(0).max(20),
    /** fraction of the sidewall height that is opened (1 = down to the floor) */
    depth: z.number().min(0.2).max(1),
    edgeRadius: z.number().min(0.3).max(6),
    notch: z.boolean(),
    notchWidth: z.number().min(6).max(20),
    reinforcement: z.boolean(),
  }),
});
export type Construction = z.infer<typeof constructionSchema>;

/**
 * Precision Fit (mm, PER SIDE unless stated). Added on top of the material's recommended clearance and the
 * global clearance adjustment. Defaults are neutral, so migrated v1 projects keep their exact geometry.
 */
export const fitSchema = z.object({
  /** extra clearance across the width (left and right walls, each) */
  clearanceX: z.number().min(-0.3).max(0.8).default(0),
  /** extra clearance along the length (top and bottom walls, each) */
  clearanceY: z.number().min(-0.3).max(0.8).default(0),
  /** extra clearance over the phone thickness (phone to retaining lip) */
  clearanceZ: z.number().min(-0.3).max(0.8).default(0),
  /** replaces the material's shrinkage compensation (%); null = use the material profile */
  shrinkageOverride: z.number().min(0).max(2).nullable().default(null),
  /** printer dimensional compensation (mm per side), e.g. from a calibration print; positive opens the cavity */
  printerCompensation: z.number().min(-0.4).max(0.4).default(0),
  /** screen protector thickness to leave room for under the lip (mm) */
  screenProtector: z.number().min(0).max(1).default(0),
  /** camera lens protector thickness (mm), added to the camera height */
  cameraProtector: z.number().min(0).max(1.5).default(0),
});
export type Fit = z.infer<typeof fitSchema>;
export const DEFAULT_FIT: Fit = { clearanceX: 0, clearanceY: 0, clearanceZ: 0, shrinkageOverride: null, printerCompensation: 0, screenProtector: 0, cameraProtector: 0 };

export const appearanceSchema = z.object({
  primary: hex,
  accent: hex,
  finish: finishSchema,
  accentTargets: z.object({ camera: z.boolean(), buttons: z.boolean(), bumpers: z.boolean(), pattern: z.boolean() }),
  layerLines: z.boolean(),
});
export type Appearance = z.infer<typeof appearanceSchema>;

export const featureModeSchema = z.enum(['emboss', 'engrave', 'inlay', 'visual']);
export type FeatureMode = z.infer<typeof featureModeSchema>;

const layerBase = {
  id: z.string(),
  name: z.string(),
  visible: z.boolean(),
  locked: z.boolean(),
  /** back-frame position of the layer centre */
  position: vec2,
  rotation: z.number(),
  depth: z.number().min(0.2).max(3),
};

export const textLayerSchema = z.object({
  ...layerBase,
  type: z.literal('text'),
  text: z.string(),
  fontId: z.string(),
  weight: z.union([z.literal(400), z.literal(500), z.literal(700)]),
  size: z.number().min(2).max(60),
  align: z.enum(['left', 'center', 'right']),
  letterSpacing: z.number().min(-2).max(10),
  lineSpacing: z.number().min(0.6).max(3),
  orientation: z.enum(['horizontal', 'vertical', 'curved']),
  curveRadius: z.number().min(10).max(300),
  color: hex,
  mode: featureModeSchema,
});
export type TextLayer = z.infer<typeof textLayerSchema>;

export const rasterSchema = z.object({ w: z.number().int().positive(), h: z.number().int().positive(), rgba: z.string() });
export type Raster = z.infer<typeof rasterSchema>;

export const imageLayerSchema = z.object({
  ...layerBase,
  type: z.literal('image'),
  /** small preview image (data URL) for visual display */
  preview: z.string(),
  raster: rasterSchema,
  width: z.number().min(5).max(120),
  crop: z.object({ left: z.number(), top: z.number(), right: z.number(), bottom: z.number() }),
  removeBackground: z.boolean(),
  bgTolerance: z.number().min(0).max(160),
  threshold: z.number().min(0).max(255),
  invert: z.boolean(),
  opacity: z.number().min(0).max(1),
  conversion: z.enum(['silhouette', 'relief', 'multicolor']),
  mode: featureModeSchema,
  levels: z.number().int().min(2).max(6),
  colors: z.number().int().min(2).max(8),
  color: hex,
});
export type ImageLayer = z.infer<typeof imageLayerSchema>;

export const SHAPES = ['circle', 'ellipse', 'rect', 'rounded-rect', 'triangle', 'star', 'heart', 'polygon', 'arrow', 'line'] as const;
export type ShapeKind = (typeof SHAPES)[number];

export const shapeLayerSchema = z.object({
  ...layerBase,
  type: z.literal('shape'),
  shape: z.enum(SHAPES),
  width: z.number().min(1).max(120),
  height: z.number().min(1).max(160),
  /** polygon sides / star points */
  sides: z.number().int().min(3).max(16),
  /** star inner radius as a fraction of the outer radius */
  innerRatio: z.number().min(0.2).max(0.9),
  cornerRadius: z.number().min(0).max(30),
  /** 0 = filled; otherwise outline stroke width (mm) */
  stroke: z.number().min(0).max(10),
  color: hex,
  mode: featureModeSchema,
});
export type ShapeLayer = z.infer<typeof shapeLayerSchema>;

export const qrLayerSchema = z.object({
  ...layerBase,
  type: z.literal('qr'),
  /** encoded content (text, URL, vCard, Wi-Fi string, ...) */
  content: z.string().max(600),
  /** side length of the code INCLUDING the quiet zone (mm) */
  size: z.number().min(12).max(80),
  ecc: z.enum(['L', 'M', 'Q', 'H']),
  /** quiet zone width in modules (the QR standard asks for 4) */
  quietZone: z.number().int().min(1).max(6),
  /** false: dark modules are the feature; true: light modules (and the quiet zone) are the feature */
  invert: z.boolean(),
  color: hex,
  mode: featureModeSchema,
});
export type QRLayer = z.infer<typeof qrLayerSchema>;

export const layerSchema = z.discriminatedUnion('type', [textLayerSchema, imageLayerSchema, shapeLayerSchema, qrLayerSchema]);
export type Layer = z.infer<typeof layerSchema>;

/**
 * Modular accessories that are built into the case geometry. Positions are in the back frame (mm).
 * No strength claims: they are geometry only and need physical testing like the rest of the case.
 */
export const accessorySchema = z.discriminatedUnion('kind', [
  z.object({
    id: z.string(), kind: z.literal('lanyard-tab'), visible: z.boolean(),
    /** corner seen from the back */
    anchor: z.enum(['left', 'right']),
    hole: z.number().min(2).max(6),
    length: z.number().min(6).max(14),
    thickness: z.number().min(1.6).max(4),
  }),
  z.object({
    id: z.string(), kind: z.literal('strap-slots'), visible: z.boolean(),
    /** vertical centre of the slot pair (back frame) */
    v: z.number(),
    strapWidth: z.number().min(8).max(30),
    slotWidth: z.number().min(2).max(5),
    /** material bridge between the two slots that the strap wraps around */
    bridge: z.number().min(6).max(30),
  }),
]);
export type Accessory = z.infer<typeof accessorySchema>;

/**
 * Per-opening camera overrides, keyed by camera COMPONENT id (see types/camera.ts, e.g. 'lens-1', 'flash-1',
 * 'module'). Absent fields inherit the global camera params. Size fields (diameter / width / height) are the
 * finished OPENING size and take precedence over `clearance`; the engine never lets an opening become smaller
 * than its hardware plus the minimum clearance. Offsets move only the OPENING, never the phone hardware.
 */
export const cameraOpeningOverrideSchema = z.object({
  diameter: z.number().min(1).max(60).optional(),
  width: z.number().min(1).max(90).optional(),
  height: z.number().min(1).max(120).optional(),
  clearance: z.number().min(0.05).max(3).optional(),
  /** back-frame (u, v) offset of the opening centre from the hardware centre (mm) */
  offset: vec2.optional(),
  shape: z.enum(['circle', 'rounded-rect', 'pill']).optional(),
  rotation: z.number().min(-180).max(180).optional(),
  cornerRadius: z.number().min(0).max(30).optional(),
  /** surround / lip height above the hardware (mm) */
  protection: z.number().min(0).max(3).optional(),
  /** radial width of the raised surround (mm) */
  surroundWidth: z.number().min(0).max(4).optional(),
  /** rounding of the opening's top edge (mm) */
  edgeRadius: z.number().min(0).max(1.5).optional(),
});
export type CameraOpeningOverride = z.infer<typeof cameraOpeningOverrideSchema>;
export const CAMERA_OVERRIDE_FIELDS = ['diameter', 'width', 'height', 'clearance', 'offset', 'shape', 'rotation', 'cornerRadius', 'protection', 'surroundWidth', 'edgeRadius'] as const;

export const cameraDesignSchema = z.object({
  /** global: one set of camera params for every opening; individual: per-opening overrides are applied */
  adjust: z.enum(['global', 'individual']).default('global'),
  openings: z.record(z.string(), cameraOpeningOverrideSchema).default({}),
  /** groups of component ids the user INTENTIONALLY chose to cut as one combined opening */
  combined: z.array(z.array(z.string()).min(2)).default([]),
  /** signature of the phone camera hardware these adjustments were made for (engine/camera/layout.ts › cameraHardwareSignature) */
  hw: z.string().optional(),
});
export type CameraDesign = z.infer<typeof cameraDesignSchema>;
export const DEFAULT_CAMERA_DESIGN: CameraDesign = { adjust: 'global', openings: {}, combined: [] };

/**
 * Multipart construction (engine/assembly). Absent or `enabled: false` = the one-piece case. Overrides are keyed by the
 * stable component id ('main-contour', 'contour-lens-4', 'ring-lens-1', ...); absent fields use the engine's choice.
 */
export const ATTACHMENT_METHODS = ['auto', 'captured', 'snap', 'bonded'] as const;
export const componentOverrideSchema = z.object({
  /** false = keep this feature in the main body; true = also build optional parts (sensor contours) */
  enabled: z.boolean().optional(),
  color: hex.optional(),
  materialId: z.string().optional(),
  method: z.enum(ATTACHMENT_METHODS).optional(),
  /** height above the outside of the back (mm) */
  height: z.number().min(0).max(5).optional(),
  /** radial contour width (mm) */
  width: z.number().min(0.9).max(4).optional(),
  /** component-to-case assembly clearance per side (mm); replaces the material-based value */
  clearance: z.number().min(0).max(0.5).optional(),
});
export type ComponentOverride = z.infer<typeof componentOverrideSchema>;
export const assemblyDesignSchema = z.object({ enabled: z.boolean().default(false), components: z.record(z.string(), componentOverrideSchema).default({}) });
export type AssemblyDesign = z.infer<typeof assemblyDesignSchema>;

/** Current design schema version. v1/v2 documents are migrated on parse: new fields take neutral defaults. */
export const DESIGN_VERSION = 3 as const;

/**
 * Room around the phone's buttons and ports, keyed by feature id ('btn:pwr', 'port:usb'): opening size minus hardware size
 * (mm, both sides together). Absent = the standard room (engine/geometry/openings.ts). The hardware itself never changes.
 */
export const openingRoomSchema = z.object({ length: z.number().min(0.6).max(8).optional(), height: z.number().min(0).max(8).optional() });

/**
 * Case dimensions that may differ per side (custom phones). Every field is optional; absent = the shared params
 * (params.wall for all four walls, the corner radius that follows the phone). Phone dimensions are never changed here.
 */
export const shellSchema = z.object({
  /** wall thickness per side, looking at the screen (mm) */
  walls: z.object({ left: z.number().min(0.6).max(4), right: z.number().min(0.6).max(4), top: z.number().min(0.6).max(4), bottom: z.number().min(0.6).max(4) }).partial().optional(),
  /** extra rounding of the cavity corners beyond the phone's own corner + clearance (mm) */
  innerCornerExtra: z.number().min(0).max(6).optional(),
  /** outer corner radius of the case (mm); absent = phone corner + clearance + wall */
  outerCorner: z.number().min(1).max(30).optional(),
  /** rounding of the case's outer back and front edges (mm); absent = the edge form's own value */
  edgeRound: z.number().min(0).max(4).optional(),
});
export type Shell = z.infer<typeof shellSchema>;

export const designSchema = z.object({
  /** stable id of this design (single-design purchases are tied to it); missing in designs saved before 2026-12-05 */
  id: z.string().optional(),
  version: z.union([z.literal(1), z.literal(2), z.literal(3)]).transform((): typeof DESIGN_VERSION => DESIGN_VERSION),
  name: z.string(),
  phoneId: z.string(),
  materialId: z.string(),
  printerId: z.string().nullable(),
  style: caseStyleSchema,
  params: caseParamsSchema,
  construction: constructionSchema,
  appearance: appearanceSchema,
  fit: fitSchema.default(DEFAULT_FIT),
  accessories: z.array(accessorySchema).default([]),
  camera: cameraDesignSchema.default(DEFAULT_CAMERA_DESIGN),
  /** multipart construction; optional so existing projects stay one-piece */
  assembly: assemblyDesignSchema.optional(),
  /** button and port openings; optional so existing projects keep their exact geometry */
  openings: z.record(z.string(), openingRoomSchema).optional(),
  layers: z.array(layerSchema),
  /**
   * A custom phone travels WITH the design (one source for the studio, the 2D drawing, saved projects, other devices,
   * undo and exports). Used when its id equals phoneId; database phones leave it out.
   */
  phone: phoneProfileSchema.optional(),
  /** per-side case dimensions (custom phones) */
  shell: shellSchema.optional(),
});
export type Design = z.infer<typeof designSchema>;

/** A new random design id. */
export const newDesignId = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

/** What the user can select in the viewport / properties panel. */
export type CaseRegion = 'case' | 'back' | 'sidewall' | 'lip' | 'camera' | 'buttons' | 'relief' | 'ports';
/**
 * Shared selection: the 3D viewport, the 2D drawing and the properties panel all read and write this.
 * `feature` ids are the stable feature ids from types/drawing.ts, e.g. 'cam:lens-1', 'btn:pwr', 'port:usb', 'relief:left'.
 */
export type Selection = { kind: 'region'; region: CaseRegion } | { kind: 'layer'; id: string } | { kind: 'feature'; id: string } | null;
