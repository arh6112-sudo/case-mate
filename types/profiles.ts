/**
 * Profile schemas for the expandable phone / printer / material databases.
 *
 * Coordinate conventions (all values in millimetres):
 *  - "Front frame": looking at the SCREEN. +X right, +Y towards the top of the phone, +Z out of the screen.
 *    The phone back sits on z = 0 and the screen plane is z = thickness.
 *  - Side features (buttons, ports) are described in the front frame.
 *  - Back features (camera, MagSafe-style ring, decals) are described in the "back frame":
 *    looking at the BACK of the phone, +U right, +V up, origin at the phone centre.
 *    The engine converts back frame -> front frame with x = -u, y = v.
 */
import { z } from 'zod';

/**
 * Verification levels. Never upgraded automatically:
 *  - demonstration: estimated or incomplete mechanical dimensions
 *  - dimension-verified: backed by reliable measurements or mechanical documentation
 *  - print-tested: documented print, installation, removal and retention tests for a stated configuration
 * The legacy v1 value 'verified' is read as 'dimension-verified'.
 */
export const VERIFICATION_LEVELS = ['demonstration', 'dimension-verified', 'print-tested'] as const;
export const verificationSchema = z.preprocess((v) => (v === 'verified' ? 'dimension-verified' : v), z.enum(VERIFICATION_LEVELS));
export const VERIFICATION_LABEL: Record<(typeof VERIFICATION_LEVELS)[number], string> = {
  demonstration: 'Demonstration',
  'dimension-verified': 'Dimension-verified',
  'print-tested': 'Print-tested',
};
export type Verification = z.infer<typeof verificationSchema>;

export const buttonSchema = z.object({
  id: z.string(),
  kind: z.enum(['power', 'volume-up', 'volume-down', 'volume-rocker', 'action', 'camera-control', 'alert-slider']),
  side: z.enum(['left', 'right']),
  /** distance from the TOP edge of the phone to the button centre */
  fromTop: z.number().positive(),
  length: z.number().positive(),
  /** z-extent of the button (along the phone thickness) */
  height: z.number().positive().default(2.6),
});
export type PhoneButton = z.infer<typeof buttonSchema>;

export const bottomFeatureSchema = z.object({
  id: z.string(),
  kind: z.enum(['usb-c', 'speaker', 'microphone', 'sim-tray']),
  /** front-frame x of the feature centre */
  x: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
});
export type BottomFeature = z.infer<typeof bottomFeatureSchema>;

/**
 * Optional per-component hardware fields (camera lenses and back features). Additive: profiles without them stay valid.
 *  - id: stable component id ('lens-1', 'flash-1', 'sensor-1', 'mic-1'; ordering rule in docs/CONTRACT.md).
 *  - protrusion: how far this component stands proud of the flat phone back (mm). When absent, lenses take the
 *    camera `bump` and flash / sensor / microphone openings are treated as flush (0).
 *  - rotation: degrees, counter-clockwise in the back frame (round components ignore it).
 */
const hardwareExtras = z.object({
  id: z.string().regex(/^(lens|flash|sensor|mic)-\d+$/).optional(),
  protrusion: z.number().min(0).max(8).optional(),
  rotation: z.number().min(-180).max(180).optional(),
});

/** Provenance of one group of dimensions. Never upgraded automatically. */
export const DATA_SOURCES = ['published-spec', 'official-drawing', 'measured', 'estimated'] as const;
export const dataSourceSchema = z.enum(DATA_SOURCES);
export type DataSource = z.infer<typeof dataSourceSchema>;
export const DATA_SOURCE_LABEL: Record<DataSource, string> = {
  'published-spec': 'Published specification',
  'official-drawing': 'Official dimensional drawing',
  measured: 'Measured',
  estimated: 'Estimated',
};
export const dataStatusSchema = z.object({ body: dataSourceSchema, camera: dataSourceSchema, buttons: dataSourceSchema, ports: dataSourceSchema });
export type DataStatus = z.infer<typeof dataStatusSchema>;

export const cameraSchema = z.object({
  /** back-frame centre of the camera island */
  u: z.number(),
  v: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  cornerRadius: z.number().nonnegative(),
  /** how far the camera island protrudes beyond the phone back */
  bump: z.number().nonnegative(),
  /** individual lenses (back frame centre + diameter). Estimated from the island when omitted. */
  lenses: z.array(hardwareExtras.extend({ u: z.number(), v: z.number(), d: z.number().positive() })).optional(),
  /**
   * island: lenses sit on a raised plate (island / plateau / visor) of the given size.
   * rings: no plate; each lens ring protrudes on its own (e.g. Galaxy S Ultra). width/height then describe
   * the bounding box of the lens cluster, and `lenses` should be given explicitly.
   */
  layout: z.enum(['island', 'rings']).optional(),
  /** height of the island plate when the lens rings stand higher (defaults to bump - 0.6) */
  plateau: z.number().nonnegative().optional(),
  /**
   * height of the lens cover glass above the flat back, as a separate reference from the island (plateau) and the lens
   * rings (bump). Only recorded when a drawing or measurement gives it; the geometry protects to the highest of the three.
   */
  glass: z.number().nonnegative().optional(),
});

/**
 * Manufacturer accessory reference guide (e.g. Samsung "Reference doc for accessories" / "MPP Cover Guide").
 * Every number is recorded AS PRINTED on the dimensioned drawing; `u` / `v` are the same points converted to the
 * back frame. Nothing here is estimated: a value the guide does not print is left out.
 */
const rangeSchema = z.object({ min: z.number().nonnegative(), max: z.number().nonnegative() });
const guidePointSchema = z.object({
  /** as printed: distance from the top edge and from the right-hand edge, looking at the back */
  fromTop: z.number().positive(),
  fromRight: z.number().positive(),
  /** back-frame centre derived from the printed values and the body size */
  u: z.number(),
  v: z.number(),
});
const guideMagnetSchema = z.object({
  rIn: z.number().positive(),
  rOut: z.number().positive(),
  /** radial width */
  width: z.number().positive(),
  thickness: z.number().positive(),
  /** angular size of one piece (θm / θA,m / θB,m) in degrees */
  angle: z.number().positive().optional(),
  grade: z.string(),
  finish: z.string(),
  /** magnetisation pattern as described on the sheet */
  magnetization: z.string(),
});
export const accessoryGuideSchema = z.object({
  /** documents the values come from (title, revision date, file name) */
  documents: z.array(z.string()).min(1),
  nfc: guidePointSchema,
  /** wireless charging coil: centre and diameter */
  coil: guidePointSchema.extend({ d: z.number().positive() }),
  /** what must not be blocked or covered, as listed in the drawing's notes */
  notes: z.array(z.string()),
  /** magnetic (MPP / Qi2) cover guide */
  magnet: z.object({
    /** d_shift: the magnet centre lies this far BELOW the device centre */
    shift: z.number(),
    /** θ_tilt: angle from 12 o'clock to the centre of the shield slit / 'A' magnet (deg, as drawn on the back view) */
    tilt: z.number(),
    tiltTolerance: z.number().nonnegative(),
    /** d_z,1: cover thickness over the magnet area */
    coverThickness: rangeSchema,
    /** true when d_z,1 includes the device ↔ cover air gap (S26 sheets); false when the gap is added on top (S25) */
    coverIncludesAirGap: z.boolean(),
    /** d_z,2: magnet ↔ outer cover surface */
    magnetToSurface: rangeSchema,
    /** d_air: device ↔ cover air gap, when printed separately */
    airGap: z.number().nonnegative().optional(),
    /** total thickness d_z,1 + d_air, when printed */
    totalThickness: z.number().positive().optional(),
    /** d_z,3 + d_z,air: inner cover layer plus air gap, when printed */
    innerPlusAir: z.number().nonnegative().optional(),
    pieces: z.number().int().positive(),
    a: guideMagnetSchema,
    b: guideMagnetSchema,
    /** magnetisation / neutral zone widths and angles, keyed exactly as on the sheet (mm or deg) */
    zones: z.record(z.string(), z.number()),
    adhesive: z.number().nonnegative(),
    /** T_tt: total magnet stack thickness (adhesive + magnet / shield + adhesive) */
    stack: z.number().positive(),
    shield: z.object({ material: z.string(), finish: z.string().optional(), rIn: z.number().positive(), rOut: z.number().positive(), width: z.number().positive(), thickness: z.number().positive(), slit: z.number().positive() }),
    /** alternative values printed for a silicone cover */
    silicone: z.object({ coverThickness: z.number().positive(), magnetToSurface: z.number().positive(), thicknessA: z.number().positive(), thicknessB: z.number().positive(), stack: z.number().positive() }).optional(),
    /** sheet tolerance unless otherwise specified (±mm) */
    tolerance: z.number().nonnegative(),
  }),
});
export type AccessoryGuide = z.infer<typeof accessoryGuideSchema>;

export const phoneProfileSchema = z.object({
  id: z.string(),
  brand: z.string(),
  model: z.string(),
  year: z.number().int(),
  verification: verificationSchema,
  sourceNote: z.string(),
  body: z.object({
    width: z.number().positive(),
    height: z.number().positive(),
    thickness: z.number().positive(),
    /** plan-view corner radius */
    cornerRadius: z.number().positive(),
    /** radius of the rounded side edges (profile view) */
    edgeRadius: z.number().nonnegative(),
  }),
  camera: cameraSchema,
  buttons: z.array(buttonSchema),
  bottom: z.array(bottomFeatureSchema),
  /** optional MagSafe-style magnet centre in back frame */
  magnetCenter: z.tuple([z.number(), z.number()]).optional(),
  /** published manufacturing / measurement tolerance used to size openings */
  tolerance: z.number().nonnegative().default(0.15),
  /** optional variant / regional model designation */
  variant: z.string().optional(),
  /** stated measurement uncertainty of the profile's mechanical dimensions (± mm) */
  uncertainty: z.number().nonnegative().optional(),
  /** references (datasheets, drawings, measurement reports) backing the dimensions */
  sources: z.array(z.string()).optional(),
  /** flash / sensor openings in the back frame that must stay unobstructed */
  backFeatures: z.array(hardwareExtras.extend({ kind: z.enum(['flash', 'sensor', 'microphone', 'lens']), u: z.number(), v: z.number(), d: z.number().positive() })).optional(),
  /** provenance of each group of dimensions (absent on older / custom profiles: read `verification` + `sourceNote`) */
  dataStatus: dataStatusSchema.optional(),
  /** references per data group, in addition to `sources` */
  groupSources: z.object({ body: z.array(z.string()), camera: z.array(z.string()), buttons: z.array(z.string()), ports: z.array(z.string()) }).partial().optional(),
  /** manufacturer accessory reference guide (NFC / coil positions, magnetic cover guide), values as printed */
  accessoryGuide: accessoryGuideSchema.optional(),
  /** user-created profile (custom phone editor); never verified automatically */
  custom: z.boolean().optional(),
});
export type PhoneProfile = z.infer<typeof phoneProfileSchema>;

export const materialFamilySchema = z.enum(['TPU', 'PLA', 'PETG', 'ABS', 'ASA', 'PA', 'CUSTOM']);
export type MaterialFamily = z.infer<typeof materialFamilySchema>;

export const flexibilitySchema = z.enum(['flexible', 'semi-rigid', 'rigid']);
export type Flexibility = z.infer<typeof flexibilitySchema>;

export const materialProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  family: materialFamilySchema,
  grade: z.string().optional(),
  flexibility: flexibilitySchema,
  /** flexural modulus, MPa (indicative) */
  flexModulus: z.number().positive(),
  /** strain the material tolerates repeatedly without cracking or permanent set (fraction). Indicative. */
  allowableStrain: z.number().positive(),
  /** recommended radial clearance between phone and cavity, per side (mm) */
  fitClearance: z.number(),
  /** linear shrinkage (%) applied as compensation to the cavity */
  shrinkage: z.number().nonnegative(),
  minWall: z.number().positive(),
  nozzleTemp: z.tuple([z.number(), z.number()]),
  bedTemp: z.tuple([z.number(), z.number()]),
  heatDeflection: z.number(),
  requiresEnclosure: z.boolean(),
  prefersDirectDrive: z.boolean(),
  /** max inward lip overhang the material tolerates by default (mm) */
  maxLipOverhang: z.number().nonnegative(),
  description: z.string(),
  verification: verificationSchema,
});
export type MaterialProfile = z.infer<typeof materialProfileSchema>;

export const printerProfileSchema = z.object({
  id: z.string(),
  brand: z.string(),
  model: z.string(),
  buildVolume: z.tuple([z.number().positive(), z.number().positive(), z.number().positive()]),
  nozzle: z.number().positive(),
  extruder: z.enum(['direct', 'bowden']),
  maxNozzleTemp: z.number(),
  maxBedTemp: z.number(),
  enclosed: z.boolean(),
  materials: z.array(materialFamilySchema),
  multicolor: z.object({ supported: z.boolean(), maxColors: z.number().int().min(1), system: z.string().optional() }),
  layerHeight: z.object({ min: z.number(), max: z.number(), default: z.number() }),
  /** typical XY dimensional accuracy (mm) */
  accuracy: z.number().nonnegative(),
  slicers: z.array(z.string()),
  verification: verificationSchema,
  sourceNote: z.string(),
});
export type PrinterProfile = z.infer<typeof printerProfileSchema>;
