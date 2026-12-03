/**
 * Procedural back patterns as exact 2D regions (Manifold CrossSections, millimetres, front frame).
 *
 * Every generator returns the MARKED region: the lines/cells that are engraved, embossed or inlaid.
 * "Network" patterns form one connected web of lines; only those can be perforated (the holes are
 * the cells between the lines, so the web, joined to the solid border, keeps the back in one piece).
 * Geometry is real and exported; nothing here is a texture map.
 */
import type { CS, Wasm } from './manifold';
import type { Quality } from './shapes';
import type { PatternId } from '@/types/design';
import { traceContours } from '@/engine/images/raster';

export interface PatternOptions {
  scale: number;
  line: number;
  rotation: number;
  seed: number;
  /** half-size of the square the pattern must cover (mm) */
  extent: number;
}

export const PATTERN_INFO: Record<Exclude<PatternId, 'none'>, { label: string; network: boolean }> = {
  hex: { label: 'Honeycomb', network: true },
  hexagonal: { label: 'Hexagonal tiles', network: false },
  diamond: { label: 'Diamond', network: true },
  waves: { label: 'Wave', network: false },
  voronoi: { label: 'Voronoi', network: true },
  grid: { label: 'Grid', network: true },
  ripple: { label: 'Ripple', network: false },
  dots: { label: 'Dot matrix', network: false },
  ribbed: { label: 'Ribbed', network: false },
  striped: { label: 'Striped', network: false },
  kumiko: { label: 'Kumiko', network: true },
  topographic: { label: 'Topographic', network: false },
  gyroid: { label: 'Gyroid-inspired', network: false },
  carbon: { label: 'Carbon-fibre-inspired', network: false },
  artdeco: { label: 'Art Deco fan', network: false },
  geometric: { label: 'Geometric', network: false },
};

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function emptyCS(wasm: Wasm): CS {
  const sq = wasm.CrossSection.square(1);
  return sq.subtract(sq);
}

export function stripes(wasm: Wasm, angleDeg: number, pitch: number, width: number, extent: number): CS {
  const bars: CS[] = [];
  for (let y = -extent; y <= extent; y += pitch) bars.push(wasm.CrossSection.square([extent * 2, width], true).translate([0, y]));
  return wasm.CrossSection.union(bars).rotate(angleDeg);
}

export function dotGrid(wasm: Wasm, pitch: number, dia: number, extent: number, segs: number): CS {
  const dots: CS[] = [];
  let row = 0;
  for (let y = -extent; y <= extent; y += pitch * 0.866, row++) {
    for (let x = -extent + (row % 2 ? pitch / 2 : 0); x <= extent; x += pitch) dots.push(wasm.CrossSection.circle(dia / 2, segs).translate([x, y]));
  }
  return wasm.CrossSection.union(dots);
}

/** Hexagonal cells of circumradius `rho`; `ring` > 0 keeps only a ring of that width. */
export function hexCells(wasm: Wasm, rho: number, holeRho: number, extent: number, ring?: number): CS {
  const cells: CS[] = [];
  const dx = 1.5 * rho, dy = Math.sqrt(3) * rho;
  let col = 0;
  for (let x = -extent; x <= extent; x += dx, col++) {
    for (let y = -extent + (col % 2 ? dy / 2 : 0); y <= extent; y += dy) {
      let cell = wasm.CrossSection.circle(holeRho, 6);
      if (ring) cell = cell.subtract(wasm.CrossSection.circle(Math.max(0.2, holeRho - ring), 6));
      cells.push(cell.translate([x, y]));
    }
  }
  return wasm.CrossSection.union(cells);
}

export function waves(wasm: Wasm, pitch: number, extent: number, lw = 0.6): CS {
  const bands: CS[] = [];
  const amp = pitch * 0.35;
  for (let y0 = -extent; y0 <= extent; y0 += pitch) {
    const top: [number, number][] = [], bot: [number, number][] = [];
    for (let x = -extent; x <= extent; x += 1.5) {
      const y = y0 + amp * Math.sin((x / pitch) * Math.PI);
      top.push([x, y + lw]);
      bot.push([x, y - lw]);
    }
    bands.push(wasm.CrossSection.ofPolygons([[...top, ...bot.reverse()]], 'NonZero'));
  }
  return wasm.CrossSection.union(bands);
}

/** Clip a convex polygon by the half-plane (p - m)·n <= 0. */
function clipHalf(poly: [number, number][], m: [number, number], n: [number, number]): [number, number][] {
  const out: [number, number][] = [];
  const side = (p: [number, number]) => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const sa = side(a), sb = side(b);
    if (sa <= 0) out.push(a);
    if ((sa < 0 && sb > 0) || (sa > 0 && sb < 0)) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Voronoi web: jittered seeds, exact convex cells by half-plane clipping, cells shrunk by half the line width. */
function voronoi(wasm: Wasm, o: PatternOptions): CS {
  const r = rng(o.seed);
  const pitch = o.scale * 1.6;
  const n = Math.ceil((2 * o.extent) / pitch) + 1;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    pts.push([-o.extent + (i + 0.15 + 0.7 * r()) * pitch, -o.extent + (j + 0.15 + 0.7 * r()) * pitch]);
  }
  const E = o.extent + pitch;
  const cells: CS[] = [];
  const reach = pitch * 2.6;
  for (const p of pts) {
    let poly: [number, number][] = [[-E, -E], [E, -E], [E, E], [-E, E]];
    for (const q of pts) {
      if (q === p) continue;
      const dx = q[0] - p[0], dy = q[1] - p[1];
      if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
      poly = clipHalf(poly, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], [dx, dy]);
      if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;
    const cell = wasm.CrossSection.ofPolygons([poly], 'NonZero').offset(-o.line / 2, 'Round', 2, 16);
    if (!cell.isEmpty()) cells.push(cell);
  }
  const sq = wasm.CrossSection.square([2 * o.extent, 2 * o.extent], true);
  return sq.subtract(wasm.CrossSection.union(cells));
}

/** Rasterise a scalar field band (|f| < w) and trace it to polygons. Used for smooth organic patterns. */
function fieldBand(wasm: Wasm, extent: number, res: number, inside: (x: number, y: number) => boolean): CS {
  const n = Math.ceil((2 * extent) / res);
  const mask = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    const y = extent - (j + 0.5) * res;
    for (let i = 0; i < n; i++) if (inside(-extent + (i + 0.5) * res, y)) mask[j * n + i] = 1;
  }
  // break diagonal-only pixel contacts (they would become pinch vertices / non-manifold edges after extrusion)
  for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
    const a = mask[j * n + i], b = mask[j * n + i + 1], c = mask[(j + 1) * n + i], d = mask[(j + 1) * n + i + 1];
    if (a && d && !b && !c) mask[j * n + i + 1] = 1;
    else if (b && c && !a && !d) mask[j * n + i] = 1;
  }
  const polys = traceContours(mask, n, n).map((poly) => poly.map(([px, py]) => [-extent + px * res, extent - py * res] as [number, number]));
  if (!polys.length) return emptyCS(wasm);
  // RDP with ~0.8 px tolerance turns the pixel staircase into smooth diagonals (far fewer vertices)
  return wasm.CrossSection.ofPolygons(polys, 'NonZero').simplify(res * 0.8);
}

/** Smooth seeded value noise (sum of a few random sinusoids). */
function noiseField(seed: number, scale: number) {
  const r = rng(seed + 101);
  const waves = Array.from({ length: 6 }, () => ({ kx: (r() - 0.5) * 2, ky: (r() - 0.5) * 2, ph: r() * Math.PI * 2, a: 0.5 + r() }));
  const f = 1 / (scale * 3.2);
  return (x: number, y: number) => waves.reduce((s, w) => s + w.a * Math.sin((w.kx * x + w.ky * y) * f * Math.PI * 2 + w.ph), 0);
}

function carbon(wasm: Wasm, o: PatternOptions): CS {
  // 2/2 twill: alternating short horizontal / vertical tows on a checker of cells
  const s = Math.max(2, o.scale * 0.6);
  const g = Math.min(o.line * 0.6, s * 0.3);
  const tiles: CS[] = [];
  const n = Math.ceil(o.extent / s);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const horizontal = ((i + j) & 1) === 0;
    const w = horizontal ? s * 2 - g : s - g;
    const h = horizontal ? s - g : s * 2 - g;
    tiles.push(wasm.CrossSection.square([w, h], true).translate([i * s + (horizontal ? s / 2 : 0), j * s + (horizontal ? 0 : s / 2)]));
  }
  return wasm.CrossSection.union(tiles).intersect(wasm.CrossSection.square([2 * o.extent, 2 * o.extent], true));
}

function geometric(wasm: Wasm, o: PatternOptions): CS {
  // nested diamonds in a square grid
  const s = o.scale * 1.4;
  const cells: CS[] = [];
  const n = Math.ceil(o.extent / s) + 1;
  const ring = (r: number) => wasm.CrossSection.square([r * 2, r * 2], true).subtract(wasm.CrossSection.square([Math.max(0.1, r * 2 - o.line * 1.6), Math.max(0.1, r * 2 - o.line * 1.6)], true)).rotate(45);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const r1 = s * 0.33, r2 = s * 0.18;
    cells.push(ring(r1).translate([i * s, j * s]));
    if (r2 * 2 > o.line * 2) cells.push(ring(r2).translate([i * s, j * s]));
  }
  return wasm.CrossSection.union(cells);
}

/** The marked region of a pattern, rotated, covering [-extent, extent]². */
export function patternRegion(wasm: Wasm, q: Quality, id: Exclude<PatternId, 'none'>, o: PatternOptions): CS {
  const E = o.extent * 1.45; // rotated patterns must still cover the corners
  const s = o.scale, lw = o.line;
  // field patterns are sampled only over the back and rotated inside the field (cheaper than over-scanning)
  const ra = (-o.rotation * Math.PI) / 180, rc = Math.cos(ra), rs = Math.sin(ra);
  const rot = (f: (x: number, y: number) => boolean) => (x: number, y: number) => f(x * rc - y * rs, x * rs + y * rc);
  let cs: CS;
  switch (id) {
    case 'hex': {
      // honeycomb web: the lines between hexagonal cells (connected, so it can also be perforated)
      const sq = wasm.CrossSection.square([2 * E, 2 * E], true);
      cs = sq.subtract(hexCells(wasm, s / 2, Math.max(0.5, s / 2 - lw / Math.sqrt(3)), E));
      break;
    }
    case 'hexagonal': cs = hexCells(wasm, s / 2, Math.max(0.6, s / 2 - lw / Math.sqrt(3)), E); break; // separate hex tiles
    case 'diamond': cs = stripes(wasm, 45, s, lw, E).add(stripes(wasm, -45, s, lw, E)); break;
    case 'waves': cs = waves(wasm, s, E, lw * 0.66); break;
    case 'voronoi': cs = voronoi(wasm, { ...o, extent: E }); break;
    case 'grid': cs = stripes(wasm, 0, s, lw, E).add(stripes(wasm, 90, s, lw, E)); break;
    case 'ripple': {
      const r = rng(o.seed);
      const cx = (r() - 0.5) * 30, cy = (r() - 0.5) * 30;
      const rings: CS[] = [];
      for (let rad = s; rad < E * 1.5; rad += s) rings.push(wasm.CrossSection.circle(rad + lw / 2, q.circle * 2).subtract(wasm.CrossSection.circle(Math.max(0.1, rad - lw / 2), q.circle * 2)));
      cs = wasm.CrossSection.union(rings).translate([cx, cy]);
      break;
    }
    case 'dots': cs = dotGrid(wasm, s * 0.7, Math.max(lw, s * 0.32), E, 16); break;
    case 'ribbed': cs = stripes(wasm, 90, Math.max(lw * 2.2, s * 0.45), lw, E); break;
    case 'striped': cs = stripes(wasm, 30, s, Math.max(lw, s * 0.35), E); break;
    case 'kumiko': cs = stripes(wasm, 0, s * 0.866, lw, E).add(stripes(wasm, 60, s * 0.866, lw, E)).add(stripes(wasm, -60, s * 0.866, lw, E)); break;
    case 'topographic': {
      const f = noiseField(o.seed, s);
      const step = 0.55, half = Math.min(0.45, (lw / (s * 0.9)) * 0.5 + 0.06);
      cs = fieldBand(wasm, o.extent, 0.6, rot((x, y) => { const v = f(x, y) / step; return Math.abs(v - Math.round(v)) < half; }));
      return cs;
      break;
    }
    case 'gyroid': {
      const k = (Math.PI * 2) / (s * 1.6);
      const z = (o.seed % 10) * 0.3;
      const w = Math.min(0.9, (lw / s) * 2.2 + 0.08);
      cs = fieldBand(wasm, o.extent, 0.45, rot((x, y) => Math.abs(Math.sin(k * x) * Math.cos(k * y) + Math.sin(k * y) * Math.cos(z) + Math.sin(z) * Math.cos(k * x)) < w));
      return cs;
      break;
    }
    case 'carbon': cs = carbon(wasm, { ...o, extent: E }); break;
    case 'artdeco': {
      // fish-scale fans as a field: find the top-most scale covering the point, mark its ring outlines
      const R = s, rings = 3, band = Math.min(0.45, lw / (R / rings));
      cs = fieldBand(wasm, o.extent, 0.55, rot((x, y) => {
        const k0 = Math.floor(y / (R / 2));
        for (let k = k0; k >= k0 - 2; k--) {
          const yc = k * (R / 2);
          const off = (k & 1) ? R : 0;
          const xc = Math.round((x - off) / (2 * R)) * 2 * R + off;
          const dx = x - xc, dy = y - yc;
          const d = Math.hypot(dx, dy);
          if (dy < 0 || d >= R) continue;
          const t = (d / (R / rings)) % 1;
          return t > 1 - band;
        }
        return false;
      }));
      return cs;
    }
    case 'geometric': cs = geometric(wasm, { ...o, extent: E }); break;
  }
  return o.rotation ? cs.rotate(o.rotation) : cs;
}

/**
 * Morphological closing + sliver removal. Corner-touching cells (QR modules, traced raster bands, tangent
 * arcs) would otherwise meet at single points, which turns into non-manifold edges once extruded and cut.
 */
/** Field-sampled patterns are already free of pinch points; they only need slivers removed. */
export const FIELD_PATTERNS = new Set<PatternId>(['topographic', 'gyroid', 'artdeco']);

export function dropSlivers(wasm: Wasm, cs: CS, minArea = 0.4): CS {
  const all = cs.decompose();
  const parts = all.filter((p) => p.area() >= minArea);
  if (parts.length === all.length) return cs;
  // decomposed parts never overlap, so compose (no boolean) is exact and linear-time
  // parts that touched at a single point must be re-joined by a real union, not compose (pinch vertices)
  return parts.length ? wasm.CrossSection.union(parts) : cs.subtract(cs);
}

export function cleanRegion(wasm: Wasm, cs: CS, r = 0.05, minArea = 0.4, segments = 12): CS {
  const closed = cs.offset(r, 'Round', 2, segments).offset(-r, 'Round', 2, segments);
  return dropSlivers(wasm, closed, minArea);
}
