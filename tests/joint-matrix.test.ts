/**
 * Compatibility matrix of separate camera rings: phone x case material x ring material, with the joint the app uses, whether it
 * needs glue, the result of the calculation, and the state of the physical test. JOINT_MATRIX=1 builds everything and writes
 * docs/compatibility/ring-joints[.n].csv (JOINT_SHARD=1/6 ...); without it two phones are checked.
 * "Physical validation" may only change together with a documented result in docs/physical-testing/ring-joints/Results.csv.
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generate } from '@/engine/pipeline';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { scoped } from '@/engine/geometry/manifold';
import { buildRingLock } from '@/engine/assembly/ringLock';
import { buildLensTwist } from '@/engine/assembly/lensTwist';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import type { Design } from '@/types/design';
import { input, wasmP } from './helpers';

const FULL = process.env.JOINT_MATRIX === '1';
const [shard, of] = (process.env.JOINT_SHARD ?? '1/1').split('/').map(Number);
const PHONES = FULL ? builtinPhones.filter((_, i) => i % of === shard - 1) : builtinPhones.filter((p) => ['apple-iphone-15', 'oneplus-12'].includes(p.id));
const MATS = FULL ? builtinMaterials : builtinMaterials.filter((m) => ['pla', 'tpu-95a'].includes(m.id));
const HEAD = 'phone,part,case_material,ring_material,supported_in_app,connection_in_app,adhesive_required,computational_validation,physical_validation,glue_free_prototype,prototype_computational_validation,reason';
const CONNECTION: Record<string, string> = { captured: 'pushed in from inside', snap: 'snaps in from outside', bonded: 'glued from outside' };
const file = join(__dirname, '..', 'docs', 'compatibility', `ring-joints${of > 1 ? `.${shard}` : ''}.csv`);
const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const soft = (id: string) => builtinMaterials.find((m) => m.id === id)!.flexibility === 'flexible';

async function rowsOf(phoneId: string): Promise<string[][]> {
  const wasm = await wasmP, rows: string[][] = [];
  for (const lenses of [false, true]) for (const body of MATS) for (const ring of MATS) {
    const d = createDefaultDesign({ phoneId, materialId: body.id, assembly: { enabled: true, components: { 'main-contour': { materialId: ring.id }, ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`ring-lens-${n}`, { materialId: ring.id }])) } } });
    const design: Design = lenses ? { ...d, params: { ...d.params, cameraOpening: 'separate' } } : d;
    const r = generate(wasm, input(design));
    const parts = r.assembly!.components.filter((c) => (lenses ? c.type === 'camera-ring' : c.id === 'main-contour'));
    if (!parts.length) {
      if (lenses) return rows; // this phone has no single lens rings in any material
      rows.push([phoneId, 'camera ring', body.id, ring.id, 'no separate ring', 'none, stays part of the case', 'no', 'not applicable', 'Not tested', 'none', '', r.assembly!.unavailable.find((u) => u.id === 'main-contour')?.reason ?? '']);
      continue;
    }
    const method = parts[0].attachment!.method;
    const failed = r.checks.filter((c) => c.status === 'fail');
    let proto = 'not needed', state = '', reason = '';
    if (method === 'bonded') {
      proto = 'none';
      if (soft(body.id)) reason = 'Soft plate: no prototype for this pair.';
      else if (lenses && soft(ring.id)) reason = 'A soft lens ring cannot be locked by turning.';
      else try {
        scoped(() => {
          if (lenses) {
            const k = buildLensTwist(wasm, input(design, 'final'));
            if (!k.rings.length) { reason = k.refused[0]?.reason ?? ''; return; }
            proto = 'turn to lock' + (k.refused.length ? ` (${k.rings.length} of ${k.rings.length + k.refused.length} lenses)` : '');
            state = k.rings.every((x) => x.ring.intersect(k.host).volume() < 0.02 && x.ring.decompose().length === 1) && k.host.decompose().length === 1 ? 'passed' : 'failed';
          } else {
            const k = buildRingLock(wasm, input(design, 'final')), p = wasm.Manifold.union(k.plates);
            proto = k.info.kind === 'two plates' ? 'two locking plates' : 'hook and locking plate';
            const apart = k.ring.intersect(k.body).volume() + k.ring.intersect(p).volume() + p.intersect(k.body).volume() < 0.3;
            const whole = [k.body, k.ring, ...k.plates].every((x) => x.decompose().length === 1);
            const held = k.ring.translate([0, 0, -0.3]).intersect(p).volume() > 1 && (!k.info.tilt || k.ring.translate([0, 0, -0.45]).intersect(k.body).volume() > 0.3);
            state = apart && whole && held && p.boundingBox().max[2] <= -0.39 ? 'passed' : 'failed';
          }
        });
      } catch (e) { proto = 'none'; reason = (e as Error).message.replace(/^Ring lock: |^Lens rings: /, ''); }
    }
    // blocked in the app: say why, in the words of the check
    if (failed.some((c) => c.id === 'mech-hold')) reason = 'The phone is too thin for a hard case in this material: the lip cannot hold it.';
    else if (failed.length) reason = r.assembly!.components.flatMap((c) => c.checks.filter((k) => k.status === 'fail').map((k) => k.detail))[0] ?? failed[0].detail;
    if (failed.length) expect(exportBlockers(r).length, 'an unsupported case cannot be exported').toBeGreaterThan(0);
    if (state === 'failed') reason ||= 'The gap for this material pair leaves too little overlap at the hook.';
    rows.push([phoneId, lenses ? 'single lens rings' : 'camera ring', body.id, ring.id, failed.length ? 'no, export blocked' : 'yes', CONNECTION[method], method === 'bonded' ? 'yes' : 'no',
      failed.length ? `failed: ${failed.map((c) => c.label).join('; ')}` : 'passed', 'Not tested', proto, state, reason]);
  }
  return rows;
}

describe('ring joint matrix', () => {
  if (FULL) { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, HEAD + '\n'); }
  it.each(PHONES.map((p) => p.id))('%s', async (id) => {
    const rows = await rowsOf(id);
    if (FULL) appendFileSync(file, rows.map((r) => r.map(cell).join(',')).join('\n') + '\n');
    else if (process.env.LOCK_LOG) console.log(rows.map((r) => r.join(' | ')).join('\n'));
    expect(rows.length).toBeGreaterThanOrEqual(MATS.length ** 2);
    for (const r of rows) {
      expect(r[6] === 'yes', r.join()).toBe(r[5] === CONNECTION.bonded); // glue is stated exactly where the joint is glued
      expect(r[8], 'nothing has been printed').toBe('Not tested');
      expect(r[4] === 'yes', r.join()).toBe(r[7] === 'passed');
      if (r[4] !== 'yes' || r[10] === 'failed') expect(r[11], `${r.join()}: reason`).not.toBe('');
    }
  }, 1800000);
});
