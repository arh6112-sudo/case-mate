import type { Design, TextLayer } from '@/types/design';
import { defaultParams } from './case-styles';

export function uid(prefix = 'l') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createDefaultDesign(overrides: Partial<Design> = {}): Design {
  return {
    version: 1,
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
