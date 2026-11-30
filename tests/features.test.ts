import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { createTextLayer } from '@/data/defaults';
import { textToPolygons, getFont } from '@/engine/text/text';
import { traceContours, bytesToB64, imageToRegions } from '@/engine/images/raster';
import type { ImageLayer } from '@/types/design';
import { input, loadFonts, wasmP } from './helpers';

const status = (r: ReturnType<typeof generate>, id: string) => r.checks.find((c) => c.id === id)?.status;
const shoelace = (p: [number, number][]) => p.reduce((s, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return s + x * y2 - x2 * y; }, 0) / 2;

function testImage(): ImageLayer {
  // 40×40: black square ring on white, red dot in the middle
  const w = 40, h = 40, d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const ring = x >= 8 && x < 32 && y >= 8 && y < 32 && !(x >= 14 && x < 26 && y >= 14 && y < 26);
    const dot = x >= 17 && x < 23 && y >= 17 && y < 23;
    const [r, g, b] = ring ? [0, 0, 0] : dot ? [220, 20, 20] : [255, 255, 255];
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
  }
  return {
    id: 'img1', type: 'image', name: 'Logo', visible: true, locked: false, position: [0, -10], rotation: 0, depth: 0.6,
    preview: '', raster: { w, h, rgba: bytesToB64(d) }, width: 30, crop: { left: 0, top: 0, right: 0, bottom: 0 },
    removeBackground: true, bgTolerance: 40, threshold: 128, invert: false, opacity: 1, conversion: 'silhouette', mode: 'engrave',
    levels: 3, colors: 3, color: '#ffffff',
  };
}

describe('text engine', () => {
  it('lays out real glyph outlines at the requested cap height', () => {
    const font = getFont('inter-700', loadFonts()['inter-700']);
    const layer = createTextLayer({ text: 'HELLO', size: 10, position: [0, 0], letterSpacing: 0 });
    const polys = textToPolygons(font, layer, 'preview');
    const ys = polys.flat().map((p) => p[1]);
    const xs = polys.flat().map((p) => p[0]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(10, 0);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(30);
  });

  it('engraves, inlays and embosses text into the exported geometry', async () => {
    const wasm = await wasmP;
    const base = generate(wasm, input());
    const engr = generate(wasm, input({ layers: [createTextLayer({ mode: 'engrave', size: 10 })] }));
    const emb = generate(wasm, input({ layers: [createTextLayer({ mode: 'emboss', size: 10 })] }));
    const inl = generate(wasm, input({ layers: [createTextLayer({ mode: 'inlay', size: 10, color: '#ff0000' })] }));
    expect(engr.stats.volume).toBeLessThan(base.stats.volume - 5);
    expect(emb.stats.volume).toBeGreaterThan(base.stats.volume + 5);
    expect(emb.parts.some((p) => p.role === 'emboss')).toBe(true);
    expect(inl.parts.some((p) => p.role === 'inlay' && p.color === '#ff0000')).toBe(true);
    expect(Math.abs(inl.stats.volume - base.stats.volume)).toBeLessThan(1);
    for (const r of [engr, emb, inl]) {
      expect(status(r, 'watertight')).toBe('pass');
      expect(status(r, 'disconnected')).toBe('pass');
    }
    expect(status(emb, 'overhang')).toBe('review');
  });

  it('warns when text is too thin for the nozzle', async () => {
    const wasm = await wasmP;
    const small = createTextLayer({ text: 'fine print', size: 2, weight: 400 });
    const r = generate(wasm, input({ printerId: 'bambu-p1s', layers: [small] }));
    expect(['review', 'fail']).toContain(status(r, `feature-${small.id}`));
    const big = createTextLayer({ text: 'BOLD', size: 9, weight: 700 });
    const r2 = generate(wasm, input({ printerId: 'bambu-p1s', layers: [big] }));
    expect(status(r2, `feature-${big.id}`)).toBe('pass');
  });
});

describe('image conversion', () => {
  it('traces pixel contours with correct holes', () => {
    const w = 10, h = 10, m = new Uint8Array(w * h);
    for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) m[y * w + x] = 1;
    for (let y = 4; y < 6; y++) for (let x = 4; x < 6; x++) m[y * w + x] = 0;
    const loops = traceContours(m, w, h);
    const area = Math.abs(loops.reduce((s, l) => s + shoelace(l), 0));
    expect(loops).toHaveLength(2);
    expect(area).toBe(36 - 4);
  });

  it('converts an image into silhouette, relief and multicolour regions', () => {
    const img = testImage();
    const sil = imageToRegions(img);
    expect(sil.regions).toHaveLength(1);
    expect(sil.regions[0].polys.length).toBeGreaterThanOrEqual(2);
    const multi = imageToRegions({ ...img, conversion: 'multicolor', colors: 2 });
    expect(multi.regions).toHaveLength(2);
    const reds = multi.regions.filter((r) => parseInt(r.color.slice(1, 3), 16) > 150);
    expect(reds).toHaveLength(1);
    const relief = imageToRegions({ ...img, conversion: 'relief', levels: 3 });
    expect(relief.regions).toHaveLength(3);
  });

  it('turns images into printable multicolour inlays', async () => {
    const wasm = await wasmP;
    const img = { ...testImage(), conversion: 'multicolor' as const, colors: 2, mode: 'inlay' as const };
    const r = generate(wasm, input({ printerId: 'bambu-x1c', layers: [img] }));
    const inlays = r.parts.filter((p) => p.role === 'inlay');
    expect(inlays.length).toBe(2);
    expect(status(r, 'multicolor')).toBe('pass');
    expect(status(r, 'watertight')).toBe('pass');
  });
});
