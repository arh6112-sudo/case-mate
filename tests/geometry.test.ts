import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { builtinPhones } from '@/data/phones';
import { caseStyles, defaultParams } from '@/data/case-styles';
import { createDefaultDesign } from '@/data/defaults';
import { input, wasmP } from './helpers';

const status = (r: ReturnType<typeof generate>, id: string) => r.checks.find((c) => c.id === id)?.status;

describe('parametric case generation', () => {
  it('generates a watertight single-body case around the phone', async () => {
    const wasm = await wasmP;
    const r = generate(wasm, input());
    expect(status(r, 'watertight')).toBe('pass');
    expect(status(r, 'disconnected')).toBe('pass');
    expect(status(r, 'self-intersection')).toBe('pass');
    const phone = builtinPhones.find((p) => p.id === createDefaultDesign().phoneId)!;
    const width = r.stats.bbox.max[0] - r.stats.bbox.min[0];
    // phone width + 2×clearance + 2×wall (+ button-cover pads, up to ~0.85 mm per side)
    const expected = phone.body.width + 2 * 0.05 + 2 * defaultParams.wall;
    expect(width).toBeGreaterThanOrEqual(expected - 0.05);
    expect(width).toBeLessThan(expected + 2);
    expect(r.parts.find((p) => p.id === 'phone')).toBeTruthy();
    expect(r.stats.massGrams).toBeGreaterThan(5);
    expect(r.stats.massGrams).toBeLessThan(60);
  });

  it('regenerates geometry for every phone in the database', async () => {
    const wasm = await wasmP;
    for (const phone of builtinPhones) {
      const r = generate(wasm, input({ phoneId: phone.id }));
      expect(status(r, 'watertight'), phone.id).toBe('pass');
      expect(status(r, 'disconnected'), phone.id).toBe('pass');
      const h = r.stats.bbox.max[1] - r.stats.bbox.min[1];
      expect(h, phone.id).toBeGreaterThan(phone.body.height);
    }
  });

  it('builds every case style as a valid printable solid', async () => {
    const wasm = await wasmP;
    const volumes: Record<string, number> = {};
    for (const s of caseStyles) {
      const d = createDefaultDesign({ style: s.id });
      const r = generate(wasm, input({ style: s.id, params: { ...d.params, ...s.defaults } }));
      expect(status(r, 'watertight'), s.id).toBe('pass');
      expect(status(r, 'disconnected'), s.id).toBe('pass');
      volumes[s.id] = r.stats.volume;
    }
    expect(volumes.bumper).toBeLessThan(volumes.slim);
    expect(volumes.lattice).toBeLessThan(volumes.magnetic);
    expect(volumes.rugged).toBeGreaterThan(volumes.slim);
  });

  // one test per phone keeps each synchronous block short (runner stays responsive) and names the failing phone
  it.each(builtinPhones.map((p) => [p.id, p] as const))('%s: watertight and connected with flexible and rigid materials (slim + rugged)', async (_id, phone) => {
    const wasm = await wasmP;
    const failures: string[] = [];
    {
      for (const materialId of ['tpu-95a', 'pla']) {
        for (const style of ['slim', 'rugged'] as const) {
          const s = caseStyles.find((c) => c.id === style)!;
          const d = createDefaultDesign();
          const r = generate(wasm, input({ phoneId: phone.id, materialId, style, params: { ...d.params, ...s.defaults } }));
          for (const id of ['watertight', 'disconnected', 'self-intersection'])
            if (status(r, id) !== 'pass') failures.push(`${phone.id}/${materialId}/${style}: ${id} ${r.checks.find((c) => c.id === id)?.detail}`);
        }
      }
    }
    if (failures.length) console.error(failures.join('\n'));
    expect(failures).toEqual([]);
  }, 120000);

  // thin (Air, S25 Edge), rounded sides (11), flat sides (14 Pro), Ultra with S Pen, circular camera, Pixel bar, compact
  const REPS = ['apple-iphone-air', 'samsung-galaxy-s25-edge', 'apple-iphone-11', 'apple-iphone-14-pro', 'samsung-galaxy-s24-ultra', 'oneplus-13', 'google-pixel-8', 'apple-iphone-13-mini', 'xiaomi-15-ultra', 'sony-xperia-1-vi'];
  it.each(REPS)('%s: watertight and connected for every material × style', async (phoneId) => {
    const wasm = await wasmP;
    const { builtinMaterials } = await import('@/data/materials');
    const failures: string[] = [];
    for (const phone of builtinPhones.filter((p) => p.id === phoneId)) {
      for (const material of builtinMaterials) {
        for (const s of caseStyles) {
          const d = createDefaultDesign();
          const r = generate(wasm, input({ phoneId: phone.id, materialId: material.id, style: s.id, params: { ...d.params, ...s.defaults } }));
          for (const id of ['watertight', 'disconnected', 'self-intersection'])
            if (status(r, id) !== 'pass') failures.push(`${phone.id}/${material.id}/${s.id}: ${id} ${r.checks.find((c) => c.id === id)?.detail}`);
        }
      }
    }
    if (failures.length) console.error(failures.join('\n'));
    expect(failures).toEqual([]);
  }, 120000);

  it('applies physical textures and grip as real geometry', async () => {
    const wasm = await wasmP;
    const base = generate(wasm, input());
    const d = createDefaultDesign();
    const tex = generate(wasm, input({ params: { ...d.params, texture: 'knurl', grip: 'ribs' } }));
    expect(tex.stats.volume).toBeLessThan(base.stats.volume - 50);
    expect(status(tex, 'watertight')).toBe('pass');
  });
});
