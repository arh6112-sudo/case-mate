/**
 * INTERNAL calibration fixtures for multipart joints (not exposed in the product UI).
 *
 * A coupon is the piece of the real main body around one part's pocket, cut out with a margin, plus the part itself,
 * generated at several assembly clearances. Printing a set answers: does the part go in, does it stay in, does the
 * flange / bead / key engage, and which clearance fits this printer and material pair. The geometry is the production
 * geometry (same planAssembly / buildCase), only cropped.
 */
import type { Wasm } from '../geometry/manifold';
import { scoped } from '../geometry/manifold';
import { QUALITY } from '../geometry/shapes';
import { buildCase } from '../geometry/case';
import { resolveConstruction } from '../geometry/construction';
import { resolveCameraLayout } from '../camera/layout';
import { manufacturingMesh } from './assemble';
import type { EngineInput, MeshData } from '@/types/engine';
import { meshBounds, transformMesh } from '../export/multipart';

export interface FitCoupon {
  componentId: string;
  clearance: number;
  /** cropped body, print orientation (outer face down, as the whole body), on z = 0 */
  body: MeshData;
  /** the part in its own print orientation, on z = 0 */
  part: MeshData;
  method: string;
}

/** 0.5 mm deep dots on the outer face (n = variant number), so printed samples can be told apart; sits on z = -B. */
export const markDots = (wasm: Wasm, n: number, x: number, y: number, B: number) =>
  wasm.Manifold.union(Array.from({ length: n }, (_, i) => wasm.Manifold.cylinder(1.5, 0.65, 0.65, 16).translate([x + (i - (n - 1) / 2) * 2.2, y, -B - 1])));

/** Coupons for one part at the given assembly clearances (mm per side); sample n carries n dots. */
export function fitCoupons(wasm: Wasm, input: EngineInput, componentId: string, clearances: number[], margin = 4): FitCoupon[] {
  const out: FitCoupon[] = [];
  for (const [n, clearance] of clearances.entries()) {
    const design = { ...input.design, assembly: { enabled: true, components: { ...input.design.assembly?.components, [componentId]: { ...input.design.assembly?.components?.[componentId], clearance } } } };
    const { resolved, dims } = resolveConstruction(design, input.phone, input.material);
    const c = scoped(() => {
      const b = buildCase(wasm, QUALITY.final, design, input.phone, dims, resolved, input.fonts, 'final', resolveCameraLayout(design, input.phone, input.material, input.printer), { material: input.material, printer: input.printer });
      const part = b.assembly?.components.find((k) => k.id === componentId);
      if (!part) return null;
      const bb = part.m.boundingBox();
      const box = wasm.Manifold.cube([bb.max[0] - bb.min[0] + 2 * margin + 0.0137, bb.max[1] - bb.min[1] + 2 * margin + 0.0137, dims.B + 8.5], false)
        .translate([bb.min[0] - margin, bb.min[1] - margin, -dims.B - 8]);
      // only the back plate around the pocket (side walls cut off 0.5 mm above the phone's back); prints outer face down
      // like the whole body. Parts inserted from inside turn over (a rotation, never a mirror).
      const body = b.combined.intersect(box).subtract(markDots(wasm, n + 1, (bb.min[0] + bb.max[0]) / 2, bb.min[1] - margin + 1.5, dims.B));
      const bodyBox = body.boundingBox();
      const inside = part.attachment.insertFrom === 'inside';
      // meshed in the case frame first, then turned and moved exactly like the part STL files (engine/export/multipart)
      const pm = manufacturingMesh(part.m);
      const turned = inside ? transformMesh(pm, [1, 0, 0, 0, -1, 0, 0, 0, -1, 0, 0, 0]) : pm;
      const pb = meshBounds(turned);
      return {
        componentId, clearance, method: part.attachment.method,
        body: transformMesh(manufacturingMesh(body), [1, 0, 0, 0, 1, 0, 0, 0, 1, -(bodyBox.min[0] + bodyBox.max[0]) / 2, -(bodyBox.min[1] + bodyBox.max[1]) / 2, -bodyBox.min[2]]),
        part: transformMesh(turned, [1, 0, 0, 0, 1, 0, 0, 0, 1, -(pb.min[0] + pb.max[0]) / 2, -(pb.min[1] + pb.max[1]) / 2, -pb.min[2]]),
      };
    });
    if (c) out.push(c);
  }
  return out;
}
