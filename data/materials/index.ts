import type { MaterialProfile } from '@/types/profiles';

/**
 * Indicative values from common filament datasheets. Real filament grades vary widely —
 * allowableStrain / fitClearance in particular are starting points that require physical fit testing.
 */
export const builtinMaterials: MaterialProfile[] = [
  {
    id: 'tpu-95a', name: 'TPU 95A', family: 'TPU', grade: 'Shore 95A', flexibility: 'flexible',
    flexModulus: 60, allowableStrain: 0.3, fitClearance: 0.05, shrinkage: 0, minWall: 1.2,
    nozzleTemp: [210, 235], bedTemp: [40, 60], heatDeflection: 60, requiresEnclosure: false, prefersDirectDrive: true,
    maxLipOverhang: 1.6, verification: 'demonstration',
    description: 'Recommended starting point for everyday cases. Elastic enough for a closed frame, button covers and a continuous retaining lip.',
  },
  {
    id: 'tpu-85a', name: 'TPU 85A', family: 'TPU', grade: 'Shore 85A', flexibility: 'flexible',
    flexModulus: 25, allowableStrain: 0.4, fitClearance: 0.0, shrinkage: 0, minWall: 1.4,
    nozzleTemp: [215, 235], bedTemp: [40, 60], heatDeflection: 55, requiresEnclosure: false, prefersDirectDrive: true,
    maxLipOverhang: 1.8, verification: 'demonstration',
    description: 'Softer TPU with more grip and shock absorption; slower to print and needs a direct-drive extruder.',
  },
  {
    id: 'petg', name: 'PETG', family: 'PETG', flexibility: 'semi-rigid',
    flexModulus: 2000, allowableStrain: 0.03, fitClearance: 0.25, shrinkage: 0.3, minWall: 1.4,
    nozzleTemp: [230, 250], bedTemp: [70, 85], heatDeflection: 70, requiresEnclosure: false, prefersDirectDrive: false,
    maxLipOverhang: 0.7, verification: 'demonstration',
    description: 'Durable and somewhat tougher than PLA. Treated as rigid construction: open button slots and removal relief are recommended.',
  },
  {
    id: 'pla', name: 'PLA', family: 'PLA', flexibility: 'rigid',
    flexModulus: 3500, allowableStrain: 0.015, fitClearance: 0.3, shrinkage: 0.2, minWall: 1.6,
    nozzleTemp: [195, 220], bedTemp: [50, 65], heatDeflection: 55, requiresEnclosure: false, prefersDirectDrive: false,
    maxLipOverhang: 0.5, verification: 'demonstration',
    description: 'Good for prototypes and decorative cases. Brittle under repeated flexing and softens in a hot car; rigid construction mode is mandatory.',
  },
  {
    id: 'abs', name: 'ABS', family: 'ABS', flexibility: 'rigid',
    flexModulus: 2200, allowableStrain: 0.025, fitClearance: 0.3, shrinkage: 0.6, minWall: 1.6,
    nozzleTemp: [235, 260], bedTemp: [95, 110], heatDeflection: 95, requiresEnclosure: true, prefersDirectDrive: false,
    maxLipOverhang: 0.6, verification: 'demonstration',
    description: 'Heat resistant engineering plastic. Needs an enclosure; shrinkage is compensated in the cavity.',
  },
  {
    id: 'asa', name: 'ASA', family: 'ASA', flexibility: 'rigid',
    flexModulus: 2000, allowableStrain: 0.025, fitClearance: 0.3, shrinkage: 0.5, minWall: 1.6,
    nozzleTemp: [240, 260], bedTemp: [90, 110], heatDeflection: 95, requiresEnclosure: true, prefersDirectDrive: false,
    maxLipOverhang: 0.6, verification: 'demonstration',
    description: 'Like ABS with better UV resistance. Needs an enclosure.',
  },
  {
    id: 'pa', name: 'PA (Nylon)', family: 'PA', flexibility: 'semi-rigid',
    flexModulus: 1400, allowableStrain: 0.045, fitClearance: 0.25, shrinkage: 0.8, minWall: 1.4,
    nozzleTemp: [250, 290], bedTemp: [70, 100], heatDeflection: 80, requiresEnclosure: true, prefersDirectDrive: false,
    maxLipOverhang: 0.8, verification: 'demonstration',
    description: 'Tough and fatigue resistant. Must be dried; needs high temperatures and an enclosure.',
  },
];
