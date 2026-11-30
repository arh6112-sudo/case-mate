import type { PrinterProfile } from '@/types/profiles';

const NOTE = 'Build volume and nozzle from the manufacturer’s published specifications; accuracy is a typical value, not a measured one.';
const ALL_FDM: PrinterProfile['materials'] = ['PLA', 'PETG', 'TPU', 'ABS', 'ASA', 'PA'];

export const builtinPrinters: PrinterProfile[] = [
  {
    id: 'bambu-x1c', brand: 'Bambu Lab', model: 'X1 Carbon', buildVolume: [256, 256, 256], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 300, maxBedTemp: 110, enclosed: true, materials: ALL_FDM,
    multicolor: { supported: true, maxColors: 4, system: 'AMS (TPU must bypass the AMS)' },
    layerHeight: { min: 0.08, max: 0.28, default: 0.2 }, accuracy: 0.1, slicers: ['Bambu Studio', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'bambu-p1s', brand: 'Bambu Lab', model: 'P1S', buildVolume: [256, 256, 256], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 300, maxBedTemp: 100, enclosed: true, materials: ['PLA', 'PETG', 'TPU', 'ABS', 'ASA'],
    multicolor: { supported: true, maxColors: 4, system: 'AMS' },
    layerHeight: { min: 0.08, max: 0.28, default: 0.2 }, accuracy: 0.1, slicers: ['Bambu Studio', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'bambu-a1-mini', brand: 'Bambu Lab', model: 'A1 mini', buildVolume: [180, 180, 180], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 300, maxBedTemp: 80, enclosed: false, materials: ['PLA', 'PETG', 'TPU'],
    multicolor: { supported: true, maxColors: 4, system: 'AMS lite' },
    layerHeight: { min: 0.08, max: 0.28, default: 0.2 }, accuracy: 0.12, slicers: ['Bambu Studio', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'creality-k1', brand: 'Creality', model: 'K1', buildVolume: [220, 220, 250], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 300, maxBedTemp: 100, enclosed: true, materials: ['PLA', 'PETG', 'TPU', 'ABS', 'ASA'],
    multicolor: { supported: false, maxColors: 1 },
    layerHeight: { min: 0.1, max: 0.35, default: 0.2 }, accuracy: 0.15, slicers: ['Creality Print', 'OrcaSlicer', 'Cura'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'creality-ender3-v3-se', brand: 'Creality', model: 'Ender-3 V3 SE', buildVolume: [220, 220, 250], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 260, maxBedTemp: 100, enclosed: false, materials: ['PLA', 'PETG', 'TPU'],
    multicolor: { supported: false, maxColors: 1 },
    layerHeight: { min: 0.1, max: 0.35, default: 0.2 }, accuracy: 0.2, slicers: ['Creality Print', 'Cura', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'prusa-mk4s', brand: 'Prusa', model: 'MK4S', buildVolume: [250, 210, 220], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 290, maxBedTemp: 120, enclosed: false, materials: ALL_FDM,
    multicolor: { supported: true, maxColors: 5, system: 'MMU3 (optional)' },
    layerHeight: { min: 0.05, max: 0.3, default: 0.2 }, accuracy: 0.1, slicers: ['PrusaSlicer', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'prusa-core-one', brand: 'Prusa', model: 'CORE One', buildVolume: [250, 220, 270], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 290, maxBedTemp: 120, enclosed: true, materials: ALL_FDM,
    multicolor: { supported: false, maxColors: 1 },
    layerHeight: { min: 0.05, max: 0.3, default: 0.2 }, accuracy: 0.1, slicers: ['PrusaSlicer', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'anycubic-kobra-3', brand: 'Anycubic', model: 'Kobra 3', buildVolume: [250, 250, 260], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 300, maxBedTemp: 120, enclosed: false, materials: ['PLA', 'PETG', 'TPU', 'ABS', 'ASA'],
    multicolor: { supported: true, maxColors: 4, system: 'ACE Pro' },
    layerHeight: { min: 0.05, max: 0.35, default: 0.2 }, accuracy: 0.15, slicers: ['Anycubic Slicer Next', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
  {
    id: 'anycubic-kobra-2-neo', brand: 'Anycubic', model: 'Kobra 2 Neo', buildVolume: [220, 220, 250], nozzle: 0.4, extruder: 'direct',
    maxNozzleTemp: 260, maxBedTemp: 110, enclosed: false, materials: ['PLA', 'PETG', 'TPU'],
    multicolor: { supported: false, maxColors: 1 },
    layerHeight: { min: 0.05, max: 0.35, default: 0.2 }, accuracy: 0.2, slicers: ['Cura', 'OrcaSlicer'],
    verification: 'demonstration', sourceNote: NOTE,
  },
];

export const PRINTER_BRANDS = ['Bambu Lab', 'Creality', 'Prusa', 'Anycubic'] as const;
