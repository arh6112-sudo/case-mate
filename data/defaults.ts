import { DEFAULT_CAMERA_DESIGN, DEFAULT_FIT, DESIGN_VERSION, newDesignId, type Design, type QRLayer, type ShapeLayer, type TextLayer } from '@/types/design';
import { defaultParams } from './case-styles';

export function uid(prefix = 'l') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createDefaultDesign(overrides: Partial<Design> = {}): Design {
  return {
    id: newDesignId(),
    version: DESIGN_VERSION,
    name: 'Untitled case',
    phoneId: 'apple-iphone-15',
    materialId: 'tpu-95a',
    printerId: null,
    style: 'slim',
    params: { ...defaultParams },
    construction: {
      mode: 'auto',
      buttons: 'auto',
      lip: 'auto',
      relief: { position: 'auto', margin: 6, depth: 1, edgeRadius: 2, notch: true, notchWidth: 12, reinforcement: true },
    },
    appearance: {
      primary: '#2b2f36',
      accent: '#ff7a1a',
      finish: 'matte',
      accentTargets: { camera: true, buttons: true, bumpers: true, pattern: true },
      layerLines: false,
    },
    fit: { ...DEFAULT_FIT },
    accessories: [],
    camera: { ...DEFAULT_CAMERA_DESIGN, openings: {}, combined: [] },
    layers: [],
    ...overrides,
  };
}

export function createTextLayer(partial: Partial<TextLayer> = {}): TextLayer {
  return {
    id: uid('t'),
    type: 'text',
    name: 'Text',
    visible: true,
    locked: false,
    position: [0, -30],
    rotation: 0,
    depth: 0.6,
    text: 'CASESTUDIO',
    fontId: 'inter',
    weight: 700,
    size: 7,
    align: 'center',
    letterSpacing: 0.6,
    lineSpacing: 1.2,
    orientation: 'horizontal',
    curveRadius: 40,
    color: '#ffffff',
    mode: 'engrave',
    ...partial,
  };
}

export function createShapeLayer(partial: Partial<ShapeLayer> = {}): ShapeLayer {
  return {
    id: uid('s'), type: 'shape', name: 'Shape', visible: true, locked: false, position: [0, -20], rotation: 0, depth: 0.6,
    shape: 'star', width: 18, height: 18, sides: 5, innerRatio: 0.45, cornerRadius: 2, stroke: 0, color: '#ffffff', mode: 'engrave',
    ...partial,
  };
}

export function createQRLayer(partial: Partial<QRLayer> = {}): QRLayer {
  return {
    id: uid('q'), type: 'qr', name: 'QR code', visible: true, locked: false, position: [0, -25], rotation: 0, depth: 0.6,
    content: 'https://example.com', size: 30, ecc: 'M', quietZone: 4, invert: false, color: '#ffffff', mode: 'engrave',
    ...partial,
  };
}
