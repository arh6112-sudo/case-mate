/**
 * The design document: everything the user controls. It is plain JSON, which is what
 * the undo/redo history, autosave, project files and the geometry worker all exchange.
 */
import { z } from 'zod';

export const CASE_STYLES = ['slim', 'rugged', 'bumper', 'lattice', 'magnetic', 'designer'] as const;
export const caseStyleSchema = z.enum(CASE_STYLES);
export type CaseStyleId = z.infer<typeof caseStyleSchema>;

export const CAMERA_SHAPES = ['match', 'rectangle', 'square', 'circle', 'pill', 'triangle', 'hexagon'] as const;
export type CameraShape = (typeof CAMERA_SHAPES)[number];

export const finishSchema = z.enum(['matte', 'satin', 'glossy']);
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
  pattern: z.enum(['none', 'hex', 'diamond', 'waves']),
  patternScale: z.number().min(3).max(14),
  patternMode: z.enum(['inlay', 'engrave', 'emboss']),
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

export const layerSchema = z.discriminatedUnion('type', [textLayerSchema, imageLayerSchema]);
export type Layer = z.infer<typeof layerSchema>;

export const designSchema = z.object({
  version: z.literal(1),
  name: z.string(),
  phoneId: z.string(),
  materialId: z.string(),
  printerId: z.string().nullable(),
  style: caseStyleSchema,
  params: caseParamsSchema,
  construction: constructionSchema,
  appearance: appearanceSchema,
  layers: z.array(layerSchema),
});
export type Design = z.infer<typeof designSchema>;

/** What the user can select in the viewport / properties panel. */
export type CaseRegion = 'case' | 'back' | 'sidewall' | 'lip' | 'camera' | 'buttons' | 'relief' | 'ports';
export type Selection = { kind: 'region'; region: CaseRegion } | { kind: 'layer'; id: string } | null;
