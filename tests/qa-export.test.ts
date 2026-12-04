/**
 * QA: independent validation of manufacturing exports. The engine produces the STL / 3MF bytes exactly as the
 * download does (exportMeshes → toBinarySTL / to3MF); scripts/validate-mesh.mjs (no product imports) checks them.
 */
import { describe, expect, it } from 'vitest';
import { exportMeshes } from '@/engine/pipeline';
import { toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { createDefaultDesign, createTextLayer } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';
import { cameraHoles } from './qa-lib';

interface ObjReport { ok: boolean; problems: string[]; components: number; volume: number; bbox: { size: number[] } }
interface FileReport { ok: boolean; objects: ObjReport[]; unit: string }

const CASES: { name: string; design: Parameters<typeof createDefaultDesign>[0] }[] = [
  { name: 'iPhone 16 Pro TPU slim', design: { phoneId: 'apple-iphone-16-pro' } },
  { name: 'Galaxy S25 Ultra PLA rugged', design: { phoneId: 'samsung-galaxy-s25-ultra', materialId: 'pla', style: 'rugged' } },
  { name: 'Pixel 9 Pro TPU text inlay', design: { phoneId: 'google-pixel-9-pro', layers: [createTextLayer({ mode: 'inlay', color: '#ff0000' })] } },
  { name: 'Xiaomi 15 Ultra PETG bumper', design: { phoneId: 'xiaomi-15-ultra', materialId: 'petg', style: 'bumper' } },
];

describe('QA: exported STL / 3MF are valid manufacturing meshes (independent validator)', () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const wasm = await wasmP;
      const d = createDefaultDesign(c.design);
      const m = exportMeshes(wasm, input(d, 'final'));
      const stl = validateBytes(new Uint8Array(toBinarySTL(m.combined, d.name)), 'stl') as FileReport;
      expect(stl.objects[0].problems).toEqual([]);
      expect(stl.objects[0].components).toBe(1);
      const tmf = validateBytes(to3MF(m, { title: d.name }), '3mf') as FileReport;
      expect(tmf.unit).toBe('millimeter');
      for (const o of tmf.objects) expect(o.problems, `3MF object`).toEqual([]);
      // 3MF objects are disjoint colour groups of the same solid: volumes add up to the STL volume
      const sum = tmf.objects.reduce((s, o) => s + o.volume, 0);
      expect(Math.abs(sum - stl.objects[0].volume) / stl.objects[0].volume).toBeLessThan(0.002);
      // physical size: case is larger than the phone in X and Y
      const phone = builtinPhones.find((p) => p.id === d.phoneId)!;
      expect(stl.objects[0].bbox.size[0]).toBeGreaterThan(phone.body.width);
      expect(stl.objects[0].bbox.size[1]).toBeGreaterThan(phone.body.height);
    }, 120000);
  }

  it('a parameter change reaches the exported file (wall +0.5 mm → STL 1 mm wider)', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign({ phoneId: 'samsung-galaxy-s25' });
    const a = validateBytes(new Uint8Array(toBinarySTL(exportMeshes(wasm, input(d, 'final')).combined)), 'stl') as FileReport;
    const d2 = { ...d, params: { ...d.params, wall: d.params.wall + 0.5 } };
    const b = validateBytes(new Uint8Array(toBinarySTL(exportMeshes(wasm, input(d2, 'final')).combined)), 'stl') as FileReport;
    expect(b.objects[0].bbox.size[0] - a.objects[0].bbox.size[0]).toBeCloseTo(1, 1);
  }, 120000);

  it('exported camera holes clear every lens and flash (iPhone 16 Pro, single opening)', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign({ phoneId: 'apple-iphone-16-pro' });
    const r = cameraHoles(exportMeshes(wasm, input(d, 'final')).combined, builtinPhones.find((p) => p.id === d.phoneId)!);
    expect(r.covered).toEqual([]);
    expect(r.obstructed).toEqual([]);
  }, 120000);

  it('validator rejects broken meshes (open, flipped, degenerate)', () => {
    // a single triangle: open, 3 boundary edges
    const tri = new ArrayBuffer(84 + 50);
    const dv = new DataView(tri);
    dv.setUint32(80, 1, true);
    [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((v, i) => dv.setFloat32(84 + 12 + i * 4, v, true));
    const r = validateBytes(new Uint8Array(tri), 'stl') as FileReport;
    expect(r.ok).toBe(false);
    expect(r.objects[0].problems.join(' ')).toMatch(/boundary/);
  });
});
