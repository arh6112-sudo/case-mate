/**
 * Every kind of dimension the 2D viewer offers for editing changes the manufacturing geometry, the drawing and the ZIP
 * together; phone hardware stays fixed; values that cannot be built are refused. Which of these a visitor may edit is
 * decided only by the release gate (dimensionLock), not here.
 */
import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { createDefaultDesign } from '@/data/defaults';
import { exportMeshes, exportBlockers, generate } from '@/engine/pipeline';
import { generateDimensions } from '@/engine/drawing/dimensions';
import { planDimensionEdit } from '@/engine/drawing/edit';
import { setDesignValue } from '@/engine/designPath';
import { guardEdit } from '@/engine/validation/editGuard';
import { packageFromMeshes } from '@/services/multipartExport';
import { designSchema, type Design } from '@/types/design';
import type { DimensionDef } from '@/types/drawing';
// @ts-expect-error plain JS validator without types (independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

type Wasm = Awaited<typeof wasmP>;
const dimsOf = (w: Wasm, d: Design) => { const i = input(d); const result = generate(w, i); return { result, dims: generateDimensions({ design: d, phone: i.phone, material: i.material, printer: i.printer, result }) }; };
const get = (ds: DimensionDef[], id: string) => { const x = ds.find((k) => k.id === id); if (!x) throw new Error(`no ${id}; have ${ds.map((k) => k.id).join(' ')}`); return x; };
function commit(d: Design, ds: DimensionDef, typed: number): { design?: Design; error?: string } {
  const plan = planDimensionEdit(d, ds, typed);
  if (!plan.ok) return { error: plan.error };
  const r = setDesignValue(d, plan.path, plan.value);
  if (!r.ok) return { error: r.error };
  const g = guardEdit(d, r.design);
  return g.ok ? { design: r.design } : { error: g.error };
}
const separate = (phoneId: string, materialId: string, over: Partial<Design> = {}): Design => ({ ...createDefaultDesign({ phoneId, materialId }), params: { ...createDefaultDesign().params, cameraOpening: 'separate' }, ...over });
// per-lens holes: the S25's lenses stand too close together for them at the standard clearance, the iPhone's do not
const LENSES: Design = separate('apple-iphone-17-pro-max', 'petg');
const S25: Design = createDefaultDesign({ phoneId: 'samsung-galaxy-s25', materialId: 'petg' });
const MULTI: Design = createDefaultDesign({ phoneId: 'samsung-galaxy-s25-ultra', materialId: 'pla', assembly: { enabled: true, components: {} } });

/** [what, design, dimension id (prefix before the first match), change in mm] */
const CASES: [string, Design, RegExp, number][] = [
  ['camera opening size', LENSES, /^cam:lens-1:diameter$/, 0.4],
  ['camera opening position', LENSES, /^cam:lens-1:pos-u$/, 0.2],
  ['flash opening size', LENSES, /^cam:flash-1:diameter$/, 0.4],
  ['button opening length', S25, /^btn:[^:]+:length$/, 1],
  ['button opening height', S25, /^btn:[^:]+:height$/, -0.4],
  ['button cover length (TPU)', createDefaultDesign({ phoneId: 'samsung-galaxy-s25', materialId: 'tpu-95a' }), /^btn:[^:]+:length$/, 1],
  ['charging port width', S25, /^port:usb[^:]*:width$/, -0.6],
  ['charging port height', S25, /^port:usb[^:]*:height$/, 0.6],
  ['phone fit clearance', S25, /^fit:clearance-x$/, 0.1],
  ['overall case width', S25, /^shell:width$/, 0.6],
  ['overall case depth', S25, /^shell:depth$/, 0.4],
  ['attachment clearance', MULTI, /^part:main-contour:clearance$/, 0.1],
];

describe('each editable dimension type drives geometry, drawing and ZIP', () => {
  it.each(CASES)('%s', async (_name, d0, idRe, delta) => {
    const w = await wasmP;
    const a = dimsOf(w, d0);
    const dim0 = a.dims.find((k) => idRe.test(k.id) && k.role === 'driving');
    expect(dim0, `driving dimension ${idRe}; have ${a.dims.filter((k) => k.role === 'driving').map((k) => k.id).join(' ')}`).toBeDefined();
    const target = +(dim0!.value + delta).toFixed(2);
    const c = commit(d0, dim0!, target);
    expect(c.error).toBeUndefined();
    const b = dimsOf(w, c.design!);
    // the drawing reads the new value back from the regenerated geometry
    expect(get(b.dims, dim0!.id).value).toBeCloseTo(target, 1);
    // the manufacturing body really changed, and can be exported
    if (!/position/.test(_name)) expect(Math.abs(b.result.stats.volume - a.result.stats.volume)).toBeGreaterThan(0.01); // a moved hole keeps its volume
    expect(exportBlockers(b.result)).toEqual([]);
    // the ZIP is written from the accepted design: different body file, valid for an independent reader
    const body = (d: Design) => { const p = packageFromMeshes(d, exportMeshes(w, input(d, 'final'))); return { files: p.files.length, zip: unzipSync(p.data) }; };
    const za = body(d0), zb = body(c.design!);
    expect(zb.files).toBe(za.files);
    const bodyFile = (z: Record<string, Uint8Array>) => z[Object.keys(z).find((n) => /(^One_Piece_Case|\/01_Main_Case_Body).*\.stl$/.test(n))!];
    const stl = bodyFile(zb.zip);
    expect(Buffer.from(stl).equals(Buffer.from(bodyFile(za.zip)))).toBe(false);
    expect((validateBytes(stl, 'stl') as { ok: boolean }).ok).toBe(true);
    // the phone's own measurements are not part of the design and did not move
    expect(c.design!.phoneId).toBe(d0.phoneId);
    expect(input(c.design!).phone).toBe(input(d0).phone);
  }, 240000);

  it('a camera position edit moves the hole by exactly that distance', async () => {
    const w = await wasmP;
    const a = dimsOf(w, LENSES);
    const p = get(a.dims, 'cam:lens-1:pos-u');
    const c = commit(LENSES, p, +(p.value + 0.2).toFixed(2));
    const centre = (r: typeof a.result) => r.camera!.openings.find((o) => o.componentIds.includes('lens-1'))!.center;
    const b = dimsOf(w, c.design!);
    expect(centre(b.result)[0] - centre(a.result)[0]).toBeCloseTo(0.2, 1);
    expect(centre(b.result)[1]).toBeCloseTo(centre(a.result)[1], 6);
  }, 60000);
});

describe('impossible values are refused and the last design is kept', () => {
  const refused = async (d: Design, id: RegExp, typed: (x: DimensionDef) => number, msg: RegExp) => {
    const w = await wasmP;
    const x = dimsOf(w, d).dims.find((k) => id.test(k.id) && k.role === 'driving')!;
    const before = JSON.stringify(d);
    const r = commit(d, x, typed(x));
    expect(r.design).toBeUndefined();
    expect(r.error).toMatch(msg);
    expect(JSON.stringify(d)).toBe(before);
  };
  it('a button opening smaller than the button', () => refused(S25, /^btn:[^:]+:length$/, (x) => x.binding!.range.min - 0.5, /must be between/));
  it('a button opening that would use up the wall height', () => refused(S25, /^btn:[^:]+:height$/, (x) => x.binding!.range.max + 0.5, /wall above and below/));
  it('a port smaller than the connector', () => refused(S25, /^port:usb[^:]*:width$/, (x) => x.binding!.range.min - 0.5, /must be between/));
  it('a port running into the next opening', () => refused(S25, /^port:usb[^:]*:width$/, (x) => x.binding!.range.max + 1, /wall must remain beside the next opening/));
  it('a lens opening smaller than the lens', () => refused(LENSES, /^cam:lens-1:diameter$/, (x) => x.binding!.range.min - 0.5, /must be between/));
  it('a wall thinner than the limit', () => refused(S25, /^shell:width$/, (x) => x.binding!.range.min - 1, /must be between/));
  it('a clearance that would let a PLA case drop the phone', () => refused(createDefaultDesign({ phoneId: 'samsung-galaxy-s25', materialId: 'pla' }), /^fit:clearance-x$/, (x) => x.value + 0.4, /would not be held/));
});

describe('opening room', () => {
  it('a design without the field is unchanged by the schema, and old projects parse', () => {
    const d = createDefaultDesign();
    expect('openings' in designSchema.parse(d)).toBe(false);
  });
  it('the value is room around the hardware, so it stays valid when the phone changes', async () => {
    const w = await wasmP;
    const d = { ...S25, openings: { 'port:usb': { length: 3 } } };
    for (const phoneId of ['samsung-galaxy-s25', 'apple-iphone-17-pro-max', 'google-pixel-9-pro']) {
      const r = generate(w, input({ ...d, phoneId }));
      expect(exportBlockers(r)).toEqual([]);
      for (const f of input({ ...d, phoneId }).phone.bottom) {
        const box = r.features!.find((x) => x.id === `port:${f.id}`)!;
        expect(box.max[0] - box.min[0]).toBeGreaterThan(f.width);
      }
    }
  }, 120000);
});
