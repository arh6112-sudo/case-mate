/**
 * Multipart construction: mechanical checks on the solids buildCase produces (not on descriptions of them).
 *  - every part is one closed solid and shares no volume with the body, another part or the phone
 *  - every part can be inserted along its insertion direction without passing through the body
 *  - once in place it cannot fall out (captured / snap) and cannot slide sideways
 *  - no part enters a camera, flash or sensor opening
 *  - changing one part leaves the others alone; the body pocket follows its part
 *  - invalid edits are rejected; switched off = the unchanged one-piece case
 */
import { describe, expect, it } from 'vitest';
import { builtinPhones } from '@/data/phones';
import { createDefaultDesign } from '@/data/defaults';
import { generate } from '@/engine/pipeline';
import { buildCase, type CaseBuild } from '@/engine/geometry/case';
import { resolveConstruction } from '@/engine/geometry/construction';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { QUALITY } from '@/engine/geometry/shapes';
import { scoped } from '@/engine/geometry/manifold';
import { overlapVolume, CONTACT_TOLERANCE } from '@/engine/assembly/assemble';
import { rejectEdit } from '@/store/assembly';
import { generateDimensions } from '@/engine/drawing/dimensions';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

const design = (d: Partial<Design> & { separate?: boolean }) => {
  const { separate, ...rest } = d;
  const out = createDefaultDesign({ ...rest, assembly: rest.assembly ?? { enabled: true, components: {} } });
  if (separate) out.params = { ...out.params, cameraOpening: 'separate' };
  return out;
};

async function withBuild<T>(d: Design, fn: (b: CaseBuild) => T): Promise<T> {
  const wasm = await wasmP;
  const i = input(d);
  const { resolved, dims } = resolveConstruction(d, i.phone, i.material);
  return scoped(() => fn(buildCase(wasm, QUALITY.preview, d, i.phone, dims, resolved, i.fonts, 'preview', resolveCameraLayout(d, i.phone, i.material, i.printer), { material: i.material, printer: i.printer })));
}

interface Mech { id: string; method: string; path: number; out: number; side: number[]; phone: number; others: number }

/** Interference of each part along its insertion path, against pull-out and against sideways movement. */
function mechanics(b: CaseBuild): Mech[] {
  const plan = b.assembly!;
  const phone = b.parts.find((p) => p.role === 'phone')!.m;
  return plan.components.map((c) => {
    const att = c.attachment;
    const dir = att.insertFrom === 'inside' ? 1 : -1; // +z: from the phone side
    // what holds it: the body and the other parts (a lens ring sits in the camera plate)
    const host = plan.components.filter((k) => k !== c).reduce((s, k) => s.add(k.m), b.combined);
    // the part travels from 12 mm away to its seat
    const path = Math.max(...[0.4, 1, 2, 4, 8, 12].map((d) => overlapVolume(c.m.translate([0, 0, dir * d]), host)));
    const out = overlapVolume(c.m.translate([0, 0, -dir * 0.35]), host);
    const side = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].map(([x, y]) => overlapVolume(c.m.translate([x, y, 0]), host));
    const others = Math.max(0, ...plan.components.filter((k) => k !== c).map((k) => overlapVolume(c.m, k.m)));
    return { id: c.id, method: att.method, path, out, side, phone: overlapVolume(c.m, phone), others };
  });
}

function expectMechanics(m: Mech[], tag: string) {
  for (const k of m) {
    const t = `${tag} ${k.id} (${k.method})`;
    expect(k.phone, `${t} vs phone`).toBeLessThanOrEqual(CONTACT_TOLERANCE);
    expect(k.others, `${t} vs other parts`).toBeLessThanOrEqual(CONTACT_TOLERANCE);
    // snap beads pass the flexible back with intended interference; everything else slides in freely
    if (k.method !== 'snap') expect(k.path, `${t} insertion path`).toBeLessThanOrEqual(CONTACT_TOLERANCE);
    // seated: it cannot be pushed on through the case (inner flange stops it going out the back; an outer lip stops it
    // going in). A part inserted from inside is then held by the phone, one from outside by its bead or adhesive.
    expect(k.out, `${t} retention`).toBeGreaterThan(1);
    // located sideways: moving 0.5 mm in any direction runs into the case
    for (const s of k.side) expect(s, `${t} sideways`).toBeGreaterThan(0.05);
  }
}

describe('multipart construction, every phone (TPU body, one camera opening)', () => {
  for (const p of builtinPhones) {
    it(p.id, async () => {
      const wasm = await wasmP;
      const d = design({ phoneId: p.id });
      const r = generate(wasm, input(d));
      const a = r.assembly!;
      expect(a.valid, a.components.flatMap((c) => c.checks.filter((k) => k.status === 'fail').map((k) => `${c.id}: ${k.detail}`)).join(' ')).toBe(true);
      expect(a.components[0].id).toBe('main-body');
      expect(new Set(a.components.map((c) => c.id)).size).toBe(a.components.length);
      const layout = r.camera!;
      const known = new Set(layout.openings.map((o) => o.id));
      for (const c of a.components.slice(1)) {
        expect(c.openingIds.length, c.id).toBeGreaterThan(0);
        for (const o of c.openingIds) expect(known.has(o), `${c.id} → ${o}`).toBe(true);
        expect(c.checks.find((k) => k.id === 'optical')?.status, c.id).toBe('pass');
        expect(c.checks.find((k) => k.id === 'ledge')?.status, c.id).toBe('pass');
        // a flash contour never carries a lens; a lens never ends up in a sensor contour
        const kinds = c.openingIds.map((o) => layout.openings.find((k) => k.id === o)!.kind);
        if (c.type === 'flash-contour') expect(kinds.some((k) => k === 'lens' || k === 'combined')).toBe(false);
        if (c.type === 'sensor-contour') expect(kinds.some((k) => k === 'lens' || k === 'combined')).toBe(false);
      }
      // sensor contours are optional and off by default
      expect(a.components.some((c) => c.type === 'sensor-contour')).toBe(false);
      // every flash is either framed by a part (unobstructed, see 'optical') or stays in the body with a reason
      for (const f of layout.openings.filter((o) => o.kind === 'flash')) {
        const inPart = a.components.some((c) => c.openingIds.includes(f.id));
        expect(inPart || a.unavailable.length > 0 || r.checks.find((k) => k.id === 'assembly')?.status === 'pass', f.id).toBe(true);
      }
      expectMechanics(await withBuild(d, mechanics), p.id);
    }, 60000);
  }
});

describe('multipart construction, rigid bodies and separate lenses', () => {
  const CASES = [
    { phoneId: 'samsung-galaxy-s26-ultra', materialId: 'pla' },
    { phoneId: 'samsung-galaxy-s26-ultra', materialId: 'pla', separate: true },
    { phoneId: 'apple-iphone-16', materialId: 'pla', separate: true },
    { phoneId: 'apple-iphone-11-pro', materialId: 'petg', separate: true },
    { phoneId: 'google-pixel-8', materialId: 'petg' },
    { phoneId: 'samsung-galaxy-s23-ultra', materialId: 'pla', separate: true },
  ];
  for (const c of CASES) {
    it(`${c.phoneId} ${c.materialId}${c.separate ? ' separate lenses' : ''}`, async () => {
      const wasm = await wasmP;
      const d = design(c);
      const r = generate(wasm, input(d));
      expect(r.assembly!.valid).toBe(true);
      expectMechanics(await withBuild(d, mechanics), c.phoneId);
    }, 60000);
  }

  it('Galaxy S25 Ultra: main contour plus one secondary contour for the right column (sensor ring, flash, lens 4)', async () => {
    const wasm = await wasmP;
    const a = generate(wasm, input(design({ phoneId: 'samsung-galaxy-s25-ultra', materialId: 'pla' }))).assembly!;
    const ids = a.components.map((c) => c.id);
    expect(ids).toContain('main-contour');
    const sec = a.components.find((c) => c.type === 'secondary-contour')!;
    expect(sec).toBeDefined();
    expect(sec.openingIds.length).toBeGreaterThanOrEqual(2);
    expect(a.notes.join(' ')).toMatch(/share one contour/);
  });

  it('individual lens rings exist only where the lenses are far enough apart', async () => {
    const wasm = await wasmP;
    const a = generate(wasm, input(design({ phoneId: 'apple-iphone-11-pro', materialId: 'petg', separate: true }))).assembly!;
    const rings = a.components.filter((c) => c.type === 'camera-ring');
    for (const r of rings) expect(r.openingIds).toHaveLength(1);
    const b = generate(wasm, input(design({ phoneId: 'apple-iphone-16', materialId: 'pla', separate: true }))).assembly!;
    expect(b.components.some((c) => c.type === 'camera-ring')).toBe(false);
    expect(b.unavailable.filter((u) => u.id.startsWith('ring-')).every((u) => /apart|need/.test(u.reason))).toBe(true);
  });
});

describe('multipart edits', () => {
  const base = { phoneId: 'samsung-galaxy-s25-ultra', materialId: 'pla' };
  const run = async (components: NonNullable<Design['assembly']>['components']) => {
    const wasm = await wasmP;
    return generate(wasm, input(design({ ...base, assembly: { enabled: true, components } })));
  };
  const vol = (r: Awaited<ReturnType<typeof run>>, id: string) => r.assembly!.components.find((c) => c.id === id)?.volume ?? NaN;

  it('ids are stable between generations', async () => {
    const [a, b] = [await run({}), await run({})];
    expect(a.assembly!.components.map((c) => c.id)).toEqual(b.assembly!.components.map((c) => c.id));
  });

  it('colour and material of one part change nothing else', async () => {
    const r0 = await run({});
    const sec = r0.assembly!.components.find((c) => c.type === 'secondary-contour')!.id;
    const r1 = await run({ 'main-contour': { color: '#3a6df0' } });
    expect(r1.assembly!.components.find((c) => c.id === 'main-contour')!.color).toBe('#3a6df0');
    for (const c of r0.assembly!.components) {
      if (c.id !== 'main-contour') expect(r1.assembly!.components.find((k) => k.id === c.id)!.color).toBe(c.color);
      expect(vol(r1, c.id)).toBeCloseTo(c.volume, 6);
    }
    const r2 = await run({ [sec]: { materialId: 'tpu-95a' } });
    expect(r2.assembly!.components.find((c) => c.id === sec)!.materialId).toBe('tpu-95a');
    expect(vol(r2, 'main-contour')).toBeCloseTo(vol(r0, 'main-contour'), 6);
    expect(r2.assembly!.components.find((c) => c.id === 'main-contour')!.materialId).toBe('pla');
  });

  it('height of one part changes only that part; width regenerates its pocket in the body', async () => {
    const r0 = await run({});
    const h = r0.assembly!.components.find((c) => c.id === 'main-contour')!.height ?? 0;
    const r1 = await run({ 'main-contour': { height: h + 0.6 } });
    expect(vol(r1, 'main-contour')).toBeGreaterThan(vol(r0, 'main-contour'));
    for (const c of r0.assembly!.components) if (c.id !== 'main-contour') expect(vol(r1, c.id), c.id).toBeCloseTo(c.volume, 3);
    const w = r0.assembly!.components.find((c) => c.id === 'main-contour')!.width ?? 1.6;
    const r2 = await run({ 'main-contour': { width: w + 0.4 } });
    expect(r2.assembly!.valid).toBe(true);
    expect(vol(r2, 'main-contour')).toBeGreaterThan(vol(r0, 'main-contour'));
    expect(vol(r2, 'main-body')).toBeLessThan(vol(r0, 'main-body')); // the pocket grew with it
  });

  it('a larger assembly clearance widens the pocket, not the part', async () => {
    const r0 = await run({});
    const r1 = await run({ 'main-contour': { clearance: 0.35 } });
    const t = r1.assembly!.components.find((c) => c.id === 'main-contour')!.tolerance!;
    expect(t.assembly).toBeCloseTo(0.35, 6);
    expect(vol(r1, 'main-contour')).toBeCloseTo(vol(r0, 'main-contour'), 3);
    expect(vol(r1, 'main-body')).toBeLessThan(vol(r0, 'main-body'));
  });

  it('an impossible attachment is refused with a reason and the edit is rejected', async () => {
    const r0 = await run({});
    const r1 = await run({ 'main-contour': { method: 'snap' } }); // a snap bead needs a flexible body
    expect(r1.assembly!.components.some((c) => c.id === 'main-contour')).toBe(false);
    expect(r1.assembly!.unavailable.find((u) => u.id === 'main-contour')!.reason).toMatch(/flexible/);
    expect(rejectEdit(r0.assembly, r1.assembly, 'main-contour')).toMatch(/flexible/);
    // switching a part off on purpose is accepted
    const r2 = await run({ 'main-contour': { enabled: false } });
    expect(rejectEdit(r0.assembly, r2.assembly, 'main-contour')).toBeNull();
    expect(rejectEdit(r0.assembly, r0.assembly, 'main-contour')).toBeNull();
  });

  it('a back too thin for a flange falls back to a glued joint', async () => {
    const wasm = await wasmP;
    const d = design({ phoneId: 'apple-iphone-16-pro', materialId: 'pla' });
    d.params = { ...d.params, back: 1.0 };
    const a = generate(wasm, input(d)).assembly!;
    const main = a.components.find((c) => c.id === 'main-contour');
    if (main) expect(main.attachment!.method).toBe('bonded');
    else expect(a.unavailable.find((u) => u.id === 'main-contour')!.reason).toMatch(/thin|room|narrow/);
  });

  it('the 2D drawing dimensions each part, its pocket and its joint from the same result', async () => {
    const r = await run({});
    const i = input(design(base));
    const dims = generateDimensions({ design: i.design, phone: i.phone, material: i.material, printer: i.printer, result: r });
    for (const c of r.assembly!.components.slice(1)) {
      const w = dims.find((d) => d.id === `part:${c.id}:width`)!;
      const pw = dims.find((d) => d.id === `part:${c.id}:pocket-width`)!;
      expect(w.value).toBeCloseTo(c.size[0], 2);
      expect(pw.value).toBeCloseTo(c.size[0] + 2 * c.tolerance!.radial, 2);
      expect(dims.find((d) => d.id === `part:${c.id}:ledge`)!.value).toBeGreaterThanOrEqual(0.6 - 1e-6);
      const own = dims.filter((d) => d.featureId === `part:${c.id}`);
      expect(own.every((d) => d.category === 'parts')).toBe(true);
      // the clearance and the pocket drive the part's own clearance override; nothing else of the design
      for (const id of ['clearance', 'pocket-width', 'pocket-length']) expect(own.find((d) => d.id === `part:${c.id}:${id}`)!.binding!.path).toBe(`assembly.components.${c.id}.clearance`);
      for (const d of own.filter((k) => k.role === 'driving')) expect(d.binding!.path.startsWith(`assembly.components.${c.id}.`)).toBe(true);
    }
  });

  it('switched off, the case is the unchanged one-piece case', async () => {
    const wasm = await wasmP;
    const plain = generate(wasm, input(createDefaultDesign({ phoneId: 'apple-iphone-16-pro' })));
    const off = generate(wasm, input(design({ phoneId: 'apple-iphone-16-pro', assembly: { enabled: false, components: { 'main-contour': { color: '#ff0000' } } } })));
    expect(off.assembly).toBeUndefined();
    expect(off.stats.volume).toBeCloseTo(plain.stats.volume, 6);
    expect(off.stats.triangles).toBe(plain.stats.triangles);
    expect(off.parts.some((p) => p.componentId)).toBe(false);
  });
});
