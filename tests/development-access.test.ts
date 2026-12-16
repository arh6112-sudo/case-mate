/** Settings opened for testing during development, the goal locks behind them, and fit-test pieces for every kind of phone. */
import { beforeAll, describe, expect, it } from 'vitest';
import { BASELINE, DEVELOPMENT, DEVELOPMENT_ACCESS, releaseStateSchema } from '@/data/release/state';
import { feature, FEATURES } from '@/data/release/features';
import { designViolations, dimensionLock, isAvailable } from '@/engine/release/eligibility';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { findMaterial, phoneOf } from '@/data/registry';
import { CALIBRATION_KINDS, exportCalibration, generateCalibration } from '@/engine/calibration';
import { fileDefects } from '@/engine/geometry/mesh';
import { blankPhone } from '@/store/customPhone';
import { getWasm } from '@/engine/pipeline';
import { withDevelopmentAccess } from '@/services/release';
import type { Design } from '@/types/design';
import type { Wasm } from '@/engine/geometry/manifold';

const thick = (o: Partial<Design> = {}) => { const d = createDefaultDesign(o); d.params = { ...d.params, wall: 2.1, back: 2.4, edgeShape: 'chamfer', cameraProtection: 1.1, screenLip: 1.4 }; return d; };

describe('development access', () => {
  it('opens dimensions, materials and fit tests for listed and custom phones', () => {
    const phone = blankPhone();
    for (const o of [{}, { phoneId: phone.id, phone }, { materialId: 'abs' }, { materialId: 'pa' }] as Partial<Design>[]) expect(designViolations(thick(o), DEVELOPMENT), JSON.stringify(o.materialId)).toEqual([]);
    for (const p of ['params.wall', 'params.back', 'params.cameraProtection', 'fit.clearanceX', 'assembly.components.main-contour.height']) expect(dimensionLock(p, DEVELOPMENT), p).toBeNull();
  });
  it('the goal locks are still there: without the list everything is closed again', () => {
    expect(designViolations(thick(), BASELINE).map((v) => v.featureId)).toEqual(expect.arrayContaining(['shell.thickness', 'shell.edges', 'camera.protection-shape']));
    for (const id of DEVELOPMENT_ACCESS) { expect(isAvailable(id, DEVELOPMENT), id).toBe(true); expect(isAvailable(id, BASELINE), id).toBe(false); }
    // a server state decides for itself: nothing is open by default
    const { developmentAccess: _d, ...old } = DEVELOPMENT;
    expect(releaseStateSchema.parse(old).developmentAccess).toEqual([]);
  });
  it('opens nothing else: no purchases, no phones before their goal, no unfinished features', () => {
    const more = FEATURES.filter((f) => isAvailable(f.id, DEVELOPMENT) && !isAvailable(f.id, BASELINE)).map((f) => f.id);
    expect(more.sort()).toEqual([...DEVELOPMENT_ACCESS].sort());
    expect([DEVELOPMENT.checkoutEnabled, DEVELOPMENT.exportAccess]).toEqual([false, 'open']);
    expect(isAvailable('commerce.subscriptions', { ...DEVELOPMENT, developmentAccess: [...DEVELOPMENT_ACCESS] })).toBe(false);
    for (const id of DEVELOPMENT_ACCESS) expect(feature(id).readiness).not.toBe('not-implemented');
    expect(isAvailable('export.stl', { ...DEVELOPMENT, disabledFeatures: ['shell.thickness'] })).toBe(true);
    expect(isAvailable('shell.thickness', { ...DEVELOPMENT, disabledFeatures: ['shell.thickness'] })).toBe(false);
  });
});

describe('release table in the database', () => {
  it('keeps the testing features open in the preview, closes them at the launch, and can decide itself', () => {
    expect(withDevelopmentAccess({ stage: 0 }).developmentAccess).toEqual(DEVELOPMENT_ACCESS);
    expect(withDevelopmentAccess({ stage: 1 }).developmentAccess).toBeUndefined();
    expect(withDevelopmentAccess({ stage: 0, developmentAccess: [] }).developmentAccess).toEqual([]);
  });
});

describe('fit-test pieces', () => {
  let wasm: Wasm;
  beforeAll(async () => { wasm = await getWasm(); });
  const custom = blankPhone();
  const DESIGNS: [string, Partial<Design>][] = [
    ['iPhone 16 Pro, PLA', { phoneId: 'apple-iphone-16-pro', materialId: 'pla' }], ['Galaxy S26 Ultra, PETG lattice', { phoneId: 'samsung-galaxy-s26-ultra', materialId: 'petg', style: 'lattice' }],
    ['iPhone Air, TPU bumper', { phoneId: 'apple-iphone-air', materialId: 'tpu-95a', style: 'bumper' }], ['custom phone, TPU', { phoneId: custom.id, phone: custom, materialId: 'tpu-95a' }],
    ['custom phone, own walls, PETG', { phoneId: custom.id, phone: custom, materialId: 'petg', shell: { walls: { left: 1.4, right: 2.8, top: 2, bottom: 2.2 } } }],
  ];
  for (const [name, o] of DESIGNS) it.each(CALIBRATION_KINDS)(`${name}: %s is one closed, small piece per variant`, (kind) => {
    const d = createDefaultDesign(o);
    const input = { design: d, phone: phoneOf(d), material: findMaterial(d.materialId), printer: null, fonts: {}, quality: 'final' as const };
    const whole = builtinPhones.length && input.phone.body.width * input.phone.body.height;
    for (const p of generateCalibration(wasm, input, { kind, offsets: [0, 0.1] }).pieces) {
      expect(p.bodies, p.label).toBe(1);
      expect(p.volume).toBeGreaterThan(80);
      expect(p.bbox[0] * p.bbox[1], p.label).toBeLessThan(0.62 * whole); // clearly less filament than a case
    }
    for (const g of exportCalibration(wasm, input, { kind, offsets: [0, 0.1] }).groups) { const x = fileDefects(g.mesh); expect([x.openEdges, x.degenerate], g.name).toEqual([0, 0]); }
  }, 120_000);
});
