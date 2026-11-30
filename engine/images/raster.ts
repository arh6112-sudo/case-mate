/**
 * Image → printable regions. Pure TypeScript so it runs in the worker and in tests.
 *
 * A photo cannot be exported "as is" into an STL. It is converted into geometry:
 *  - silhouette: threshold → one region (emboss / engrave / inlay)
 *  - relief:     posterised darkness → stacked height levels
 *  - multicolor: k-means colour quantisation → one region per filament colour (inlays, 3MF)
 */
import type { ImageLayer, Raster } from '@/types/design';
import type { Poly } from '@/engine/text/text';

export interface Bitmap {
  w: number;
  h: number;
  data: Uint8ClampedArray; // RGBA
}

function b64ToBytes(b64: string): Uint8ClampedArray {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8ClampedArray(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8ClampedArray(Buffer.from(b64, 'base64'));
}

export function bytesToB64(bytes: Uint8Array | Uint8ClampedArray): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
}

export function decodeRaster(r: Raster): Bitmap {
  return { w: r.w, h: r.h, data: b64ToBytes(r.rgba) };
}

export function crop(bm: Bitmap, c: ImageLayer['crop']): Bitmap {
  const x0 = Math.round(bm.w * Math.max(0, Math.min(0.45, c.left)));
  const x1 = bm.w - Math.round(bm.w * Math.max(0, Math.min(0.45, c.right)));
  const y0 = Math.round(bm.h * Math.max(0, Math.min(0.45, c.top)));
  const y1 = bm.h - Math.round(bm.h * Math.max(0, Math.min(0.45, c.bottom)));
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) out.set(bm.data.subarray(((y + y0) * bm.w + x0) * 4, ((y + y0) * bm.w + x0 + w) * 4), y * w * 4);
  return { w, h, data: out };
}

/** Flood-fill from the border, clearing pixels similar to the border colour. Simple, fast, documented as basic. */
export function removeBackground(bm: Bitmap, tolerance: number): Bitmap {
  const { w, h } = bm;
  const d = new Uint8ClampedArray(bm.data);
  let r = 0, g = 0, b = 0, n = 0;
  const sample = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
  };
  for (let x = 0; x < w; x++) { sample(x, 0); sample(x, h - 1); }
  for (let y = 0; y < h; y++) { sample(0, y); sample(w - 1, y); }
  r /= n; g /= n; b /= n;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const p = y * w + x;
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4;
    const dist = Math.hypot(d[i] - r, d[i + 1] - g, d[i + 2] - b);
    if (d[i + 3] < 20 || dist <= tolerance) {
      d[i + 3] = 0;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p - x) / w;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  return { w, h, data: d };
}

export function luminance(d: Uint8ClampedArray, i: number) {
  return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
}

export function silhouetteMask(bm: Bitmap, threshold: number, invert: boolean): Uint8Array {
  const m = new Uint8Array(bm.w * bm.h);
  for (let p = 0; p < m.length; p++) {
    const i = p * 4;
    if (bm.data[i + 3] < 128) continue;
    const dark = luminance(bm.data, i) < threshold;
    m[p] = dark !== invert ? 1 : 0;
  }
  return m;
}

/** Masks for relief level k (1..levels): pixels at least that dark. */
export function reliefMasks(bm: Bitmap, levels: number, invert: boolean): Uint8Array[] {
  const masks: Uint8Array[] = [];
  for (let k = 1; k <= levels; k++) {
    const t = (k - 0.5) / levels;
    const m = new Uint8Array(bm.w * bm.h);
    for (let p = 0; p < m.length; p++) {
      const i = p * 4;
      if (bm.data[i + 3] < 128) continue;
      let dark = 1 - luminance(bm.data, i) / 255;
      if (invert) dark = 1 - dark;
      m[p] = dark >= t ? 1 : 0;
    }
    masks.push(m);
  }
  return masks;
}

/** Deterministic k-means colour quantisation of opaque pixels. */
export function quantize(bm: Bitmap, k: number): { masks: Uint8Array[]; colors: string[] } {
  const px: number[] = [];
  for (let p = 0; p < bm.w * bm.h; p++) if (bm.data[p * 4 + 3] >= 128) px.push(p);
  if (!px.length) return { masks: [], colors: [] };
  const d = bm.data;
  // init: spread over luminance-sorted pixels (deterministic)
  const sorted = [...px].sort((a, b) => luminance(d, a * 4) - luminance(d, b * 4));
  let centers = Array.from({ length: k }, (_, i) => {
    const p = sorted[Math.floor(((i + 0.5) / k) * (sorted.length - 1))] * 4;
    return [d[p], d[p + 1], d[p + 2]];
  });
  const assign = new Uint8Array(px.length);
  for (let iter = 0; iter < 12; iter++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    px.forEach((p, idx) => {
      const i = p * 4;
      let best = 0, bd = Infinity;
      centers.forEach((c, ci) => {
        const dd = (d[i] - c[0]) ** 2 + (d[i + 1] - c[1]) ** 2 + (d[i + 2] - c[2]) ** 2;
        if (dd < bd) { bd = dd; best = ci; }
      });
      assign[idx] = best;
      const s = sums[best];
      s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; s[3]++;
    });
    centers = sums.map((s, ci) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centers[ci]));
  }
  const masks = centers.map(() => new Uint8Array(bm.w * bm.h));
  px.forEach((p, idx) => (masks[assign[idx]][p] = 1));
  const hex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  const colors = centers.map((c) => `#${hex(c[0])}${hex(c[1])}${hex(c[2])}`);
  // drop empty clusters, largest first
  const order = masks.map((m, i) => ({ i, n: m.reduce((a, b) => a + b, 0) })).filter((o) => o.n > 0).sort((a, b) => b.n - a.n);
  return { masks: order.map((o) => masks[o.i]), colors: order.map((o) => colors[o.i]) };
}

/**
 * Trace pixel-edge boundaries of a binary mask into closed loops (pixel units, y down).
 * Consistent edge orientation means holes come out with opposite winding, so the
 * NonZero/Positive fill rules reconstruct them correctly.
 */
export function traceContours(mask: Uint8Array, w: number, h: number): Poly[] {
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? mask[y * w + x] : 0);
  const W1 = w + 1;
  const out = new Map<number, number[]>(); // start vertex -> end vertices
  const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
    const a = y0 * W1 + x0, b = y1 * W1 + x1;
    const l = out.get(a);
    if (l) l.push(b); else out.set(a, [b]);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      if (!at(x, y - 1)) addEdge(x, y, x + 1, y);
      if (!at(x + 1, y)) addEdge(x + 1, y, x + 1, y + 1);
      if (!at(x, y + 1)) addEdge(x + 1, y + 1, x, y + 1);
      if (!at(x - 1, y)) addEdge(x, y + 1, x, y);
    }
  }
  const loops: Poly[] = [];
  for (const [start] of out) {
    let list = out.get(start);
    while (list && list.length) {
      const loop: number[] = [start];
      let cur = list.pop()!;
      if (!list.length) out.delete(start);
      let guard = 0;
      while (cur !== start && guard++ < 1e7) {
        loop.push(cur);
        const nl = out.get(cur);
        if (!nl || !nl.length) break;
        const nxt = nl.pop()!;
        if (!nl.length) out.delete(cur);
        cur = nxt;
      }
      if (loop.length >= 4) loops.push(simplifyCollinear(loop.map((v) => [v % W1, Math.floor(v / W1)] as [number, number])));
      list = out.get(start);
    }
  }
  return loops.filter((l) => l.length >= 3);
}

function simplifyCollinear(p: Poly): Poly {
  const out: Poly = [];
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (cross !== 0) out.push(b);
  }
  return out;
}

/** Map pixel-space contours to the FRONT frame (mm), honouring width, rotation and position. */
export function pixelPolysToFront(polys: Poly[], bm: { w: number; h: number }, layer: Pick<ImageLayer, 'width' | 'rotation' | 'position'>): Poly[] {
  const s = layer.width / bm.w;
  const rad = (layer.rotation * Math.PI) / 180;
  const c = Math.cos(rad), sn = Math.sin(rad);
  const [pu, pv] = layer.position;
  return polys.map((poly) =>
    poly.map(([x, y]) => {
      const u = (x - bm.w / 2) * s;
      const v = (bm.h / 2 - y) * s;
      return [-(u * c - v * sn + pu), u * sn + v * c + pv] as [number, number];
    }),
  );
}

export interface ImageRegions {
  kind: 'silhouette' | 'relief' | 'multicolor';
  /** for relief: index = level (0 = lowest); for multicolor: one per colour */
  regions: { polys: Poly[]; color: string }[];
  heightMm: number;
}

export function imageToRegions(layer: ImageLayer): ImageRegions {
  let bm = decodeRaster(layer.raster);
  bm = crop(bm, layer.crop);
  if (layer.removeBackground) bm = removeBackground(bm, layer.bgTolerance);
  const toFront = (m: Uint8Array) => pixelPolysToFront(traceContours(m, bm.w, bm.h), bm, layer);
  const heightMm = (layer.width / bm.w) * bm.h;
  if (layer.conversion === 'relief') {
    return { kind: 'relief', heightMm, regions: reliefMasks(bm, layer.levels, layer.invert).map((m) => ({ polys: toFront(m), color: layer.color })) };
  }
  if (layer.conversion === 'multicolor') {
    const q = quantize(bm, layer.colors);
    return { kind: 'multicolor', heightMm, regions: q.masks.map((m, i) => ({ polys: toFront(m), color: q.colors[i] })) };
  }
  return { kind: 'silhouette', heightMm, regions: [{ polys: toFront(silhouetteMask(bm, layer.threshold, layer.invert)), color: layer.color }] };
}
