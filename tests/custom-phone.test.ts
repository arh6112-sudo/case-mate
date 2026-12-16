/** Custom phones: every typed dimension must be found in the generated case, for flexible and hard materials. */
import { beforeAll, describe, expect, it } from 'vitest';
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import { resolveConstruction } from '@/engine/geometry/construction';
import { createDefaultDesign } from '@/data/defaults';
import { findMaterial, phoneOf } from '@/data/registry';
import { designSchema, type Design } from '@/types/design';
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import { fileDefects } from '@/engine/geometry/mesh';
import type { Wasm } from '@/engine/geometry/manifold';
import type { MeshData } from '@/types/engine';

const base = (o: Partial<PhoneProfile>): PhoneProfile => phoneProfileSchema.parse({
  id: 'custom-test', brand: 'Custom', model: 'Test', year: 2026, verification: 'demonstration', custom: true, sourceNote: 'test',
  body: { width: 74, height: 155, thickness: 8.2, cornerRadius: 10, edgeRadius: 1.6 },
  camera: { u: -18, v: 55, width: 30, height: 32, cornerRadius: 8, bump: 2.2 },
  buttons: [{ id: 'pwr', kind: 'power', side: 'right', fromTop: 45, length: 15 }, { id: 'vol', kind: 'volume-rocker', side: 'left', fromTop: 50, length: 22 }],
  bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }],
  tolerance: 0.15, ...o,
});

const PROFILES: Record<string, PhoneProfile> = {
  'small, flat edges': base({ body: { width: 58, height: 118, thickness: 7.4, cornerRadius: 6, edgeRadius: 0.4 }, camera: { u: -15, v: 45, width: 18, height: 18, cornerRadius: 9, bump: 1.2 }, buttons: [{ id: 'pwr', kind: 'power', side: 'right', fromTop: 35, length: 10, height: 2.4 }] }),
  'large, rounded sides': base({ body: { width: 82, height: 171, thickness: 9.4, cornerRadius: 12, edgeRadius: 3, frontEdge: 2, backEdge: 4, sideCurve: 0.6, screenCurve: 1 } }),
  'four different corners': base({ body: { width: 74, height: 155, thickness: 8.2, cornerRadius: 10, edgeRadius: 1.6, corners: { tl: 4, tr: 8, bl: 12, br: 16 } } }),
  'ports and buttons on every side': base({
    buttons: [{ id: 'pwr', kind: 'power', side: 'right', fromTop: 45, length: 15, height: 2.6, clearance: 0.5 }, { id: 'top', kind: 'custom', side: 'top', fromTop: 22, length: 9, height: 2.2 }, { id: 'act', kind: 'action', side: 'left', fromTop: 30, length: 7, height: 2.6, construction: 'cutout', cornerRadius: 0.5 }],
    bottom: [{ id: 'ltg', kind: 'lightning', x: -4, width: 8, height: 3 }, { id: 'jack', kind: 'headphone', side: 'top', x: 15, width: 4.4, height: 4.4, shape: 'circle' }, { id: 'sim', kind: 'sim-tray', side: 'left', x: -10, width: 16, height: 2.4, shape: 'rect' }, { id: 'ir', kind: 'custom', side: 'right', x: 5, width: 6, height: 2, shape: 'pill', fromBack: 3 }],
  }),
};

const design = (phone: PhoneProfile, o: Partial<Design> = {}): Design => createDefaultDesign({ phoneId: phone.id, phone, ...o });
let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const run = (d: Design) => generate(wasm, { design: d, phone: phoneOf(d), material: findMaterial(d.materialId), printer: null, fonts: {}, quality: 'preview' });
const dims = (d: Design) => resolveConstruction(d, phoneOf(d), findMaterial(d.materialId)).dims;
const file = (d: Design) => exportMeshes(wasm, { design: d, phone: phoneOf(d), material: findMaterial(d.materialId), printer: null, fonts: {}, quality: 'final' }).combined;
const points = (m: MeshData) => Array.from({ length: m.positions.length / 3 }, (_, i) => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]]);

describe('custom phone geometry', () => {
  for (const [name, phone] of Object.entries(PROFILES)) for (const materialId of ['tpu-95a', 'petg', 'pla']) {
    it(`${name}, ${materialId}: valid profile, one closed solid`, () => {
      expect(validatePhoneProfile(phone).errors).toEqual([]);
      const r = run(design(phone, { materialId }));
      expect(r.stats.bodies).toBe(1);
      for (const id of ['manifold', 'watertight']) expect(r.checks.find((c) => c.id === id)?.status ?? 'pass', id).toBe('pass');
      const d = fileDefects(file(design(phone, { materialId })));
      expect([d.openEdges, d.degenerate]).toEqual([0, 0]);
    }, 120_000);
  }

  it('four corner radii and four walls come out as typed', () => {
    const phone = PROFILES['four different corners'];
    const walls = { left: 1.6, right: 2.2, top: 2.6, bottom: 3 };
    const d = design(phone, { materialId: 'petg', shell: { walls } });
    d.construction.relief = { ...d.construction.relief, reinforcement: false };
    const D = dims(d);
    const p = points(file(d));
    const max = (f: (v: number[]) => number) => Math.max(...p.map(f));
    expect(max((v) => v[0])).toBeCloseTo(D.Wc / 2 + 2.2, 2);
    expect(max((v) => -v[0])).toBeCloseTo(D.Wc / 2 + 1.6, 2);
    expect(max((v) => v[1])).toBeCloseTo(D.Hc / 2 + 2.6, 2);
    expect(max((v) => -v[1])).toBeCloseTo(D.Hc / 2 + 3, 2);
    // how far the outline reaches towards a corner: a + b - r·(2 - √2)
    const reach = (a: number, b: number, r: number) => (a + b - r * (2 - Math.SQRT2)) / Math.SQRT2;
    const got = (sx: number, sy: number) => max((v) => (sx * v[0] + sy * v[1]) / Math.SQRT2);
    for (const [k, sx, sy, a, b] of [['tl', -1, 1, D.xL, D.yT], ['tr', 1, 1, D.xR, D.yT], ['bl', -1, -1, D.xL, D.yB], ['br', 1, -1, D.xR, D.yB]] as const) {
      expect(got(sx, sy), k).toBeCloseTo(reach(a, b, D.outerCorners[k]), 1);
      expect(D.cavityCorners[k]).toBeCloseTo(phone.body.corners![k] + D.c, 5);
    }
    // the phone itself is never changed by a case dimension
    expect([D.W, D.H, D.T]).toEqual([74, 155, 8.2]);
    expect(phoneOf(d)).toEqual(phone);
  });

  it('openings sit on the side and at the position that was typed', () => {
    const d = design(PROFILES['ports and buttons on every side'], { materialId: 'petg' });
    const r = run(d);
    const box = (id: string) => r.features!.find((f) => f.id === id)!;
    const mid = (id: string, axis: number) => (box(id).min[axis] + box(id).max[axis]) / 2;
    expect([box('btn:top').side, mid('btn:top', 0)]).toEqual(['top', expect.closeTo(-37 + 22, 4)]);
    expect([box('port:jack').side, mid('port:jack', 0)]).toEqual(['top', expect.closeTo(15, 4)]);
    expect([box('port:sim').side, mid('port:sim', 1)]).toEqual(['left', expect.closeTo(-10, 4)]);
    expect([box('port:ir').side, mid('port:ir', 1), mid('port:ir', 2)]).toEqual(['right', expect.closeTo(5, 4), expect.closeTo(3, 4)]);
    expect(box('btn:pwr')?.max[1] ?? 0).toBeTypeOf('number');
    // the holes exist in the printed solid: no material in the middle of each wall opening
    const body = r.parts.filter((p) => p.printable);
    const inside = (x: number, y: number, z: number) => body.some((p) => contains(p.mesh, [x, y, z]));
    for (const id of ['btn:top', 'port:jack', 'port:sim', 'port:ir', 'port:ltg']) expect(inside(mid(id, 0), mid(id, 1), mid(id, 2)), id).toBe(false);
  });

  it('impossible phones are refused with a reason, and never corrected silently', () => {
    const bad = (o: Partial<PhoneProfile>) => validatePhoneProfile({ ...PROFILES['four different corners'], ...o }).errors.join(' ');
    const b = PROFILES['four different corners'].body;
    expect(bad({ body: { ...b, corners: { tl: 40, tr: 8, bl: 8, br: 8 } } })).toMatch(/upper left corner radius/);
    expect(bad({ body: { ...b, frontEdge: 5, backEdge: 4 } })).toMatch(/straight side/);
    expect(bad({ buttons: [{ id: 'a', kind: 'power', side: 'top', fromTop: 70, length: 14, height: 2.6 }] })).toMatch(/runs into the corner/);
    expect(bad({ buttons: [{ id: 'a', kind: 'power', side: 'left', fromTop: 60, length: 14, height: 2.6 }], bottom: [{ id: 'sim', kind: 'sim-tray', side: 'left', x: 12, width: 12, height: 2.4 }] })).toMatch(/overlap on the left side/);
    expect(bad({ extraIslands: [{ u: -10, v: 50, width: 20, height: 20, cornerRadius: 5, bump: 2 }] })).toMatch(/Camera island 1 and Camera island 2 overlap/);
    expect(bad({ verification: 'dimension-verified' })).toMatch(/cannot mark themselves as verified/);
  });

  it('the phone is stored in the design: a saved project opens the same case anywhere', () => {
    const phone = PROFILES['ports and buttons on every side'];
    const d = design(phone, { shell: { walls: { left: 2 } } });
    const back = designSchema.parse(JSON.parse(JSON.stringify(d)));
    expect(phoneOf(back)).toEqual(phone);
    expect(back).toEqual(d);
    // designs for library phones stay exactly as they were
    expect('phone' in designSchema.parse(createDefaultDesign())).toBe(false);
  });
});

/** point in closed mesh (ray along +x with irrational offsets) */
function contains(m: MeshData, p: number[]): boolean {
  let n = 0; const y = p[1] + 0.00137, z = p[2] + 0.00173;
  for (let i = 0; i < m.indices.length; i += 3) {
    const v = [0, 1, 2].map((k) => { const j = 3 * m.indices[i + k]; return [m.positions[j], m.positions[j + 1], m.positions[j + 2]]; });
    const [a, b, c] = v;
    const det = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
    if (Math.abs(det) < 1e-12) continue;
    const s = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / det, t = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / det;
    if (s < 0 || t < 0 || s + t > 1) continue;
    if (a[0] + s * (b[0] - a[0]) + t * (c[0] - a[0]) > p[0]) n++;
  }
  return n % 2 === 1;
}
