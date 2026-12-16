/** Material per separate part: geometry, tolerances, compatibility, printer checks, print jobs and the package. */
import { beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { builtinMaterials } from '@/data/materials';
import { builtinPrinters } from '@/data/printers';
import { findMaterial, findPrinter, phoneOf } from '@/data/registry';
import { checkPair, TESTED_PAIRS } from '@/engine/assembly/compatibility';
import { pairClearance } from '@/engine/assembly/tolerance';
import { materialCode, printerIssues, printJobs, printSettings } from '@/engine/export/printPlan';
import { packageFromMeshes, planPackage } from '@/services/multipartExport';
import { blankPhone } from '@/store/customPhone';
import { designSchema, type Design } from '@/types/design';
import type { Wasm } from '@/engine/geometry/manifold';
// @ts-expect-error plain JavaScript module without types
import { validateBytes } from '../scripts/validate-mesh.mjs';

let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const M = findMaterial;
const input = (d: Design, quality: 'preview' | 'final' = 'preview') => ({ design: d, phone: phoneOf(d), material: M(d.materialId), printer: findPrinter(d.printerId), fonts: {}, quality });
const custom = blankPhone();
const PHONES: [string, Partial<Design>][] = [['iPhone 16 Pro', { phoneId: 'apple-iphone-16-pro' }], ['Galaxy S26 Ultra', { phoneId: 'samsung-galaxy-s26-ultra' }], ['custom phone', { phoneId: custom.id, phone: custom }]];
/** every separate part of the case in one material, with its own colour */
function withParts(o: Partial<Design>, body: string, part: string | ((i: number) => string)): Design {
  const d = createDefaultDesign({ ...o, materialId: body, assembly: { enabled: true, components: {} } });
  const ids = generate(wasm, input(d)).assembly!.components.slice(1).map((c) => c.id);
  expect(ids.length).toBeGreaterThan(0);
  d.assembly!.components = Object.fromEntries(ids.map((id, i) => [id, { materialId: typeof part === 'string' ? part : part(i), color: '#3a6df0' }]));
  return d;
}

describe('combinations from the specification (candidates, not approvals)', () => {
  for (const [name, o] of PHONES) for (const [body, part] of [['tpu-95a', 'petg'], ['tpu-95a', 'pla'], ['petg', 'tpu-95a'], ['pla', 'petg'], ['pla', 'tpu-85a'], ['abs', 'asa'], ['pa', 'tpu-95a'], ['tpu-95a', 'tpu-95a']] as const) {
    it(`${name}: ${body} body with ${part} parts is complete, closed and keeps every camera opening free`, () => {
      const d = withParts(o, body, part);
      const a = generate(wasm, input(d)).assembly!;
      expect(a.valid, a.components.flatMap((c) => c.checks.filter((k) => k.status === 'fail').map((k) => `${c.name}: ${k.detail}`)).join(' ')).toBe(true);
      for (const c of a.components.slice(1)) {
        expect([c.materialId, c.color]).toEqual([part, '#3a6df0']);
        expect(c.checks.find((k) => k.id === 'optical')!.status).toBe('pass');
        expect(c.checks.find((k) => k.id === 'interference')!.status).toBe('pass');
        expect(c.checks.some((k) => k.id === 'materials')).toBe(true);
        expect(c.tolerance!.assembly).toBeCloseTo(pairClearance(M(body), M(part)).clearance, 6);
      }
    }, 120_000);
  }
});

describe('material decides the construction', () => {
  it('the pocket in the case follows the material of the part', () => {
    const tol = (body: string, part: string) => generate(wasm, input(withParts({ phoneId: 'apple-iphone-16-pro' }, body, part))).assembly!.components[1].tolerance!;
    const [soft, hard, warping] = [tol('pla', 'tpu-95a'), tol('pla', 'petg'), tol('pla', 'abs')];
    expect(soft.assembly).toBeLessThan(hard.assembly);
    expect(warping.assembly).toBeGreaterThan(hard.assembly); // ABS can warp
    // PLA shrinks and TPU does not: the closing pocket is opened by the difference
    expect(soft.shrinkage).toBeGreaterThan(0); expect(hard.shrinkage).toBe(0);
    expect(new Set([soft, hard, warping].map((t) => t.radial.toFixed(3))).size).toBe(3);
    expect(tol('tpu-95a', 'petg').assembly).toBeLessThan(soft.assembly); // a soft case stretches around a hard ring
  }, 120_000);
  it('every pair has a level with a reason, and nothing is called tested', () => {
    expect(TESTED_PAIRS.size).toBe(0);
    for (const b of builtinMaterials) for (const p of builtinMaterials) for (const m of ['captured', 'snap', 'bonded'] as const) {
      const r = checkPair(b, p, m);
      expect(r.level).not.toBe('tested');
      if (r.level !== 'computed') expect(r.reasons.length, `${b.id} ${p.id} ${m}`).toBeGreaterThan(0);
    }
    expect(checkPair(M('pla'), M('petg'), 'snap').level).toBe('unsupported');
    expect(checkPair(M('tpu-95a'), M('tpu-85a'), 'snap').level).toBe('unsupported');
    expect(checkPair(M('tpu-95a'), M('petg'), 'captured').level).toBe('computed');
    expect(checkPair(M('petg'), M('tpu-95a'), 'captured').level).toBe('experimental');
  });
});

describe('printers', () => {
  const p = (id: string) => builtinPrinters.find((x) => x.id === id)!;
  it('says what a printer cannot do, and claims nothing without one', () => {
    expect(printerIssues(M('abs'), null)).toEqual([]);
    expect(printerIssues(M('abs'), p('bambu-a1-mini')).map((x) => x.level)).toContain('fail'); // 80 °C bed
    expect(printerIssues(M('pa'), p('bambu-p1s')).map((x) => x.text).join(' ')).toContain('not on the material list');
    expect(printerIssues(M('asa'), p('prusa-mk4s')).map((x) => x.text).join(' ')).toContain('enclosed');
    expect(printerIssues(M('petg'), p('bambu-x1c'))).toEqual([]);
  });
  const parts = (...m: string[]) => m.map((materialId, i) => ({ id: `p${i}`, name: `Part ${i}`, color: '#111111', materialId }));
  it('a filament changer does not mean that every combination prints in one job', () => {
    const j = (m: string[], pr: string | null) => printJobs(parts(...m), M, pr ? p(pr) : null);
    expect(j(['pla', 'pla'], 'bambu-x1c')).toMatchObject({ together: true });
    expect(j(['tpu-95a', 'petg'], 'bambu-x1c')).toMatchObject({ together: false });
    expect(j(['pla', 'abs'], 'bambu-x1c')).toMatchObject({ together: false });
    expect(j(['abs', 'asa'], 'bambu-x1c')).toMatchObject({ together: true });
    expect(j(['abs', 'asa'], 'creality-k1')).toMatchObject({ together: false });
    expect(j(['abs', 'asa'], null)).toMatchObject({ together: false });
    expect(j(['tpu-95a', 'petg', 'petg'], null).jobs.map((x) => x.parts.length)).toEqual([1, 2]);
  });
  it('settings stay inside the limits of material and printer', () => {
    for (const m of builtinMaterials) for (const pr of [null, ...builtinPrinters]) for (const type of ['main-body', 'main-contour'] as const) {
      const s = printSettings(m, pr, { type, attachment: null });
      expect(s.nozzleTemp).toEqual(m.nozzleTemp);
      if (pr) { expect(s.layerHeight).toBeGreaterThanOrEqual(pr.layerHeight.min); expect(s.layerHeight).toBeLessThanOrEqual(pr.layerHeight.max); }
    }
  });
});

describe('package', () => {
  for (const [name, o] of PHONES) it(`${name}: files, print jobs and manifest name the material of every part`, () => {
    const order = ['petg', 'pla', 'asa', 'petg', 'pla', 'asa'];
    const d = { ...withParts({ ...o, name: 'Mixed' }, 'tpu-95a', (i) => order[i]), printerId: 'bambu-x1c' };
    const back = designSchema.parse(JSON.parse(JSON.stringify(d))); // as saved in a project or an account
    expect(back.assembly).toEqual(d.assembly);
    const pkg = packageFromMeshes(back, exportMeshes(wasm, input(back, 'final')), '2026-12-16T00:00:00Z');
    const zip = unzipSync(pkg.data);
    expect(Object.keys(zip).sort()).toEqual(planPackage(back, generate(wasm, input(back))).files.map((f) => f.name).sort()); // what was announced
    const man = JSON.parse(strFromU8(zip['manifest.json']));
    for (const c of man.components) {
      const own = c.id === 'main-body' ? 'tpu-95a' : back.assembly!.components[c.id].materialId!;
      expect(c.material).toBe(own);
      expect(c.file).toContain(`_${materialCode(M(own))}.stl`);
      expect(c.printSettings.nozzleTemp).toEqual(M(own).nozzleTemp);
      if (c.id !== 'main-body') { expect(c.assembly.length).toBeGreaterThan(20); expect(c.materialPair.level).not.toBe('tested'); }
      expect((validateBytes(zip[c.file], 'stl') as { ok: boolean }).ok, c.file).toBe(true);
    }
    // one plate per material, and no plate mixes materials
    const mats = new Set(man.components.map((c: { material: string }) => c.material));
    const plates = Object.keys(zip).filter((n) => n.startsWith('Print_Plates/Print_Plate_'));
    expect(plates.length).toBe(mats.size);
    for (const n of plates) expect((validateBytes(zip[n], '3mf') as { ok: boolean }).ok, n).toBe(true);
    expect(man.printJobs.together).toBe(false);
    const info = strFromU8(zip['Component_Information.txt']);
    for (const m of mats) expect(info).toContain(M(m as string).name);
    expect(info).toContain('Print jobs'); expect(info).toContain('not slicer results'); expect(info).toContain('Physically tested: no');
  }, 240_000);
  it('a case in one material still has a file for every part', () => {
    const d = createDefaultDesign({ phoneId: 'apple-iphone-16-pro', assembly: { enabled: true, components: {} } });
    const names = Object.keys(unzipSync(packageFromMeshes(d, exportMeshes(wasm, input(d, 'final'))).data));
    expect(names).toContain('Print_Plates/Complete_Print_Plate.3mf'); expect(names).toContain('Printable_Parts_STL/01_Main_Case_Body_TPU95A.stl'); expect(names).toContain('Printable_Parts_STL/02_Main_Camera_Contour_TPU95A.stl');
    const one = createDefaultDesign({ phoneId: 'apple-iphone-16-pro' });
    expect(Object.keys(unzipSync(packageFromMeshes(one, exportMeshes(wasm, input(one, 'final'))).data))).toContain('One_Piece_Case_TPU95A.stl');
  }, 120_000);
});
