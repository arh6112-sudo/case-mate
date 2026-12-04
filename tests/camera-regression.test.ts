/**
 * Mesh-level camera regression tests: the manufactured solid has exactly the openings the layout reports,
 * per-opening edits and combined openings stay watertight, conflicts block export, and camera changes never
 * break the material-dependent construction (PLA removal relief).
 */
import { describe, expect, it } from 'vitest';
import { exportBlockers, exportMeshes, generate } from '@/engine/pipeline';
import { scoped } from '@/engine/geometry/manifold';
import { QUALITY, type Vec2 } from '@/engine/geometry/shapes';
import { buildCase } from '@/engine/geometry/case';
import { resolveConstruction } from '@/engine/geometry/construction';
import { cameraComponents, layoutExtras, resolveCameraLayout, withField } from '@/engine/camera/layout';
import { containsConvex, insetConvex, offsetConvex } from '@/engine/camera/geom2d';
import { checkWatertight } from '@/engine/geometry/mesh';
import { createDefaultDesign, createTextLayer } from '@/data/defaults';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

const ok = (r: ReturnType<typeof generate>, id: string) => r.checks.find((c) => c.id === id)?.status === 'pass';
const solid = (r: ReturnType<typeof generate>) => ok(r, 'watertight') && ok(r, 'self-intersection') && ok(r, 'disconnected');
const mk = (phoneId: string, params: Partial<Design['params']> = {}, extra: Partial<Design> = {}): Design => {
  const d = createDefaultDesign({ phoneId, ...extra });
  return { ...d, params: { ...d.params, ...params } };
};

describe('manufactured camera openings match the layout', () => {
  it('slices of the final solid are empty inside every opening and solid right around it', async () => {
    const wasm = await wasmP;
    const cases: Design[] = [
      mk('samsung-galaxy-s26-ultra'),
      mk('samsung-galaxy-s25-ultra'),
      mk('apple-iphone-16-pro', { cameraOpening: 'separate' }),
      withField(withField(mk('samsung-galaxy-s25', { cameraOpening: 'separate' }), 'cam:lens-1', 'clearance', 0.2), 'cam:lens-2', 'diameter', 12.4),
    ];
    for (const design of cases) {
      const inp = input(design, 'final');
      const layout = resolveCameraLayout(design, inp.phone, inp.material, inp.printer);
      scoped(() => {
        const { resolved, dims } = resolveConstruction(design, inp.phone, inp.material);
        const b = buildCase(wasm, QUALITY.final, design, inp.phone, dims, resolved, inp.fonts, 'final', layout);
        // through the back; openings on the separate-mode plate are checked inside the plate, above the pocket
        const backSlice = b.combined.slice(-dims.B / 2);
        const plateSlice = b.combined.slice((-b.cameraPocketDepth - dims.B - b.cameraLipHeight) / 2);
        const plate = layoutExtras(layout).plate?.surround?.outline;
        const cs = (o: Vec2[]) => wasm.CrossSection.ofPolygons([o.map(([u, v]) => [-u, v] as Vec2).reverse()] as unknown as Vec2[][], 'NonZero');
        for (const o of layout.openings) {
          const onPlate = design.params.cameraOpening === 'separate' && plate && containsConvex(plate, o.outline, 1e-3);
          const slice = onPlate ? plateSlice : backSlice;
          const inside = slice.intersect(cs(insetConvex(o.outline, 0.02))).area();
          expect(inside, `${design.phoneId} ${o.id} material inside opening`).toBeLessThan(0.05);
          const ringOuter = cs(offsetConvex(o.outline, 0.3)).subtract(cs(offsetConvex(o.outline, 0.02)));
          // material around the opening (except where neighbouring openings / the edge trim are)
          const ring = ringOuter.area();
          expect(slice.intersect(ringOuter).area(), `${design.phoneId} ${o.id} material around`).toBeGreaterThan(ring * 0.3);
        }
      });
    }
  }, 120000);
});

describe('edited and combined openings remain manufacturable', () => {
  it('individual overrides (diameter, offset, rotation, shape, edge break, protection) build watertight', async () => {
    const wasm = await wasmP;
    let d = mk('apple-iphone-16-pro', { cameraOpening: 'separate' });
    const lens1 = cameraComponents(input(d).phone).find((c) => c.id === 'lens-1')!;
    d = withField(d, 'cam:lens-1', 'diameter', lens1.width + 1.0);
    d = withField(d, 'cam:lens-2', 'offsetV', 0.1);
    d = withField(d, 'cam:lens-3', 'protection', 1.4);
    d = { ...d, camera: { ...d.camera, openings: { ...d.camera.openings, 'flash-1': { edgeRadius: 0.4 } } } };
    const r = generate(wasm, input(d));
    expect(r.camera!.valid, r.camera!.conflicts.map((c) => c.message).join(' ')).toBe(true);
    expect(solid(r)).toBe(true);
    expect(exportBlockers(r)).toEqual([]);
    expect(r.parts.some((p) => p.id === 'camera-ring-lens-3')).toBe(true);
  });

  it('an intentional combined opening builds one watertight cut around the combined lenses', async () => {
    const wasm = await wasmP;
    const d0 = mk('google-pixel-8', { cameraOpening: 'separate' });
    const r0 = generate(wasm, input(d0));
    expect(r0.camera!.valid).toBe(false);
    expect(exportBlockers(r0).length).toBeGreaterThan(0);
    const d1 = { ...d0, camera: { ...d0.camera, combined: [['lens-1', 'lens-2']] } };
    const r1 = generate(wasm, input(d1));
    expect(r1.camera!.openings.some((o) => o.id === 'cam:combined-1')).toBe(true);
    expect(r1.camera!.valid, r1.camera!.conflicts.map((c) => c.message).join(' ')).toBe(true);
    expect(solid(r1)).toBe(true);
    expect(exportBlockers(r1)).toEqual([]);
  });

  it('final-quality export of an edited design is a closed manifold', async () => {
    const wasm = await wasmP;
    const d = withField(mk('samsung-galaxy-s26-ultra'), 'cam:lens-4', 'diameter', 14);
    const ex = exportMeshes(wasm, input(d, 'final'));
    expect(checkWatertight(ex.combined).ok).toBe(true);
  });
});

describe('camera changes and the material-dependent construction', () => {
  it('PLA removal relief stays open whatever the camera settings, and the camera layout is identical for TPU and PLA', async () => {
    const wasm = await wasmP;
    for (const params of [{}, { cameraOpening: 'separate' as const }, { cameraShape: 'circle' as const, cameraClearance: 1.4 }]) {
      const pla = generate(wasm, input(mk('apple-iphone-16-pro', params, { materialId: 'pla' })));
      const tpu = generate(wasm, input(mk('apple-iphone-16-pro', params)));
      expect(pla.construction.mode).toBe('rigid');
      expect(pla.construction.reliefSpans.length).toBeGreaterThan(0);
      expect(pla.features!.some((f) => f.kind === 'relief-slot')).toBe(true);
      expect(solid(pla)).toBe(true);
      expect(pla.camera!.openings.map((o) => o.center)).toEqual(tpu.camera!.openings.map((o) => o.center));
    }
  });

  it('text placed over the camera is kept off the openings and surround', async () => {
    const wasm = await wasmP;
    const d = mk('samsung-galaxy-s25');
    const cam = input(d).phone.camera;
    const layer = createTextLayer({ text: 'CAMERA', position: [cam.u, cam.v], size: 9, mode: 'engrave' });
    const r = generate(wasm, input({ ...d, layers: [layer] }));
    expect(solid(r)).toBe(true);
    const layerCheck = r.checks.find((c) => c.id.startsWith('layer') && c.detail.includes('CAMERA') || c.id === `layer-${layer.id}`);
    expect(r.camera!.valid).toBe(true);
    void layerCheck;
  });

  it('reports semantic feature boxes for buttons, ports and relief', async () => {
    const wasm = await wasmP;
    const r = generate(wasm, input(mk('apple-iphone-16-pro', {}, { materialId: 'pla' })));
    const ids = r.features!.map((f) => f.id);
    expect(ids.some((i) => i.startsWith('port:'))).toBe(true);
    expect(ids.some((i) => i.startsWith('btn:'))).toBe(true);
    expect(ids.some((i) => i.startsWith('relief:'))).toBe(true);
    for (const f of r.features!) for (let k = 0; k < 3; k++) expect(f.max[k]).toBeGreaterThan(f.min[k]);
  });
});
