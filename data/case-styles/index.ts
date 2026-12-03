import type { CaseParams, CaseStyleId } from '@/types/design';

export interface CaseStyleDef {
  id: CaseStyleId;
  name: string;
  tagline: string;
  /** parameter defaults applied when the style is chosen (user edits after that are kept) */
  defaults: Partial<CaseParams>;
}

export const caseStyles: CaseStyleDef[] = [
  { id: 'slim', name: 'Slim', tagline: 'Minimal thickness', defaults: { wall: 1.4, back: 1.2, cornerReinforcement: 0, pattern: 'none', screenLip: 0.8 } },
  { id: 'rugged', name: 'Rugged', tagline: 'Reinforced corners', defaults: { wall: 2.2, back: 1.8, cornerReinforcement: 1.6, screenLip: 1.2, cameraProtection: 0.8, grip: 'ribs' } },
  { id: 'bumper', name: 'Bumper', tagline: 'Open back frame', defaults: { wall: 1.8, back: 1.4, bumperRim: 9, cornerReinforcement: 0.8 } },
  { id: 'lattice', name: 'Lattice', tagline: 'Lightweight structure', defaults: { wall: 1.6, back: 1.6, pattern: 'hex', patternScale: 6 } },
  { id: 'magnetic', name: 'Magnetic', tagline: 'Magnet ring insert', defaults: { wall: 1.6, back: 2.0, magnetRecessDepth: 0.8 } },
  { id: 'designer', name: 'Designer', tagline: 'Decorative geometry', defaults: { wall: 1.6, back: 1.6, pattern: 'diamond', patternMode: 'inlay', patternScale: 8 } },
];

export const defaultParams: CaseParams = {
  wall: 1.6,
  back: 1.4,
  screenLip: 0.9,
  lipOverhang: 1.0,
  clearanceAdjust: 0,
  cornerReinforcement: 0,
  cameraProtection: 0.6,
  cameraClearance: 0.8,
  cameraRingWidth: 1.6,
  cameraShape: 'match',
  cameraOpening: 'single',
  cameraCornerRadius: 3,
  edgeShape: 'rounded',
  grip: 'none',
  pattern: 'none',
  patternScale: 7,
  patternMode: 'inlay',
  patternRotation: 0,
  patternLine: 0.9,
  patternDepth: 0.6,
  patternSeed: 7,
  patternBorder: 3,
  texture: 'none',
  textureDepth: 0.4,
  magnetRecessDepth: 0,
  bumperRim: 9,
};
