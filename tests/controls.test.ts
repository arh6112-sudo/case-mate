/**
 * Every user-facing control must have a visible effect on the engine output (geometry or part colours)
 * in the context where the UI offers it. This catches "dead" controls.
 */
import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { createDefaultDesign, createTextLayer } from '@/data/defaults';
import { caseStyles, defaultParams } from '@/data/case-styles';
import { bytesToB64 } from '@/engine/images/raster';
import type { Design, ImageLayer, Layer, TextLayer } from '@/types/design';
import type { EngineResult } from '@/types/engine';
import { input, wasmP } from './helpers';

function checksum(a: Float32Array) {
  let s = 0;
  for (let i = 0; i < a.length; i += 3) s += a[i] * 1.31 + a[i + 1] * 1.77 + a[i + 2] * 2.13;
  return s.toFixed(1);
}

function sig(r: EngineResult) {
  const parts = r.parts.filter((p) => p.role !== 'phone').map((p) => `${p.id}:${p.color}:${p.mesh.indices.length}:${p.mesh.positions.length}:${checksum(p.mesh.positions)}`).sort().join('|');
  return `${r.stats.volume.toFixed(2)}#${r.stats.triangles}#${r.stats.bbox.min.map((v) => v.toFixed(2))}#${r.stats.bbox.max.map((v) => v.toFixed(2))}#${parts}`;
}

function styled(style: Design['style'], extra: Partial<Design> = {}): Design {
  const s = caseStyles.find((c) => c.id === style)!;
  const d = createDefaultDesign();
  return { ...d, style, params: { ...defaultParams, ...s.defaults }, ...extra };
}

/** a simple 40×40 test image: dark disc with a mid-grey ring on white */
function testImage(): ImageLayer {
  const w = 40, h = 40, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.hypot(x - 20, y - 20);
    const v = r < 8 ? 20 : r < 14 ? 120 : r < 17 ? 200 : 255;
    const i = (y * w + x) * 4;
    px[i] = v; px[i + 1] = r < 8 ? 20 : v; px[i + 2] = r < 8 ? 200 : v; px[i + 3] = 255;
  }
  return {
    id: 'i_test', type: 'image', name: 'img', visible: true, locked: false, position: [0, 0], rotation: 0, depth: 0.6, preview: '',
    raster: { w, h, rgba: bytesToB64(px) }, width: 30, crop: { left: 0, top: 0, right: 0, bottom: 0 }, removeBackground: false, bgTolerance: 40,
    threshold: 128, invert: false, opacity: 1, conversion: 'silhouette', mode: 'engrave', levels: 3, colors: 3, color: '#ffffff',
  };
}

type Case = [label: string, base: Design, change: (d: Design) => Design];

const setP = (p: Partial<Design['params']>) => (d: Design): Design => ({ ...d, params: { ...d.params, ...p } });
const setK = (k: Partial<Omit<Design['construction'], 'relief'>>) => (d: Design): Design => ({ ...d, construction: { ...d.construction, ...k } });
const setR = (r: Partial<Design['construction']['relief']>) => (d: Design): Design => ({ ...d, construction: { ...d.construction, relief: { ...d.construction.relief, ...r } } });
const setA = (a: Partial<Design['appearance']>) => (d: Design): Design => ({ ...d, appearance: { ...d.appearance, ...a } });
const setL = (v: Partial<Layer>) => (d: Design): Design => ({ ...d, layers: d.layers.map((l) => ({ ...l, ...v }) as Layer) });

const slim = styled('slim');
const pla = styled('slim', { materialId: 'pla' });
const pattern = styled('designer');
const textured = { ...slim, params: { ...slim.params, texture: 'ribs' as const } };
const accentAll = setA({ accent: '#ff7a1a' });
const text = (t: Partial<TextLayer> = {}) => ({ ...slim, layers: [createTextLayer({ text: 'CASE', position: [0, -20], ...t })] });
const image = (i: Partial<ImageLayer> = {}) => ({ ...slim, layers: [{ ...testImage(), ...i }] });

const CASES: Case[] = [
  // shell
  ['wall', slim, setP({ wall: 2.4 })],
  ['back', slim, setP({ back: 2.2 })],
  ['screenLip', slim, setP({ screenLip: 1.6 })],
  ['lipOverhang (flexible)', slim, setP({ lipOverhang: 1.6 })],
  ['clearanceAdjust', slim, setP({ clearanceAdjust: 0.3 })],
  ['cornerReinforcement', slim, setP({ cornerReinforcement: 1.5 })],
  ['cameraProtection', slim, setP({ cameraProtection: 1.5 })],
  ['cameraClearance', slim, setP({ cameraClearance: 2 })],
  ['cameraRingWidth', slim, setP({ cameraRingWidth: 3 })],
  ...(['rectangle', 'square', 'circle', 'pill', 'triangle', 'hexagon'] as const).map((cameraShape): Case => ['cameraShape ' + cameraShape, slim, setP({ cameraShape })]),
  ['cameraCornerRadius (square)', { ...slim, params: { ...slim.params, cameraShape: 'square' as const } }, setP({ cameraCornerRadius: 9 })],
  ['cameraOpening separate', slim, setP({ cameraOpening: 'separate' })],
  ['cameraShape with separate lenses', { ...slim, params: { ...slim.params, cameraOpening: 'separate' as const } }, setP({ cameraShape: 'circle' })],
  ['edgeShape chamfer', slim, setP({ edgeShape: 'chamfer' })],
  ['edgeShape flat', slim, setP({ edgeShape: 'flat' })],
  ['grip ribs', slim, setP({ grip: 'ribs' })],
  // pattern & texture
  ['pattern hex', slim, setP({ pattern: 'hex' })],
  ['pattern diamond', slim, setP({ pattern: 'diamond' })],
  ['pattern waves', slim, setP({ pattern: 'waves' })],
  ['patternScale', pattern, setP({ patternScale: 12 })],
  ['patternMode engrave', pattern, setP({ patternMode: 'engrave' })],
  ['patternMode emboss', pattern, setP({ patternMode: 'emboss' })],
  ['texture ribs', slim, setP({ texture: 'ribs' })],
  ['texture dots', slim, setP({ texture: 'dots' })],
  ['texture knurl', slim, setP({ texture: 'knurl' })],
  ['textureDepth', textured, setP({ textureDepth: 0.9 })],
  ['magnetRecessDepth', styled('magnetic'), setP({ magnetRecessDepth: 1.2 })],
  ['bumperRim', styled('bumper'), setP({ bumperRim: 14 })],
  ['lattice patternScale', styled('lattice'), setP({ patternScale: 10 })],
  // construction
  ['mode rigid', slim, setK({ mode: 'rigid' })],
  ['mode flexible on PLA', pla, setK({ mode: 'flexible' })],
  ['buttons cutouts', slim, setK({ buttons: 'cutouts' })],
  ['buttons covers on PLA', pla, setK({ buttons: 'covers' })],
  ['lip partial', slim, setK({ lip: 'partial' })],
  ['lip continuous on PLA', pla, setK({ lip: 'continuous' })],
  ['lip interrupted vs continuous (PLA)', setK({ lip: 'continuous' })(pla), setK({ lip: 'interrupted' })],
  ['relief power', pla, setR({ position: 'power' })],
  ['relief both', pla, setR({ position: 'both' })],
  ['relief none', pla, setR({ position: 'none' })],
  ['relief volume on TPU', slim, setR({ position: 'volume' })],
  ['relief margin', pla, setR({ margin: 12 })],
  ['relief depth', pla, setR({ depth: 0.5 })],
  ['relief edgeRadius', pla, setR({ edgeRadius: 5 })],
  ['relief notch off', pla, setR({ notch: false })],
  ['relief notchWidth', pla, setR({ notchWidth: 18 })],
  ['relief reinforcement off', pla, setR({ reinforcement: false })],
  // appearance (part colours)
  ['primary colour', slim, setA({ primary: '#3a6df0' })],
  ['accent colour', slim, setA({ accent: '#2fb36b' })],
  ['accent target camera', slim, (d) => accentAll(setA({ accentTargets: { ...d.appearance.accentTargets, camera: false } })(d))],
  ['accent target buttons', slim, (d) => setA({ accentTargets: { ...d.appearance.accentTargets, buttons: false } })(d)],
  ['accent target bumpers', styled('rugged'), (d) => setA({ accentTargets: { ...d.appearance.accentTargets, bumpers: false } })(d)],
  ['accent target pattern', pattern, (d) => setA({ accentTargets: { ...d.appearance.accentTargets, pattern: false } })(d)],
  // text
  ['text content', text(), setL({ text: 'HELLO' } as Partial<TextLayer>)],
  ['text font', text(), setL({ fontId: 'playfair-display' } as Partial<TextLayer>)],
  ['text weight', text(), setL({ weight: 400 } as Partial<TextLayer>)],
  ['text size', text(), setL({ size: 12 } as Partial<TextLayer>)],
  ['text align (multi-line)', text({ text: 'CASE\nSTUDIO' }), setL({ align: 'left' } as Partial<TextLayer>)],
  ['text letterSpacing', text(), setL({ letterSpacing: 3 } as Partial<TextLayer>)],
  ['text lineSpacing (multi-line)', text({ text: 'CASE\nSTUDIO' }), setL({ lineSpacing: 2 } as Partial<TextLayer>)],
  ['text orientation vertical', text(), setL({ orientation: 'vertical' } as Partial<TextLayer>)],
  ['text orientation curved', text(), setL({ orientation: 'curved' } as Partial<TextLayer>)],
  ['text curveRadius', text({ orientation: 'curved' }), setL({ curveRadius: 80 } as Partial<TextLayer>)],
  ['text rotation', text(), setL({ rotation: 30 })],
  ['text position', text(), setL({ position: [10, -40] })],
  ['text depth', text(), setL({ depth: 0.4 })],
  ['text mode emboss', text(), setL({ mode: 'emboss' })],
  ['text mode inlay', text(), setL({ mode: 'inlay' })],
  ['text color (inlay)', text({ mode: 'inlay' }), setL({ color: '#e5484d' } as Partial<TextLayer>)],
  ['text visible', text(), setL({ visible: false })],
  // image
  ['image width', image(), setL({ width: 45 } as Partial<ImageLayer>)],
  ['image crop', image(), setL({ crop: { left: 0.3, top: 0, right: 0, bottom: 0 } } as Partial<ImageLayer>)],
  ['image threshold', image(), setL({ threshold: 220 } as Partial<ImageLayer>)],
  ['image invert', image(), setL({ invert: true } as Partial<ImageLayer>)],
  ['image removeBackground (multicolour)', image({ mode: 'inlay', conversion: 'multicolor' }), setL({ removeBackground: true } as Partial<ImageLayer>)],
  ['image bgTolerance', image({ mode: 'inlay', conversion: 'multicolor', removeBackground: true, bgTolerance: 10 }), setL({ bgTolerance: 150 } as Partial<ImageLayer>)],
  ['image conversion relief', image(), setL({ conversion: 'relief' } as Partial<ImageLayer>)],
  ['image levels', image({ conversion: 'relief' }), setL({ levels: 5 } as Partial<ImageLayer>)],
  ['image conversion multicolor', image({ mode: 'inlay' }), setL({ conversion: 'multicolor' } as Partial<ImageLayer>)],
  ['image colors', image({ mode: 'inlay', conversion: 'multicolor' }), setL({ colors: 2 } as Partial<ImageLayer>)],
  ['image mode emboss', image(), setL({ mode: 'emboss' })],
  ['image color (emboss)', image({ mode: 'emboss' }), setL({ color: '#e5484d' } as Partial<ImageLayer>)],
  ['image rotation', image(), setL({ rotation: 45 })],
];

describe('every control changes the engine output', () => {
  it.each(CASES)('%s', async (_label, base, change) => {
    const wasm = await wasmP;
    const a = generate(wasm, input(base));
    const b = generate(wasm, input(change(base)));
    expect(sig(b)).not.toBe(sig(a));
    for (const id of ['watertight', 'disconnected', 'self-intersection']) expect(b.checks.find((c) => c.id === id)?.status, id).toBe('pass');
  });
});
