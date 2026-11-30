import type { Design } from '@/types/design';
import { createDefaultDesign, createTextLayer } from './defaults';
import { caseStyles, defaultParams } from './case-styles';

export interface Template {
  id: string;
  name: string;
  description: string;
  build: () => Design;
}

function styled(style: Design['style'], extra: Partial<Design> = {}): Design {
  const s = caseStyles.find((c) => c.id === style)!;
  const base = createDefaultDesign();
  return { ...base, style, params: { ...defaultParams, ...s.defaults }, ...extra };
}

export const templates: Template[] = [
  {
    id: 'everyday-tpu', name: 'Everyday TPU', description: 'Slim flexible case with button covers and a subtle engraved monogram.',
    build: () => styled('slim', { name: 'Everyday TPU', layers: [createTextLayer({ text: 'A.M.', fontId: 'playfair-display', size: 9, position: [0, -40] })] }),
  },
  {
    id: 'trail-rugged', name: 'Trail Rugged', description: 'Reinforced corners in accent colour, grip ribs and a knurled back.',
    build: () => {
      const d = styled('rugged', { name: 'Trail Rugged' });
      return { ...d, params: { ...d.params, texture: 'knurl' }, appearance: { ...d.appearance, primary: '#3b4a3f', accent: '#f2b134' } };
    },
  },
  {
    id: 'pla-prototype', name: 'Rigid PLA prototype', description: 'Rigid construction: open volume-side relief, partial lip, removal notch.',
    build: () => styled('slim', { name: 'Rigid PLA prototype', materialId: 'pla' }),
  },
  {
    id: 'honeycomb', name: 'Honeycomb', description: 'Lightweight hex lattice back with a full sidewall frame.',
    build: () => {
      const d = styled('lattice', { name: 'Honeycomb' });
      return { ...d, appearance: { ...d.appearance, primary: '#f4f1ea', accent: '#1e1e1e' } };
    },
  },
  {
    id: 'deco', name: 'Art Deco', description: 'Diamond inlay pattern in two colours, ready for multicolour printers.',
    build: () => {
      const d = styled('designer', { name: 'Art Deco', printerId: 'bambu-x1c' });
      return { ...d, appearance: { ...d.appearance, primary: '#101820', accent: '#d4af37', finish: 'satin' } };
    },
  },
  {
    id: 'mag', name: 'Magnetic Ring', description: 'Recess for a self-adhesive magnet ring insert on the inside of the back.',
    build: () => styled('magnetic', { name: 'Magnetic Ring' }),
  },
];
