/**
 * One-piece case or separate parts, judged on the downloaded ZIP alone. Cause (owner's export of 2026-12-16): a one-piece
 * package looked like a package of separate parts. Every file is read back, put into its place with the manifest, and
 * compared with the other parts and with the one-piece case.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { findMaterial, phoneOf } from '@/data/registry';
import { packageFromMeshes, planPackage } from '@/services/multipartExport';
import { buildOBJ } from '@/services/download';
import { materialCode } from '@/engine/export/printPlan';
import { NOTHING_SEPARATE, packageProblem } from '@/engine/export/package';
import { packPlates } from '@/engine/export/multipart';
import { blankPhone } from '@/store/customPhone';
import type { Design } from '@/types/design';
import type { M, Wasm } from '@/engine/geometry/manifold';
// @ts-expect-error plain JS module without types
import { validateBytes } from '../scripts/validate-mesh.mjs';

type Rep = { ok: boolean; objects: { name: string; volume: number; components: number; problems: string[] }[] };
interface Comp { id: string; name: string; file: string; file3mf: string; material: string; color: string; quantity: number; size: number[]; stlTransform: number[]; assembly?: string }
let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const custom = blankPhone();
const inp = (d: Design, quality: 'preview' | 'final') => ({ design: d, phone: phoneOf(d), material: findMaterial(d.materialId), printer: null, fonts: {}, quality });

function solid(stl: Uint8Array): M {
  const dv = new DataView(stl.buffer, stl.byteOffset, stl.byteLength), n = dv.getUint32(80, true), ids = new Map<string, number>(), v: number[] = [], t: number[] = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const p = [0, 1, 2].map((c) => dv.getFloat32(84 + i * 50 + 12 + k * 12 + c * 4, true)), key = p.map((x) => Math.round(x * 1e4)).join();
    if (!ids.has(key)) { ids.set(key, v.length / 3); v.push(...p); }
    t.push(ids.get(key)!);
  }
  return new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(v), triVerts: new Uint32Array(t) }));
}
const placed = (m: M, t: number[]) => { const s = m.translate([-t[9], -t[10], -t[11]]); return t[4] < 0 ? s.rotate([180, 0, 0]) : s; };

/** name, design, body material, materials of the other parts in order */
const CASES: [string, Partial<Design>, string, string[]][] = [
  ['iPhone 16 Pro', { phoneId: 'apple-iphone-16-pro' }, 'tpu-95a', ['petg', 'pla']],
  ['iPhone 15 Pro, all one material', { phoneId: 'apple-iphone-15-pro' }, 'petg', ['petg']],
  ['iPhone 17 Pro Max', { phoneId: 'apple-iphone-17-pro-max' }, 'pla', ['tpu-95a']],
  ['Galaxy S25 Ultra, three materials', { phoneId: 'samsung-galaxy-s25-ultra' }, 'tpu-95a', ['petg', 'pla']],
  ['Galaxy S26 Ultra, hard', { phoneId: 'samsung-galaxy-s26-ultra' }, 'pla', ['asa', 'petg']],
  ['Galaxy S25', { phoneId: 'samsung-galaxy-s25' }, 'tpu-95a', ['pla', 'petg']],
  ['Pixel 9 Pro', { phoneId: 'google-pixel-9-pro' }, 'tpu-95a', ['petg', 'pla']],
  ['custom phone as exported by the owner, PETG', { phoneId: custom.id, phone: custom }, 'petg', ['petg']],
  ['custom phone, mixed', { phoneId: custom.id, phone: custom }, 'tpu-95a', ['petg']],
];

describe('the ZIP holds what the chosen construction says', () => {
  it.each(CASES)('%s', (_n, o, body, mats) => {
    const base = createDefaultDesign({ ...o, name: 'Test', materialId: body });
    // ---- one piece
    const one = { ...base, assembly: { enabled: false, components: {} } };
    const onePkg = packageFromMeshes(one, exportMeshes(wasm, inp(one, 'final'))), oneZip = unzipSync(onePkg.data), oneMan = JSON.parse(strFromU8(oneZip['manifest.json']));
    expect(onePkg.name).toMatch(/_One_Piece\.zip$/);
    expect(oneMan.construction).toBe('one-piece');
    expect(Object.keys(oneZip).filter((n) => n.endsWith('.stl'))).toEqual([`One_Piece_Case_${materialCode(findMaterial(body))}.stl`]);
    const whole = placed(solid(oneZip[oneMan.components[0].file]), oneMan.components[0].stlTransform);

    // ---- separate parts
    const d: Design = { ...base, assembly: { enabled: true, components: {} } };
    const shown = generate(wasm, inp(d, 'preview')).assembly!.components.map((c) => c.id);
    expect(shown.length).toBeGreaterThan(1);
    shown.slice(1).forEach((id, i) => { d.assembly!.components[id] = { materialId: mats[i % mats.length] }; });
    const preview = generate(wasm, inp(d, 'preview')), plan = planPackage(d, preview), meshes = exportMeshes(wasm, inp(d, 'final'));
    expect(plan.ready, plan.problems.join(' ')).toBe(true);
    const pkg = packageFromMeshes(d, meshes), zip = unzipSync(pkg.data), man = JSON.parse(strFromU8(zip['manifest.json'])) as { construction: string; components: Comp[]; printPlates: { file: string; material: string; parts: string[] }[]; assemblyReference: string };
    expect(pkg.name).toMatch(/_Separate_Parts\.zip$/);
    expect(man.construction).toBe('separate-parts');
    // the same parts as in the 3D view, each with its own STL and 3MF
    expect(man.components.map((c) => c.id)).toEqual(preview.assembly!.components.map((c) => c.id));
    const inFolder = (f: string) => Object.keys(zip).filter((n) => n.startsWith(f)).sort();
    expect(inFolder('Printable_Parts_STL/')).toEqual(man.components.map((c) => c.file).sort());
    expect(inFolder('Printable_Parts_3MF/')).toEqual(man.components.map((c) => c.file3mf).sort());
    const info = strFromU8(zip['Component_Information.txt']);
    const solids = man.components.map((c) => {
      const want = c.id === 'main-body' ? body : d.assembly!.components[c.id].materialId!;
      expect(c.material).toBe(want); expect(c.quantity).toBe(1); expect(c.color).toMatch(/^#/);
      for (const f of [c.file, c.file3mf]) { expect(f).toContain(`_${materialCode(findMaterial(want))}.`); expect(info).toContain(f); }
      if (c.id !== 'main-body') { expect(c.assembly!.length).toBeGreaterThan(20); expect(info).toContain(c.assembly!); }
      const stl = validateBytes(zip[c.file], 'stl') as Rep, mf = validateBytes(zip[c.file3mf], '3mf') as Rep;
      expect(stl.ok, c.file).toBe(true); expect(stl.objects[0].components, c.file).toBe(1);
      expect(mf.ok, c.file3mf).toBe(true);
      // this part and no other is in its 3MF
      expect(mf.objects.every((x) => x.name.includes(c.name)), mf.objects.map((x) => x.name).join()).toBe(true);
      expect(mf.objects.reduce((s, x) => s + x.volume, 0) / stl.objects[0].volume).toBeCloseTo(1, 2);
      return placed(solid(zip[c.file]), c.stlTransform);
    });
    // plates: one material each, together every part once; the assembled view is nowhere near the printable files
    expect(man.printPlates.flatMap((p) => p.parts).sort()).toEqual(man.components.map((c) => c.id).sort());
    for (const p of man.printPlates) for (const id of p.parts) expect(man.components.find((c) => c.id === id)!.material).toBe(p.material);
    expect(inFolder('Assembly_Reference/')).toEqual([man.assemblyReference]);
    expect(Object.keys(zip).filter((n) => /\.(stl|3mf)$/.test(n) && !n.includes('/'))).toEqual([]);

    // ---- no part is in the body as well, and together they are the designed case
    const host = solids[0];
    for (const [i, m] of solids.entries()) if (i) {
      expect(m.intersect(host).volume(), `${man.components[i].id} is also in the body`).toBeLessThan(0.5);
      solids.slice(1).forEach((q, j) => { if (j + 1 !== i) expect(m.intersect(q).volume()).toBeLessThan(0.01); });
      // the place of the part is open in the body: the part fills at least its own volume that the body does not have
      expect(whole.subtract(host).intersect(m).volume() / m.volume(), `${man.components[i].id}: part of the one-piece case that is missing in the body`).toBeGreaterThan(0.6);
    }
    const together = wasm.Manifold.union(solids), a = together.boundingBox(), b = whole.boundingBox();
    const grow = 1.9; // the case may grow locally beside the camera for a separate part (docs/MULTIPART.md)
    for (const k of [0, 1, 2]) { expect(Math.abs(a.min[k] - b.min[k]), `min ${k}`).toBeLessThan(k === 2 ? 0.85 : grow); expect(Math.abs(a.max[k] - b.max[k]), `max ${k}`).toBeLessThan(grow); }
    expect(whole.subtract(together).volume() / whole.volume(), 'missing from the assembled case').toBeLessThan(0.02);

    // ---- OBJ: one file per part, the assembled view in its own folder
    const obj = Object.keys(unzipSync(buildOBJ(d, meshes).data as Uint8Array)).filter((n) => n.endsWith('.obj'));
    expect(obj.filter((n) => n.startsWith('Parts_OBJ/'))).toHaveLength(man.components.length);
    expect(obj.filter((n) => n.startsWith('Assembly_Reference/'))).toHaveLength(1);
    expect(obj).toHaveLength(man.components.length + 1);
  }, 300_000);
});

describe('separate parts are never replaced by something else', () => {
  it('print plates stand in the middle of the bed, clear of the corner some printers reserve', () => {
    for (const bed of [[220, 220, 220], [256, 256, 256], [180, 180, 180]] as [number, number, number][]) {
      const { plates } = packPlates([{ id: 'body', size: [79, 158, 11], materialId: 'a' }, { id: 'ring', size: [38, 40, 3], materialId: 'a' }, { id: 'flash', size: [10, 10, 2], materialId: 'b' }], bed);
      expect(plates).toHaveLength(2);
      for (const p of plates) for (const k of [0, 1]) expect(Math.min(...p.map((i) => i.rect[k])) + Math.max(...p.map((i) => i.rect[k + 2]))).toBeCloseTo(bed[k], 6);
    }
  });
  const part = (id: string, exportable: boolean) => ({ name: id, type: id === 'main-body' ? 'main-body' as const : 'main-contour' as const, exportable, checks: exportable ? [] : [{ id: 'x', label: 'x', status: 'fail' as const, detail: 'Too thin.' }] });
  it('a part that fails refuses the package instead of being left out', () => {
    expect(packageProblem([part('main-body', true), part('ring', false)], 'separate-parts')).toMatch(/ring cannot be printed: Too thin/);
    expect(packageProblem([part('main-body', true), part('ring', true)], 'separate-parts')).toBeNull();
  });
  it('a phone without any separate part says why and does not hand out the whole case', () => {
    const p = packageProblem([part('main-body', true)], 'separate-parts', [{ name: 'Main camera contour', reason: 'No room.' }])!;
    expect(p).toContain(NOTHING_SEPARATE); expect(p).toContain('No room.');
    const d = createDefaultDesign({ phoneId: 'apple-iphone-16-pro', assembly: { enabled: true, components: { 'main-contour': { enabled: false } } } });
    const g = generate(wasm, inp(d, 'preview'));
    if (g.assembly && g.assembly.components.length === 1) expect(planPackage(d, g).ready).toBe(false);
    if (!g.assembly || g.assembly.components.length === 1) expect(() => packageFromMeshes(d, exportMeshes(wasm, inp(d, 'final')))).toThrow();
  }, 120_000);
});
