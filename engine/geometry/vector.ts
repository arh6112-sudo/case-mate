/**
 * Vector layer sources: parametric shapes and QR codes as polygons in the layer's LOCAL frame
 * (millimetres, centred on the layer origin, +y up). The case builder turns them into exact regions.
 */
import qrcode from 'qrcode-generator';
import type { QRLayer, ShapeLayer } from '@/types/design';

export type Pt = [number, number];
export type Poly = Pt[];

function ellipse(rx: number, ry: number, segs = 72): Poly {
  return Array.from({ length: segs }, (_, i) => {
    const t = (i / segs) * Math.PI * 2;
    return [rx * Math.cos(t), ry * Math.sin(t)] as Pt;
  });
}

function regular(n: number, rx: number, ry: number, rot = Math.PI / 2): Poly {
  return Array.from({ length: n }, (_, i) => {
    const t = rot + (i / n) * Math.PI * 2;
    return [rx * Math.cos(t), ry * Math.sin(t)] as Pt;
  });
}

function roundedRect(w: number, h: number, r: number, segs = 8): Poly {
  const rr = Math.max(0, Math.min(r, w / 2 - 0.01, h / 2 - 0.01));
  if (rr < 0.05) return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const out: Poly = [];
  const corners: [number, number, number][] = [[w / 2 - rr, h / 2 - rr, 0], [-w / 2 + rr, h / 2 - rr, 90], [-w / 2 + rr, -h / 2 + rr, 180], [w / 2 - rr, -h / 2 + rr, 270]];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= segs; i++) {
      const t = ((a0 + (90 * i) / segs) * Math.PI) / 180;
      out.push([cx + rr * Math.cos(t), cy + rr * Math.sin(t)]);
    }
  }
  return out;
}

function heart(w: number, h: number): Poly {
  const pts: Poly = [];
  const n = 96;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([x, y]);
  }
  // normalise to the requested box
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return pts.map(([x, y]) => [((x - x0) / (x1 - x0) - 0.5) * w, ((y - y0) / (y1 - y0) - 0.5) * h] as Pt);
}

/** Closed outline(s) of a shape layer (filled). Strokes are applied later by offsetting. */
export function shapeOutline(l: Pick<ShapeLayer, 'shape' | 'width' | 'height' | 'sides' | 'innerRatio' | 'cornerRadius' | 'stroke'>): Poly[] {
  const w = l.width, h = l.height;
  switch (l.shape) {
    case 'circle': return [ellipse(w / 2, w / 2)];
    case 'ellipse': return [ellipse(w / 2, h / 2)];
    case 'rect': return [roundedRect(w, h, 0)];
    case 'rounded-rect': return [roundedRect(w, h, l.cornerRadius)];
    case 'triangle': return [[[-w / 2, -h / 2], [w / 2, -h / 2], [0, h / 2]]];
    case 'polygon': return [regular(l.sides, w / 2, h / 2)];
    case 'star': {
      const n = l.sides;
      return [Array.from({ length: n * 2 }, (_, i) => {
        const r = i % 2 ? l.innerRatio : 1;
        const t = Math.PI / 2 + (i / (n * 2)) * Math.PI * 2;
        return [(w / 2) * r * Math.cos(t), (h / 2) * r * Math.sin(t)] as Pt;
      })];
    }
    case 'heart': return [heart(w, h)];
    case 'arrow': {
      const shaft = h * 0.38, head = Math.min(w * 0.4, h * 1.1);
      return [[[-w / 2, -shaft / 2], [w / 2 - head, -shaft / 2], [w / 2 - head, -h / 2], [w / 2, 0], [w / 2 - head, h / 2], [w / 2 - head, shaft / 2], [-w / 2, shaft / 2]]];
    }
    case 'line': {
      const t = Math.max(0.8, l.stroke || 1.2);
      return [roundedRect(w, t, t / 2, 6)];
    }
  }
}

export interface QRMatrix {
  modules: number;
  dark: (r: number, c: number) => boolean;
  /** module edge length in mm */
  moduleMm: number;
}

const qrCache = new Map<string, { n: number; bits: Uint8Array }>();

/** Encode content with the requested error correction (byte mode, UTF-8). Throws if it does not fit. */
export function encodeQR(content: string, ecc: QRLayer['ecc']): { n: number; bits: Uint8Array } {
  const key = `${ecc}|${content}`;
  const hit = qrCache.get(key);
  if (hit) return hit;
  // UTF-8 byte mode
  (qrcode as unknown as { stringToBytes: unknown; stringToBytesFuncs: Record<string, unknown> }).stringToBytes =
    (qrcode as unknown as { stringToBytesFuncs: Record<string, unknown> }).stringToBytesFuncs['UTF-8'];
  const q = qrcode(0, ecc);
  q.addData(content, 'Byte');
  q.make();
  const n = q.getModuleCount();
  const bits = new Uint8Array(n * n);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) bits[r * n + c] = q.isDark(r, c) ? 1 : 0;
  const out = { n, bits };
  if (qrCache.size > 32) qrCache.clear();
  qrCache.set(key, out);
  return out;
}

/** QR code as merged module rectangles (local frame) plus the reserved square including the quiet zone. */
export function qrPolygons(l: Pick<QRLayer, 'content' | 'size' | 'ecc' | 'quietZone' | 'invert'>): { feature: Poly[]; reserve: Poly; moduleMm: number; modules: number } {
  const { n, bits } = encodeQR(l.content || ' ', l.ecc);
  const total = n + 2 * l.quietZone;
  const m = l.size / total;
  const half = l.size / 2;
  const rects: Poly[] = [];
  const want = l.invert ? 0 : 1;
  for (let r = -l.quietZone; r < n + l.quietZone; r++) {
    let c = -l.quietZone;
    while (c < n + l.quietZone) {
      const v = (cc: number) => (r >= 0 && r < n && cc >= 0 && cc < n ? bits[r * n + cc] : 0);
      if (v(c) !== want || (!l.invert && (r < 0 || r >= n))) { c++; continue; }
      let c1 = c;
      while (c1 + 1 < n + l.quietZone && v(c1 + 1) === want) c1++;
      const x0 = -half + (c + l.quietZone) * m, x1 = -half + (c1 + 1 + l.quietZone) * m;
      const y1 = half - (r + l.quietZone) * m, y0 = y1 - m;
      rects.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
      c = c1 + 1;
    }
  }
  const reserve: Poly = [[-half, -half], [half, -half], [half, half], [-half, half]];
  return { feature: rects, reserve, moduleMm: m, modules: n };
}

/** Local layer frame → front frame (back-frame position, rotation; x mirrored because we look at the back). */
export function localToFront(polys: Poly[], position: [number, number], rotationDeg: number): Poly[] {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  const [pu, pv] = position;
  return polys.map((poly) => poly.map(([u, v]) => [-(u * c - v * s + pu), u * s + v * c + pv] as Pt));
}
