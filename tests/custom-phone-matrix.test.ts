/**
 * Representative custom phones for the final check: no island, one, several, single lenses, turned and elliptical openings,
 * different corners, walls and material pairs, each in one piece and (where the phone allows it) as separate parts.
 * The files themselves are read back: closed meshes, right size, parts that do not touch.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { validatePhoneProfile } from '@/engine/validation/phoneProfile';
import { packageFromMeshes } from '@/services/multipartExport';
import { fitLensArea } from '@/engine/customPhone';
import { fileDefects } from '@/engine/geometry/mesh';
import { createDefaultDesign } from '@/data/defaults';
import { findMaterial } from '@/data/registry';
import type { Design, Shell } from '@/types/design';
import { phoneProfileSchema, type PhoneProfile } from '@/types/profiles';
import type { Wasm } from '@/engine/geometry/manifold';

const phone = (o: Record<string, unknown>, body: Record<string, number> = {}): PhoneProfile => phoneProfileSchema.parse({
  id: 'custom-matrix', brand: 'Custom', model: 'Matrix', year: 2026, verification: 'demonstration', custom: true, sourceNote: 'test',
  body: { width: 76, height: 160, thickness: 8.4, cornerRadius: 10, edgeRadius: 1.6, ...body },
  camera: { u: -19, v: 60, width: 24, height: 24, cornerRadius: 6, bump: 2.2, plateau: 1.4, lenses: [{ u: -19, v: 60, d: 14 }] },
  buttons: [{ id: 'pwr', kind: 'power', side: 'right', fromTop: 60, length: 12 }], bottom: [{ id: 'usb', kind: 'usb-c', x: 0, width: 9.2, height: 3.6 }], tolerance: 0.15, ...o,
});
const lensesOnly = (lenses: unknown[], o: Record<string, unknown> = {}) => ({ camera: { u: -19, v: 50, width: 16, height: 42, cornerRadius: 8, bump: 1.8, layout: 'rings', lenses }, ...o });
const second = { u: 17, v: 60, width: 22, height: 22, cornerRadius: 11, bump: 1.8, lenses: [{ u: 17, v: 60, d: 13 }] };
const turned = { u: 0, v: 22, width: 34, height: 14, cornerRadius: 7, rotation: 25, bump: 1.5, lenses: [{ u: 0, v: 22, d: 9 }] };
const oval = { u: 17, v: 54, width: 20, height: 32, cornerRadius: 1, shape: 'ellipse', bump: 2, lenses: [{ u: 17, v: 54, d: 11 }] };

const CASES: [string, PhoneProfile, string, string | undefined, Shell | undefined][] = [
  ['no island, one lens', phone(lensesOnly([{ u: -19, v: 60, d: 14 }])), 'petg', 'pla', undefined],
  ['no island, three round lenses', fitLensArea(phone(lensesOnly([{ u: -19, v: 65, d: 13 }, { u: -19, v: 48, d: 13 }, { u: -2, v: 57, d: 11 }]))), 'pla', 'petg', undefined],
  ['one island', phone({}), 'petg', 'petg', undefined],
  ['two islands, TPU body with hard frames', phone({ extraIslands: [second] }), 'tpu-95a', 'pla', undefined],
  ['three islands, one turned', phone({ extraIslands: [second, turned] }), 'pla', 'petg', undefined],
  ['elliptical second island', phone({ extraIslands: [oval] }), 'asa', 'abs', undefined],
  ['square corners (2 mm)', phone({ extraIslands: [second] }, { cornerRadius: 2, edgeRadius: 0.5 }), 'petg', 'pla', undefined],
  ['very round corners (18 mm)', phone({ camera: { u: -15, v: 56, width: 24, height: 24, cornerRadius: 12, bump: 2.2, plateau: 1.4, lenses: [{ u: -15, v: 56, d: 14 }] } }, { cornerRadius: 18 }), 'petg', 'pla', undefined],
  ['different wall on every side', phone({ extraIslands: [second] }), 'petg', 'pla', { walls: { left: 1.4, right: 2.2, top: 1.8, bottom: 2.6 } }],
  ['thick walls, own outer corner, nylon', phone({ extraIslands: [turned] }), 'pa', 'pla', { walls: { left: 3, right: 3, top: 3, bottom: 3 }, outerCorner: 8 }],
  ['small phone', phone({ camera: { u: -14, v: 44, width: 18, height: 18, cornerRadius: 9, bump: 1.5, lenses: [{ u: -14, v: 44, d: 11 }] } }, { width: 62, height: 124, thickness: 7.2 }), 'tpu-95a', undefined, undefined],
];
let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });

describe.each(CASES)('%s', (_n, p, body, part, shell) => {
  it.each([['one piece', false, 'single'], ['one piece', false, 'separate'], ['separate parts', true, 'single'], ['separate parts', true, 'separate']] as const)('%s (%s) with %s openings', (_l, parts, mode) => {
    expect(validatePhoneProfile(p).errors).toEqual([]);
    const base = createDefaultDesign({ phoneId: p.id, phone: p, materialId: body, ...(shell && { shell }), ...(parts && { assembly: { enabled: true, components: {} } }) });
    let d: Design = { ...base, params: { ...base.params, cameraOpening: mode } };
    const input = (quality: 'preview' | 'final') => ({ design: d, phone: p, material: findMaterial(body), printer: null, fonts: {}, quality });
    if (parts && part) { const ids = generate(wasm, input('preview')).assembly!.components.filter((c) => c.id !== 'body').map((c) => c.id); d = { ...d, assembly: { enabled: true, components: Object.fromEntries(ids.map((id) => [id, { materialId: part }])) } }; }
    const r = generate(wasm, input('preview'));
    expect(exportBlockers(r)).toEqual([]);
    expect(r.checks.find((c) => c.id === 'camera-contour')?.status ?? 'pass').toBe('pass');
    const x = exportMeshes(wasm, input('final'));
    expect(fileDefects(x.combined)).toMatchObject({ openEdges: 0, degenerate: 0 });
    if (!parts) return;
    expect(x.assembly!.components.length).toBeGreaterThan(0);
    const joints = (l: { id: string; attachment: { method: string } | null }[]) => l.map((c) => `${c.id}: ${c.attachment?.method}`);
    expect(joints(x.assembly!.components)).toEqual(joints(r.assembly!.components)); // the files hold what the preview showed
    for (const c of x.assembly!.components) expect(fileDefects(c.mesh), c.id).toMatchObject({ openEdges: 0, degenerate: 0 });
    const zip = unzipSync(packageFromMeshes(d, x).data), manifest = JSON.parse(strFromU8(zip['manifest.json']));
    const stl = Object.keys(zip).filter((n) => n.endsWith('.stl'));
    expect(stl.length).toBeGreaterThanOrEqual(x.assembly!.components.length);
    for (const n of stl) { const b = zip[n], v = new DataView(b.buffer, b.byteOffset, b.byteLength); expect(b.byteLength, n).toBe(84 + 50 * v.getUint32(80, true)); }
    const glued = x.assembly!.components.filter((c) => c.attachment?.needsAdhesive);
    expect(manifest.needsAdhesive).toBe(glued.length > 0);
    expect(strFromU8(zip['Component_Information.txt']).includes('You need glue for this case')).toBe(glued.length > 0);
  }, 180_000);
});
