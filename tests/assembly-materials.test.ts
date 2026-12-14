/**
 * Material pairs for separate parts (brief §5): the attachment and tolerance depend on BOTH materials, and the
 * material-aware case construction (rigid PLA with installation relief, flexible TPU) is kept when parts are split off.
 */
import { describe, expect, it } from 'vitest';
import { createDefaultDesign } from '@/data/defaults';
import { generate } from '@/engine/pipeline';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

const PHONES = ['apple-iphone-16-pro', 'samsung-galaxy-s26-ultra', 'samsung-galaxy-s25', 'google-pixel-9-pro'];
const PAIRS: { name: string; body: string; parts: string; rigidBody: boolean }[] = [
  { name: 'PLA body + PLA contours', body: 'pla', parts: 'pla', rigidBody: true },
  { name: 'TPU body + PLA (rigid) contours', body: 'tpu-95a', parts: 'pla', rigidBody: false },
  { name: 'PETG body + PETG contours', body: 'petg', parts: 'petg', rigidBody: true },
];

function design(phoneId: string, body: string, parts: string, ids: string[] = ['main-contour', 'secondary-1', 'flash-1', 'sensor-1']): Design {
  return createDefaultDesign({ phoneId, materialId: body, assembly: { enabled: true, components: Object.fromEntries(ids.map((id) => [id, { materialId: parts }])) } });
}

describe('material pairs', () => {
  for (const pair of PAIRS) {
    for (const phoneId of PHONES) {
      it(`${pair.name}: ${phoneId}`, async () => {
        const wasm = await wasmP;
        const plain = generate(wasm, input(createDefaultDesign({ phoneId, materialId: pair.body })));
        const ids = generate(wasm, input(design(phoneId, pair.body, pair.body, []))).assembly!.components.slice(1).map((c) => c.id);
        const r = generate(wasm, input(design(phoneId, pair.body, pair.parts, ids)));
        const a = r.assembly!;
        // the case construction is the material's own, unchanged by splitting parts off
        expect(r.construction.mode).toBe(pair.rigidBody ? 'rigid' : 'flexible');
        expect(r.construction.mode).toBe(plain.construction.mode);
        expect(r.construction.relief).toBe(plain.construction.relief);
        expect(r.construction.lip).toBe(plain.construction.lip);
        if (pair.rigidBody) expect(r.construction.relief).not.toBe('none'); // installation / removal relief kept
        expect(a.components.length).toBeGreaterThan(1);
        for (const c of a.components.slice(1)) {
          expect(c.status, `${c.name}: ${c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ')}`).not.toBe('fail');
          expect(c.materialId).toBe(pair.parts);
          const t = c.tolerance!, j = c.attachment!;
          // a snap fit needs a flexible body to spring over the bead; a rigid body never gets one
          if (pair.rigidBody) expect(j.method).not.toBe('snap');
          // tolerance: one pair-specific clearance, plus printer compensation and shrinkage allowance
          expect(t.radial).toBeCloseTo(t.assembly + t.printer + t.shrinkage, 6);
          expect(t.assembly).toBeCloseTo(pair.rigidBody && pair.parts !== 'tpu-95a' ? 0.15 : 0.08, 6);
          expect(j.ledge).toBeGreaterThanOrEqual(0.6 - 1e-6);
          expect(j.instructions.length).toBeGreaterThan(20);
        }
      }, 120000);
    }
  }

  it('the same part gets a different gap in a flexible and in a rigid body', async () => {
    const wasm = await wasmP;
    const tpu = generate(wasm, input(design('apple-iphone-16-pro', 'tpu-95a', 'pla'))).assembly!.components[1];
    const pla = generate(wasm, input(design('apple-iphone-16-pro', 'pla', 'pla'))).assembly!.components[1];
    expect(tpu.tolerance!.assembly).toBeLessThan(pla.tolerance!.assembly);
  });
});
