/**
 * Camera contours must be closed rings in the finished solids. Regression for the owner's screenshots of 2026-12-15
 * (iPhone 15, iPhone 16 Pro, iPhone Air, separate parts): the contour was cut off where the back starts to round over, and
 * the app still said "Geometry valid".
 *
 * `ringAround` looks at slices of the solids on its own, so a wrong internal check cannot hide an open ring.
 * CONTOUR_FULL=1 runs every phone x style x material x construction and writes docs/compatibility/camera-contours.csv.
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scoped, type CS, type M } from '@/engine/geometry/manifold';
import { QUALITY, box } from '@/engine/geometry/shapes';
import { buildCase, measureContours, CONTOUR_COMPLETE } from '@/engine/geometry/case';
import { resolveConstruction } from '@/engine/geometry/construction';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { exportMeshes, generate } from '@/engine/pipeline';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { caseStyles, defaultParams } from '@/data/case-styles';
import type { CaseParams, Design } from '@/types/design';
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import { input, wasmP } from './helpers';

const SCREENSHOTS = ['apple-iphone-15', 'apple-iphone-16-pro', 'apple-iphone-air'];
const PARTS = { enabled: true, components: {} };

/** true when material surrounds the point completely: the point lies in a hole of the slice (clockwise contour) */
function ringAround(cs: CS, [x, y]: [number, number]) {
  return cs.toPolygons().some((poly) => {
    let area = 0, inside = false;
    poly.forEach(([x1, y1], i) => {
      const [x2, y2] = poly[(i + 1) % poly.length];
      area += x1 * y2 - x2 * y1;
      if ((y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
    });
    return inside && area < 0;
  });
}

interface Probe { valid: boolean; ring: boolean; ringTop: boolean; closed: boolean; coverage: number; growth: number; bodies: number; partsWhole: boolean; phoneOverlap: number; optics: number; joint: string; raised: boolean }
async function probe(design: Partial<Design>, quality: 'preview' | 'final' = 'preview'): Promise<Probe> {
  const wasm = await wasmP;
  return scoped(() => {
    const i = { ...input(design, quality), ...(design.phone ? { phone: design.phone } : {}) };
    const { dims, resolved } = resolveConstruction(i.design, i.phone, i.material);
    const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
    const b = buildCase(wasm, QUALITY[quality], i.design, i.phone, dims, resolved, i.fonts, quality, layout, { material: i.material, printer: i.printer });
    const parts = b.assembly?.components ?? [];
    const solids: M[] = [b.combined, ...parts.map((c) => c.m)];
    const all = solids.length > 1 ? wasm.Manifold.union(solids) : solids[0];
    const main = parts.find((c) => c.type === 'main-contour');
    const lip = main?.height ?? b.cameraLipHeight;
    const module = layout.openings.filter((o) => (i.design.params.cameraOpening === 'separate' ? o.kind === 'lens' && o.componentIds.some((k) => k.startsWith('lens')) : o.kind === 'module' || o.kind === 'combined'));
    const at = (z: number) => { const s = all.slice(z); return module.every((o) => ringAround(s, [-o.center[0], o.center[1]])); };
    const raised = lip > 0.05;
    const phone = b.parts.find((x) => x.role === 'phone')!.m;
    const optic = wasm.CrossSection.union(layout.components.filter((c) => c.kind !== 'module').map((c) => wasm.CrossSection.circle(c.width / 2, 48).translate([-c.center[0], c.center[1]]))).extrude(60).translate([0, 0, -60]);
    const r = b.cameraContours;
    return {
      valid: layout.valid, raised, ring: !raised || at(i.design.params.cameraOpening === 'separate' ? -dims.B - lip + 0.1 : -dims.B - Math.min(0.3, lip / 2)), ringTop: !raised || at(-dims.B - lip + 0.05),
      closed: r.every((c) => c.closed), coverage: Math.min(1, ...r.map((c) => c.coverage)), growth: Math.max(0, ...r.map((c) => c.growth)),
      bodies: b.combined.decompose().length, partsWhole: parts.every((c) => c.m.decompose().length === 1),
      phoneOverlap: main ? main.m.intersect(phone).volume() : 0, optics: all.intersect(optic).volume(), joint: main?.attachment.method ?? (parts.length ? 'no main part' : ''),
    };
  });
}
function good(p: Probe, what: string) {
  expect(p.ring, `${what}: ring closed at its base`).toBe(true);
  expect(p.closed, `${what}: internal check, ${(p.coverage * 100).toFixed(0)}%`).toBe(true);
  expect(p.bodies, `${what}: one body`).toBe(1);
  expect(p.partsWhole, `${what}: separate parts in one piece each`).toBe(true);
  expect(p.phoneOverlap, `${what}: contour clear of the phone`).toBeLessThan(0.5);
  expect(p.optics, `${what}: lenses, flash and sensors stay free`).toBeLessThan(0.05);
  expect(p.growth, `${what}: local growth of the case`).toBeLessThanOrEqual(1.85);
}

describe('phones of the screenshots', () => {
  it.each(SCREENSHOTS)('%s: closed ring in one piece and as separate parts, preview and final quality', async (phoneId) => {
    for (const materialId of ['pla', 'petg', 'tpu-95a']) for (const assembly of [undefined, PARTS]) for (const q of ['preview', 'final'] as const) {
      const p = await probe(createDefaultDesign({ phoneId, materialId, ...(assembly ? { assembly } : {}) }), q);
      good(p, `${phoneId} ${materialId} ${assembly ? 'parts' : 'one piece'} ${q}`);
      expect(p.ringTop).toBe(true);
    }
  }, 240000);

  it.each(SCREENSHOTS)('%s: the exported meshes contain the closed ring', async (phoneId) => {
    const wasm = await wasmP;
    for (const assembly of [undefined, PARTS]) {
      const i = input(createDefaultDesign({ phoneId, ...(assembly ? { assembly } : {}) }), 'final');
      const e = exportMeshes(wasm, i);
      const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
      const c = layout.openings.find((o) => o.kind === 'module')!.center;
      const meshes = e.assembly ? e.assembly.components.map((x) => x.mesh) : [e.combined];
      const ok = scoped(() => meshes.some((m) => {
        const solid = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
        const z = solid.boundingBox().min[2];
        return z < -i.design.params.back - 0.5 && ringAround(solid.slice(z + 0.4), [-c[0], c[1]]);
      }));
      expect(ok, `${phoneId} ${assembly ? 'parts' : 'one piece'}`).toBe(true);
    }
  }, 120000);
});

describe('every phone', () => {
  it.each(builtinPhones.map((p) => p.id))('%s', async (phoneId) => {
    for (const materialId of ['pla', 'tpu-95a']) for (const assembly of [undefined, PARTS])
      good(await probe(createDefaultDesign({ phoneId, materialId, ...(assembly ? { assembly } : {}) })), `${phoneId} ${materialId} ${assembly ? 'parts' : 'one piece'}`);
  }, 120000);
});

describe('dimensions and construction', () => {
  // islands near the corner, bar near both sides, flash beside the island, contour wrapped round the corner, wide bar
  const PHONES = ['apple-iphone-15-plus', 'apple-iphone-17-pro', 'samsung-galaxy-s26', 'samsung-galaxy-s21', 'google-pixel-8', 'oneplus-12'];
  const VARIANTS: [string, Partial<CaseParams>][] = [
    ['thin wall and back', { wall: 1.2, back: 1.2 }], ['thick wall and back', { wall: 2.6, back: 2.4 }],
    ['low protection', { cameraProtection: 0 }], ['high protection', { cameraProtection: 2 }],
    ['narrow contour', { cameraRingWidth: 0.8 }], ['wide contour', { cameraRingWidth: 3 }],
    ['tight opening', { cameraClearance: 0.3 }], ['wide opening', { cameraClearance: 1.6 }],
    ['flat edge', { edgeShape: 'flat' }], ['chamfered edge', { edgeShape: 'chamfer' }],
    ['rectangular opening', { cameraShape: 'rectangle' }], ['pill opening', { cameraShape: 'pill' }],
  ];
  it.each(PHONES.flatMap((p) => VARIANTS.map(([n, v]) => [p, n, v] as const)))('%s: %s', async (phoneId, name, v) => {
    const d = createDefaultDesign({ phoneId });
    for (const assembly of [undefined, PARTS]) good(await probe({ ...d, params: { ...d.params, ...v }, ...(assembly ? { assembly } : {}) }), `${phoneId} ${name} ${assembly ? 'parts' : 'one piece'}`);
  }, 120000);
  it.each(PHONES)('%s: a hole per lens', async (phoneId) => {
    const d = createDefaultDesign({ phoneId });
    for (const assembly of [undefined, PARTS]) {
      const p = await probe({ ...d, params: { ...d.params, cameraOpening: 'separate' }, ...(assembly ? { assembly } : {}) });
      // on some phones the lenses stand so close together that no wall fits between their holes; the app refuses that design (camera-conflicts)
      if (phoneId.startsWith('apple')) expect(p.valid).toBe(true);
      if (p.valid) { good(p, `${phoneId} ${assembly ? 'parts' : 'one piece'}`); }
    }
  }, 120000);
  it('one colour and several colours have the same ring', async () => {
    for (const camera of [true, false]) {
      const d = createDefaultDesign({ phoneId: 'apple-iphone-15' });
      good(await probe({ ...d, appearance: { ...d.appearance, accentTargets: { ...d.appearance.accentTargets, camera } } }), camera ? 'two colours' : 'one colour');
    }
  }, 60000);
});

describe('custom phones', () => {
  // camera near the corner, a radius per corner and a wall per side: the ring follows the real outline on each side
  const phone = (o: Partial<PhoneProfile> = {}): PhoneProfile => phoneProfileSchema.parse({
    id: 'custom-contour', brand: 'Custom', model: 'Contour', year: 2026, verification: 'demonstration', custom: true, sourceNote: 'test',
    body: { width: 74, height: 155, thickness: 8.2, cornerRadius: 10, edgeRadius: 1.6, corners: { tl: 4, tr: 8, bl: 12, br: 16 } },
    camera: { u: -17.5, v: 58, width: 35, height: 35, cornerRadius: 9, bump: 3 },
    buttons: [{ id: 'pwr', kind: 'power', side: 'right', fromTop: 60, length: 12 }], bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }], tolerance: 0.15, ...o,
  });
  const WALLS = [undefined, { left: 1.4, right: 3, top: 2.6, bottom: 3 }, { left: 3, right: 1.4, top: 1.4, bottom: 2 }];
  it.each([-1, 1].flatMap((side) => WALLS.map((walls, i) => [side, i, walls] as const)))('camera on side %s, walls %s', async (side, _i, walls) => {
    const p = phone({ camera: { u: side * 17.5, v: 58, width: 35, height: 35, cornerRadius: 9, bump: 3 } as PhoneProfile['camera'] });
    for (const materialId of ['pla', 'tpu-95a']) for (const assembly of [undefined, PARTS])
      good(await probe(createDefaultDesign({ phoneId: p.id, phone: p, materialId, ...(walls ? { shell: { walls } } : {}), ...(assembly ? { assembly } : {}) })), `side ${side} ${materialId} ${assembly ? 'parts' : 'one piece'}`);
  }, 60000);
});

describe('the check itself', () => {
  it('finds a missing section, reports it and blocks the export', async () => {
    const wasm = await wasmP;
    const i = input(createDefaultDesign({ phoneId: 'apple-iphone-15' }));
    const r = generate(wasm, i);
    expect(r.checks.find((c) => c.id === 'camera-contour')?.status).toBe('pass');
    const bad = { ...r, checks: r.checks.map((c) => (c.id === 'camera-contour' ? { ...c, status: 'fail' as const } : c)) };
    expect(exportBlockers(bad).some((m) => m.startsWith('Camera contour complete'))).toBe(true);
    scoped(() => {
      const { dims, resolved } = resolveConstruction(i.design, i.phone, i.material);
      const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
      const b = buildCase(wasm, QUALITY.preview, i.design, i.phone, dims, resolved, i.fonts, 'preview', layout, { material: i.material, printer: i.printer });
      const o = layout.openings.find((x) => x.kind === 'module')!;
      const csOf = (p: [number, number][]) => wasm.CrossSection.ofPolygons([p.map(([u, v]) => [-u, v] as [number, number]).reverse()]);
      const want = [{ id: 'm', label: 'Camera lip', openings: [o], top: -dims.B - b.cameraLipHeight, base: -dims.B }];
      const check = (m: M) => measureContours(wasm, m, want, layout.openings, csOf, 0)[0];
      expect(check(b.combined).closed).toBe(true);
      // the solid stays watertight and in one piece without this section, so only the contour check can see it
      const notch = box(wasm, [-o.center[0] - 4, o.center[1], -60], [-o.center[0] + 4, o.center[1] + 60, -dims.B - 0.01]);
      const cut = b.combined.subtract(notch);
      expect(cut.decompose().length).toBe(1);
      const seen = check(cut);
      expect(seen.closed).toBe(false);
      expect(seen.coverage).toBeLessThan(CONTOUR_COMPLETE);
    });
  }, 60000);
});

describe.runIf(process.env.CONTOUR_FULL === '1')('full matrix', () => {
  const [shard, of] = (process.env.CONTOUR_SHARD ?? '1/1').split('/').map(Number);
  const rows: string[] = [];
  const bad: string[] = [];
  it.each(builtinPhones.filter((_, i) => i % of === shard - 1).map((p) => p.id))('%s', async (phoneId) => {
    for (const s of caseStyles) for (const m of builtinMaterials) for (const parts of [false, true]) {
      const d = createDefaultDesign({ phoneId, materialId: m.id });
      const p = await probe({ ...d, style: s.id, params: { ...defaultParams, ...s.defaults }, ...(parts ? { assembly: PARTS } : {}) });
      const ok = p.ring && p.closed && p.bodies === 1 && p.partsWhole && p.optics < 0.05 && p.phoneOverlap < 0.5;
      rows.push([phoneId, s.id, m.id, parts ? 'separate' : 'one-piece', p.raised ? 'raised' : 'flush', ok ? 'closed' : 'FAULT', (p.coverage * 100).toFixed(1), p.growth.toFixed(2), p.joint].join(','));
      if (!ok) bad.push(`${phoneId} ${s.id} ${m.id} ${parts} ring=${p.ring} cov=${p.coverage.toFixed(2)} bodies=${p.bodies} whole=${p.partsWhole} optics=${p.optics.toFixed(2)} phone=${p.phoneOverlap.toFixed(2)}`);
    }
  }, 1200000);
  it('writes the table', () => {
    const dir = join(__dirname, '..', 'docs', 'compatibility'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `camera-contours${of > 1 ? `.${shard}` : ''}.csv`), ['phone,style,material,construction,contour,result,ring_material_percent,local_growth_mm,joint', ...rows].join('\n') + '\n');
    expect(bad).toEqual([]);
  });
});
