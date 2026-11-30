import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { resolveConstruction } from '@/engine/geometry/construction';
import { scoped } from '@/engine/geometry/manifold';
import { buildCase } from '@/engine/geometry/case';
import { QUALITY } from '@/engine/geometry/shapes';
import { createDefaultDesign } from '@/data/defaults';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

const status = (r: ReturnType<typeof generate>, id: string) => r.checks.find((c) => c.id === id)?.status;

/** Does a ray along +X / −X through the given sidewall point hit case material? */
async function wallSolidAt(design: Partial<Design>, side: 'left' | 'right', y: number, z: number) {
  const wasm = await wasmP;
  const inp = input(design);
  const { resolved, dims } = resolveConstruction(inp.design, inp.phone, inp.material);
  return scoped(() => {
    const b = buildCase(wasm, QUALITY.preview, inp.design, inp.phone, dims, resolved, inp.fonts, 'preview');
    const body = b.parts.find((p) => p.id === 'body')!.m;
    const sg = side === 'right' ? 1 : -1;
    const hits = body.rayCast([sg * (dims.Wo / 2 + 5), y, z], [sg * (dims.Wc / 2 - 0.5), y, z]);
    return hits.length > 0;
  });
}

describe('material-aware construction', () => {
  it('derives flexible construction from TPU and rigid construction from PLA', () => {
    const tpu = input();
    const pla = input({ materialId: 'pla' });
    const a = resolveConstruction(tpu.design, tpu.phone, tpu.material).resolved;
    const b = resolveConstruction(pla.design, pla.phone, pla.material).resolved;
    expect(a.mode).toBe('flexible');
    expect(a.buttons).toBe('covers');
    expect(a.lip).toBe('continuous');
    expect(a.reliefSpans).toHaveLength(0);
    expect(b.mode).toBe('rigid');
    expect(b.buttons).toBe('cutouts');
    expect(b.lip).toBe('partial');
    expect(b.reliefSpans.length).toBeGreaterThan(0);
    expect(b.reliefSpans[0].side).toBe('left'); // iPhone volume buttons are on the left
  });

  it('activates rigid mode for PLA even without a printer', () => {
    const pla = input({ materialId: 'pla', printerId: null });
    expect(resolveConstruction(pla.design, pla.phone, pla.material).resolved.mode).toBe('rigid');
  });

  it('opens the sidewall at the volume buttons in the exported geometry (PLA) but not for TPU', async () => {
    const phoneH = 147.6;
    const yVol = phoneH / 2 - 45; // between volume up and down
    expect(await wallSolidAt({ materialId: 'tpu-95a' }, 'left', yVol, 5)).toBe(true);
    expect(await wallSolidAt({ materialId: 'pla' }, 'left', yVol, 5)).toBe(false);
  });

  it('limits the lip overhang for rigid materials automatically', () => {
    const pla = input({ materialId: 'pla' });
    const { dims } = resolveConstruction(pla.design, pla.phone, pla.material);
    expect(dims.lipOverhang).toBeLessThanOrEqual(pla.material.maxLipOverhang);
  });

  it('flags infeasible installation when a rigid case is forced to a continuous lip without relief', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const r = generate(wasm, input({
      materialId: 'pla',
      construction: { ...d.construction, lip: 'continuous', relief: { ...d.construction.relief, position: 'none', notch: false } },
      params: { ...d.params, lipOverhang: 1.2 },
    }));
    expect(status(r, 'mech-insertion')).toBe('fail');
    expect(status(r, 'mech-removal')).toBe('fail');
    expect(r.checks.find((c) => c.id === 'mech-insertion')!.fixes!.length).toBeGreaterThan(0);
  });

  it('passes the mechanical estimates for the default TPU and PLA constructions', async () => {
    const wasm = await wasmP;
    for (const materialId of ['tpu-95a', 'pla', 'petg']) {
      const r = generate(wasm, input({ materialId }));
      expect(status(r, 'mech-insertion'), materialId).not.toBe('fail');
      expect(status(r, 'mech-removal'), materialId).toBe('pass');
      expect(status(r, 'mech-buttons'), materialId).toBe('pass');
      expect(status(r, 'watertight'), materialId).toBe('pass');
      expect(status(r, 'disconnected'), materialId).toBe('pass');
    }
  });

  it('keeps layers when the material changes and still produces valid geometry', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const layers = [{ ...(await import('@/data/defaults')).createTextLayer({ position: [0, -20] }) }];
    const a = generate(wasm, input({ layers }));
    const b = generate(wasm, input({ layers, materialId: 'pla', params: d.params }));
    expect(a.checks.some((c) => c.id.startsWith('feature-'))).toBe(true);
    expect(b.checks.some((c) => c.id.startsWith('feature-'))).toBe(true);
    expect(status(b, 'watertight')).toBe('pass');
  });
});
