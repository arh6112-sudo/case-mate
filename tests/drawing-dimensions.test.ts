import { describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { generateDimensions } from '@/engine/drawing/dimensions';
import { planDimensionEdit, parseNumber } from '@/engine/drawing/edit';
import { polygonDistance } from '@/engine/drawing/geom2d';
import { resolveConstruction } from '@/engine/geometry/construction';
import { cameraFieldRange } from '@/engine/camera/layout';
import { useEditor } from '@/store/editor';
import type { DimensionDef } from '@/types/drawing';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';
import { build } from './drawing-helpers';

const byId = (ds: DimensionDef[], id: string) => { const d = ds.find((x) => x.id === id); if (!d) throw new Error(`no dimension ${id}: ${ds.map((x) => x.id).join(', ')}`); return d; };

/** commit a displayed value through the same path the UI uses (plan → store.setValue) */
function commit(dim: DimensionDef, value: number) {
  const st = useEditor.getState();
  const plan = planDimensionEdit(st.design, dim, value);
  if (!plan.ok) return plan;
  return st.setValue(plan.path, plan.value, `dim:${dim.id}`);
}

describe('drawing dimensions match the authoritative geometry', () => {
  it('overall and envelope dimensions equal the engine dims and the mesh bounding box', async () => {
    for (const materialId of ['tpu-95a', 'pla']) {
      const { ctx, result, design, inp } = await build({ phoneId: 'samsung-galaxy-s25', materialId });
      const ds = generateDimensions(ctx);
      const { dims: D } = resolveConstruction(design, inp.phone, inp.material);
      expect(byId(ds, 'shell:width').value).toBeCloseTo(D.Wo, 3);
      expect(byId(ds, 'shell:height').value).toBeCloseTo(D.Ho, 3);
      expect(byId(ds, 'shell:depth').value).toBeCloseTo(D.B + D.zTop, 3);
      const bb = result.stats.bbox;
      const ext = [0, 1, 2].map((i) => bb.max[i] - bb.min[i]);
      const env = (id: string, shell: string) => ds.find((d) => d.id === id)?.value ?? byId(ds, shell).value;
      expect(env('envelope:width', 'shell:width')).toBeCloseTo(ext[0], 2);
      expect(env('envelope:height', 'shell:height')).toBeCloseTo(ext[1], 2);
      expect(env('envelope:depth', 'shell:depth')).toBeCloseTo(ext[2], 2);
      expect(byId(ds, 'walls:side').value).toBeCloseTo(design.params.wall, 4);
      expect(byId(ds, 'walls:back').value).toBeCloseTo(design.params.back, 4);
    }
  });

  it('camera opening dimensions come from the layout the engine cut, bound per opening', async () => {
    const { ctx, result } = await build({ phoneId: 'samsung-galaxy-s25-ultra' }, { cameraOpening: 'separate' });
    const cam = result.camera!;
    expect(cam.openings.length).toBeGreaterThan(2);
    const ds = generateDimensions(ctx);
    for (const o of cam.openings) {
      if (o.shape !== 'circle' || !o.diameter || o.componentIds.length !== 1) continue;
      const d = byId(ds, `cam:${o.componentIds[0]}:diameter`);
      expect(d.value).toBeCloseTo(o.diameter, 3);
      expect(d.role).toBe('driving');
      expect(d.binding!.path).toBe(`camera.openings.${o.componentIds[0]}.diameter`);
      const r = cameraFieldRange(ctx.design, ctx.phone, ctx.material, ctx.printer, o.id, 'diameter');
      expect(d.binding!.range.max).toBeLessThanOrEqual(r.max + 1e-6);
      expect(d.binding!.range.min).toBeGreaterThanOrEqual(Math.min(r.min, 1) - 1e-6);
    }
    // separating material between neighbours = exact polygon distance, reference only
    const walls = ds.filter((d) => d.id.endsWith(':wall'));
    expect(walls.length).toBeGreaterThan(0);
    for (const w of walls) {
      expect(w.role).toBe('reference');
      const [a, b] = w.id.slice(4, -5).split('~');
      const A = cam.openings.find((o) => o.id === `cam:${a}`)!, B = cam.openings.find((o) => o.id === `cam:${b}`)!;
      expect(w.value).toBeCloseTo(polygonDistance(A.outline, B.outline).d, 3);
    }
  });

  it('reference dimensions cannot modify the design or the phone hardware', async () => {
    const { ctx, design } = await build({ phoneId: 'samsung-galaxy-s25-ultra' }, { cameraOpening: 'separate' });
    useEditor.getState().load(design);
    const ds = generateDimensions(ctx);
    const refs = ds.filter((d) => d.role === 'reference');
    expect(refs.length).toBeGreaterThan(3);
    for (const d of refs) {
      const r = planDimensionEdit(design, d, d.value + 1);
      expect(r.ok).toBe(false);
      expect(d.readOnlyReason).toBeTruthy();
    }
    expect(useEditor.getState().design).toBe(design);
    expect(ds.find((d) => d.id.endsWith(':pitch'))?.readOnlyReason).toMatch(/hardware/i);
  });
});

describe('direct dimension editing changes the real geometry', () => {
  it('editing one camera diameter regenerates the geometry without touching other openings; undo/redo restore it', async () => {
    const wasm = await wasmP;
    const { ctx, design, result } = await build({ phoneId: 'samsung-galaxy-s25-ultra' }, { cameraOpening: 'separate' });
    useEditor.getState().load(design);
    const ds = generateDimensions(ctx);
    // the opening with the most room to grow (some openings already sit at their maximum by default)
    const dim = ds.filter((d) => d.id.endsWith(':diameter') && d.role === 'driving').sort((x, y) => (y.binding!.range.max - y.value) - (x.binding!.range.max - x.value))[0];
    const before = result.camera!.openings;
    const grow = dim.binding!.range.max - dim.value >= 0.2;
    const target = grow ? Math.min(dim.binding!.range.max, dim.value + 0.4) : Math.max(dim.binding!.range.min, dim.value - 0.4);
    const r = commit(dim, +target.toFixed(2));
    expect(r.ok).toBe(true);
    const next = useEditor.getState().design;
    expect(next.camera.adjust).toBe('individual');
    const r2 = generate(wasm, input(next));
    const changed = r2.camera!.openings.find((o) => o.id === dim.featureId)!;
    expect(changed.diameter).toBeCloseTo(+target.toFixed(2), 3);
    for (const o of before) if (o.id !== dim.featureId) {
      const o2 = r2.camera!.openings.find((x) => x.id === o.id)!;
      expect(o2.center[0]).toBeCloseTo(o.center[0], 6); expect(o2.center[1]).toBeCloseTo(o.center[1], 6);
      expect(o2.width).toBeCloseTo(o.width, 6); expect(o2.height).toBeCloseTo(o.height, 6);
    }
    if (grow) expect(r2.stats.volume).toBeLessThan(result.stats.volume); // more material removed
    else expect(r2.stats.volume).toBeGreaterThan(result.stats.volume);
    // dimensions regenerated from the new geometry show the new value
    const ds2 = generateDimensions({ ...ctx, design: next, result: r2 });
    expect(byId(ds2, dim.id).value).toBeCloseTo(+target.toFixed(2), 3);
    useEditor.getState().undo();
    expect(useEditor.getState().design).toEqual(design);
    useEditor.getState().redo();
    expect(useEditor.getState().design).toEqual(next);
  });

  it('rejects out-of-range and conflicting values and keeps the last valid design', async () => {
    const { ctx, design } = await build({ phoneId: 'samsung-galaxy-s25-ultra' }, { cameraOpening: 'separate' });
    useEditor.getState().load(design);
    const ds = generateDimensions(ctx);
    const dim = ds.find((d) => d.id.endsWith(':diameter') && d.role === 'driving')!;
    const bad = planDimensionEdit(design, dim, dim.binding!.range.max + 2);
    expect(bad.ok).toBe(false);
    if (!bad.ok) { expect(bad.limit).toBeCloseTo(dim.binding!.range.max, 6); expect(bad.error).toMatch(/between/); }
    expect(commit(dim, dim.binding!.range.max + 2).ok).toBe(false);
    expect(commit(byId(ds, 'walls:side'), 99).ok).toBe(false);
    expect(useEditor.getState().design).toBe(design);
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('⌀12,5 mm')).toBe(12.5);
  });

  it('overall width edit changes the wall (constraint-aware) and the regenerated mesh width', async () => {
    const wasm = await wasmP;
    const { ctx, design, result } = await build({ phoneId: 'google-pixel-9', materialId: 'pla' });
    useEditor.getState().load(design);
    const ds = generateDimensions(ctx);
    const w = byId(ds, 'shell:width');
    expect(w.binding!.path).toBe('params.wall');
    expect(w.binding!.changes).toMatch(/wall/);
    const r = commit(w, +(w.value + 1).toFixed(2));
    expect(r.ok).toBe(true);
    const next = useEditor.getState().design as Design;
    expect(next.params.wall).toBeCloseTo(design.params.wall + 0.5, 2); // displayed value was typed with 2 decimals
    const r2 = generate(wasm, input(next));
    const dx = (r2.stats.bbox.max[0] - r2.stats.bbox.min[0]) - (result.stats.bbox.max[0] - result.stats.bbox.min[0]);
    expect(dx).toBeCloseTo(1, 2);
    expect(generateDimensions({ ...ctx, design: next, result: r2 }).find((d) => d.id === 'shell:width')!.value).toBeCloseTo(w.value + 1, 2);
  });

  it('relief slot length is driving for rigid cases and maps to the relief margin', async () => {
    const { ctx, design } = await build({ phoneId: 'google-pixel-9', materialId: 'pla' });
    const ds = generateDimensions(ctx);
    const rel = ds.filter((d) => d.category === 'relief');
    expect(rel.length).toBeGreaterThan(0);
    const len = rel.find((d) => d.id.endsWith(':length'));
    if (len?.role === 'driving') {
      const plan = planDimensionEdit(design, len, len.value + 2);
      expect(plan.ok && plan.path).toBe('construction.relief.margin');
      if (plan.ok) expect(plan.value).toBeCloseTo(design.construction.relief.margin + 1, 4);
    }
  });
});

describe('release management: the public 2D viewer edits only released parameters (owner decision 2026-12-14)', () => {
  it('fit corrections are editable in the preview; the lip and everything a later goal unlocks are not', async () => {
    const { BASELINE } = await import('@/data/release/state');
    const { dimensionLock, pathFeature } = await import('@/engine/release/eligibility');
    const { FEATURES } = await import('@/data/release/features');
    const all = FEATURES.map((f) => f.id);
    const LOCKED = /^params\.|\.(protection|surroundWidth)$|^assembly\./;
    const off = { ...BASELINE, disabledFeatures: ['engineering.dimension-edit'] };
    for (const [phoneId, opening] of [['apple-iphone-17-pro', 'single'], ['samsung-galaxy-s25-ultra', 'separate']] as const) {
      for (const materialId of ['tpu-95a', 'pla']) {
        const { ctx } = await build({ phoneId, materialId }, { cameraOpening: opening });
        const driving = generateDimensions(ctx).filter((d) => d.role === 'driving' && d.binding);
        expect(driving.length).toBeGreaterThan(0);
        for (const d of driving) {
          expect(pathFeature(d.binding!.path), d.binding!.path).not.toBeNull();
          expect(dimensionLock(d.binding!.path, BASELINE) !== null, `${d.id} ${d.binding!.path}`).toBe(LOCKED.test(d.binding!.path));
          expect(dimensionLock(d.binding!.path, off), d.id).not.toBeNull();
          expect(dimensionLock(d.binding!.path, { ...off, stage: 10, approvedFeatures: all }) === null, d.id).toBe(pathFeature(d.binding!.path) === 'shell.thickness'); // the others are unassigned (automatic)
        }
      }
    }
    const goal2 = { ...BASELINE, stage: 2, approvedFeatures: all };
    expect(dimensionLock('params.wall', off)).toContain('goal 2');
    expect(dimensionLock('params.wall', BASELINE)).toContain('goal 2');
    expect(dimensionLock('openings.btn:pwr.length', BASELINE)).toBeNull();
    expect(dimensionLock('assembly.components.main-contour.height', BASELINE)).toContain('goal 2');
    expect(dimensionLock('params.wall', goal2)).toBeNull();
    expect(dimensionLock('params.lipOverhang', goal2)).not.toBeNull(); // unassigned: stays automatic
  });
});
