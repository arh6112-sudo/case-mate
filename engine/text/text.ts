/**
 * Text → printable 2D outlines (mm, FRONT frame), using real font outlines via opentype.js.
 * Works in the browser worker and in Node tests (pure computation on an ArrayBuffer).
 */
import * as opentype from 'opentype.js';
import type { TextLayer } from '@/types/design';

export type Poly = [number, number][];

const fontCache = new Map<string, opentype.Font>();

export function getFont(key: string, buffer: ArrayBuffer): opentype.Font {
  let f = fontCache.get(key);
  if (!f) {
    // namespace import + fallback: the worker bundle exposes parse() on the namespace, Node/Vitest on default
    const ns = opentype as unknown as { parse?: typeof opentype.parse; default?: { parse: typeof opentype.parse } };
    const parse = ns.parse ?? ns.default?.parse;
    if (!parse) throw new Error('Font parser (opentype.js) failed to load');
    f = parse(buffer);
    fontCache.set(key, f);
  }
  return f;
}

function flatten(path: opentype.Path, steps: number): Poly[] {
  const polys: Poly[] = [];
  let cur: Poly = [];
  let x = 0;
  let y = 0;
  for (const c of path.commands) {
    switch (c.type) {
      case 'M':
        if (cur.length > 2) polys.push(cur);
        cur = [[c.x, c.y]];
        x = c.x; y = c.y;
        break;
      case 'L':
        cur.push([c.x, c.y]);
        x = c.x; y = c.y;
        break;
      case 'Q':
        for (let i = 1; i <= steps; i++) {
          const t = i / steps, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t;
          cur.push([a * x + b * c.x1 + d * c.x, a * y + b * c.y1 + d * c.y]);
        }
        x = c.x; y = c.y;
        break;
      case 'C':
        for (let i = 1; i <= steps; i++) {
          const t = i / steps, mt = 1 - t;
          const a = mt * mt * mt, b = 3 * mt * mt * t, cc = 3 * mt * t * t, d = t * t * t;
          cur.push([a * x + b * c.x1 + cc * c.x2 + d * c.x, a * y + b * c.y1 + cc * c.y2 + d * c.y]);
        }
        x = c.x; y = c.y;
        break;
      case 'Z':
        if (cur.length > 2) polys.push(cur);
        cur = [];
        break;
    }
  }
  if (cur.length > 2) polys.push(cur);
  return polys;
}

interface PlacedGlyph {
  glyph: opentype.Glyph;
  /** pen x within the line (mm) */
  x: number;
  advance: number;
}

/**
 * Lays out the text layer and returns closed contours in the FRONT frame (mm).
 * `size` is the cap height in millimetres, which is what matters for printability.
 */
export function textToPolygons(font: opentype.Font, layer: TextLayer, quality: 'preview' | 'final'): Poly[] {
  const steps = quality === 'final' ? 10 : 5;
  const upm = font.unitsPerEm;
  const os2 = (font.tables as { os2?: { sCapHeight?: number } }).os2;
  const cap = os2?.sCapHeight && os2.sCapHeight > 0 ? os2.sCapHeight : upm * 0.7;
  const fontSize = (layer.size * upm) / cap; // em size in mm
  const scale = fontSize / upm;
  const lineHeight = fontSize * layer.lineSpacing;

  const rawLines = layer.text.split('\n');
  const lines = layer.orientation === 'curved' ? [rawLines.join(' ')] : rawLines;

  const layoutLine = (line: string): { glyphs: PlacedGlyph[]; width: number } => {
    const glyphs = font.stringToGlyphs(line);
    const placed: PlacedGlyph[] = [];
    let pen = 0;
    glyphs.forEach((g, i) => {
      const adv = (g.advanceWidth ?? upm * 0.5) * scale;
      placed.push({ glyph: g, x: pen, advance: adv });
      pen += adv + layer.letterSpacing;
      const next = glyphs[i + 1];
      if (next) pen += font.getKerningValue(g, next) * scale;
    });
    return { glyphs: placed, width: Math.max(0, pen - layer.letterSpacing) };
  };

  // Local (back-frame, y-up) contours before the layer transform.
  const local: Poly[] = [];
  const pushGlyph = (g: opentype.Glyph, transform: (x: number, y: number) => [number, number]) => {
    const p = g.getPath(0, 0, fontSize);
    for (const poly of flatten(p, steps)) {
      // opentype paths are y-down; flip to y-up.
      local.push(poly.map(([x, y]) => transform(x, -y)));
    }
  };

  if (layer.orientation === 'vertical') {
    const chars = Array.from(rawLines.join(''));
    const step = layer.size * 1.35 * layer.lineSpacing;
    const total = (chars.length - 1) * step;
    chars.forEach((ch, i) => {
      const g = font.charToGlyph(ch);
      const adv = (g.advanceWidth ?? upm * 0.5) * scale;
      const cy = total / 2 - i * step - layer.size / 2;
      pushGlyph(g, (x, y) => [x - adv / 2, y + cy]);
    });
  } else if (layer.orientation === 'curved') {
    const { glyphs, width } = layoutLine(lines[0]);
    const R = layer.curveRadius;
    for (const pg of glyphs) {
      const s = pg.x + pg.advance / 2 - width / 2;
      const phi = s / R;
      const cos = Math.cos(phi), sin = Math.sin(phi);
      pushGlyph(pg.glyph, (x, y) => {
        // glyph local coords centred on its advance, baseline at the arc
        const lx = x - pg.advance / 2;
        const ly = y - layer.size / 2;
        // rotate by -phi around arc point and place on circle centred at (0, -R)
        const rx = lx * cos + ly * sin;
        const ry = -lx * sin + ly * cos;
        return [rx + R * sin, ry + R * cos - R];
      });
    }
  } else {
    const laid = lines.map(layoutLine);
    const blockH = (lines.length - 1) * lineHeight + layer.size;
    laid.forEach((ln, li) => {
      const baseline = blockH / 2 - layer.size - li * lineHeight;
      const maxW = Math.max(...laid.map((l) => l.width));
      const startX = layer.align === 'left' ? -maxW / 2 : layer.align === 'right' ? maxW / 2 - ln.width : -ln.width / 2;
      for (const pg of ln.glyphs) pushGlyph(pg.glyph, (x, y) => [x + startX + pg.x, y + baseline]);
    });
  }

  const rad = (layer.rotation * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  const [pu, pv] = layer.position;
  // back frame → front frame: x = -u
  return local.map((poly) => poly.map(([x, y]) => [-(x * c - y * s + pu), x * s + y * c + pv] as [number, number]));
}
