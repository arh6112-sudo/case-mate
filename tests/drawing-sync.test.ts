/**
 * 2D ↔ geometry ↔ export synchronisation: a value typed into the 2D drawing changes the authoritative design, the
 * regenerated geometry (body and parts), the drawing itself and the manufacturing package; invalid values are refused.
 * Uses the same functions the 2D viewer calls (planDimensionEdit → store.setValue / editComponent).
 */
import { describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { createDefaultDesign } from '@/data/defaults';
import { exportMeshes, generate } from '@/engine/pipeline';
import { generateDimensions } from '@/engine/drawing/dimensions';
import { planDimensionEdit } from '@/engine/drawing/edit';
import { setDesignValue } from '@/engine/designPath';
import { guardEdit } from '@/engine/validation/editGuard';
import { meshBounds } from '@/engine/export/multipart';
import { packageFromMeshes } from '@/services/multipartExport';
import { rejectEdit } from '@/store/assembly';
import type { Design } from '@/types/design';
import type { DimensionDef } from '@/types/drawing';
// @ts-expect-error plain JS validator without types (independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

const dimsOf = (d: Design, r: ReturnType<typeof generate>) => { const i = input(d); return generateDimensions({ design: d, phone: i.phone, material: i.material, printer: i.printer, result: r }); };
const dim = (ds: DimensionDef[], id: string) => { const x = ds.find((k) => k.id === id); if (!x) throw new Error(`no dimension ${id}`); return x; };

/** what the 2D viewer does on commit: plan, then write the planned value (setValue path or the part override) */
function commit(d: Design, ds: DimensionDef, typed: number): { ok: true; design: Design } | { ok: false; error: string } {
  const plan = planDimensionEdit(d, ds, typed);
  if (!plan.ok) return { ok: false, error: plan.error };
  const r = setDesignValue(d, plan.path, plan.value);
  if (!r.ok) return { ok: false, error: r.error };
  const g = guardEdit(d, r.design);
  if (!g.ok) return { ok: false, error: g.error };
  return { ok: true, design: r.design };
}

const MULTI = createDefaultDesign({ phoneId: 'samsung-galaxy-s25-ultra', materialId: 'pla', assembly: { enabled: true, components: {} } });

describe('2D dimension edits drive the real geometry', () => {
  it('case width: typed value → design → geometry → drawing → package STL', async () => {
    const wasm = await wasmP;
    const d0 = createDefaultDesign({ phoneId: 'apple-iphone-16-pro' });
    const r0 = generate(wasm, input(d0));
    const w0 = dim(dimsOf(d0, r0), 'shell:width');
    expect(w0.role).toBe('driving');
    const target = +(w0.value + 0.6).toFixed(2);
    const c = commit(d0, w0, target);
    expect(c.ok).toBe(true);
    const d1 = (c as { design: Design }).design;
    const r1 = generate(wasm, input(d1));
    expect(dim(dimsOf(d1, r1), 'shell:width').value).toBeCloseTo(target, 1);
    // the shell grew by exactly the typed difference (the overall bbox also holds the button covers)
    const bw = (r: typeof r0) => r.stats.bbox.max[0] - r.stats.bbox.min[0];
    expect(bw(r1) - bw(r0)).toBeCloseTo(0.6, 1);
    // the package written from the accepted design has the geometry's width
    const pkg = packageFromMeshes(d1, exportMeshes(wasm, input(d1, 'final')));
    const stl = Object.entries(unzipSync(pkg.data)).find(([n]) => n.endsWith('.stl'))![1];
    const rep = validateBytes(stl, 'stl') as { ok: boolean; objects: { bbox: { size: number[] } }[] };
    expect(rep.ok).toBe(true);
    expect(rep.objects[0].bbox.size[0]).toBeCloseTo(bw(r1), 1);
  }, 180000);

  it('an out-of-range value is refused with the limit, and the design is unchanged', async () => {
    const wasm = await wasmP;
    const d0 = createDefaultDesign({ phoneId: 'apple-iphone-16-pro' });
    const w0 = dim(dimsOf(d0, generate(wasm, input(d0))), 'shell:width');
    const r = commit(d0, w0, w0.binding!.range.max + 5);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/must be between/);
  });

  it('phone hardware is never editable from the drawing', async () => {
    const wasm = await wasmP;
    const d0 = createDefaultDesign({ phoneId: 'samsung-galaxy-s25' });
    const ds = dimsOf(d0, generate(wasm, input(d0)));
    for (const d of ds.filter((k) => k.role === 'driving')) expect(d.binding!.path).not.toMatch(/^phone|hardware|^body\./);
  });

  it('a camera opening that would overlap its neighbour is refused (same guard as the 3D controls)', async () => {
    const wasm = await wasmP;
    const d0 = createDefaultDesign({ phoneId: 'samsung-galaxy-s26-ultra', params: { ...createDefaultDesign().params, cameraOpening: 'separate' } });
    const ds = dimsOf(d0, generate(wasm, input(d0)));
    const lens = ds.find((k) => k.role === 'driving' && k.kind === 'diameter' && k.binding?.path.startsWith('camera'));
    expect(lens).toBeDefined();
    const r = commit(d0, lens!, lens!.binding!.range.max + 3);
    expect(r.ok).toBe(false);
  });
});

describe('2D edits of separate parts update both mating parts', () => {
  it('pocket width → clearance override → body pocket and part regenerate; drawing and package agree', async () => {
    const wasm = await wasmP;
    const r0 = generate(wasm, input(MULTI));
    const id = 'main-contour';
    const c0 = r0.assembly!.components.find((c) => c.id === id)!;
    const pw = dim(dimsOf(MULTI, r0), `part:${id}:pocket-width`);
    expect(pw.role).toBe('driving');
    const target = +(pw.value + 0.2).toFixed(2); // 0.1 mm more clearance per side
    const c = commit(MULTI, pw, target);
    expect(c.ok).toBe(true);
    const d1 = (c as { design: Design }).design;
    // only this part's override changed
    expect(d1.assembly!.components[id].clearance).toBeCloseTo(c0.tolerance!.assembly + 0.1, 2);
    expect(Object.keys(d1.assembly!.components)).toEqual([id]);
    const r1 = generate(wasm, input(d1));
    expect(rejectEdit(r0.assembly, r1.assembly, id)).toBeNull();
    const c1 = r1.assembly!.components.find((k) => k.id === id)!;
    expect(c1.tolerance!.radial).toBeCloseTo(c0.tolerance!.radial + 0.1, 2);
    expect(dim(dimsOf(d1, r1), `part:${id}:pocket-width`).value).toBeCloseTo(target, 2);
    // both mating parts changed: the part shrank (larger gap), the body lost material at the pocket
    const body0 = r0.assembly!.components[0], body1 = r1.assembly!.components[0];
    expect(body1.volume).toBeLessThan(body0.volume);
    expect(c1.size[0]).toBeLessThan(c0.size[0] + 1e-6);
    // the other parts are untouched
    for (const o of r0.assembly!.components.slice(1).filter((k) => k.id !== id)) {
      const o1 = r1.assembly!.components.find((k) => k.id === o.id)!;
      expect(o1.volume).toBeCloseTo(o.volume, 3);
    }
    // exported part STL = drawing width
    const pkg = packageFromMeshes(d1, exportMeshes(wasm, input(d1, 'final')));
    const zip = unzipSync(pkg.data);
    const file = pkg.files.find((f) => f.componentId === id)!.name;
    const rep = validateBytes(zip[file], 'stl') as { ok: boolean; objects: { bbox: { size: number[] } }[] };
    expect(rep.ok).toBe(true);
    expect(rep.objects[0].bbox.size[0]).toBeCloseTo(dim(dimsOf(d1, r1), `part:${id}:width`).value, 1);
  }, 240000);

  it('a part edit the regenerated parts cannot satisfy is reported, so the viewer undoes it', async () => {
    const wasm = await wasmP;
    const r0 = generate(wasm, input(MULTI));
    // the widest contour: the secondary contour then runs into the main contour / an opening
    const wide = { ...MULTI, assembly: { enabled: true, components: { 'main-contour': { width: 4 }, 'secondary-1': { width: 4 } } } };
    const r1 = generate(wasm, input(wide));
    const why = rejectEdit(r0.assembly, r1.assembly, 'secondary-1') ?? rejectEdit(r0.assembly, r1.assembly, 'main-contour');
    // either the parts still fit (then nothing is rejected and every part passes) or the edit is refused with a reason
    if (why === null) expect(r1.assembly!.components.every((c) => c.status !== 'fail')).toBe(true);
    else expect(why.length).toBeGreaterThan(10);
  }, 240000);

  it('the 3MF of the package matches the preview parts (same parts, same sizes)', async () => {
    const wasm = await wasmP;
    const prev = generate(wasm, input(MULTI)).assembly!;
    const m = exportMeshes(wasm, input(MULTI, 'final'));
    for (const c of prev.components) {
      const fin = m.assembly!.components.find((k) => k.id === c.id)!;
      const b = meshBounds(fin.mesh);
      b.size.forEach((v, k) => expect(Math.abs(v - c.size[k]), `${c.id} axis ${k}`).toBeLessThan(0.35));
    }
    expect(m.assembly!.components.map((c) => c.id)).toEqual(prev.components.map((c) => c.id));
  }, 240000);

  it('part dimensions stay locked unless the central gate allows multipart.dimensions', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_RELEASE_STAGE', '0');
    const { multipartAllowed } = await import('@/services/multipartAccess');
    expect(multipartAllowed('multipart.dimensions')).toBe(false);
    expect(multipartAllowed('multipart.export')).toBe(true);
    expect(multipartAllowed('multipart.view')).toBe(true);
    vi.unstubAllEnvs();
  });
});
