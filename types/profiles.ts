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

export const verificationSchema = z.enum(['verified', 'demonstration']);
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
  lenses: z.array(z.object({ u: z.number(), v: z.number(), d: z.number().positive() })).optional(),
});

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
