/**
 * Multipart manufacturing files: per-part STL, separate-parts 3MF plates, assembled 3MF and the ZIP package.
 * Every file is checked by the independent validator (scripts/validate-mesh.mjs, no product imports).
 */
import { describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { exportMeshes } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { componentSTL, componentFile, layoutPlates, multipart3MF, meshBounds, transformMesh } from '@/engine/export/multipart';
import { generate } from '@/engine/pipeline';
import { packageFromMeshes, planPackage } from '@/services/multipartExport';
import type { AssemblyExport } from '@/types/assembly';
import type { Design } from '@/types/design';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

interface ObjReport { ok: boolean; problems: string[]; components: number; volume: number; bbox: { min: number[]; max: number[]; size: number[] } }
interface FileReport { ok: boolean; objects: ObjReport[]; unit: string }

const CASES: { name: string; d: Partial<Design>; separate?: boolean }[] = [
  { name: 'iPhone 16 Pro, TPU', d: { phoneId: 'apple-iphone-16-pro' } },
  { name: 'Galaxy S26 Ultra, PLA', d: { phoneId: 'samsung-galaxy-s26-ultra', materialId: 'pla' } },
  { name: 'Galaxy S25 Ultra, PLA (secondary contour)', d: { phoneId: 'samsung-galaxy-s25-ultra', materialId: 'pla' } },
  { name: 'Pixel 9 Pro, PETG', d: { phoneId: 'google-pixel-9-pro', materialId: 'petg' } },
  // separate lens holes only where the engine offers them (iPhone 16: 0.52 mm between Lens 1 and 2, disabled)
  { name: 'iPhone 11 Pro, TPU, separate lenses', d: { phoneId: 'apple-iphone-11-pro' }, separate: true },
];

async function build(c: (typeof CASES)[number]) {
  const wasm = await wasmP;
  const d = createDefaultDesign({ ...c.d, assembly: { enabled: true, components: {} } });
  if (c.separate) d.params = { ...d.params, cameraOpening: 'separate' };
  const m = exportMeshes(wasm, input(d, 'final'));
  return { d, m, a: m.assembly as AssemblyExport };
}

describe('multipart exports', () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const { d, m, a } = await build(c);
      expect(a.components.length).toBeGreaterThan(1);
      expect(a.components[0].type).toBe('main-body');
      expect(a.valid).toBe(true);

      // one STL per part: closed, one piece, standing on the bed, same volume as the engine's solid
      for (const k of a.components) {
        const r = validateBytes(new Uint8Array(componentSTL(k)), 'stl') as FileReport;
        expect(r.objects[0].problems, k.id).toEqual([]);
        expect(r.objects[0].components, k.id).toBe(1);
        expect(Math.abs(r.objects[0].bbox.min[2]), k.id).toBeLessThan(1e-3);
        expect(Math.abs(r.objects[0].volume - k.volume) / k.volume, k.id).toBeLessThan(0.01);
        // print orientation only rotates: the part keeps its size
        expect([...r.objects[0].bbox.size].sort((p, q) => p - q)[2]).toBeCloseTo([...k.size].sort((p, q) => p - q)[2], 1);
        expect(componentFile(d.phoneId, k.id)).toMatch(new RegExp(`^${d.phoneId}__${k.id}\\.stl$`));
      }

      // the body STL is the main body only (the parts are not in it)
      const body = a.components[0];
      const comb = validateBytes(new Uint8Array(componentSTL(body)), 'stl') as FileReport;
      const whole = meshBounds(m.combined);
      expect(comb.objects[0].volume).toBeLessThan(a.components.reduce((s, k) => s + k.volume, 0));
      expect(meshBounds(body.mesh).size[0]).toBeCloseTo(whole.size[0], 3);

      // separate parts: plates without overlaps, inside the bed, every part on z = 0
      const plates = layoutPlates(a);
      expect(plates.oversize).toEqual([]);
      expect(plates.plates.flat().map((i) => i.id).sort()).toEqual(a.components.map((k) => k.id).sort());
      for (const plate of plates.plates) {
        const r = validateBytes(multipart3MF(a, { title: d.name, mode: 'separate', plate }), '3mf') as FileReport;
        expect(r.unit).toBe('millimeter');
        for (const o of r.objects) expect(o.problems).toEqual([]);
        const boxes = plate.map((i) => meshBounds(transformMesh(a.components.find((k) => k.id === i.id)!.mesh, i.transform)));
        for (const b of boxes) {
          expect(b.min[2]).toBeCloseTo(0, 3);
          expect(b.min[0]).toBeGreaterThanOrEqual(0);
          expect(b.min[1]).toBeGreaterThanOrEqual(0);
          expect(b.max[0]).toBeLessThanOrEqual(plates.bed[0]);
          expect(b.max[1]).toBeLessThanOrEqual(plates.bed[1]);
        }
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const p = boxes[i], q = boxes[j];
          const apart = p.max[0] <= q.min[0] + 1e-6 || q.max[0] <= p.min[0] + 1e-6 || p.max[1] <= q.min[1] + 1e-6 || q.max[1] <= p.min[1] + 1e-6;
          expect(apart, `${plate[i].id} / ${plate[j].id}`).toBe(true);
        }
      }

      // assembled: every part in place, total volume = sum of the parts, valid meshes
      const asm = validateBytes(multipart3MF(a, { title: d.name, mode: 'assembled' }), '3mf') as FileReport;
      for (const o of asm.objects) expect(o.problems).toEqual([]);
      const sum = asm.objects.reduce((s, o) => s + o.volume, 0);
      expect(Math.abs(sum - a.components.reduce((s, k) => s + k.volume, 0)) / sum).toBeLessThan(0.01);

      // the package: exactly the planned files, one STL per physical part, nothing missing or duplicated
      checkPackage(d, m, generate(await wasmP, input(d)), a);
    }, 180000);
  }

  it('one-piece case: the package holds the body STL, the plate 3MF, information and guide', async () => {
    const wasm = await wasmP;
    const d = createDefaultDesign({ phoneId: 'samsung-galaxy-s25', materialId: 'tpu-95a' });
    const m = exportMeshes(wasm, input(d, 'final'));
    expect(m.assembly).toBeUndefined();
    const files = checkPackage(d, m, generate(wasm, input(d)), null);
    expect(files.filter((f) => f.endsWith('.stl'))).toEqual(['01_Main_Case_Body.stl']);
    expect(files).not.toContain('Assembled_Reference.3mf');
  }, 180000);
});

/** Validates a package against its plan and the part meshes; returns the file names. */
function checkPackage(d: Design, m: ReturnType<typeof exportMeshes>, preview: ReturnType<typeof generate>, a: AssemblyExport | null): string[] {
  const plan = planPackage(d, preview);
  expect(plan.ready, plan.problems.join(' ')).toBe(true);
  const pkg = packageFromMeshes(d, m, '2026-12-14T00:00:00.000Z');
  expect(pkg.name).toMatch(/^CASEVO_[A-Za-z0-9_]+\.zip$/);
  expect(pkg.name).toBe(plan.archive);
  const zip = unzipSync(pkg.data);
  const names = Object.keys(zip).sort();
  expect(names).toEqual(plan.files.map((f) => f.name).sort());
  const stls = names.filter((n) => n.endsWith('.stl'));
  const parts = a ? a.components.filter((c) => c.exportable) : [{ id: 'main-body', name: 'Main case body', size: meshBounds(m.combined).size, volume: 0 }];
  expect(stls.length).toBe(parts.length);
  expect(new Set(stls).size).toBe(stls.length);
  stls.forEach((n, i) => expect(n.startsWith(String(i + 1).padStart(2, '0') + '_')).toBe(true));
  expect(stls[0]).toBe('01_Main_Case_Body.stl');
  const manifest = JSON.parse(strFromU8(zip['manifest.json']));
  expect(manifest.units).toBe('mm');
  expect(manifest.physicallyTested).toBe(false);
  for (const [i, c] of parts.entries()) {
    const file = manifest.components[i].file as string;
    expect(manifest.components[i].id).toBe(c.id);
    // independently validated: one closed solid of the part's own size (print orientation keeps x / y / z extents)
    const r = validateBytes(zip[file], 'stl') as FileReport;
    expect(r.ok, `${file}: ${r.objects.flatMap((o) => o.problems).join('; ')}`).toBe(true);
    expect(r.objects[0].components, `${file} has disconnected fragments`).toBe(1);
    r.objects[0].bbox.size.forEach((v, k) => expect(Math.abs(v - c.size[k]), `${file} size ${k}`).toBeLessThan(0.05));
  }
  const plates = names.filter((n) => n.startsWith('Complete_Print_Plate') && !n.includes('PrusaSlicer'));
  expect(plates.length).toBeGreaterThan(0);
  // every plate also for PrusaSlicer: the same solids
  for (const n of plates) {
    const p = n.replace('.3mf', '_PrusaSlicer.3mf');
    expect(names).toContain(p);
    expect((validateBytes(zip[p], '3mf') as FileReport).ok).toBe(true);
    const vol = (x: string) => (validateBytes(zip[x], '3mf') as FileReport).objects.reduce((sum, o) => sum + o.volume, 0);
    expect(Math.abs(vol(p) - vol(n)) / vol(n)).toBeLessThan(1e-4);
  }
  const objs = plates.flatMap((n) => (validateBytes(zip[n], '3mf') as FileReport).objects);
  // every part is on a plate under its own name (a multi-colour body is several volumes of one object)
  for (const c of parts) expect(objs.some((o) => (o as ObjReport & { name?: string }).name?.includes(c.name)), `${c.name} on a plate`).toBe(true);
  for (const o of objs) expect(o.problems).toEqual([]);
  const info = strFromU8(zip['Component_Information.txt']);
  for (const c of parts) expect(info).toContain(c.name);
  expect(info).toContain('Physically tested: no');
  expect(info).toContain(d.name);
  const pdf = zip['Assembly_Guide.pdf'];
  expect(strFromU8(pdf.slice(0, 8))).toBe('%PDF-1.4');
  expect(strFromU8(pdf.slice(-6))).toContain('%%EOF');
  return names;
}

describe('multipart export access', () => {
  it('is locked while the registry does not allow exports, before anything is generated', async () => {
    vi.resetModules();
    const { exportMultipart } = await import('@/services/multipartExport');
    const { MultipartLockedError, setMultipartGate } = await import('@/services/multipartAccess');
    setMultipartGate((f) => f !== 'multipart.export');
    const current = vi.fn(async () => null);
    const d = createDefaultDesign({ assembly: { enabled: true, components: {} } });
    await expect(exportMultipart(d, { kind: 'zip' }, { current })).rejects.toBeInstanceOf(MultipartLockedError);
    await expect(exportMultipart(d, { kind: 'stl', componentId: 'main-body' }, { current })).rejects.toBeInstanceOf(MultipartLockedError);
    // a throwing gate counts as locked
    setMultipartGate(() => { throw new Error('registry unavailable'); });
    await expect(exportMultipart(d, { kind: '3mf', mode: 'separate' }, { current })).rejects.toBeInstanceOf(MultipartLockedError);
    expect(current).not.toHaveBeenCalled();
  });

  it('refuses geometry with failing parts even when exports are allowed', async () => {
    const { multipartBlockers } = await import('@/services/multipartExport');
    const d = createDefaultDesign({ assembly: { enabled: false, components: {} } });
    expect(multipartBlockers(d, null).length).toBeGreaterThan(0);
  });
});
