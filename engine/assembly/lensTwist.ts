/**
 * EXPERIMENTAL, internal (not in the product): single round lens rings that hold in a hard camera plate without glue.
 *
 * A quarter-turn lock: three lugs at the inner end of the ring's collar go through three slots in the plate and are turned under
 * it. In the last degrees before the stop a small bump in the plate clicks into a notch near the front of each lug; it touches the lug
 * only there, so it does not wear down over the whole turn, and it keeps the ring from turning back. Everything stays inside the plate:
 * the camera island below it is never touched. Needs 4 mm between two lens openings; closer lenses leave no wall between the
 * recesses. Strength and test steps: docs/RING-JOINTS.md. Nothing of this has been printed.
 */
import type { CS, M, Wasm } from '../geometry/manifold';
import { QUALITY, prism, type Vec2 } from '../geometry/shapes';
import { buildCase } from '../geometry/case';
import { resolveConstruction } from '../geometry/construction';
import { resolveCameraLayout, layoutExtras } from '../camera/layout';
import { separation } from '../camera/geom2d';
import type { EngineInput } from '@/types/engine';

/** mm and degrees */
export const LENS_TWIST = { collar: 0.9, lug: 0.5, lugHeight: 0.5, lugAngle: 36, turn: 48, lugs: 3, play: 0.1, cover: 0.2, bump: 0.2, wall: 0.8 } as const;

export interface LensTwist {
  id: string; ring: M; center: Vec2;
  /** outer radius of the visible ring and turn (degrees, seen from the front) from put in to locked */
  radius: number; turn: number;
  /** pull at which the lugs break (N), calculated */
  hold: number;
}

/** Must run inside `scoped`. Design: one hole per lens, separate parts. Returns the plate (or the case) with slots and the rings. */
export function buildLensTwist(wasm: Wasm, input: EngineInput): { host: M; hostId: string; rest: M; rings: LensTwist[]; refused: { id: string; reason: string }[] } {
  const L = LENS_TWIST, q = QUALITY.final;
  const { design, phone, material, printer } = input;
  const { resolved, dims: d } = resolveConstruction(design, phone, material);
  const layout = resolveCameraLayout(design, phone, material, printer), lx = layoutExtras(layout);
  const b = buildCase(wasm, q, design, phone, d, resolved, input.fonts, 'final', layout, { material, printer });
  const parts = b.assembly?.components ?? [];
  const glued = parts.filter((c) => c.type === 'camera-ring');
  if (!glued.length) throw new Error('Lens rings: this design has none (one hole per lens and separate parts are needed).');
  const plate = parts.find((c) => c.id === 'main-contour');
  let host = plate?.m ?? b.combined;
  const circle = (r: number, at: Vec2): CS => wasm.CrossSection.circle(r, q.circle).translate(at);
  /** pie from `from` to `to` degrees */
  const pie = (at: Vec2, from: number, to: number): CS => {
    const n = Math.max(2, Math.ceil((to - from) / 6)), R = 40;
    return wasm.CrossSection.ofPolygons([[at, ...Array.from({ length: n + 1 }, (_, i): Vec2 => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [at[0] + R * Math.cos(a), at[1] + R * Math.sin(a)]; })]], 'NonZero');
  };
  const union = (l: CS[]) => wasm.CrossSection.union(l);
  const rings: LensTwist[] = [], refused: { id: string; reason: string }[] = [];
  const plateCS = lx.plate?.surround ? wasm.CrossSection.ofPolygons([lx.plate.surround.outline.map(([u, v]) => [-u, v] as Vec2).reverse()]) : null;
  for (const c of glued) {
    const o = layout.openings.find((x) => x.id === c.openingIds[0])!;
    const rc = c.tolerance.radial, a = o.diameter ? o.diameter / 2 / Math.cos(Math.PI / 72) : 0, at: Vec2 = [-o.center[0], o.center[1]];
    if (!a || o.shape !== 'circle') { refused.push({ id: c.id, reason: 'Only a round ring can be turned.' }); continue; }
    const rc0 = a + L.collar, lugOut = rc0 + L.lug, recess = lugOut + rc, radius = recess + L.cover;
    const gap = Math.min(Infinity, ...layout.openings.filter((x) => x !== o).map((x) => separation(x.outline, o.outline).gap));
    const need = 2 * (recess - a) + L.wall;
    if (gap < need) { refused.push({ id: c.id, reason: `Only ${gap.toFixed(1)} mm to the next opening; the lock needs ${need.toFixed(1)} mm.` }); continue; }
    if (plateCS && !circle(radius, at).subtract(plateCS).isEmpty()) { refused.push({ id: c.id, reason: 'The ring would run off the edge of the camera plate.' }); continue; }
    const bb = c.m.boundingBox(), zOut = bb.min[2] + c.height, zIn = bb.max[2];
    if (zIn - zOut < L.lugHeight + L.play + L.wall - 1e-6) { refused.push({ id: c.id, reason: 'The plate is too thin for slots under which the lugs can turn.' }); continue; }
    const step = 360 / L.lugs, half = L.lugAngle / 2, slack = ((rc / lugOut) * 180) / Math.PI;
    const zLug = zIn - L.play / 2 - L.lugHeight, zUnder = zLug - L.play / 2;
    const each = (f: (k: number) => CS) => union(Array.from({ length: L.lugs }, (_, k) => f(k * step)));
    // locked position at 0; the slots lie `turn` degrees back
    const slots = each((k) => pie(at, k - L.turn - half - slack, k - L.turn + half + slack)).intersect(circle(recess, at));
    const sweep = each((k) => pie(at, k - L.turn - half - slack, k + half + slack)).intersect(circle(recess, at));
    // bump in the plate, and the notch of the lug that it sits in once the ring is locked
    const bump = each((k) => pie(at, k + half - 6.5, k + half - 3.5)).intersect(circle(recess + 0.3, at).subtract(circle(lugOut - L.bump, at)));
    host = host.subtract(wasm.Manifold.union([prism(slots, zOut - 1, zIn + 0.05), prism(sweep.subtract(bump), zUnder, zIn + 0.05), prism(circle(rc0 + rc, at), zOut - 1, zIn + 0.05)]));
    // lugs widen in two steps, so that no layer hangs over by more than one printed line
    const notch = each((k) => pie(at, k + half - 8, k + half - 2)).subtract(circle(lugOut - L.bump - 0.1, at));
    const lug = (r: number) => each((k) => pie(at, k - half, k + half)).intersect(circle(r, at)).subtract(notch);
    const grip = union(Array.from({ length: 12 }, (_, k) => circle(0.5, [at[0] + (radius + 0.2) * Math.cos((k * Math.PI) / 6 + 0.26), at[1] + (radius + 0.2) * Math.sin((k * Math.PI) / 6 + 0.26)])));
    const ring = wasm.Manifold.union([
      prism(circle(radius, at).subtract(grip), zOut - c.height, zOut),
      prism(circle(rc0, at), zOut - c.height / 2, zIn - L.play / 2),
      prism(lug(rc0 + L.lug / 2), zLug, zIn - L.play / 2), prism(lug(lugOut), zLug + 0.1, zIn - L.play / 2),
    ]).subtract(prism(b.assembly!.holes, -60, 20));
    // lugs lie in the layers: strength along the lines x length x height² / 6 / lever
    const strength = { PLA: 50, PETG: 45, ABS: 38, ASA: 40, PA: 45 }[c.material.family as 'PLA'] ?? 10;
    const length = L.lugs * ((L.lugAngle * Math.PI) / 180) * lugOut;
    rings.push({ id: c.id, ring, center: at, radius, turn: L.turn, hold: Math.round((strength * length * (L.lugHeight - 0.1) ** 2) / 6 / (rc + (L.lug - rc) / 2)) });
  }
  const keep = glued.filter((c) => !rings.some((r) => r.id === c.id));
  const others = [...(plate ? [b.combined] : []), ...parts.filter((c) => c !== plate && c.type !== 'camera-ring').map((c) => c.m), ...keep.map((c) => c.m)];
  return { host, hostId: plate?.id ?? 'main-body', rest: others.length ? wasm.Manifold.union(others) : wasm.Manifold.cube(1e-3).translate([0, 0, 500]), rings, refused };
}
