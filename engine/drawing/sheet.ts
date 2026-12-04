/**
 * Drawing sheets (A4 / A3, portrait / landscape): border, title block, projection-method note, 50 mm scale-check bar,
 * and automatic selection of a standard drawing scale that fits the requested views.
 */
import type { ProjectionConvention } from '@/types/drawing';
import { composeDrawing, fmtScale, type ComposeInput, type DrawingDoc, type Prim } from './compose';

export type SheetSize = 'A4' | 'A3';
export type Orientation = 'landscape' | 'portrait';
export const SHEET_MM: Record<SheetSize, [number, number]> = { A4: [297, 210], A3: [420, 297] };
/** ISO 5455 scales (plus the common 1:2.5), largest first (paper mm per model mm) */
export const STANDARD_SCALES = [5, 2, 1, 0.5, 0.4, 0.2, 0.1];

export interface SheetMeta {
  project: string;
  phone: string;
  material: string;
  revision: number | string;
  verification: string;
  date: string;
  convention: ProjectionConvention;
}

export interface SheetOptions {
  size: SheetSize;
  orientation: Orientation;
  /** 'auto' picks the largest standard scale that fits */
  scale: 'auto' | number;
  titleBlock: boolean;
  meta: SheetMeta;
}

export interface SheetDoc {
  width: number;
  height: number;
  scale: number;
  prims: Prim[];
  /** true when the requested scale did not fit and the drawing overflows the sheet */
  overflow: boolean;
  doc: DrawingDoc;
}

const MARGIN = 10;
const TB_H = 34;

export function sheetDims(size: SheetSize, orientation: Orientation): [number, number] {
  const [a, b] = SHEET_MM[size];
  return orientation === 'landscape' ? [a, b] : [b, a];
}

export function composeSheet(input: Omit<ComposeInput, 'scale'>, opts: SheetOptions): SheetDoc {
  const [Wp, Hp] = sheetDims(opts.size, opts.orientation);
  const area = { x0: MARGIN + 4, y0: MARGIN + 4 + (opts.titleBlock ? TB_H + 2 : 12), x1: Wp - MARGIN - 4, y1: Hp - MARGIN - 4 };
  const aw = area.x1 - area.x0, ah = area.y1 - area.y0;
  let doc: DrawingDoc | null = null;
  let scale = typeof opts.scale === 'number' ? opts.scale : 1;
  let overflow = false;
  const fits = (d: DrawingDoc) => d.bounds[2] - d.bounds[0] <= aw && d.bounds[3] - d.bounds[1] <= ah;
  if (opts.scale === 'auto') {
    const pick = (inp: Omit<ComposeInput, 'scale'>) => {
      let best: { d: DrawingDoc; s: number } | null = null;
      for (const s of STANDARD_SCALES) { const d = composeDrawing({ ...inp, scale: s }); best = { d, s }; if (fits(d)) return { ...best, ok: true }; }
      return { ...best!, ok: false };
    };
    let r = pick(input);
    // a small sheet holding many views: drop the isometric view and annotate only the principal views
    if ((r.s < 0.4 || !r.ok) && input.views.length > 3) {
      const compact = pick({ ...input, views: input.views.filter((v) => v !== 'iso'), dimViews: ['front', 'back', 'right'] });
      if (compact.ok && (compact.s > r.s || !r.ok)) r = compact;
    }
    doc = r.d; scale = r.s; overflow = !r.ok;
  } else {
    doc = composeDrawing({ ...input, scale });
    overflow = !fits(doc);
  }
  const d = doc!;
  const ox = area.x0 + (aw - (d.bounds[2] - d.bounds[0])) / 2 - d.bounds[0];
  const oy = area.y0 + (ah - (d.bounds[3] - d.bounds[1])) / 2 - d.bounds[1];
  const prims: Prim[] = [];
  for (const q of d.prims) {
    if (q.k === 'line') prims.push({ ...q, pts: q.pts.map((v, i) => v + (i % 2 ? oy : ox)) });
    else if (q.k === 'arrow') prims.push({ ...q, tip: [q.tip[0] + ox, q.tip[1] + oy] });
    else if (q.k === 'circle') prims.push({ ...q, c: [q.c[0] + ox, q.c[1] + oy] });
    else prims.push({ ...q, p: [q.p[0] + ox, q.p[1] + oy] });
  }
  const L = (pts: number[], layer: Prim['layer'] = 'frame') => prims.push({ k: 'line', pts, layer });
  const T = (x: number, y: number, text: string, size: number, anchor: 'start' | 'middle' | 'end' = 'start', bold = false) => prims.push({ k: 'text', p: [x, y], text, size, layer: 'title', anchor, bold });
  // border
  L([MARGIN, MARGIN, Wp - MARGIN, MARGIN, Wp - MARGIN, Hp - MARGIN, MARGIN, Hp - MARGIN, MARGIN, MARGIN]);
  // scale-check bar: exactly 50 mm on paper
  const bx = MARGIN + 6, by = MARGIN + 6;
  L([bx, by, bx + 50, by], 'title');
  for (let i = 0; i <= 5; i++) L([bx + i * 10, by, bx + i * 10, by + (i % 5 === 0 ? 2.5 : 1.5)], 'title');
  T(bx, by + 4, 'SCALE CHECK: 50 mm WHEN PRINTED AT 100 % (ACTUAL SIZE)', 1.8);
  if (opts.titleBlock) {
    const m = opts.meta;
    const w = Math.min(190, Wp - 2 * MARGIN), x0 = Wp - MARGIN - w, y0 = MARGIN, y1 = MARGIN + TB_H;
    L([x0, y0, x0, y1, Wp - MARGIN, y1], 'frame');
    const rows = [y0 + TB_H * 0.5];
    L([x0, rows[0], Wp - MARGIN, rows[0]], 'title');
    const c1 = x0 + w * 0.42, c2 = x0 + w * 0.7;
    L([c1, y0, c1, y1], 'title'); L([c2, y0, c2, y1], 'title');
    const cell = (x: number, y: number, k: string, v: string, size = 2.6) => { T(x + 1.5, y + TB_H * 0.5 - 4, k, 1.6); T(x + 1.5, y + 3, v, size, 'start', true); };
    cell(x0, rows[0], 'PROJECT', truncate(m.project, 30), 3.2);
    cell(x0, y0, 'PHONE MODEL', truncate(m.phone, 30));
    cell(c1, rows[0], 'MATERIAL', truncate(m.material, 22));
    cell(c1, y0, 'VERIFICATION', truncate(m.verification, 22));
    cell(c2, rows[0], `SCALE  ${fmtScale(scale)}   UNITS mm`, `REV ${m.revision}`);
    cell(c2, y0, m.convention === 'first-angle' ? 'FIRST-ANGLE PROJECTION' : 'THIRD-ANGLE PROJECTION', m.date);
    T(MARGIN + 6, MARGIN + 13, 'CaseStudio engineering drawing — generated from the manufacturing mesh. Not a substitute for physical fit testing.', 1.8);
  } else {
    T(Wp - MARGIN - 4, MARGIN + 6, `SCALE ${fmtScale(scale)} · mm · ${opts.meta.convention === 'first-angle' ? 'FIRST-ANGLE' : 'THIRD-ANGLE'} PROJECTION`, 2.2, 'end');
  }
  if (overflow) T(Wp / 2, Hp - MARGIN - 4, 'WARNING: DRAWING EXCEEDS THE SHEET AT THIS SCALE', 2.6, 'middle', true);
  return { width: Wp, height: Hp, scale, prims, overflow, doc: d };
}

function truncate(s: string, n: number) { return s.length > n ? s.slice(0, n - 1) + '…' : s; }
