/**
 * Camera opening geometry: user-selectable opening shapes and per-lens openings.
 *
 * Invariant: whatever the shape, the opening ENCLOSES the camera island grown by the clearance, so the
 * printed case can never collide with the phone's camera. Shapes are computed in the front frame (mm).
 */
import type { CS, Wasm } from './manifold';
import { rrect, type Quality, type Vec2 } from './shapes';
import type { CameraShape } from '@/types/design';
import type { PhoneProfile } from '@/types/profiles';

type Cam = PhoneProfile['camera'];
/** Highest point of the camera above the flat back: lens rings, island or (when recorded) the cover glass. */
export const cameraTop = (cam: Cam) => Math.max(cam.bump, cam.plateau ?? 0, cam.glass ?? 0);

export interface Lens { u: number; v: number; d: number }

/**
 * Lens layout. Uses the profile's `lenses` when present, otherwise estimates a typical layout from the
 * island's proportions (single lens, row, column, diagonal pair, triangle trio or 2×2 grid).
 */
export function lensLayout(cam: Cam): Lens[] {
  if (cam.lenses?.length) return cam.lenses;
  const { u, v, width: w, height: h } = cam;
  const small = Math.min(w, h);
  if (w < 15 && h < 15) return [{ u, v, d: small * 0.8 }];
  const round = cam.cornerRadius >= small / 2 - 0.5 && w / h < 1.2 && h / w < 1.2;
  const row = (n: number, d: number, pitch: number, horizontal: boolean): Lens[] =>
    Array.from({ length: n }, (_, i) => {
      const o = (i - (n - 1) / 2) * pitch;
      return horizontal ? { u: u + o, v, d } : { u, v: v + o, d };
    });
  if (w / h > 2.2) {
    const n = w > 45 ? 3 : 2;
    const d = Math.min(h * 0.72, (w * 0.8) / n - 2);
    return row(n, d, d + 3, true);
  }
  if (h / w > 1.6) {
    const n = h / w > 2.8 ? 3 : 2;
    const d = w * 0.72;
    return row(n, d, Math.min((h - d) / (n - 1) - 0.6, d + 3.5), false);
  }
  if (w / h > 1.6) return row(2, h * 0.72, Math.min(w - h * 0.72 - 0.6, h * 0.72 + 3.5), true);
  if (round) {
    const d = w * 0.33, o = w * 0.2;
    return [{ u: u - o, v: v + o, d }, { u: u + o, v: v + o, d }, { u: u - o, v: v - o, d }, { u: u + o, v: v - o, d }];
  }
  if (small < 31) {
    const d = small * 0.42;
    return [{ u: u - w * 0.2, v: v + h * 0.2, d }, { u: u + w * 0.2, v: v - h * 0.2, d }];
  }
  const d = small * 0.4;
  return [{ u: u - w * 0.22, v: v + h * 0.22, d }, { u: u - w * 0.22, v: v - h * 0.22, d }, { u: u + w * 0.22, v, d }];
}

/** Island rounded rectangle grown by `g` (front frame). */
export function islandCS(wasm: Wasm, q: Quality, cam: Cam, g: number): CS {
  return rrect(wasm, cam.width + 2 * g, cam.height + 2 * g, cam.cornerRadius + g, q, -cam.u, cam.v);
}

function roundCorners(cs: CS, r: number, q: Quality): CS {
  if (r <= 0.05) return cs;
  return cs.offset(-r, 'Round', 2, q.circle).offset(r, 'Round', 2, q.circle);
}

/**
 * Opening outline of the chosen shape that encloses the island grown by `g`.
 * `cornerRadius` rounds the angular shapes; 'match' follows the island's own outline.
 */
export function cameraOutline(wasm: Wasm, q: Quality, cam: Cam, shape: CameraShape, g: number, cornerRadius: number): CS {
  const cx = -cam.u, cy = cam.v;
  const W = cam.width + 2 * g, H = cam.height + 2 * g;
  const ri = Math.min(cam.cornerRadius + g, Math.min(W, H) / 2); // island corner radius after growing
  switch (shape) {
    case 'match':
      return islandCS(wasm, q, cam, g);
    case 'rectangle':
    case 'square': {
      const w0 = shape === 'square' ? Math.max(W, H) : W;
      const h0 = shape === 'square' ? Math.max(W, H) : H;
      const cr = Math.min(cornerRadius, Math.min(w0, h0) / 2 - 0.05);
      // a sharper-cornered island needs the box enlarged slightly so the rounded corners still clear it
      const e = cr > ri ? (cr - ri) * (1 - Math.SQRT1_2) + 0.05 : 0;
      return rrect(wasm, w0 + 2 * e, h0 + 2 * e, cr, q, cx, cy);
    }
    case 'circle': {
      const R = Math.hypot(W / 2 - ri, H / 2 - ri) + ri;
      return wasm.CrossSection.circle(R, q.circle).translate([cx, cy]);
    }
    case 'pill': {
      // stadium: end-circle centres must lie at the island's corner-arc centres → length = long − 2ri + short
      const long = Math.max(W, H), short = Math.min(W, H);
      const len = long - 2 * ri + short;
      return W >= H ? rrect(wasm, len, short, short / 2, q, cx, cy) : rrect(wasm, short, len, short / 2, q, cx, cy);
    }
    case 'triangle': {
      // minimal-area triangle around a rectangle: base 2W, height 2H. Apex points DOWN so the shape grows
      // away from the top edge of the phone, where camera islands sit.
      const top = cy + H / 2;
      const pts: Vec2[] = [[cx - W, top], [cx, top - 2 * H], [cx + W, top]];
      return roundCorners(wasm.CrossSection.ofPolygons([pts] as unknown as Vec2[][], 'NonZero'), cornerRadius, q);
    }
    case 'hexagon': {
      const R = Math.hypot(W / 2 - ri, H / 2 - ri) + ri; // circumscribed circle of the island
      const hex = wasm.CrossSection.circle(R / Math.cos(Math.PI / 6), 6).translate([cx, cy]);
      return roundCorners(hex, cornerRadius, q);
    }
  }
}

/** Lens holes (front frame), each lens grown by `g`. */
export function lensHolesCS(wasm: Wasm, q: Quality, lenses: Lens[], g: number): CS {
  return wasm.CrossSection.union(lenses.map((l) => wasm.CrossSection.circle(l.d / 2 + g, q.circle).translate([-l.u, l.v])));
}
