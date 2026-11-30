import type { CS, M, Wasm } from './manifold';

export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export interface Quality {
  /** segments per full circle */
  circle: number;
  /** slices per rounded edge */
  edgeSteps: number;
}

export const QUALITY: Record<'preview' | 'final', Quality> = {
  preview: { circle: 40, edgeSteps: 4 },
  final: { circle: 96, edgeSteps: 8 },
};

export function clampRadius(w: number, h: number, r: number) {
  return Math.max(0.05, Math.min(r, Math.min(w, h) / 2 - 0.02));
}

/** Rounded rectangle centred on the origin. */
export function rrect(wasm: Wasm, w: number, h: number, r: number, q: Quality, cx = 0, cy = 0): CS {
  const rr = clampRadius(w, h, r);
  return wasm.CrossSection.square([Math.max(0.02, w - 2 * rr), Math.max(0.02, h - 2 * rr)], true)
    .offset(rr, 'Round', 2, q.circle)
    .translate([cx, cy]);
}

/** Polygon points of a rounded rectangle (for hulls). */
function rrectPoints(wasm: Wasm, w: number, h: number, r: number, q: Quality): Vec2[] {
  const polys = rrect(wasm, w, h, r, q).toPolygons();
  return polys.flat() as Vec2[];
}

export type EdgeProfile = 'rounded' | 'chamfer' | 'flat';

/**
 * A rounded-rectangle slab between z0 and z1 whose bottom and top perimeter edges are
 * rounded (or chamfered) with radii eb / et. Built as the convex hull of profile slices,
 * which is exact for convex plan shapes like phone outlines.
 */
export function roundedSlab(
  wasm: Wasm,
  q: Quality,
  o: { w: number; h: number; r: number; z0: number; z1: number; eb: number; et: number; profile?: EdgeProfile },
): M {
  const profile = o.profile ?? 'rounded';
  const height = o.z1 - o.z0;
  const eb = Math.max(0, Math.min(o.eb, height / 2 - 0.01));
  const et = Math.max(0, Math.min(o.et, height / 2 - 0.01));
  const pts: Vec3[] = [];
  const addSlice = (inset: number, z: number) => {
    for (const [x, y] of rrectPoints(wasm, o.w - 2 * inset, o.h - 2 * inset, o.r - inset, q)) pts.push([x, y, z]);
  };
  const steps = profile === 'flat' ? 1 : profile === 'chamfer' ? 1 : q.edgeSteps;
  const edge = (e: number, bottom: boolean) => {
    if (e <= 0.01) {
      addSlice(0, bottom ? o.z0 : o.z1);
      return;
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      let inset: number, dz: number;
      if (profile === 'rounded') {
        const th = (Math.PI / 2) * t;
        inset = e * (1 - Math.sin(th));
        dz = e * (1 - Math.cos(th));
      } else {
        inset = e * (1 - t);
        dz = e * t;
      }
      addSlice(inset, bottom ? o.z0 + dz : o.z1 - dz);
    }
  };
  edge(profile === 'flat' ? Math.min(eb, 0.3) : eb, true);
  edge(profile === 'flat' ? Math.min(et, 0.3) : et, false);
  return wasm.Manifold.hull(pts);
}

/** Extrude a cross-section between z0 and z1. */
export function prism(cs: CS, z0: number, z1: number): M {
  return cs.extrude(Math.max(0.001, z1 - z0)).translate([0, 0, z0]);
}

/**
 * Rounded slot cut through a long sidewall (x = ±side).
 * The rounded rectangle lies in the Y-Z plane; it is extruded along X from x0 to x1.
 */
export function sideSlotX(wasm: Wasm, q: Quality, o: { x0: number; x1: number; yc: number; zc: number; len: number; hz: number; r: number }): M {
  // rrect is built with its first axis = z extent, second = y extent; R_y(90°) maps extrusion z → +x and section x → -z.
  const cs = rrect(wasm, o.hz, o.len, o.r, q);
  return cs
    .extrude(o.x1 - o.x0)
    .rotate([0, 90, 0])
    .translate([o.x0, o.yc, o.zc]);
}

/** Rounded slot cut through the bottom/top wall (y = ±side), rounded rectangle in X-Z, extruded along Y from y0 to y1. */
export function sideSlotY(wasm: Wasm, q: Quality, o: { y0: number; y1: number; xc: number; zc: number; len: number; hz: number; r: number }): M {
  // R_x(-90°) maps extrusion z → +y and section y → +z... (y,z) -> (z·1, -y·-1) ; verified in tests.
  const cs = rrect(wasm, o.len, o.hz, o.r, q);
  return cs
    .extrude(o.y1 - o.y0)
    .rotate([-90, 0, 0])
    .translate([o.xc, o.y0, o.zc]);
}

export function box(wasm: Wasm, min: Vec3, max: Vec3): M {
  return wasm.Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]]).translate(min);
}
