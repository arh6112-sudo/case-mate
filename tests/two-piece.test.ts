/** Experimental two-piece hard case: the phone slides in and the cap slides on without bending a wall. Geometry only; nothing printed. */
import { describe, expect, it } from 'vitest';
import { scoped } from '@/engine/geometry/manifold';
import { buildTwoPiece, twoPieceMeshes } from '@/engine/assembly/twoPiece';
import { createDefaultDesign } from '@/data/defaults';
import { toBinarySTL } from '@/engine/export/stl';
// @ts-expect-error untyped ESM helper
import { validateBytes } from '../scripts/validate-mesh.mjs';
import { input, wasmP } from './helpers';

describe.each(['apple-iphone-air', 'samsung-galaxy-s25-edge'])('%s, PLA, two pieces', (phoneId) => {
  const inp = input(createDefaultDesign({ phoneId, materialId: 'pla' }), 'final');
  it('slides together without collision and holds the phone on every side', async () => {
    const wasm = await wasmP;
    scoped(() => {
      const { body, cap, phone, info } = buildTwoPiece(wasm, inp);
      const hit = (a: typeof body, b: typeof body) => a.intersect(b).volume();
      expect(body.decompose().length).toBe(1);
      expect(cap.decompose().length).toBe(1);
      // closed: nothing touches
      expect(hit(body, phone), 'phone in body').toBeLessThan(0.01);
      expect(hit(cap, phone), 'phone in cap').toBeLessThan(0.01);
      expect(hit(cap, body), 'cap on body').toBeLessThan(0.01);
      // the phone goes in from the top end, over its whole length
      const way = [0.5, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64, 80, 100, 120, 140, 160];
      expect(Math.max(...way.map((s) => hit(body, phone.translate([0, s, 0])))), 'sliding the phone in').toBeLessThan(0.01);
      // the cap goes over the phone; on the body only the two catches meet material, and the tongues bend for that
      expect(Math.max(...way.slice(0, 8).map((s) => hit(phone, cap.translate([0, s, 0])))), 'sliding the cap on').toBeLessThan(0.01);
      const catches = Math.max(...way.slice(0, 8).map((s) => hit(body, cap.translate([0, s, 0]))));
      console.log(phoneId, JSON.stringify(info), 'catch overlap', catches.toFixed(2));
      expect(catches).toBeGreaterThan(0.5); // the cap cannot come off by itself
      expect(catches).toBeLessThan(8);
      expect(info.strain).toBeLessThan(0.6 * inp.material.allowableStrain);
      // held: moved over by the whole fit gap and lifted, the phone still meets the lip on both long sides and both ends
      expect(info.hold).toBeGreaterThanOrEqual(0.35);
      const all = body.add(cap);
      for (const [dx, dy] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) expect(hit(all, phone.translate([dx, dy, 0.9])), `lifted at ${dx}/${dy}`).toBeGreaterThan(5);
    });
  }, 120000);
  it('both parts are clean files', async () => {
    const t = twoPieceMeshes(await wasmP, inp);
    for (const m of [t.body, t.cap]) { const r = validateBytes(new Uint8Array(toBinarySTL(m, 'x')), 'stl'); expect(r.objects[0].problems).toEqual([]); expect(r.objects[0].components).toBe(1); }
  }, 120000);
});
