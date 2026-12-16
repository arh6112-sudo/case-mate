/**
 * Small exact 2D toolkit for camera openings (pure TypeScript, no WASM).
 *
 * Every camera opening shape is CONVEX (circle, rounded rectangle, pill, rounded triangle / hexagon, hull of
 * hardware), so clipping, hulls, offsets and distances can be computed exactly on polygons here. The same
 * polygons are cut by the Manifold engine, so analysis and manufacturing geometry are identical.
 * Polygons are counter-clockwise arrays of [x, y].
 */
import type { Vec2 } from '@/types/camera';

/** Segments per full circle for every camera outline (independent of preview / final quality, so both match). */
export const SEG = 72;

const TAU = Math.PI * 2;

/** Circle polygon CIRCUMSCRIBING the true circle (the polygon always contains the circle). */
export function circlePoly(cx: number, cy: number, r: number, n = SEG): Vec2[] {
  const R = r / Math.cos(Math.PI / n);
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) * (TAU / n);
    out.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]);
  }
  return out;
}

/** Rounded rectangle (corner arcs circumscribed), optionally rotated (degrees, CCW) about its centre. */
/** Ellipse with the half axes a (along u before turning) and b, counter-clockwise. */
export function ellipsePoly(cx: number, cy: number, a: number, b: number, rotation = 0, n = SEG): Vec2[] {
  const r = (rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return Array.from({ length: n }, (_, i) => { const t = (2 * Math.PI * i) / n, x = a * Math.cos(t), y = b * Math.sin(t); return [cx + x * c - y * s, cy + x * s + y * c] as Vec2; });
}

export function rrectPoly(cx: number, cy: number, w: number, h: number, r: number, rotation = 0, n = SEG): Vec2[] {
  const rr = Math.max(0, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4));
  const hw = w / 2 - rr, hh = h / 2 - rr;
  const out: Vec2[] = [];
  const per = Math.max(2, Math.round(n / 4));
  const corners: [number, number, number][] = [[hw, hh, 0], [-hw, hh, 0.25], [-hw, -hh, 0.5], [hw, -hh, 0.75]];
  for (const [x, y, a0] of corners) {
    if (rr < 1e-3) { out.push([x, y]); continue; }
    const R = rr / Math.cos(Math.PI / (4 * per));
    for (let i = 0; i < per; i++) {
      const a = (a0 + (i + 0.5) / (4 * per)) * TAU;
      out.push([x + R * Math.cos(a), y + R * Math.sin(a)]);
    }
  }
  return transform(out, cx, cy, rotation);
}

export function transform(p: Vec2[], cx: number, cy: number, rotationDeg: number): Vec2[] {
  const a = (rotationDeg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return p.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
}

export function area(p: Vec2[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

export function bounds(p: Vec2[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

/** Andrew's monotone chain; CCW, no collinear points. */
export function convexHull(pts: Vec2[]): Vec2[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Vec2[] = [], hi: Vec2[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-12) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 1e-12) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

/** Minkowski sum of a convex polygon with a disc of radius d (exact up to the arc tessellation). */
export function offsetConvex(p: Vec2[], d: number, n = SEG): Vec2[] {
  if (d <= 1e-6) return p;
  const P = convexHull(p);
  const m = P.length;
  if (m < 3) return P;
  const normal = (a: Vec2, b: Vec2) => Math.atan2(-(b[0] - a[0]), b[1] - a[1]); // outward normal angle of CCW edge a→b
  const pts: Vec2[] = [];
  const step = TAU / n;
  for (let i = 0; i < m; i++) {
    const prev = P[(i + m - 1) % m], v = P[i], next = P[(i + 1) % m];
    const a0 = normal(prev, v);
    let a1 = normal(v, next);
    while (a1 < a0) a1 += TAU;
    const span = a1 - a0;
    const k = Math.max(1, Math.ceil(span / step - 1e-9));
    // tangent points at the ends, tangent-line intersections in between: the arc is circumscribed
    pts.push([v[0] + d * Math.cos(a0), v[1] + d * Math.sin(a0)]);
    if (span > 1e-9) {
      const R = d / Math.cos(span / (2 * k));
      for (let j = 0; j < k; j++) { const a = a0 + ((j + 0.5) * span) / k; pts.push([v[0] + R * Math.cos(a), v[1] + R * Math.sin(a)]); }
      pts.push([v[0] + d * Math.cos(a1), v[1] + d * Math.sin(a1)]);
    }
  }
  return convexHull(pts);
}

/** Sutherland–Hodgman: subject (any simple polygon) ∩ convex CCW clip polygon. */
export function clipConvex(subject: Vec2[], clip: Vec2[]): Vec2[] {
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    const inside = (q: Vec2) => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) >= 0;
    const inter = (p: Vec2, q: Vec2): Vec2 => {
      const dx = q[0] - p[0], dy = q[1] - p[1];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const t = (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / (ey * dx - ex * dy);
      return [p[0] + t * dx, p[1] + t * dy];
    };
    const inp = out; out = [];
    for (let j = 0; j < inp.length; j++) {
      const p = inp[j], q = inp[(j + 1) % inp.length];
      const pi = inside(p), qi = inside(q);
      if (pi) out.push(p);
      if (pi !== qi) out.push(inter(p, q));
    }
  }
  return out;
}

/** Inward offset of a convex polygon by d (half-plane intersection). */
export function insetConvex(p: Vec2[], d: number): Vec2[] {
  if (d <= 1e-6) return p;
  let out = p;
  for (let i = 0; i < p.length && out.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) continue;
    const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len; // inward normal of a CCW polygon
    const a2: Vec2 = [a[0] + nx * d, a[1] + ny * d], b2: Vec2 = [b[0] + nx * d, b[1] + ny * d];
    // a huge quad on the inner side of the shifted edge, used as a convex clip
    const ex = (b2[0] - a2[0]) / len * 1e4, ey = (b2[1] - a2[1]) / len * 1e4;
    const half: Vec2[] = [[a2[0] - ex, a2[1] - ey], [b2[0] + ex, b2[1] + ey], [b2[0] + ex + nx * 1e4, b2[1] + ey + ny * 1e4], [a2[0] - ex + nx * 1e4, a2[1] - ey + ny * 1e4]];
    out = clipConvex(out, half);
  }
  return out;
}

/** Rounds the corners of a convex polygon with radius r (morphological opening). */
export function roundConvex(p: Vec2[], r: number): Vec2[] {
  if (r <= 0.05) return p;
  const inner = insetConvex(p, r);
  return inner.length >= 3 ? offsetConvex(inner, r) : p;
}

function segDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Signed distance from a point to a convex CCW polygon (negative inside). */
export function signedDistConvex(q: Vec2, poly: Vec2[]): number {
  let inside = true, d = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) < 0) inside = false;
    d = Math.min(d, segDist(q, a, b));
  }
  return inside ? -d : d;
}

/**
 * Signed separation of two convex polygons: the true boundary distance when they are apart, and minus the
 * penetration depth (SAT, smallest overlap along any edge normal) when they intersect. Also returns the
 * midpoint of the closest features (for highlighting).
 */
export function separation(A: Vec2[], B: Vec2[]): { gap: number; at: Vec2 } {
  // SAT overlap
  let minOverlap = Infinity, separated = false;
  for (const [P, Q] of [[A, B], [B, A]] as const) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-9) continue;
      const nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len; // outward for CCW
      let pMax = -Infinity, qMin = Infinity, pMin = Infinity, qMax = -Infinity;
      for (const v of P) { const s = v[0] * nx + v[1] * ny; pMax = Math.max(pMax, s); pMin = Math.min(pMin, s); }
      for (const v of Q) { const s = v[0] * nx + v[1] * ny; qMin = Math.min(qMin, s); qMax = Math.max(qMax, s); }
      if (qMin > pMax || pMin > qMax) { separated = true; break; }
      minOverlap = Math.min(minOverlap, Math.min(pMax - qMin, qMax - pMin));
    }
    if (separated) break;
  }
  // closest points (vertex-to-edge both ways)
  let best = Infinity, at: Vec2 = [0, 0];
  for (const [P, Q] of [[A, B], [B, A]] as const) {
    for (const v of P) {
      for (let i = 0; i < Q.length; i++) {
        const a = Q[i], b = Q[(i + 1) % Q.length];
        const d = segDist(v, a, b);
        if (d < best) {
          best = d;
          const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / l2)) : 0;
          at = [(v[0] + a[0] + t * dx) / 2, (v[1] + a[1] + t * dy) / 2];
        }
      }
    }
  }
  return { gap: separated ? best : -minOverlap, at };
}

/** True when every vertex of `inner` lies inside convex `outer` (with tolerance). */
export function containsConvex(outer: Vec2[], inner: Vec2[], tol = 1e-6): boolean {
  return inner.every((q) => signedDistConvex(q, outer) <= tol);
}
