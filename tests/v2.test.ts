/**
 * CaseStudio 2.0 engine features: schema migration, Precision Fit, procedural patterns (incl. perforation),
 * shape and QR layers, calibration coupons. Everything is checked on the generated geometry.
 */
import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { exportCalibration, generateCalibration, CALIBRATION_KINDS } from '@/engine/calibration';
import { checkWatertight } from '@/engine/geometry/mesh';
import { PATTERN_INFO } from '@/engine/geometry/patterns';
import { encodeQR } from '@/engine/geometry/vector';
import { createDefaultDesign, createQRLayer, createShapeLayer } from '@/data/defaults';
import { designSchema, DEFAULT_FIT, SHAPES, type PatternId } from '@/types/design';
import { phoneProfileSchema } from '@/types/profiles';
import { builtinPhones } from '@/data/phones';
import { parseProject } from '@/engine/export/project';
import { input, wasmP } from './helpers';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';

const check = (r: ReturnType<typeof generate>, id: string) => r.checks.find((c) => c.id === id);
const size = (r: ReturnType<typeof generate>) => r.stats.bbox.max.map((v, i) => v - r.stats.bbox.min[i]);

describe('schema v2 and migration', () => {
  it('migrates a v1 project: version 2, neutral fit, pattern defaults', () => {
    const v1 = JSON.parse(JSON.stringify(createDefaultDesign()));
    v1.version = 1;
    delete v1.fit;
    for (const k of ['patternRotation', 'patternLine', 'patternDepth', 'patternSeed', 'patternBorder']) delete v1.params[k];
    const r = designSchema.safeParse(v1);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.version).toBe(3);
    expect(r.data.fit).toEqual(DEFAULT_FIT);
    expect(r.data.camera).toEqual({ adjust: 'global', openings: {}, combined: [] });
    expect(r.data.params.patternDepth).toBe(0.6);
    const file = parseProject(JSON.stringify({ format: 'casestudio.project', version: 1, design: v1 }));
    expect(file.ok).toBe(true);
  });

  it('reads the legacy "verified" level as dimension-verified and never upgrades demonstration', () => {
    const p = { ...builtinPhones[0], verification: 'verified' };
    expect(phoneProfileSchema.parse(p).verification).toBe('dimension-verified');
    // nothing is print-tested; dimension-verified only where backed by an official dimensional drawing
    expect(builtinPhones.some((ph) => ph.verification === 'print-tested')).toBe(false);
    for (const ph of builtinPhones.filter((x) => x.verification === 'dimension-verified')) expect(ph.sources?.length, ph.id).toBeGreaterThan(0);
  });

  it('a migrated v1 design produces the same geometry as before (neutral defaults)', async () => {
    const wasm = await wasmP;
    const a = generate(wasm, input());
    const v1 = JSON.parse(JSON.stringify(createDefaultDesign()));
    v1.version = 1; delete v1.fit;
    const b = generate(wasm, input(designSchema.parse(v1)));
    expect(b.stats.volume).toBeCloseTo(a.stats.volume, 3);
  });
});

describe('Precision Fit', () => {
  it('X / Y / Z clearances change only their own axis', async () => {
    const wasm = await wasmP;
    const base = size(generate(wasm, input()));
    const x = size(generate(wasm, input({ fit: { ...DEFAULT_FIT, clearanceX: 0.3 } })));
    const y = size(generate(wasm, input({ fit: { ...DEFAULT_FIT, clearanceY: 0.3 } })));
    const z = size(generate(wasm, input({ fit: { ...DEFAULT_FIT, clearanceZ: 0.3 } })));
    expect(x[0] - base[0]).toBeCloseTo(0.6, 1);
    expect(x[1] - base[1]).toBeCloseTo(0, 2);
    expect(y[1] - base[1]).toBeCloseTo(0.6, 1);
    expect(y[0] - base[0]).toBeCloseTo(0, 2);
    expect(z[2] - base[2]).toBeCloseTo(0.3, 2);
    expect(z[0] - base[0]).toBeCloseTo(0, 2);
  });

  it('printer compensation opens X and Y, screen protector raises the lip, shrinkage override replaces the material value', async () => {
    const wasm = await wasmP;
    const base = size(generate(wasm, input({ materialId: 'pla' })));
    const comp = size(generate(wasm, input({ materialId: 'pla', fit: { ...DEFAULT_FIT, printerCompensation: 0.1 } })));
    expect(comp[0] - base[0]).toBeGreaterThan(0.18);
    expect(comp[1] - base[1]).toBeGreaterThan(0.18);
    const prot = size(generate(wasm, input({ fit: { ...DEFAULT_FIT, screenProtector: 0.4 } })));
    const b2 = size(generate(wasm, input()));
    expect(prot[2] - b2[2]).toBeCloseTo(0.4, 2);
    const noShrink = size(generate(wasm, input({ materialId: 'pla', fit: { ...DEFAULT_FIT, shrinkageOverride: 0 } })));
    expect(base[1] - noShrink[1]).toBeGreaterThan(0.2); // PLA profile compensates 0.2 %
  });

  it('camera protector allowance raises the camera lip', async () => {
    const wasm = await wasmP;
    const a = generate(wasm, input());
    const b = generate(wasm, input({ fit: { ...DEFAULT_FIT, cameraProtector: 0.5 } }));
    expect(b.stats.bbox.min[2]).toBeLessThan(a.stats.bbox.min[2] - 0.4);
  });
});

describe('procedural patterns', () => {
  const ids = Object.keys(PATTERN_INFO) as Exclude<PatternId, 'none'>[];
  it.each(ids)('%s engraves real, watertight geometry', async (id) => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const plain = generate(wasm, input({ params: { ...d.params, back: 1.6 } }));
    const r = generate(wasm, input({ params: { ...d.params, pattern: id, patternMode: 'engrave', back: 1.6 } }));
    expect(check(r, 'watertight')?.status).toBe('pass');
    expect(r.stats.bodies).toBe(1);
    expect(r.stats.volume).toBeLessThan(plain.stats.volume - 20);
  });

  it.each(ids.filter((id) => PATTERN_INFO[id].network))('%s perforates the back and stays one piece', async (id) => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const eng = generate(wasm, input({ params: { ...d.params, pattern: id, patternMode: 'engrave' } }));
    const per = generate(wasm, input({ params: { ...d.params, pattern: id, patternMode: 'perforate' } }));
    expect(check(per, 'watertight')?.status).toBe('pass');
    expect(per.stats.bodies).toBe(1);
    expect(per.stats.volume).toBeLessThan(eng.stats.volume);
  });

  it('non-network patterns refuse perforation and engrave instead', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const r = generate(wasm, input({ params: { ...d.params, pattern: 'dots', patternMode: 'perforate' } }));
    expect(r.warnings.some((w) => w.includes('cannot be perforated'))).toBe(true);
    expect(r.stats.bodies).toBe(1);
  });

  it('rotation, seed and line width change the geometry', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign();
    const p = { ...d.params, pattern: 'voronoi' as const, patternMode: 'engrave' as const };
    const a = generate(wasm, input({ params: p })).stats.volume;
    expect(generate(wasm, input({ params: { ...p, patternSeed: 42 } })).stats.volume).not.toBeCloseTo(a, 1);
    expect(generate(wasm, input({ params: { ...p, patternRotation: 30 } })).stats.volume).not.toBeCloseTo(a, 1);
    expect(generate(wasm, input({ params: { ...p, patternLine: 1.6 } })).stats.volume).toBeLessThan(a - 5);
  });
});

describe('shape and QR layers', () => {
  it.each(SHAPES)('%s shape engraves watertight geometry', async (shape) => {
    const wasm = await wasmP;
    const plain = generate(wasm, input());
    const r = generate(wasm, input({ layers: [createShapeLayer({ shape, width: 20, height: 16, stroke: shape === 'line' ? 1.5 : 0 })] }));
    expect(check(r, 'watertight')?.status).toBe('pass');
    expect(r.stats.volume).toBeLessThan(plain.stats.volume - 1);
  });

  it('outline strokes remove less material than filled shapes', async () => {
    const wasm = await wasmP;
    const filled = generate(wasm, input({ layers: [createShapeLayer({ shape: 'circle', width: 24 })] })).stats.volume;
    const ring = generate(wasm, input({ layers: [createShapeLayer({ shape: 'circle', width: 24, stroke: 1.5 })] })).stats.volume;
    expect(ring).toBeGreaterThan(filled);
  });

  it('QR layer: exact module grid, module-size check, quiet zone kept clear of patterns', async () => {
    const wasm = await wasmP;
    const { n } = encodeQR('https://example.com', 'M');
    expect(n).toBe(25); // version 2
    const qr = createQRLayer({ size: 33, quietZone: 4, position: [0, -20] });
    const d = createDefaultDesign();
    const r = generate(wasm, input({ layers: [qr], params: { ...d.params, pattern: 'grid', patternMode: 'engrave' } }));
    expect(check(r, 'watertight')?.status).toBe('pass');
    const c = check(r, `qr-${qr.id}`);
    expect(c).toBeDefined();
    expect(c!.detail).toContain('1.00 mm'); // 33 / (25 + 8) modules
    expect(c!.status).toBe('pass');
    const tiny = generate(wasm, input({ layers: [createQRLayer({ size: 12, ecc: 'H' })] }));
    expect(tiny.checks.find((x) => x.id.startsWith('qr-'))?.status).not.toBe('pass');
  });
});

describe('calibration coupons', () => {
  it.each(CALIBRATION_KINDS)('%s: one connected coupon per variant, cut from the real case', async (kind) => {
    const wasm = await wasmP;
    const r = generateCalibration(wasm, input({ materialId: 'pla' }), { kind, offsets: [-0.1, 0, 0.1, 0.2] });
    expect(r.pieces).toHaveLength(4);
    for (const p of r.pieces) {
      expect(p.volume).toBeGreaterThan(100);
      expect(p.bodies).toBe(1);
    }
  });

  it('variants differ in fit and export as watertight separate objects', async () => {
    const wasm = await wasmP;
    const inp = input({ materialId: 'pla' }, 'final');
    const r = generateCalibration(wasm, input({ materialId: 'pla' }), { kind: 'corner', offsets: [0, 0.3] });
    expect(r.pieces[1].volume).not.toBeCloseTo(r.pieces[0].volume, 1);
    const ex = exportCalibration(wasm, inp, { kind: 'corner', offsets: [0, 0.15, 0.3] });
    expect(ex.groups).toHaveLength(3);
    expect(ex.groups[0].name).toContain('+0.00');
    expect(checkWatertight(ex.combined).ok).toBe(true);
    for (const g of ex.groups) expect(checkWatertight(g.mesh).ok).toBe(true);
  });
});

describe('custom phone profile validation', () => {

  it('accepts every built-in profile without errors', () => {
    for (const p of builtinPhones) expect(validatePhoneProfile(p).errors, p.id).toEqual([]);
  });
  it('rejects impossible dimensions and features', () => {
    const base = builtinPhones[0];
    expect(validatePhoneProfile({ ...base, body: { ...base.body, width: 200 } }).errors.length).toBeGreaterThan(0);
    expect(validatePhoneProfile({ ...base, body: { ...base.body, cornerRadius: 60 } }).errors.length).toBeGreaterThan(0);
    expect(validatePhoneProfile({ ...base, camera: { ...base.camera, u: 60 } }).errors.length).toBeGreaterThan(0);
    expect(validatePhoneProfile({ ...base, buttons: [{ ...base.buttons[0], fromTop: 1 }] }).errors.length).toBeGreaterThan(0);
    expect(validatePhoneProfile({ ...base, custom: true, verification: 'print-tested' }).errors).toContain('Custom profiles cannot mark themselves as verified.');
    expect(validatePhoneProfile({ id: 'x' }).profile).toBeNull();
  });
});

describe('manufacturing cost', () => {
  it('uses solid-model mass unless a slicer weight is given and never invents time-based costs', async () => {
    const { estimateCost, DEFAULT_COST } = await import('@/engine/cost');
    const c = estimateCost(20000, 'PLA', DEFAULT_COST);
    expect(c.massSource).toBe('solid-model');
    expect(c.grams).toBeCloseTo(24.8, 1);
    expect(c.electricity).toBeNull();
    expect(c.timeUnknown).toBe(true);
    expect(c.filamentMeters).toBeCloseTo(24.8 / 1.24 / (Math.PI * 0.875 ** 2), 1);
    const s = estimateCost(20000, 'PLA', { ...DEFAULT_COST, slicerGrams: 12, printHours: 2 });
    expect(s.massSource).toBe('slicer');
    expect(s.material).toBeCloseTo(12 / 1000 * 22, 3);
    expect(s.electricity).toBeCloseTo(0.12 * 2 * 0.35, 3);
    expect(s.total).toBeCloseTo((s.material + s.electricity!) * 1.1, 3);
  });
});

describe('accessories', () => {
  it('lanyard tab adds a printable loop below the case and keeps it one watertight body', async () => {
    const wasm = await wasmP;
    const base = generate(wasm, input());
    const r = generate(wasm, input({ accessories: [{ id: 'a1', kind: 'lanyard-tab', visible: true, anchor: 'left', hole: 3.5, length: 9, thickness: 2.4 }] }));
    expect(check(r, 'watertight')?.status).toBe('pass');
    expect(r.stats.bodies).toBe(1);
    expect(size(r)[1] - size(base)[1]).toBeCloseTo(9, 0);
    expect(r.stats.bbox.min[2]).toBeCloseTo(base.stats.bbox.min[2], 2); // flat on the bed
    expect(r.stats.genus).toBeGreaterThan(base.stats.genus); // the hole is a real through-hole
  });

  it('strap slots cut through the back; overlapping slots are refused with a warning', async () => {
    const wasm = await wasmP;
    const base = generate(wasm, input());
    const r = generate(wasm, input({ accessories: [{ id: 'a2', kind: 'strap-slots', visible: true, v: -45, strapWidth: 20, slotWidth: 3, bridge: 12 }] }));
    expect(check(r, 'watertight')?.status).toBe('pass');
    expect(r.stats.genus).toBe(base.stats.genus + 2);
    const bad = generate(wasm, input({ accessories: [{ id: 'a3', kind: 'strap-slots', visible: true, v: 55, strapWidth: 20, slotWidth: 3, bridge: 12 }] }));
    expect(bad.warnings.some((w) => w.includes('Strap slots'))).toBe(true);
  });
});

describe('export file names (QA-012)', () => {
  it('uses phone + material while the project has the default name, the project name otherwise', async () => {
    const { fileBase } = await import('@/services/download');
    expect(fileBase({ name: 'Untitled case', phoneId: 'samsung-galaxy-s25-ultra', materialId: 'tpu-95a' })).toBe('samsung-galaxy-s25-ultra-tpu-95a-case');
    expect(fileBase({ name: '  ', phoneId: 'google-pixel-8', materialId: 'pla' })).toBe('google-pixel-8-pla-case');
    expect(fileBase({ name: 'My Grip Case', phoneId: 'google-pixel-8', materialId: 'pla' })).toBe('my-grip-case');
  });
});
