/**
 * A rigid case holds the phone only if the lip reaches further in than the fit gap. The overhang is limited by how far
 * the wall may bend (release branch, construction.ts), so thin phones in brittle materials can end up with no hold.
 * An overlap below the print tolerance counts as none.
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { createDefaultDesign } from '@/data/defaults';
import { resolveConstruction } from '@/engine/geometry/construction';
import { BLOCKING_CHECKS } from '@/engine/validation/exportBlockers';
import { analyzeMechanics } from '@/engine/validation/mechanics';

const run = (phoneId: string, materialId: string) => {
  const design = createDefaultDesign({ phoneId, materialId });
  const phone = builtinPhones.find((p) => p.id === phoneId)!;
  const material = builtinMaterials.find((m) => m.id === materialId)!;
  const { dims, resolved } = resolveConstruction(design, phone, material);
  const d = dims;
  const check = analyzeMechanics(design, phone, material, null, d, resolved).checks.find((c) => c.id === 'mech-hold')!;
  return { check: check as typeof check | undefined, engagement: d.lipOverhang - Math.max(d.cx, d.cy) };
};

describe('rigid lip retention', () => {
  it.each(['apple-iphone-air', 'samsung-galaxy-s25-edge'])('%s in PLA: the gap uses up nearly all of the lip, so the case is refused', (id) => {
    const r = run(id, 'pla');
    expect(r.engagement).toBeLessThan(0.15);
    expect(r.check!.status).toBe('fail');
    expect(r.check!.detail).toMatch(/would not be held/);
    expect(BLOCKING_CHECKS.has(r.check!.id)).toBe(true); // export refused
  });
  it('exactly these two built-in phones are affected in PLA', () => {
    expect(builtinPhones.filter((p) => run(p.id, 'pla').check?.status === 'fail').map((p) => p.id).sort()).toEqual(['apple-iphone-air', 'samsung-galaxy-s25-edge']);
  });
  it.each([['apple-iphone-air', 'petg'], ['apple-iphone-air', 'tpu-95a'], ['apple-iphone-17-pro', 'pla']])('%s in %s still holds', (id, m) => {
    expect(run(id, m).check?.status).not.toBe('fail');
  });
  it('Rugged walls on the iPhone 17, formerly marginal, reach the overlap on the two ends', () => {
    const design = createDefaultDesign({ phoneId: 'apple-iphone-17', materialId: 'pla', style: 'rugged', params: { ...createDefaultDesign().params, wall: 2.2, back: 1.8, screenLip: 1.2 } });
    const phone = builtinPhones.find((p) => p.id === design.phoneId)!, material = builtinMaterials.find((m) => m.id === 'pla')!;
    const { dims, resolved } = resolveConstruction(design, phone, material);
    expect(resolved.springArms).toBeUndefined();
    expect(dims.lipOverhang - dims.cx).toBeGreaterThanOrEqual(0.15 - 1e-6);
    expect(analyzeMechanics(design, phone, material, null, dims, resolved).checks.find((c) => c.id === 'mech-hold')!.status).toBe('pass');
  });
});
