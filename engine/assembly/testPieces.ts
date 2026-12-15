/**
 * INTERNAL test pieces for the physical validation kit (not in the product UI). All but the corner gauge are cut from the
 * production geometry, so what they show holds for that region of the real case.
 */
import type { M, Wasm } from '../geometry/manifold';
import { scoped } from '../geometry/manifold';
import { QUALITY, box, prism, rrect } from '../geometry/shapes';
import { buildCase } from '../geometry/case';
import { resolveConstruction } from '../geometry/construction';
import { resolveCameraLayout } from '../camera/layout';
import { manufacturingMesh } from './assemble';
import { markDots } from './coupons';
import type { EngineInput, MeshData } from '@/types/engine';
import { meshBounds, transformMesh } from '../export/multipart';

/** centred, lowest point on z = 0 */
export const dropToBed = (m: MeshData): MeshData => { const b = meshBounds(m); return transformMesh(m, [1, 0, 0, 0, 1, 0, 0, 0, 1, -(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]); };
/** half a turn about the y axis (a rotation, so the faces keep their orientation) */
const turnOver = (m: MeshData): MeshData => transformMesh(m, [-1, 0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0]);
const build = (wasm: Wasm, input: EngineInput) => {
  const { design, phone, material, printer } = input;
  const { resolved, dims } = resolveConstruction(design, phone, material);
  return { resolved, dims, b: buildCase(wasm, QUALITY.final, design, phone, dims, resolved, input.fonts, 'final', resolveCameraLayout(design, phone, material, printer), { material, printer }) };
};

/** The whole case with most of the back left out: side walls, lip, openings and spring arms on a `rim` mm wide floor. */
export function frameTest(wasm: Wasm, input: EngineInput, rim = 7): MeshData {
  return dropToBed(scoped(() => {
    const { dims: d, b } = build(wasm, input);
    const window = prism(rrect(wasm, d.Wc - 2 * rim, d.Hc - 2 * rim, 4.31, QUALITY.final), -d.B - 30, d.T * 0.3);
    // a straight opening also leaves out the camera lip where it stands inside the window
    const m = b.combined.subtract(window);
    const parts = m.decompose().sort((x, y) => y.volume() - x.volume());
    return manufacturingMesh(parts[0]);
  }));
}

/** One spring arm with the wall around it (from 14 mm below the root to 8 mm past the free end) and 22 mm of floor. */
export function armStrip(wasm: Wasm, input: EngineInput): MeshData {
  return dropToBed(scoped(() => {
    const { dims: d, resolved, b } = build(wasm, input);
    const arm = resolved.springArms?.find((a) => a.side === 'left');
    if (!arm) throw new Error('This design has no spring arms.');
    return manufacturingMesh(b.combined.intersect(box(wasm, [-d.Wo / 2 - 1, arm.y0 - 14, -d.B - 1], [-d.Wo / 2 + 22, arm.y1 + 8, d.zTop + 1])));
  }));
}

/** Real camera area of the case: every opening and the raised rim, with `margin` mm of back around them, without the side walls. */
export function cameraPiece(wasm: Wasm, input: EngineInput, margin = 7): MeshData {
  return dropToBed(scoped(() => {
    const { design, phone, material, printer } = input;
    const { b } = build(wasm, input);
    const pts = resolveCameraLayout(design, phone, material, printer).openings.flatMap((o) => o.surround?.outline ?? o.outline);
    const xs = pts.map(([u]) => -u), ys = pts.map(([, v]) => v);
    // up to the floor level only: the side walls are left out, so the piece lies flat against the phone's back. Printed
    // turned over (inner face on the bed, rim up): it needs no support, unlike the one-piece case, whose rim stands below its back
    return turnOver(manufacturingMesh(b.combined.intersect(box(wasm, [Math.min(...xs) - margin, Math.min(...ys) - margin, -40], [Math.max(...xs) + margin, Math.max(...ys) + margin, 0]))));
  }));
}

/** Real side wall with the key openings or covers of one side, and `floor` mm of back. */
export function keyPiece(wasm: Wasm, input: EngineInput, side: 'left' | 'right', floor = 16): MeshData {
  return dropToBed(scoped(() => {
    const { dims: d, b } = build(wasm, input);
    const keys = input.phone.buttons.filter((x) => x.side === side);
    const y1 = d.H / 2 - Math.min(...keys.map((x) => x.fromTop - x.length / 2)) + 9, y0 = d.H / 2 - Math.max(...keys.map((x) => x.fromTop + x.length / 2)) - 9;
    const x = side === 'right' ? [d.Wo / 2 - floor, d.Wo / 2 + 2] : [-d.Wo / 2 - 2, -d.Wo / 2 + floor];
    const m = b.combined.intersect(box(wasm, [x[0], y0, -d.B - 0.001], [x[1], y1, d.zTop + 1]));
    return manufacturingMesh(m.decompose().sort((p, q) => q.volume() - p.volume())[0]);
  }));
}

/** Real bottom wall with the port, speaker and microphone openings, and 14 mm of back. */
export function portPiece(wasm: Wasm, input: EngineInput, dots: number): MeshData {
  return dropToBed(scoped(() => {
    const { dims: d, b } = build(wasm, input);
    const w = d.Wo / 2 - d.Ro + 2;
    const m = b.combined.intersect(box(wasm, [-w, -d.Ho / 2 - 1, -d.B - 1], [w, -d.Ho / 2 + 14, d.zTop + 1]));
    return manufacturingMesh(m.subtract(markDots(wasm, dots, 0, -d.Ho / 2 + 10, d.B)));
  }));
}

/** Real corner of the case at the top left (seen from the screen): no camera, no keys, no openings. */
export function cornerPiece(wasm: Wasm, input: EngineInput, dots: number, size = 34): MeshData {
  return dropToBed(scoped(() => {
    const { dims: d, b } = build(wasm, input);
    const m = b.combined.intersect(box(wasm, [-d.Wo / 2 - 1, d.Ho / 2 - size, -d.B - 1], [-d.Wo / 2 + size, d.Ho / 2 + 1, d.zTop + 1]));
    return manufacturingMesh(m.subtract(markDots(wasm, dots, -d.Wo / 2 + size / 2, d.Ho / 2 - size + 5, d.B)));
  }));
}

/**
 * Flat corner gauge: two straight edges and the corner curve of the phone's outline (radius `r` + `gap`), without a lip
 * or back, so the curve can be held against the bare phone and judged by the light gap. Not cut from the case.
 */
export function cornerGauge(wasm: Wasm, r: number, gap: number, dots: number, leg = 32, width = 9, height = 4): MeshData {
  return dropToBed(scoped(() => {
    const q = QUALITY.final;
    const L = 200;
    const inner = rrect(wasm, L, L, r + gap, q).translate([L / 2, -L / 2]); // phone outline: corner at the origin, inside towards +x / -y
    const outer = rrect(wasm, L + 2 * width, L + 2 * width, r + gap + width, q).translate([L / 2, -L / 2]);
    const crop = wasm.CrossSection.square([leg + width, leg + width], false).translate([-width, -leg]);
    const cs = outer.subtract(inner).intersect(crop);
    const marks = wasm.Manifold.union(Array.from({ length: dots }, (_, i) => wasm.Manifold.cylinder(2, 0.8, 0.8, 24).translate([leg - 4 - i * 2.8, width / 2, height - 0.6]))) as M;
    return manufacturingMesh(prism(cs, 0, height).subtract(marks));
  }));
}
