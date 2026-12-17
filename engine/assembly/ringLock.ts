/**
 * EXPERIMENTAL, internal (not in the product): a separate camera ring that holds in a hard case without glue.
 *
 * On a phone whose camera sits next to the edge of the case the ring can only go in from outside, and a hard back cannot bend
 * over a snap bead. Here nothing has to bend much:
 *   1. the ring is tilted, its hook slides under the case at the outer corner (or outer side), and it is laid down;
 *   2. a narrow locking plate is put into a recess on the inside of the back, its ear under a small roof, and slid towards the
 *      ring, so that its tongue goes into a groove in the ring's collar;
 *   3. the plate drops in front of two stops. To get back it would have to rise 0.6 mm, and with the phone in the case there are
 *      only 0.4 mm. The plate stays 0.4 mm below the inside face, so that it cannot reach the phone even when every printed height
 *      is off by a layer of 0.1 mm (heightStack).
 * The ring pulls at the inner edge of the plate and the case supports it a little further out, so the plate wants to tip up; the
 * ear under the roof takes that, not the phone. An angled plate also has tabs at its ends, which slide under a roof when it locks:
 * held at the bend only, its arms would twist. Camera bars with room above and below get two plates and no hook. A soft ring gets
 * a hook along the whole outer edge, because it would peel off between single hooks.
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
import type { MaterialProfile } from '@/types/profiles';
import type { EngineInput, MeshData } from '@/types/engine';

/** Radii are distances from the edge of the camera opening, heights are measured from the phone's back (all mm). */
export const RING_LOCK = {
  ledge: 0.5, tongue: 0.4, gap: 0.1, // case under the plate, tongue of the plate, play above and below it
  // ring: bottom of the groove, outside of the collar. The collar overhangs the groove by less than one printed line (0.45), so it
  // prints without support; with 0.6 PrusaSlicer reported loose lines
  neck: 0.8, collar: 1.2, play: 0.08,
  plateOuter: 2.7, plateTop: 0.4, slide: 0.6, side: 0.15, // narrow: the thin ledge under it stays short. Never above the inside face
  stop: 0.6, stopLength: 4, // step in front of the plate; 0.2 mm more than the plate can rise under a phone
  tab: 0.7, // reach of the tabs at the ends of an angled plate
  ear: 5, earReach: 0.45, roof: 0.4, // ear under a roof that prints as a short bridge
  hookNeck: 0.6, hook: 1.1, hookHeight: 0.5, hookHalf: 7, skin: 0.8, // hook at the outer corner, wall left around its groove
} as const;

/**
 * Highest point of the plate below (-) or above (+) the inside face when every printed height is off by `tolerance` the wrong way:
 * lying on its ledge, and pressed up against the roof. Must not be above 0, where the phone's back begins.
 */
export function heightStack(back: number, tolerance: number) {
  const R = RING_LOCK, zLedge = -back + R.ledge, earTop = zLedge + R.tongue;
  return { lying: -R.plateTop + 2 * tolerance, pressedUp: -R.roof + (-R.plateTop - earTop) + 2 * tolerance };
}

export interface RingLockInfo {
  /** way the plate(s) go back to come out, the point the ring is tilted about (absent with two plates) */
  slides: Vec2[]; tilt: Vec2 | null; kind: 'corner' | 'side' | 'two plates';
  engagement: number; hookOverlap: number; growth: number; softRing: boolean;
  /** estimated pull on the ring at which the first part fails (N), by part. Calculated, upper bound for a good print */
  hold: { part: string; newton: number }[];
}
/** `stops`: the steps in front of the plate ends, part of the body; the plate ends bend over them on the way in */
export interface RingLock { body: M; ring: M; plates: M[]; stops: M; phone: M; info: RingLockInfo }

const lockDesign = (i: EngineInput): EngineInput => ({ ...i, design: { ...i.design, assembly: { enabled: true, components: { ...(i.design.assembly?.components ?? {}), 'main-contour': { ...(i.design.assembly?.components?.['main-contour'] ?? {}), method: 'bonded' } } } } });

/** Yield strength along the printed lines and across the layers (MPa), cautious data sheet values. */
const STRENGTH: Record<string, [number, number]> = { PLA: [50, 20], PETG: [45, 20], ABS: [38, 14], ASA: [40, 15], PA: [45, 22], TPU: [12, 8] };
const strengthOf = (m: MaterialProfile) => STRENGTH[m.family] ?? [30, 10];

interface Side { n: Vec2 }

/** Must run inside `scoped`. Needs one camera opening with room for a plate on one side, two neighbouring or two opposite sides. */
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
  if (material.flexibility === 'flexible') throw new Error('Ring lock: a soft case does not need it, the ring snaps in.');
  const soft = main.material.flexibility === 'flexible';
  const rc = resolveTolerance(design, material, main.material, Math.max(o.width, o.height), 'bonded').radial;
  const none = (() => { const x = wasm.CrossSection.square(1); return x.subtract(x); })();
  const union = (l: CS[]) => (l.length ? (l.length > 1 ? wasm.CrossSection.union(l) : l[0]) : none);
  const round = (cs: CS, v: number) => cs.offset(v, 'Round', 2, q.circle);
  const H = wasm.CrossSection.ofPolygons([o.outline.map(([u, v]) => [-u, v] as Vec2).reverse()]);
  const grow = (v: number) => round(H, v);
  const bb = H.bounds(), cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2, hx = (bb.max[0] - bb.min[0]) / 2, hy = (bb.max[1] - bb.min[1]) / 2;

  // ------------------------------------------------ which sides have room for a plate on the flat floor
  // at the bend of an angled plate the recess is wider: the plate slides diagonally there
  const wall = R.plateOuter + R.slide + R.side, reachOf = (angled: boolean) => R.plateOuter + R.side + R.slide * (angled ? Math.SQRT2 : 1) + R.earReach, pocketOut = reachOf(true) + R.slide * Math.SQRT2 + R.side;
  const need = pocketOut + 0.6, fil = d.eBack + 0.2;
  const room = { l: cx - hx + d.Wc / 2 - fil > need, r: d.Wc / 2 - fil - cx - hx > need, b: cy - hy + d.Hc / 2 - fil > need, t: d.Hc / 2 - fil - cy - hy > need };
  const sx = room.l === room.r ? 0 : room.l ? -1 : 1, sy = room.b === room.t ? 0 : room.b ? -1 : 1;
  const pair = !sx && !sy ? (room.b && room.t && !room.l ? 'y' : room.l && room.r && !room.b ? 'x' : null) : null;
  if (!sx && !sy && !pair) throw new Error('Ring lock: the ring has room on all sides, or on none; use the joint with the inner flange.');
  /** one entry per plate: the sides it grips */
  const plateSides: Side[][] = pair === 'y' ? [[{ n: [0, 1] }], [{ n: [0, -1] }]] : pair === 'x' ? [[{ n: [1, 0] }], [{ n: [-1, 0] }]]
    : [[...(sx ? [{ n: [sx, 0] as Vec2 }] : []), ...(sy ? [{ n: [0, sy] as Vec2 }] : [])]];

  const r = Math.min(o.cornerRadius, hx, hy), far = 60;
  const span = (a: number, c: number): [number, number] => [Math.min(a, c), Math.max(a, c)];
  const rect = (x: [number, number], y: [number, number]) => wasm.CrossSection.square([x[1] - x[0], y[1] - y[0]], false).translate([x[0], y[0]]);
  const zLedge = -B + R.ledge, zTongue = zLedge + R.tongue, zPlate = -R.plateTop, zTop = -0.1;

  const bodyCuts: M[] = [], plates: M[] = [], ringAdds: M[] = [], ringCuts: M[] = [], slides: Vec2[] = [], stops: M[] = [];
  let gripped: CS = none, length = 0;
  for (const sides of plateSides) {
    const nx = sides.find((k) => k.n[0])?.n[0] ?? 0, ny = sides.find((k) => k.n[1])?.n[1] ?? 0;
    // the plate grips the straight parts of these sides and the corner between them
    const grip = (cut: number): CS => union([
      ...(nx ? [rect(span(cx, cx + nx * far), ny ? span(cy - ny * (hy - r - cut), cy + ny * far) : [cy - hy + r + cut, cy + hy - r - cut])] : []),
      ...(ny ? [rect(nx ? span(cx - nx * (hx - r - cut), cx + nx * far) : [cx - hx + r + cut, cx + hx - r - cut], span(cy, cy + ny * far))] : []),
    ]);
    length += (nx ? 2 * (hy - r) : 0) + (ny ? 2 * (hx - r) : 0) + (nx && ny ? (Math.PI / 2) * (r + 1) : 0);
    const away: Vec2 = [nx * R.slide, ny * R.slide];
    slides.push(away);
    const sweep = (cs: CS, n = 8) => wasm.CrossSection.union(Array.from({ length: n + 1 }, (_, i) => cs.translate([(away[0] * i) / n, (away[1] * i) / n])));
    // ears: one at the bend of an angled plate (so it can be tilted in), three along a straight one
    const strips: CS[] = [];
    if (nx && ny) {
      const c: Vec2 = [cx + nx * (hx - r), cy + ny * (hy - r)];
      strips.push(wasm.CrossSection.square([far, R.ear], true).translate([far / 2, 0]).rotate((Math.atan2(ny, nx) * 180) / Math.PI).translate(c));
    } else {
      const L = 2 * (nx ? hy - r : hx - r);
      for (const k of L > 24 ? [-0.3, 0, 0.3] : [0]) strips.push(nx ? rect(span(cx, cx + nx * far), [cy + k * L - R.ear / 2, cy + k * L + R.ear / 2]) : rect([cx + k * L - R.ear / 2, cx + k * L + R.ear / 2], span(cy, cy + ny * far)));
    }
    const earZone = union(strips), earOut = reachOf(!!nx && !!ny);
    const tongue2 = grow(R.plateOuter).subtract(grow(R.neck + R.play)).intersect(grip(0.6));
    const angled = !!(nx && ny);
    const tab2 = angled ? grow(R.plateOuter - 0.2).subtract(grow(R.neck + R.play + 0.25)).intersect(grip(0.6 - R.tab)).subtract(grip(0.7)) : none;
    const rail2 = tongue2.subtract(grow(R.collar + rc + 0.15));
    const ear2 = grow(earOut).subtract(grow(R.plateOuter - 0.5)).intersect(earZone);
    // rounded towards the thin ledge: the lower outer edge of the plate and the corner of the recess are both bevelled
    const bevel = [0.3, 0.2, 0.1];
    // the stops stand at the ends of a straight plate and near the middle of the arms of an angled one, whose ends are held down.
    // There the plate keeps a square edge: it has to catch
    const from = angled ? Math.max(1, Math.min(hx - r, hy - r) - R.stopLength - 0.8) : 0;
    const ends = grip(0.6 + from).subtract(grip(0.6 + from + R.stopLength));
    const low = (k: number) => round(grow(R.plateOuter), -bevel[k]).intersect(tongue2).add(tongue2.intersect(earZone)).add(tongue2.intersect(ends));
    const pl = wasm.Manifold.union([
      ...bevel.map((_, k) => prism(low(k), zLedge + 0.1 * k, zTongue)),
      prism(tongue2, zLedge + 0.3, zTongue), prism(rail2, zLedge + 0.3, zPlate), prism(ear2.add(tab2), zLedge, zTongue),
    ]);
    plates.push(pl);
    const room2 = sweep(round(tongue2, R.side)), ears2 = sweep(round(ear2.add(tongue2.intersect(earZone)), R.side)), tabs2 = angled ? sweep(round(tab2, R.side)) : none;
    const floorAt = (k: number) => sweep(round(low(k), R.side));
    const stop2 = room2.subtract(round(tongue2, 0.17)).intersect(ends).subtract(round(ears2, 0.3));
    bodyCuts.push(...bevel.map((_, k) => prism(floorAt(k), zLedge + 0.1 * k, 0.5)), prism(ears2.add(tabs2), zLedge, -R.roof));
    const cut = wasm.Manifold.union([...bodyCuts.splice(-(bevel.length + 1)), prism(room2, zLedge + 0.3, 0.5)]).subtract(prism(stop2, zLedge - 0.1, zLedge + R.stop));
    stops.push(prism(stop2, zLedge, zLedge + R.stop));
    bodyCuts.push(cut, // the ends of the collar have only the assembly gap: they keep the ring of a camera bar from sliding along the bar
      prism(grow(R.collar + rc).intersect(grip(-rc)), -B - 20, 0.5));
    ringAdds.push(prism(grow(R.collar).subtract(H).intersect(grip(0)), -B - 0.4, zTop));
    ringCuts.push(prism(grow(R.collar + 1).subtract(grow(R.neck)).intersect(grip(-1)), zLedge - R.gap / 2, zTongue + R.gap));
    gripped = gripped.add(grip(-1.5));
  }

  // ------------------------------------------------ hook opposite the plate
  const kind: RingLockInfo['kind'] = pair ? 'two plates' : sx && sy ? 'corner' : 'side';
  const hookOut = R.hook + 0.12, zHook = zTop - R.hookHeight;
  /** the hook widens in 0.1 mm steps at 45 degrees, so that only its last part hangs over */
  const steps45: [number, number][] = [1, 2, 3].map((k) => [R.hookNeck + 0.1 * k, zHook - 0.1 * (4 - k)]);
  const cavity = rrectCorners(wasm, -d.Wc / 2, d.Wc / 2, -d.Hc / 2, d.Hc / 2, d.cavityCorners, q);
  const outline = (g: number) => rrectCorners(wasm, -d.xL - g, d.xR + g, -d.yB - g, d.yT + g, mapCorners(d.outerCorners, (x) => Math.max(0.05, x + g)), q);
  let tilt: Vec2 | null = null, growth = 0, hookLength = 0;
  // the pocket of the glued ring's collar is closed again, so that the ends of the new collar rest against full case
  let body = b.combined.add(prism(grow(1.1).subtract(H), -B + 0.0137, -0.0137));
  if (!pair) {
    const pts = H.toPolygons()[0] as unknown as Vec2[];
    const reach = (p: Vec2) => -(p[0] - cx) * sx - (p[1] - cy) * sy;
    const top = Math.max(...pts.map(reach)), tips = pts.filter((p) => reach(p) > top - 0.05);
    tilt = [tips.reduce((x, p) => x + p[0], 0) / tips.length, tips.reduce((x, p) => x + p[1], 0) / tips.length];
    const t = tilt, half = kind === 'corner' ? R.hookHalf : 10;
    const everything = rect([-200, 200], [-200, 200]);
    const window = (g: number): CS => soft ? everything.subtract(round(gripped, -g)) : kind === 'corner' ? wasm.CrossSection.circle(half + g, 64).translate(t)
      : rect(sx ? [t[0] - 4, t[0] + 4] : [t[0] - half - g, t[0] + half + g], sx ? [t[1] - half - g, t[1] + half + g] : [t[1] - 4, t[1] + 4]);
    hookLength = grow(0.05).subtract(H).intersect(window(0)).area() / 0.05;
    // material for the groove: the shoulder under the ring is widened there only
    const wide = grow(hookOut + R.skin).intersect(window(2.5));
    body = body.add(wasm.Manifold.union(wide.decompose().map((w) => wasm.Manifold.union([prism(w, -B + 0.0137, -0.1), prism(w.intersect(outline(-0.0137)), -0.11, 0.95)]))).subtract(prism(cavity, 0, 5)));
    bodyCuts.push(
      prism(grow(R.hookNeck + rc).intersect(window(0.4)), -B - 20, 0.31),
      prism(grow(hookOut).intersect(window(0.4)), zHook - 0.12, 0.3),
      ...steps45.map(([x, z]) => prism(grow(x + rc).intersect(window(0.4)), z - 0.12, 0.3)));
    ringAdds.push(
      prism(grow(R.hookNeck).subtract(H).intersect(window(0)), -B - 0.4, zTop),
      prism(grow(R.hook).subtract(H).intersect(window(0)), zHook, zTop),
      ...steps45.map(([x, z]) => prism(grow(x).subtract(H).intersect(window(0)), z, zTop)));
    for (let g = 0; g < 2.2 && wide.subtract(outline(g)).area() > 0.01; g += 0.05) growth = g + 0.05;
  }

  body = body.subtract(prism(H.offset(0.0173, 'Round', 2, q.circle), -B - 20, 0.5)).subtract(wasm.Manifold.union(bodyCuts));
  // the plain collar of the glued ring goes: the new one replaces it
  const lip = main.m.subtract(box(wasm, [-200, -200, -B], [200, 200, 20]));
  let ring = wasm.Manifold.union([lip, ...ringAdds]).subtract(wasm.Manifold.union(ringCuts));
  ring = ring.subtract(prism(b.assembly!.holes, -60, 20));
  const largest = (m: M) => m.decompose().sort((x, y) => y.volume() - x.volume())[0];

  // ------------------------------------------------ estimate: bending of short strips, M = F · lever, strength · L · t² / 6
  const [ringX, ringZ] = strengthOf(main.material), [bodyX] = strengthOf(material);
  const support = R.collar + rc + 0.1, pull = (R.neck + R.play + R.collar) / 2, lever = support - pull;
  const strip = (sig: number, L: number, t: number, arm: number) => (sig * L * t * t) / 6 / arm;
  const earShare = lever / (reachOf(kind === 'corner') - 0.2 - support), ears = plateSides.reduce((n, x) => n + (x.length > 1 ? 1 : 2 * (kind === 'side' ? hx - r : hx - r) > 24 ? 3 : 1), 0);
  const hold = [
    { part: 'thin wall under the plate', newton: strip(bodyX, length, R.ledge, wall - support) },
    { part: 'tongue of the plate', newton: strip(bodyX, length, R.tongue, lever) },
    // a soft ring bends out of shape long before it breaks: no figure for it, only a test can tell
    ...(soft ? [] : [{ part: 'collar of the ring', newton: strip(ringX, length, -zTongue - R.gap + zTop, Math.max(0.2, pull - R.neck)) }]),
    { part: 'ear of the plate', newton: strip(bodyX, R.ear * ears, R.tongue, 0.5) / earShare },
    // the pull twists the plate between its ears and tabs: 0.27 x width x thickness² x shear strength (0.6 of the strength)
    { part: 'plate twisting', newton: (0.27 * (R.plateOuter - R.neck) * (-R.plateTop - zLedge) ** 2 * 0.6 * bodyX) / (lever * (kind === 'corner' ? 0.25 : 0.2)) * (pair ? 2 : 1) },
    ...(hookLength && !soft ? [{ part: 'hook of the ring', newton: strip(ringZ, hookLength, R.hookNeck, 0.3) }] : []),
  ].map((x) => ({ ...x, newton: Math.round(x.newton) })).sort((x, y) => x.newton - y.newton);
  return { body: largest(body), ring: largest(ring), plates: plates.map(largest), stops: wasm.Manifold.union(stops), phone: b.parts.find((x) => x.role === 'phone')!.m,
    info: { slides, tilt, kind, engagement: R.collar - R.neck - R.play, hookOverlap: pair ? 0 : R.hook - R.hookNeck - rc, growth, softRing: soft, hold } };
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

export const ringLockMeshes = (wasm: Wasm, input: EngineInput, crop = true): { body: MeshData; ring: MeshData; plates: MeshData[]; info: RingLockInfo } => scoped(() => {
  const k = buildRingLock(wasm, input);
  let body = crop ? cropAround(wasm, k.body, k.ring) : k.body;
  if (crop) {
    // two dots on the inside tell a printed piece of version 2 from the first version, which had none
    const bb = body.boundingBox(), [sx, sy] = k.info.slides[k.info.slides.length - 1].map(Math.sign);
    const x = sx > 0 ? bb.max[0] - 5 : sx < 0 ? bb.min[0] + 2 : 0, y = sy > 0 ? bb.max[1] - 2 : bb.min[1] + 2;
    body = body.subtract(wasm.Manifold.union([0, 3].map((dx) => wasm.Manifold.cylinder(3, 0.8, 0.8, 24).translate([x + dx, y, -0.4]))));
  }
  return { body: manufacturingMesh(body), ring: manufacturingMesh(k.ring), plates: k.plates.map(manufacturingMesh), info: k.info };
});
/** `marks` small notches in the outer side of the ring tell otherwise equal rings apart */
export const pressRingMeshes = (wasm: Wasm, input: EngineInput, crush: number, marks: number): { body: MeshData; ring: MeshData } => scoped(() => {
  const k = buildPressRing(wasm, input, crush), bb = k.ring.boundingBox();
  const cy = (bb.min[1] + bb.max[1]) / 2, x = bb.min[0];
  const notches = wasm.Manifold.union(Array.from({ length: marks }, (_, i) => box(wasm, [x - 1, cy - 0.5 + (i - (marks - 1) / 2) * 2.4, -60], [x + 0.4, cy + 0.5 + (i - (marks - 1) / 2) * 2.4, -input.design.params.back - 0.6])));
  return { body: manufacturingMesh(cropAround(wasm, k.body, k.ring)), ring: manufacturingMesh(k.ring.subtract(notches)) };
});
