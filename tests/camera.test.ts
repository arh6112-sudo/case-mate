import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { lensLayout } from '@/engine/geometry/camera';
import { builtinPhones } from '@/data/phones';
import { createDefaultDesign } from '@/data/defaults';
import { CAMERA_SHAPES, designSchema, type Design } from '@/types/design';
import { input, wasmP } from './helpers';

const status = (r: ReturnType<typeof generate>, id: string) => r.checks.find((c) => c.id === id)?.status;
const withCamera = (phoneId: string, p: Partial<Design['params']>) => {
  const d = createDefaultDesign({ phoneId });
  return { ...d, params: { ...d.params, ...p } };
};

// square island, camera bar, lens column, circular module, full-width plateau, vertical pill, edge-hugging island
const PHONES = ['apple-iphone-16-pro', 'google-pixel-8', 'samsung-galaxy-s25', 'oneplus-13', 'apple-iphone-air', 'apple-iphone-16', 'samsung-galaxy-s21'];

describe('camera opening settings', () => {
  it('estimates lenses that sit inside the camera island for every phone', () => {
    for (const phone of builtinPhones) {
      const cam = phone.camera;
      for (const l of lensLayout(cam)) {
        expect(Math.abs(l.u - cam.u) + l.d / 2, phone.id).toBeLessThanOrEqual(cam.width / 2 + 0.01);
        expect(Math.abs(l.v - cam.v) + l.d / 2, phone.id).toBeLessThanOrEqual(cam.height / 2 + 0.01);
      }
    }
  });

  it('builds every shape × opening mode as a watertight case that clears and protects the camera', async () => {
    const wasm = await wasmP;
    const failures: string[] = [];
    for (const phoneId of PHONES) {
      for (const cameraShape of CAMERA_SHAPES) {
        for (const cameraOpening of ['single', 'separate'] as const) {
          const r = generate(wasm, input(withCamera(phoneId, { cameraShape, cameraOpening })));
          const tag = `${phoneId}/${cameraShape}/${cameraOpening}`;
          for (const id of ['watertight', 'disconnected', 'self-intersection'])
            if (status(r, id) !== 'pass') failures.push(`${tag}: ${id} ${r.checks.find((c) => c.id === id)?.detail}`);
          if (status(r, 'camera') !== 'pass') failures.push(`${tag}: camera check ${r.checks.find((c) => c.id === 'camera')?.detail}`);
        }
      }
    }
    if (failures.length) console.error(failures.join('\n'));
    expect(failures).toEqual([]);
  }, 600000);

  it('makes the opening bigger for enclosing shapes and smaller for separate lenses', async () => {
    const wasm = await wasmP;
    const vol = (p: Partial<Design['params']>) => generate(wasm, input(withCamera('apple-iphone-16-pro', { cameraProtection: 0, ...p }))).stats.volume;
    const fitted = vol({ cameraShape: 'match' });
    // a circle around a square island removes more material than the fitted opening
    expect(vol({ cameraShape: 'circle' })).toBeLessThan(fitted);
    // separate lens holes leave material between the lenses
    expect(vol({ cameraOpening: 'separate' })).toBeGreaterThan(fitted);
  });

  it('reports trimming when a large shape runs past the flat back, with a fix', async () => {
    const wasm = await wasmP;
    const r = generate(wasm, input(withCamera('apple-iphone-17-pro-max', { cameraShape: 'triangle' })));
    const c = r.checks.find((x) => x.id === 'camera-shape');
    expect(c?.status).toBe('review');
    expect(c?.fixes?.[0].patch).toEqual({ kind: 'params', values: { cameraShape: 'match' } });
  });

  it('loads designs saved before camera settings existed', () => {
    const d = createDefaultDesign();
    const { cameraShape: _s, cameraOpening: _o, cameraCornerRadius: _r, ...oldParams } = d.params;
    const parsed = designSchema.parse({ ...d, params: oldParams });
    expect(parsed.params.cameraShape).toBe('match');
    expect(parsed.params.cameraOpening).toBe('single');
  });
});
