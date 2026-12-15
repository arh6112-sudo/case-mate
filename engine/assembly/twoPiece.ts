/**
 * EXPERIMENTAL, internal (not in the product UI): hard case in two parts for phones that are too thin for a one-piece hard case.
 *
 * A one-piece hard case must bend its wall so that the phone can pass the lip. On a thin phone the wall is low and may hardly
 * bend, so the lip has to be shorter than the fit gap. Here nothing bends: the phone SLIDES lengthwise into the body under
 * two full-length lips, and a cap slides over the top end. Both can therefore have a lip of 0.70 mm. The parting line runs
 * across the widest part of the camera opening, so the raised camera never has to pass a wall.
 *
 * The cap is kept on by one tongue per side wall: outer half of the wall, rooted in the cap, with a catch near its free end.
 * To open, lift the free ends with a fingernail and pull the cap off.
 */
import type { M, Wasm } from '../geometry/manifold';
import { scoped } from '../geometry/manifold';
import { QUALITY, box } from '../geometry/shapes';
import { buildCase } from '../geometry/case';
import { resolveConstruction } from '../geometry/construction';
import { resolveCameraLayout } from '../camera/layout';
import { manufacturingMesh } from './assemble';
import type { Design } from '@/types/design';
import type { EngineInput, MeshData } from '@/types/engine';

export const TWO_PIECE = { wall: 2.4, lip: 0.7, tongue: 1, gap: 0.15, catch: 0.4, catchRoom: 0.15, keyRoom: 0.2, joint: 0.1 } as const;

export interface TwoPieceInfo {
  /** parting line and free end of the tongues, y in the front frame (mm) */
  split: number; tongueEnd: number;
  /** lip left over the phone after it has moved over by the fit gap (mm) */
  hold: number;
  /** bending strain of the tongue while the catch passes, and sideways force per tongue (N) */
  strain: number; force: number;
  volumes: { body: number; cap: number };
}

export const twoPieceDesign = (d: Design): Design => ({
  ...d,
  params: { ...d.params, wall: TWO_PIECE.wall, lipOverhang: TWO_PIECE.lip },
  construction: { ...d.construction, mode: 'rigid', lip: 'continuous', buttons: 'cutouts', relief: { ...d.construction.relief, position: 'none', notch: false } },
});

/** Must run inside `scoped`. `split` is chosen inside the straight part of the camera opening. */
export function buildTwoPiece(wasm: Wasm, input: EngineInput): { body: M; cap: M; phone: M; info: TwoPieceInfo } {
  const T = TWO_PIECE;
  const design = twoPieceDesign(input.design);
  const { phone, material, printer } = input;
  const { resolved, dims: d } = resolveConstruction(design, phone, material);
  const layout = resolveCameraLayout(design, phone, material, printer);
  const b = buildCase(wasm, QUALITY.final, design, phone, d, resolved, input.fonts, 'final', layout, { material, printer });
  const cam = layout.openings.find((o) => o.kind === 'module');
  if (!cam) throw new Error('Two-piece case: needs one opening around the whole camera.');

  // the highest line that is still in the straight part of the opening and of the side walls
  const split = Math.min(cam.center[1] + Math.max(0, cam.height / 2 - cam.cornerRadius) - 0.2, d.Ho / 2 - d.Ro - 1);
  const keyTop = (side: 'left' | 'right') => Math.max(-Infinity, ...phone.buttons.filter((k) => k.side === side).map((k) => d.H / 2 - k.fromTop + k.length / 2));
  const tongueEnd = Math.max(split - 14, keyTop('left') + 2.5, keyTop('right') + 2.5);
  const L = split - tongueEnd - 1.5; // root to catch
  if (L < 7) throw new Error('Two-piece case: no room for the tongues above the keys.');

  const xo = d.Wo / 2, xt = xo - T.tongue, z0 = -d.B - 30, z1 = d.zTop + 1;
  const sides = [-1, 1];
  const slab = (s: number, xa: number, xb: number, ya: number, yb: number, za = z0, zb = z1) => box(wasm, [s < 0 ? -xb : xa, ya, za], [s < 0 ? -xa : xb, yb, zb]);
  const above = box(wasm, [-200, split, -60], [200, 300, 60]);
  let cap = b.combined.intersect(above);
  let body = b.combined.subtract(box(wasm, [-200, split - T.joint, -60], [200, 300, 60]));
  const yc = tongueEnd + 1.5, zm = [0.8, d.zTop - 0.8];
  for (const s of sides) {
    // tongue: outer part of the wall; its root overlaps the cap, which keeps the full wall
    cap = cap.add(b.combined.intersect(slab(s, xt, xo + 1, tongueEnd, split + 0.01)));
    body = body.subtract(slab(s, xt - T.gap, xo + 1, tongueEnd - T.gap, split + 1));
    // catch: ramp towards the free end (it goes on first), steep on the side that holds
    const tri = (grow: number) => {
      const h = T.gap + T.catch + grow;
      const pts: [number, number][] = [[xt + 0.2, yc - 1.3 - grow], [xt, yc - 1.3 - grow], [xt - h, yc - grow], [xt - h, yc + 0.4 + grow], [xt, yc + 0.6 + grow], [xt + 0.2, yc + 0.6 + grow]];
      const p = pts.map(([x, y]) => [s * x, y] as [number, number]);
      return wasm.CrossSection.ofPolygons([p], 'EvenOdd' as never).extrude(zm[1] - zm[0] + 2 * grow).translate([0, 0, zm[0] - grow]);
    };
    cap = cap.add(tri(0));
    body = body.subtract(tri(T.catchRoom));
    // nail recess under the free end
    body = body.subtract(slab(s, xt - 0.35, xo + 1, tongueEnd - 2.2, tongueEnd, d.zTop * 0.3, d.zTop * 0.8));
  }
  // channels in the inner face: the phone's keys stand proud of its side and have to pass
  const ph = b.parts.find((x) => x.role === 'phone')!.m;
  for (const k of phone.buttons.filter((x) => x.side !== 'top' as never)) {
    const s = k.side === 'left' ? -1 : 1, bb = ph.boundingBox();
    const proud = (s < 0 ? -bb.min[0] : bb.max[0]) - d.W / 2;
    if (proud <= d.cx - 0.1) continue;
    const zk = d.T / 2, y = d.H / 2 - k.fromTop;
    body = body.subtract(slab(s, d.Wc / 2 - 0.5, d.W / 2 + proud + T.keyRoom, y, split + 1, zk - k.height / 2 - 0.4, zk + k.height / 2 + 0.6));
  }
  const largest = (m: M) => m.decompose().sort((p, q) => q.volume() - p.volume())[0];
  cap = largest(cap); body = largest(body);
  const E = material.flexModulus, w = zm[1] - zm[0], I = (w * T.tongue ** 3) / 12;
  return { body, cap, phone: ph, info: {
    split, tongueEnd, hold: d.lipOverhang - Math.max(d.cx, d.cy),
    strain: (1.5 * T.tongue * T.catch) / (L * L), force: (3 * E * I * T.catch) / L ** 3,
    volumes: { body: body.volume(), cap: cap.volume() },
  } };
}

export const twoPieceMeshes = (wasm: Wasm, input: EngineInput): { body: MeshData; cap: MeshData; info: TwoPieceInfo } => scoped(() => {
  const t = buildTwoPiece(wasm, input);
  return { body: manufacturingMesh(t.body), cap: manufacturingMesh(t.cap), info: t.info };
});

/** Test sample: the cap and the top `length` mm of the body, cut level with the back so that both print flat without support. */
export const twoPieceSample = (wasm: Wasm, input: EngineInput, length = 45): { body: MeshData; cap: MeshData } => scoped(() => {
  const t = buildTwoPiece(wasm, input);
  const B = twoPieceDesign(input.design).params.back;
  const largest = (m: M) => m.decompose().sort((p, q) => q.volume() - p.volume())[0];
  return {
    cap: manufacturingMesh(largest(t.cap.intersect(box(wasm, [-200, -300, -B], [200, 300, 60])))),
    body: manufacturingMesh(largest(t.body.intersect(box(wasm, [-200, t.info.split - length, -B], [200, 300, 60])))),
  };
});
