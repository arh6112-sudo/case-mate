/**
 * Test pieces of the physical validation kit, the example manufacturing ZIPs and the attachment review.
 * The geometry is generated and validated on every run; files are written to docs/audit/multipart only with
 * MULTIPART_FIXTURES=1, so ordinary test runs never touch the repository.
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { unzipSync, zipSync, strToU8 } from 'fflate';
import { exportMeshes, generate } from '@/engine/pipeline';
import { scoped } from '@/engine/geometry/manifold';
import { buildCase } from '@/engine/geometry/case';
import { QUALITY, prism } from '@/engine/geometry/shapes';
import { resolveConstruction } from '@/engine/geometry/construction';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { fitCoupons } from '@/engine/assembly/coupons';
import { armStrip, cameraPiece, cornerGauge, cornerPiece, dropToBed, frameTest, keyPiece, portPiece } from '@/engine/assembly/testPieces';
import { twoPieceMeshes, twoPieceSample } from '@/engine/assembly/twoPiece';
import { packageFromMeshes } from '@/services/multipartExport';
import { toBinarySTL } from '@/engine/export/stl';
import { createDefaultDesign } from '@/data/defaults';
import type { Design } from '@/types/design';
import type { MeshData } from '@/types/engine';
// @ts-expect-error untyped ESM helper (plain JS, intentionally independent of the product code)
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { resultsCsv, resultsXlsx, type ResultRow } from './kit-sheet';
import { input, wasmP } from './helpers';

const WRITE = process.env.MULTIPART_FIXTURES === '1';
const DIR = join(__dirname, '..', 'docs', 'audit', 'multipart');
type Rep = { ok: boolean; objects: { name?: string; problems: string[]; components: number; volume: number; bbox: { size: number[] } }[] };

const multi = (phoneId: string, materialId: string, contour: Record<string, unknown> = {}, other: Record<string, Record<string, unknown>> = {}): Design =>
  createDefaultDesign({ phoneId, materialId, assembly: { enabled: true, components: { 'main-contour': contour, ...other } } } as Partial<Design>);

const files: Record<string, Uint8Array> = {};
const rows: ResultRow[] = [];
/** independent check, then keep the file for the kit */
function keep(path: string, mesh: MeshData, row?: ResultRow) {
  const data = new Uint8Array(toBinarySTL(mesh, path.split('/').pop()!));
  const r = validateBytes(data, 'stl') as Rep;
  expect(r.objects[0].problems, path).toEqual([]);
  expect(r.objects[0].components, path).toBe(1);
  files[path] = data;
  if (row) rows.push(row);
  return r.objects[0];
}

const ATTACH = [
  { id: 'A1', dir: '1_Attachment_rigid', what: 'Main camera contour, Galaxy S26 Ultra', body: 'PLA', part: 'PLA', design: multi('samsung-galaxy-s26-ultra', 'pla'), component: 'main-contour', clearances: [0.1, 0.15, 0.25], method: 'captured' },
  { id: 'A2', dir: '1_Attachment_rigid', what: 'Main camera contour, Galaxy S25 Ultra', body: 'PETG', part: 'PETG', design: multi('samsung-galaxy-s25-ultra', 'petg'), component: 'main-contour', clearances: [0.1, 0.15, 0.25], method: 'captured' },
  { id: 'A3', dir: '1_Attachment_rigid', what: 'Smallest part: flash ring, Galaxy S25', body: 'PLA', part: 'PLA', design: multi('samsung-galaxy-s25', 'pla'), component: 'contour-flash-1', clearances: [0.1, 0.15, 0.25], method: 'captured' },
  { id: 'B1', dir: '2_Attachment_flexible', what: 'Main camera contour with inner flange, Galaxy S26 Ultra', body: 'TPU 95A', part: 'PLA', design: multi('samsung-galaxy-s26-ultra', 'tpu-95a', { materialId: 'pla' }), component: 'main-contour', clearances: [0.04, 0.08, 0.15], method: 'captured' },
  { id: 'B2', dir: '2_Attachment_flexible', what: 'Main camera contour with snap bead, Galaxy S25 Ultra', body: 'TPU 95A', part: 'PLA', design: multi('samsung-galaxy-s25-ultra', 'tpu-95a', { materialId: 'pla', method: 'snap' }), component: 'main-contour', clearances: [0.04, 0.08, 0.15], method: 'snap' },
] as const;

describe('physical test pieces', () => {
  it.each(ATTACH.map((a) => [a.id, a] as const))('%s: pocket samples and their part', async (_id, a) => {
    const wasm = await wasmP;
    const c = fitCoupons(wasm, input(a.design, 'final'), a.component, [...a.clearances]);
    expect(c.map((x) => x.clearance)).toEqual([...a.clearances]);
    expect(c.every((x) => x.method === a.method)).toBe(true);
    const vol = c.map((x, i) => keep(`${a.dir}/${a.id}-${i + 1}_pocket_${x.clearance.toFixed(2)}mm_${a.body.replace(' ', '')}.stl`, x.body,
      { id: `${a.id}-${i + 1}`, what: a.what, material: a.body === a.part ? a.body : `${a.body} pocket, ${a.part} part`, clearance: x.clearance.toFixed(2) }).volume);
    // more clearance = larger pocket; the part itself is the same for all three, so it is printed once
    expect(vol[0]).toBeGreaterThan(vol[1]);
    expect(vol[1]).toBeGreaterThan(vol[2]);
    const p = c.map((x) => (validateBytes(new Uint8Array(toBinarySTL(x.part, 'p')), 'stl') as Rep).objects[0].volume);
    expect(Math.max(...p) - Math.min(...p)).toBeLessThan(0.02);
    keep(`${a.dir}/${a.id}-P_part_${a.part.replace(' ', '')}.stl`, c[0].part);
  }, 120000);

  it('C: Galaxy S25 Ultra corner gauges and corner pieces', async () => {
    const wasm = await wasmP;
    const R = input(createDefaultDesign({ phoneId: 'samsung-galaxy-s25-ultra' })).phone.body.cornerRadius;
    [R - 1, R, R + 1].forEach((r, i) => keep(`3_Corner_S25_Ultra/C1-${i + 1}_gauge_radius_${r.toFixed(1)}mm.stl`, cornerGauge(wasm, r, 0.05, i + 1),
      { id: `C1-${i + 1}`, what: `Corner gauge, radius ${r.toFixed(1)} mm${r === R ? ' (profile value)' : ''}`, material: 'PLA or PETG', clearance: '0.05' }));
    for (const [i, [m, label]] of ([['tpu-95a', 'TPU 95A'], ['petg', 'PETG']] as const).entries()) {
      const d = input(createDefaultDesign({ phoneId: 'samsung-galaxy-s25-ultra', materialId: m }), 'final');
      keep(`3_Corner_S25_Ultra/C2-${i + 1}_case_corner_${label.replace(' ', '')}.stl`, cornerPiece(wasm, d, i + 1), { id: `C2-${i + 1}`, what: 'Real case corner with wall and lip', material: label, clearance: resolveConstruction(d.design, d.phone, d.material).dims.cx.toFixed(2) });
    }
  }, 120000);

  it('D: full PLA frames with fixed end lips, and the experimental spring arm', async () => {
    const wasm = await wasmP;
    const arms = { ...multi('samsung-galaxy-s25', 'pla'), construction: { ...createDefaultDesign().construction, retention: 'spring-arms' as const } };
    keep('4_PLA_Retention/D2_spring_arm_PLA.stl', armStrip(wasm, input(arms, 'final')), { id: 'D2', what: 'Experimental: one spring arm, Galaxy S25 (no phone needed)', material: 'PLA', clearance: '-' });
    keep('4_PLA_Retention/D3_frame_with_arms_Galaxy_S25_PLA.stl', frameTest(wasm, input(arms, 'final')), { id: 'D3', what: 'Experimental: full frame with spring arms, Galaxy S25', material: 'PLA', clearance: '0.30' });
    keep('4_PLA_Retention/D4_frame_corner_lips_Galaxy_S25_PETG.stl', frameTest(wasm, input(multi('samsung-galaxy-s25', 'petg'), 'final')), { id: 'D4', what: 'Full frame with lips around the corners, Galaxy S25', material: 'PETG', clearance: '0.25' });
    for (const [i, [phoneId, label]] of ([['samsung-galaxy-s25', 'Galaxy_S25'], ['samsung-galaxy-s26', 'Galaxy_S26'], ['apple-iphone-12', 'iPhone_12']] as const).entries()) {
      const inp = input(multi(phoneId, 'pla'), 'final');
      const o = keep(`4_PLA_Retention/D1-${i + 1}_frame_${label}_PLA.stl`, frameTest(wasm, inp), { id: `D1-${i + 1}`, what: `Full frame with fixed end lips, ${label.replace(/_/g, ' ')}`, material: 'PLA', clearance: resolveConstruction(inp.design, inp.phone, inp.material).dims.cx.toFixed(2) });
      expect(o.bbox.size[1]).toBeGreaterThan(inp.phone.body.height); // the whole outline is there
    }
  }, 120000);

  it('E, F, G: camera area, key openings and charging port, cut from real cases', async () => {
    const wasm = await wasmP;
    for (const [i, [phoneId, label]] of ([['samsung-galaxy-s26', 'Galaxy_S26'], ['samsung-galaxy-s26-ultra', 'Galaxy_S26_Ultra'], ['samsung-galaxy-s25-ultra', 'Galaxy_S25_Ultra']] as const).entries()) {
      const inp = input(createDefaultDesign({ phoneId, materialId: 'pla' }), 'final');
      const o = keep(`5_Camera_Keys_Port/E1-${i + 1}_camera_${label}_PLA.stl`, cameraPiece(wasm, inp), { id: `E1-${i + 1}`, what: `Camera openings and rim height, ${label.replace(/_/g, ' ')}`, material: 'PLA', clearance: inp.design.params.cameraClearance.toFixed(2) });
      expect(o.bbox.size[2]).toBeCloseTo(inp.phone.camera.bump + 0.6, 1); // from the phone's back to the rim: ring height + protection
    }
    for (const [i, [m, label]] of ([['petg', 'PETG'], ['tpu-95a', 'TPU 95A']] as const).entries())
      keep(`5_Camera_Keys_Port/F1-${i + 1}_keys_Galaxy_S25_${label.replace(' ', '')}.stl`, keyPiece(wasm, input(createDefaultDesign({ phoneId: 'samsung-galaxy-s25', materialId: m }), 'final'), 'right'),
        { id: `F1-${i + 1}`, what: i ? 'Key covers, Galaxy S25' : 'Key openings, Galaxy S25', material: label, clearance: i ? '-' : '0.80' });
    const usb = { 'port:usb': { length: 2.8, height: 2.4 } };
    for (const [i, openings] of ([undefined, usb] as const).entries())
      keep(`5_Camera_Keys_Port/G1-${i + 1}_port_Galaxy_S25_Ultra_PETG.stl`, portPiece(wasm, input(createDefaultDesign({ phoneId: 'samsung-galaxy-s25-ultra', materialId: 'petg', ...(openings ? { openings } : {}) }), 'final'), i + 1),
        { id: `G1-${i + 1}`, what: `Charging port, ${i ? 'larger' : 'standard'} opening, Galaxy S25 Ultra`, material: 'PETG', clearance: i ? '1.40 x 1.20' : '0.80 x 0.60' });
  }, 120000);

  it('H: experimental two-piece case for the phones a one-piece PLA case cannot hold', async () => {
    const wasm = await wasmP;
    const air = twoPieceSample(wasm, input(createDefaultDesign({ phoneId: 'apple-iphone-air', materialId: 'pla' }), 'final'));
    keep('6_Two_Piece_PLA/H1-1_body_top_iPhone_Air_PLA.stl', dropToBed(air.body), { id: 'H1', what: 'Experimental: cap and top of the body, iPhone Air (no phone needed)', material: 'PLA', clearance: '0.15' });
    keep('6_Two_Piece_PLA/H1-2_cap_iPhone_Air_PLA.stl', dropToBed(air.cap));
    for (const [i, [phoneId, label]] of ([['apple-iphone-air', 'iPhone_Air'], ['samsung-galaxy-s25-edge', 'Galaxy_S25_Edge']] as const).entries()) {
      const t = twoPieceMeshes(wasm, input(createDefaultDesign({ phoneId, materialId: 'pla' }), 'final'));
      keep(`6_Two_Piece_PLA/H${i + 2}-1_body_${label}_PLA_needs_supports.stl`, dropToBed(t.body), { id: `H${i + 2}`, what: `Experimental: complete two-piece case, ${label.replace(/_/g, ' ')}`, material: 'PLA', clearance: '0.30' });
      keep(`6_Two_Piece_PLA/H${i + 2}-2_cap_${label}_PLA_needs_supports.stl`, dropToBed(t.cap));
    }
  }, 120000);

  it.runIf(WRITE)('writes the kit', () => {
    const out = join(DIR, 'coupons');
    const doc = join(__dirname, '..', 'docs', 'physical-testing');
    rmSync(out, { recursive: true, force: true });
    for (const n of readdirSync(join(DIR, 'examples')).filter((x) => /^CASEVO_Example_/.test(x))) rmSync(join(DIR, 'examples', n)); // written again below
    rows.sort((a, b) => a.id.localeCompare(b.id));
    const csv = resultsCsv(rows), xlsx = resultsXlsx(rows);
    const zip: Record<string, Uint8Array> = { '00_START_HERE.pdf': new Uint8Array(readFileSync(join(doc, 'TESTING.pdf'))), '00_Test_results.xlsx': xlsx, '00_Test_results.csv': strToU8(csv) };
    for (const [k, v] of Object.entries(files)) { mkdirSync(join(out, k.split('/')[0]), { recursive: true }); writeFileSync(join(out, k), v); zip[k] = v; }
    // filament per sample, solid, so the cost of the kit is known
    const density = (k: string) => (/TPU/.test(k) ? 1.21 : /PETG/.test(k) ? 1.27 : 1.24);
    const grams = Object.entries(files).map(([k, v]) => [k, (validateBytes(v, 'stl') as Rep).objects[0].volume / 1000 * density(k)] as const);
    writeFileSync(join(doc, 'Filament.csv'), ['File,Filament solid (g)', ...grams.map(([k, g]) => `${k},${g.toFixed(1)}`), `Total,${grams.reduce((s, [, g]) => s + g, 0).toFixed(0)}`].join('\n') + '\n');
    writeFileSync(join(doc, 'Test_results.xlsx'), xlsx);
    writeFileSync(join(doc, 'Test_results.csv'), csv);
    writeFileSync(join(DIR, 'CASEVO_Physical_Test_Kit.zip'), zipSync(Object.fromEntries(Object.entries(zip).map(([k, v]) => [`CASEVO_Physical_Test_Kit/${k}`, v])), { level: 9, mtime: new Date(2026, 11, 14) }));
  });
});

const EXAMPLES = [
  { name: 'iPhone_17_Pro_Max_TPU-body_PLA-contour', design: multi('apple-iphone-17-pro-max', 'tpu-95a', { materialId: 'pla', color: '#ff7a1a' }) },
  { name: 'Galaxy_S26_Ultra_PLA', design: multi('samsung-galaxy-s26-ultra', 'pla', { color: '#3a6df0' }) },
  { name: 'Galaxy_S25_Ultra_PETG', design: multi('samsung-galaxy-s25-ultra', 'petg', { color: '#2fb36b' }) },
  { name: 'Galaxy_S25_PLA', design: multi('samsung-galaxy-s25', 'pla', { color: '#d4af37' }) },
  // camera close to the edge of the case: the ring stands on a shoulder and goes in from outside (tests/camera-contour.test.ts)
  { name: 'iPhone_15_PLA', design: multi('apple-iphone-15', 'pla', { color: '#ff7a1a' }) },
  { name: 'iPhone_16_Pro_TPU', design: multi('apple-iphone-16-pro', 'tpu-95a', { color: '#ff7a1a' }) },
  { name: 'iPhone_Air_PETG', design: multi('apple-iphone-air', 'petg', { color: '#ff7a1a' }) },
];
describe('example manufacturing ZIPs', () => {
  it.each(EXAMPLES.map((e) => [e.name, e] as const))('%s: every part once, guide and information included', async (_n, e) => {
    const wasm = await wasmP;
    const design = { ...e.design, name: 'Example' };
    const m = exportMeshes(wasm, input(design, 'final'));
    const pkg = packageFromMeshes(design, m);
    const zip = unzipSync(pkg.data);
    const names = Object.keys(zip);
    const stl = names.filter((n) => n.endsWith('.stl'));
    expect(stl).toHaveLength(m.assembly!.components.length); // each physical part has its own STL ...
    expect(new Set(stl.map((n) => createHash('sha1').update(zip[n]).digest('hex'))).size).toBe(stl.length); // ... and none twice
    let sum = 0;
    for (const n of stl) { const r = validateBytes(zip[n], 'stl') as Rep; expect(r.ok, n).toBe(true); expect(r.objects[0].components, n).toBe(1); sum += r.objects[0].volume; }
    const mf = names.filter((n) => n.endsWith('.3mf'));
    expect(mf.length).toBeGreaterThan(0);
    // the print plates (one or more per material) together, and the assembled reference, hold the same parts once each: same total volume as the STL files
    const volume = (n: string) => { const r = validateBytes(zip[n], '3mf') as Rep; expect(r.ok, n).toBe(true); return r.objects.reduce((s, o) => s + o.volume, 0); };
    const plates = mf.filter((n) => n.startsWith('Print_Plates/')), own = mf.filter((n) => n.startsWith('Printable_Parts_3MF/'));
    expect(own).toHaveLength(stl.length);
    expect(own.reduce((s, n) => s + volume(n), 0) / sum, 'single 3MF files').toBeCloseTo(1, 2);
    expect(plates.reduce((s, n) => s + volume(n), 0) / sum, 'all plates').toBeCloseTo(1, 2);
    expect(volume('Assembly_Reference/Assembled_Reference.3mf') / sum, 'assembled').toBeCloseTo(1, 2);
    expect(plates.length).toBeGreaterThanOrEqual(new Set(m.assembly!.components.map((c) => c.materialId)).size);
    expect(names.some((n) => /\.pdf$/i.test(n))).toBe(true);
    expect(names.some((n) => /information/i.test(n))).toBe(true);
    if (WRITE) { mkdirSync(join(DIR, 'examples'), { recursive: true }); writeFileSync(join(DIR, 'examples', `CASEVO_Example_${e.name}.zip`), pkg.data); writeFileSync(join(DIR, 'examples', `CASEVO_Example_${e.name}.contents.txt`), names.join('\n') + '\n'); }
  }, 120000);
});

/** six Samsungs and the iPhone 17 Pro Max in the three material pairs of the spec */
const PHONES = ['samsung-galaxy-s26-ultra', 'samsung-galaxy-s26-plus', 'samsung-galaxy-s26', 'samsung-galaxy-s25-ultra', 'samsung-galaxy-s25-plus', 'samsung-galaxy-s25', 'apple-iphone-17-pro-max'];
const PAIRS = [['pla', 'pla'], ['petg', 'petg'], ['tpu-95a', 'pla']] as const;
const review: Record<string, unknown>[] = [];
describe('attachment review', () => {
  for (const phoneId of PHONES) for (const [bodyMat, partMat] of PAIRS) it(`${phoneId} ${bodyMat} + ${partMat}`, async () => {
    const wasm = await wasmP;
    const d0 = multi(phoneId, bodyMat);
    const ids = generate(wasm, input(d0)).assembly!.components.slice(1).map((c) => c.id);
    const d = { ...d0, assembly: { enabled: true, components: Object.fromEntries(ids.map((id) => [id, { materialId: partMat }])) } } as Design;
    const i = input(d, 'final');
    const { dims, resolved } = resolveConstruction(d, i.phone, i.material);
    scoped(() => {
      const layout = resolveCameraLayout(d, i.phone, i.material, i.printer);
      const b = buildCase(wasm, QUALITY.final, d, i.phone, dims, resolved, i.fonts, 'final', layout, { material: i.material, printer: i.printer });
      const phone = b.parts.find((p) => p.role === 'phone')!.m;
      const flash = layout.openings.filter((o) => o.kind === 'flash');
      for (const c of b.assembly!.components) {
        const tag = `${phoneId} ${c.id}`;
        // gap between part and pocket, measured half way through the back plate on the finished solids
        const z = -dims.B + 0.3;
        const part = c.m.slice(z), body = b.combined.slice(z);
        const hits = (g: number) => part.offset(g, 'Round', 2, 96).intersect(body).area() > 1e-3;
        let gap = 0; while (gap < 0.6 && !hits(gap + 0.01)) gap += 0.01;
        expect(gap, `${tag} gap`).toBeGreaterThan(c.tolerance.radial - 0.03);
        expect(gap, `${tag} gap`).toBeLessThan(c.tolerance.radial + 0.06);
        // narrowest place of the part: opening it by half that width must not remove anything
        const lost = (w: number) => part.subtract(part.offset(-w / 2, 'Round', 2, 96).offset(w / 2 + 0.03, 'Round', 2, 96)).area();
        let width = 0.4; while (width < 3 && lost(width + 0.05) < 0.02) width += 0.05;
        expect(width, `${tag} narrowest wall`).toBeGreaterThanOrEqual(0.8);
        expect(c.attachment.ledge, `${tag} case material under the flange`).toBeGreaterThanOrEqual(0.6 - 1e-6);
        // the part goes in freely from 12 mm away, touches no phone hardware and no other part
        const dir = c.attachment.insertFrom === 'inside' ? 1 : -1;
        const path = Math.max(...[0.4, 1, 2, 4, 8, 12].map((s) => c.m.translate([0, 0, dir * s]).intersect(b.combined).volume()));
        // a snap bead passes the soft back with intended interference (its size is the bead's); everything else slides in freely
        if (c.attachment.method !== 'snap') expect(path, `${tag} insertion`).toBeLessThan(0.5);
        expect(c.m.intersect(phone).volume(), `${tag} phone`).toBeLessThan(0.05);
        for (const o of b.assembly!.components) if (o !== c) expect(c.m.intersect(o.m).volume(), `${tag} / ${o.id}`).toBeLessThan(0.01);
        // flash: the hole itself is free, and so is a 45° cone from its edge at the outer face of the back
        let cone = 0;
        for (const f of flash) {
          const hole = wasm.CrossSection.ofPolygons([f.outline.map(([u, v]) => [-u, v]).reverse()] as never, 'NonZero');
          expect(c.m.intersect(prism(hole, -40, 0)).volume(), `${tag} flash`).toBeLessThan(0.01);
          for (let h = 0.1; h < 6; h += 0.2) cone = Math.max(cone, c.m.slice(-dims.B - h).intersect(hole.offset(h, 'Round', 2, 96)).area());
        }
        expect(cone, `${tag} 45° flash cone`).toBeLessThan(0.05);
        review.push({ phone: i.phone.model, body: i.material.name, part: c.material.name, component: c.name, method: c.attachment.method, gap: +gap.toFixed(2), narrowest: +width.toFixed(2), under: +c.attachment.ledge.toFixed(2), flashCone: +cone.toFixed(2), size: (() => { const bb = c.m.boundingBox(); return [0, 1, 2].map((k) => (bb.max[k] - bb.min[k]).toFixed(1)).join(' x '); })() });
      }
      expect(b.assembly!.components.length, 'has separate parts').toBeGreaterThan(0);
    });
  }, 120000);
  it.runIf(WRITE)('writes the review', () => writeFileSync(join(DIR, 'attachment-review.json'), JSON.stringify(review, null, 1) + '\n'));
});
