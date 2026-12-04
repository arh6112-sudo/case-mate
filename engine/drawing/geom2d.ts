/** 2D helpers for the drawing: segment chaining, simplification, hatching, clipping and distances. */

/** A polyline as a flat [x0, y0, x1, y1, ...] array. */
export type Polyline = number[];
export type P2 = [number, number];

/**
 * Joins segments (flat [x0,y0,x1,y1] quadruples) that share endpoints into polylines, then removes
 * collinear interior points. `tol` is the endpoint snap tolerance.
 */
export function chainSegments(segs: Float64Array | number[], tol = 1e-4, collinearTol = 1e-3): Polyline[] {
  const n = segs.length / 4;
  if (!n) return [];
  const inv = 1 / tol;
  const keyOf = (x: number, y: number) => `${Math.round(x * inv)},${Math.round(y * inv)}`;
  const nodes = new Map<string, number[]>();
  const ka: string[] = new Array(n), kb: string[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = keyOf(segs[i * 4], segs[i * 4 + 1]), b = keyOf(segs[i * 4 + 2], segs[i * 4 + 3]);
    ka[i] = a; kb[i] = b;
    if (a === b) continue;
    (nodes.get(a) ?? nodes.set(a, []).get(a)!).push(i);
    (nodes.get(b) ?? nodes.set(b, []).get(b)!).push(i);
  }
  const used = new Uint8Array(n);
  const out: Polyline[] = [];
  const other = (i: number, k: string) => (ka[i] === k ? kb[i] : ka[i]);
  const pt = (i: number, k: string): P2 => (ka[i] === k ? [segs[i * 4], segs[i * 4 + 1]] : [segs[i * 4 + 2], segs[i * 4 + 3]]);
  const walk = (start: number, fromKey: string): P2[] => {
    // extend from `fromKey` end of segment start towards its other end, continuing through degree-2 nodes
    const pts: P2[] = [pt(start, fromKey)];
    let cur = start, k = fromKey;
    for (;;) {
      used[cur] = 1;
      const nk = other(cur, k);
      pts.push(pt(cur, nk));
      const list = nodes.get(nk)!;
      if (list.length !== 2) break;
      const next = list[0] === cur ? list[1] : list[0];
      if (used[next]) break;
      cur = next; k = nk;
    }
    return pts;
  };
  // open chains start at nodes with degree != 2
  for (const [k, list] of nodes) {
    if (list.length === 2) continue;
    for (const i of list) if (!used[i]) out.push(flatten(simplifyCollinear(walk(i, k), collinearTol)));
  }
  // remaining are closed loops
  for (let i = 0; i < n; i++) {
    if (used[i] || ka[i] === kb[i]) continue;
    out.push(flatten(simplifyCollinear(walk(i, ka[i]), collinearTol)));
  }
  return out;
}

function flatten(pts: P2[]): Polyline {
  const o: number[] = [];
  for (const p of pts) o.push(p[0], p[1]);
  return o;
}

/** Drops interior points whose deviation from the line through their neighbours is below `tol`. */
export function simplifyCollinear(pts: P2[], tol: number): P2[] {
  if (pts.length < 3) return pts;
  const out: P2[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const dx = c[0] - a[0], dy = c[1] - a[1];
    const len = Math.hypot(dx, dy);
    const dev = len > 1e-12 ? Math.abs((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) / len : Math.hypot(b[0] - a[0], b[1] - a[1]);
    // keep the point if it deviates, or if it is a fold-back (b not between a and c)
    const between = (b[0] - a[0]) * dx + (b[1] - a[1]) * dy >= -1e-12 && (c[0] - b[0]) * dx + (c[1] - b[1]) * dy >= -1e-12;
    if (dev > tol || !between) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function polylineLength(p: Polyline): number {
  let l = 0;
  for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return l;
}

export function polylineBounds(lines: Polyline[], init?: [number, number, number, number]): [number, number, number, number] {
  let [x0, y0, x1, y1] = init ?? [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of lines) for (let i = 0; i < p.length; i += 2) {
    if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
    if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
  }
  return [x0, y0, x1, y1];
}

/** Signed area of a closed loop (positive = counter-clockwise). */
export function loopArea(p: Polyline): number {
  let a = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  return a / 2;
}

/** Even-odd hatch lines (flat segments) at `angle` degrees with `spacing`, clipped to the closed loops. */
export function hatch(loops: Polyline[], spacing: number, angle = 45): number[] {
  const out: number[] = [];
  if (!loops.length || spacing <= 0) return out;
  const a = (angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  // rotate by -angle so hatch lines become horizontal
  const rot = loops.map((p) => { const q: number[] = []; for (let i = 0; i < p.length; i += 2) q.push(p[i] * ca + p[i + 1] * sa, -p[i] * sa + p[i + 1] * ca); return q; });
  const [, y0, , y1] = polylineBounds(rot);
  for (let y = Math.ceil(y0 / spacing) * spacing; y <= y1; y += spacing) {
    const xs: number[] = [];
    for (const q of rot) {
      const n = q.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ya = q[i * 2 + 1], yb = q[j * 2 + 1];
        if ((ya <= y && yb > y) || (yb <= y && ya > y)) xs.push(q[i * 2] + ((y - ya) / (yb - ya)) * (q[j * 2] - q[i * 2]));
      }
    }
    xs.sort((m, k) => m - k);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = xs[i], xb = xs[i + 1];
      out.push(xa * ca - y * sa, xa * sa + y * ca, xb * ca - y * sa, xb * sa + y * ca);
    }
  }
  return out;
}

/** Clips polylines to a circle (centre c, radius r); returns the inside pieces. */
export function clipToCircle(lines: Polyline[], c: P2, r: number): Polyline[] {
  const out: Polyline[] = [];
  const r2 = r * r;
  const inside = (x: number, y: number) => (x - c[0]) ** 2 + (y - c[1]) ** 2 <= r2;
  for (const p of lines) {
    let cur: number[] = [];
    for (let i = 0; i + 2 < p.length; i += 2) {
      const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3];
      // segment-circle intersection parameters
      const dx = bx - ax, dy = by - ay, fx = ax - c[0], fy = ay - c[1];
      const A = dx * dx + dy * dy, Bq = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - r2;
      let t0 = 0, t1 = 1;
      if (A < 1e-18) { if (!inside(ax, ay)) { if (cur.length) { out.push(cur); cur = []; } continue; } }
      else {
        const disc = Bq * Bq - 4 * A * C;
        if (disc <= 0) { if (cur.length > 2) out.push(cur); cur = []; continue; }
        const sq = Math.sqrt(disc);
        t0 = Math.max(0, (-Bq - sq) / (2 * A)); t1 = Math.min(1, (-Bq + sq) / (2 * A));
        if (t0 >= t1) { if (cur.length > 2) out.push(cur); cur = []; continue; }
      }
      const sx = ax + dx * t0, sy = ay + dy * t0, ex = ax + dx * t1, ey = ay + dy * t1;
      if (!cur.length || t0 > 1e-9) { if (cur.length > 2) out.push(cur); cur = [sx, sy]; }
      cur.push(ex, ey);
      if (t1 < 1 - 1e-9) { out.push(cur); cur = []; }
    }
    if (cur.length > 2) out.push(cur);
  }
  return out;
}

/** Closest points between two closed polygons (back-frame outlines etc.). Returns distance (0 if they overlap). */
export function polygonDistance(a: P2[], b: P2[]): { d: number; pa: P2; pb: P2; overlap: boolean } {
  let best = Infinity, pa: P2 = a[0], pb: P2 = b[0];
  const segPt = (p: P2, s0: P2, s1: P2): P2 => {
    const dx = s1[0] - s0[0], dy = s1[1] - s0[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - s0[0]) * dx + (p[1] - s0[1]) * dy) / l2)) : 0;
    return [s0[0] + t * dx, s0[1] + t * dy];
  };
  const test = (P: P2[], Q: P2[], swap: boolean) => {
    for (const p of P) for (let j = 0; j < Q.length; j++) {
      const q = segPt(p, Q[j], Q[(j + 1) % Q.length]);
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best) { best = d; if (swap) { pa = q; pb = p; } else { pa = p; pb = q; } }
    }
  };
  test(a, b, false); test(b, a, true);
  const overlap = a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a));
  return { d: overlap ? 0 : best, pa, pb, overlap };
}

export function pointInPolygon(p: P2, poly: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from a point to a polyline (for picking). */
export function distToPolyline(x: number, y: number, p: Polyline): number {
  let best = Infinity;
  for (let i = 0; i + 2 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
