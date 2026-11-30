import { describe, expect, it } from 'vitest';
import { scoped } from '@/engine/geometry/manifold';
import { wasmP } from './helpers';

type Handle = { isDeleted(): boolean };

/**
 * Regression: instance-method results (rotate, subtract, extrude, offset…) were never freed because
 * only the exported constructor's prototype was patched, which leaked ~7 MB of WASM heap per
 * generation and crashed the geometry worker after a few hundred edits.
 */
describe('WASM memory scoping', () => {
  it('frees objects returned by static AND instance methods when the scope ends', async () => {
    const wasm = await wasmP;
    const kept: Handle[] = [];
    scoped(() => {
      const s = wasm.Manifold.sphere(10, 16);
      const cs = wasm.CrossSection.circle(5, 16);
      kept.push(
        s as unknown as Handle,
        s.rotate([0, 90, 0]) as unknown as Handle,
        s.subtract(wasm.Manifold.cube([5, 5, 5])) as unknown as Handle,
        s.translate([1, 2, 3]) as unknown as Handle,
        cs as unknown as Handle,
        cs.offset(1, 'Round') as unknown as Handle,
        cs.extrude(2) as unknown as Handle,
        ...(s.decompose() as unknown as Handle[]),
      );
    });
    expect(kept.map((o) => o.isDeleted())).toEqual(kept.map(() => true));
  });
});
