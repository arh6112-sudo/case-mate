/**
 * EXPERIMENTAL, internal (not in the product): a separate camera ring in a hard material that holds without glue.
 *
 * On a phone whose camera sits next to the edge of the case the ring can only go in from outside, and a hard back cannot bend
 * over a snap bead. Here nothing has to bend:
 *   1. the ring is tilted, its hook slides under the case at the outer corner (or the outer side), and it is laid down;
 *   2. a thin locking plate is put into a recess on the inside of the back and slid towards the ring, so that its tongue goes
 *      into a groove in the ring's collar. A low ridge behind the plate keeps it there;
 *   3. the phone covers the plate, so it cannot come out while the phone is in the case.
 * Strength estimates and the alternatives that were rejected: docs/RING-JOINTS.md. Nothing of this has been printed.
 */
import type { CS, M, Wasm } from '../geometry/manifold';
import { scoped } from '../geometry/manifold';
import { QUALITY, box, mapCorners, prism, rrectCorners, type Vec2 } from '../geometry/shapes';
import { buildCase } from '../geometry/case';
import { resolveConstruction } from '../geometry/construction';
import { resolveCameraLayout } from '../camera/layout';
import { manufacturingMesh } from './assemble';
import { resolveTolerance } from './tolerance';
import type { EngineInput, MeshData } from '@/types/engine';

/** Radii are distances from the edge of the camera opening, heights are measured from the phone's back (all mm). */
export const RING_LOCK = {
  ledge: 0.5, tongue: 0.4, gap: 0.1, // case under the plate, tongue of the plate, play above and below it
  // ring: bottom of the groove, outside of the collar. The collar overhangs the groove by less than one printed line (0.45), so it
  // prints without support; with 0.6 PrusaSlicer reported loose lines
  neck: 0.8, collar: 1.2, play: 0.08,
  plateWidth: 4.2, slide: 0.6, ridge: 0.2, ridgeWidth: 0.6,
  hookNeck: 0.45, hook: 1.05, hookHeight: 0.5, skin: 0.8, // hook at the outer corner, wall left around its groove
} as const;

export interface RingLock { body: M; ring: M; plate: M; phone: M; info: { slide: Vec2; tilt: Vec2; engagement: number; hookOverlap: number; growth: number; corner: boolean } }

const lockDesign = (i: EngineInput): EngineInput => ({ ...i, design: { ...i.design, assembly: { enabled: true, components: { ...(i.design.assembly?.components ?? {}), 'main-contour': { ...(i.design.assembly?.components?.['main-contour'] ?? {}), method: 'bonded' } } } } });

/** Must run inside `scoped`. Needs one camera opening with room for the plate on one side, or on two neighbouring sides. */
export function buildRingLock(wasm: Wasm, given: EngineInput): RingLock {
  const R = RING_LOCK, q = QUALITY.final, input = lockDesign(given);
  const { design, phone, material, printer } = input;
  const { resolved, dims: d } = resolveConstruction(design, phone, material);
  const layout = resolveCameraLayout(design, phone, material, printer);
  const b = buildCase(wasm, q, design, phone, d, resolved, input.fonts, 'final', layout, { material, printer });
  const o = layout.openings.find((x) => x.kind === 'module');
  const main = b.assembly?.components.find((c) => c.id === 'main-contour');
  if (!o || !main) throw new Error('Ring lock: needs one opening around the whole camera and a separate contour.');
  const B = d.B;
  if (B < 1.4 - 1e-6) throw new Error('Ring lock: the back must be at least 1.4 mm thick.');
  const rc = resolveTolerance(design, material, main.material, Math.max(o.width, o.height), 'bonded').radial;
  const H = wasm.CrossSection.ofPolygons([o.outline.map(([u, v]) => [-u, v] as Vec2).reverse()]);
  const grow = (v: number) => H.offset(v, 'Round', 2, q.circle);
  const bb = H.bounds(), cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2, hx = (bb.max[0] - bb.min[0]) / 2, hy = (bb.max[1] - bb.min[1]) / 2;

  // sides with room for the plate on the flat floor
  const need = R.neck + R.plateWidth + R.slide + R.ridgeWidth + 0.6, fil = d.eBack + 0.2;
  const room = { l: cx - hx + d.Wc / 2 - fil > need, r: d.Wc / 2 - fil - cx - hx > need, b: cy - hy + d.Hc / 2 - fil > need, t: d.Hc / 2 - fil - cy - hy > need };
  const sx = room.l === room.r ? 0 : room.l ? -1 : 1, sy = room.b === room.t ? 0 : room.b ? -1 : 1;
  if (!sx && !sy) throw new Error('Ring lock: the ring has room on all sides, or on none; use the joint with the inner flange.');
  // the plate grips the straight parts of these sides and the corner between them
  const r = Math.min(o.cornerRadius, hx, hy), far = 60;
  const span = (a: number, c: number): [number, number] => [Math.min(a, c), Math.max(a, c)];
  const rect = (x: [number, number], y: [number, number]) => wasm.CrossSection.square([x[1] - x[0], y[1] - y[0]], false).translate([x[0], y[0]]);
  const grip = (cut: number): CS => {
    const l: CS[] = [];
    if (sx) l.push(rect(span(cx, cx + sx * far), sy ? span(cy - sy * (hy - r - cut), cy + sy * far) : [cy - hy + r + cut, cy + hy - r - cut]));
    if (sy) l.push(rect(sx ? span(cx - sx * (hx - r - cut), cx + sx * far) : [cx - hx + r + cut, cx + hx - r - cut], span(cy, cy + sy * far)));
    return l.length > 1 ? wasm.CrossSection.union(l) : l[0];
  };
  const away: Vec2 = [sx * R.slide, sy * R.slide]; // from its final place back to where the plate is put in
  const zLedge = -B + R.ledge, zTongue = zLedge + R.tongue;

  // ------------------------------------------------ hook opposite the plate
  const pts = H.toPolygons()[0] as unknown as Vec2[];
  const reach = (p: Vec2) => -(p[0] - cx) * sx - (p[1] - cy) * sy;
  const top = Math.max(...pts.map(reach)), tips = pts.filter((p) => reach(p) > top - 0.05);
  const tip: Vec2 = [tips.reduce((s, p) => s + p[0], 0) / tips.length, tips.reduce((s, p) => s + p[1], 0) / tips.length];
  const corner = !!sx && !!sy;
  const half = corner ? 4.5 : 10;
  const window = (g: number): CS => corner ? wasm.CrossSection.circle(half + g, 64).translate(tip) : rect(sx ? [tip[0] - 4, tip[0] + 4] : [tip[0] - half - g, tip[0] + half + g], sx ? [tip[1] - half - g, tip[1] + half + g] : [tip[1] - 4, tip[1] + 4]);
  const hookOut = R.hook + 0.12, zHook = -0.1 - R.hookHeight;
  /** the hook widens in 0.1 mm steps at 45 degrees, so that only its last 0.3 mm hangs over */
  const steps45: [number, number][] = [1, 2, 3].map((k) => [R.hookNeck + 0.1 * k, zHook - 0.1 * (4 - k)]);

  // ------------------------------------------------ case
  // material for the groove of the hook: the shoulder under the ring is widened there only
  const outline = (g: number) => rrectCorners(wasm, -d.xL - g, d.xR + g, -d.yB - g, d.yT + g, mapCorners(d.outerCorners, (x) => Math.max(0.05, x + g)), q);
  const wide = grow(hookOut + R.skin).intersect(window(2.5));
  const shoulder = wasm.Manifold.hull([prism(wide, -B + 0.0137, -0.1), prism(wide.intersect(outline(-0.0137)), 0.9, 0.95)]);
  const phoneM = b.parts.find((x) => x.role === 'phone')!.m;
  const cavity = rrectCorners(wasm, -d.Wc / 2, d.Wc / 2, -d.Hc / 2, d.Hc / 2, d.cavityCorners, q);
  let body = b.combined.add(shoulder.subtract(prism(cavity, 0, 5)));
  body = body.subtract(prism(H.offset(0.0173, 'Round', 2, q.circle), -B - 20, 0.5));
  body = body.subtract(wasm.Manifold.union([
    prism(grow(R.hookNeck + rc).intersect(window(0.4)), -B - 20, 0.31),
    prism(grow(hookOut).intersect(window(0.4)), zHook - 0.12, 0.3),
    ...steps45.map(([r, z]) => prism(grow(r + rc).intersect(window(0.4)), z - 0.12, 0.3)),
    prism(grow(R.collar + rc).intersect(grip(-0.4)), -B - 20, 0.5),
  ]));
  const plate2 = grow(R.neck + R.plateWidth).subtract(grow(R.neck + R.play)).intersect(grip(0.6));
  const steps = 8;
  const swept = wasm.CrossSection.union(Array.from({ length: steps + 1 }, (_, i) => plate2.offset(0.15, 'Round', 2, q.circle).translate([(away[0] * i) / steps, (away[1] * i) / steps])));
  const ridge = swept.subtract(plate2.offset(0.17, 'Round', 2, q.circle)).intersect(grow(R.neck + R.plateWidth + 5).subtract(grow(R.neck + R.plateWidth + 0.16)));
  body = body.subtract(prism(swept, zLedge, 0.5).subtract(prism(ridge, zLedge - 0.1, zLedge + R.ridge)));

  // ------------------------------------------------ ring and plate
  const zTop = -0.1;
  const add = [
    prism(grow(R.collar).subtract(H).intersect(grip(0)), -B - 0.4, zTop),
    prism(grow(R.hookNeck).subtract(H).intersect(window(0)), -B - 0.4, zTop),
    prism(grow(R.hook).subtract(H).intersect(window(0)), zHook, zTop),
    ...steps45.map(([r, z]) => prism(grow(r).subtract(H).intersect(window(0)), z, zTop)),
  ];
  const groove = prism(grow(R.collar + 1).subtract(grow(R.neck)).intersect(grip(-1)), zLedge - R.gap / 2, zTongue + R.gap);
  // the plain collar of the glued ring goes: the new one replaces it
  const lip = main.m.subtract(box(wasm, [-200, -200, -B], [200, 200, 20]));
  const ring = wasm.Manifold.union([lip, ...add]).subtract(groove).subtract(prism(b.assembly!.holes, -60, 20));
  const plate = prism(plate2, zLedge, zTongue).add(prism(plate2.subtract(grow(R.collar + rc + 0.15)), zLedge, zTop));
  const largest = (m: M) => m.decompose().sort((x, y) => y.volume() - x.volume())[0];
  let growth = 0; for (let g = 0; g < 2 && wide.subtract(outline(g)).area() > 0.01; g += 0.05) growth = g + 0.05;
  return { body: largest(body), ring: largest(ring), plate: largest(plate), phone: phoneM,
    info: { slide: away, tilt: tip, engagement: R.collar - R.neck - R.play, hookOverlap: R.hook - R.hookNeck - rc, growth, corner } };
}

/**
 * Press fit for comparison: a full collar with vertical ribs that are crushed when the ring is pushed in. `crush` is how far
 * they reach past the pocket wall. Holds by friction only, which plastics lose with time.
 */
export function buildPressRing(wasm: Wasm, given: EngineInput, crush: number): { body: M; ring: M } {
  const q = QUALITY.final, input = lockDesign(given);
  const { design, phone, material, printer } = input;
  const { resolved, dims: d } = resolveConstruction(design, phone, material);
  const layout = resolveCameraLayout(design, phone, material, printer);
  const b = buildCase(wasm, q, design, phone, d, resolved, input.fonts, 'final', layout, { material, printer });
  const o = layout.openings.find((x) => x.kind === 'module')!, main = b.assembly!.components.find((c) => c.id === 'main-contour')!;
  const H = wasm.CrossSection.ofPolygons([o.outline.map(([u, v]) => [-u, v] as Vec2).reverse()]);
  const grow = (v: number) => H.offset(v, 'Round', 2, q.circle);
  const gap = 0.1, collar = 0.95, pocket = collar + gap;
  const outline = (g: number) => rrectCorners(wasm, -d.xL - g, d.xR + g, -d.yB - g, d.yT + g, mapCorners(d.outerCorners, (x) => Math.max(0.05, x + g)), q);
  const wide = grow(pocket + 0.9);
  const cavity = rrectCorners(wasm, -d.Wc / 2, d.Wc / 2, -d.Hc / 2, d.Hc / 2, d.cavityCorners, q);
  const shoulder = wasm.Manifold.hull([prism(wide, -d.B + 0.0137, -0.1), prism(wide.intersect(outline(-0.0137)), 0.9, 0.95)]).subtract(prism(cavity, 0, 5));
  const body = b.combined.add(shoulder).subtract(prism(grow(pocket), -d.B - 20, 0.5));
  const edge = grow(collar).toPolygons()[0] as unknown as Vec2[];
  const ribs: CS[] = []; let walked = 0, next = 3;
  edge.forEach((p, i) => {
    const n = edge[(i + 1) % edge.length], L = Math.hypot(n[0] - p[0], n[1] - p[1]); if (L < 1e-6) return;
    const t: Vec2 = [(n[0] - p[0]) / L, (n[1] - p[1]) / L];
    for (; next < walked + L; next += 7) { const s = next - walked, at: Vec2 = [p[0] + t[0] * s, p[1] + t[1] * s], w = 0.35, h = gap + crush;
      const pt = (u: number, v: number): Vec2 => [at[0] + t[0] * u + t[1] * v, at[1] + t[1] * u - t[0] * v];
      ribs.push(wasm.CrossSection.ofPolygons([[pt(-w, -0.3), pt(w, -0.3), pt(w * 0.5, h), pt(-w * 0.5, h)]], 'NonZero')); }
    walked += L;
  });
  const lip = main.m.subtract(box(wasm, [-200, -200, -d.B], [200, 200, 20]));
  const collarCS = grow(collar).subtract(H);
  // ribs end 0.3 mm below the top of the collar, so the ring centres itself before they touch
  const ring = wasm.Manifold.union([lip, prism(collarCS, -d.B - 0.4, -0.1), prism(wasm.CrossSection.union(ribs).subtract(H), -d.B - 0.2, -0.4)]).subtract(prism(b.assembly!.holes, -60, 20));
  const largest = (m: M) => m.decompose().sort((x, y) => y.volume() - x.volume())[0];
  return { body: largest(body), ring: largest(ring) };
}

/** Test piece of the case: the back around the camera and `height` mm of the side walls next to it. */
export function cropAround(wasm: Wasm, body: M, ring: M, margin = 7, height = 1.2): M {
  const r = ring.boundingBox();
  return body.intersect(box(wasm, [r.min[0] - margin, r.min[1] - margin, -40], [r.max[0] + margin, r.max[1] + margin, height])).decompose().sort((x, y) => y.volume() - x.volume())[0];
}

export const ringLockMeshes = (wasm: Wasm, input: EngineInput, crop = true): { body: MeshData; ring: MeshData; plate: MeshData; info: RingLock['info'] } => scoped(() => {
  const k = buildRingLock(wasm, input);
  return { body: manufacturingMesh(crop ? cropAround(wasm, k.body, k.ring) : k.body), ring: manufacturingMesh(k.ring), plate: manufacturingMesh(k.plate), info: k.info };
});
/** `marks` small notches in the outer side of the ring tell otherwise equal rings apart */
export const pressRingMeshes = (wasm: Wasm, input: EngineInput, crush: number, marks: number): { body: MeshData; ring: MeshData } => scoped(() => {
  const k = buildPressRing(wasm, input, crush), bb = k.ring.boundingBox();
  const cy = (bb.min[1] + bb.max[1]) / 2, x = bb.min[0];
  const notches = wasm.Manifold.union(Array.from({ length: marks }, (_, i) => box(wasm, [x - 1, cy - 0.5 + (i - (marks - 1) / 2) * 2.4, -60], [x + 0.4, cy + 0.5 + (i - (marks - 1) / 2) * 2.4, -input.design.params.back - 0.6])));
  return { body: manufacturingMesh(cropAround(wasm, k.body, k.ring)), ring: manufacturingMesh(k.ring.subtract(notches)) };
});
