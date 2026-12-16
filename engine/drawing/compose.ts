/**
 * Drawing composition: places projected views on paper (orthographic alignment, first / third angle), and adds
 * centrelines, phone reference geometry, section indicators, detail callouts and dimension annotations.
 *
 * Output is a list of primitives in PAPER millimetres (y up). The interactive viewer renders the same primitives
 * as SVG; the SVG / DXF / PDF / PNG exporters serialise them. `scale` = paper mm per model mm.
 */
import type { CameraLayoutResult, Vec2 } from '@/types/camera';
import type { DimCategory, DimensionDef, ProjectionConvention, ViewId } from '@/types/drawing';
import type { FeatureBox } from '@/types/engine';
import type { PhoneProfile } from '@/types/profiles';
import { project, VIEWS, viewCell, SECTION_VIEW } from './views';
import { hwPoly } from '@/engine/camera/layout';
import { clipToCircle, hatch, polylineBounds, type P2, type Polyline } from './geom2d';
import type { SectionProjection, ViewProjection } from './projection';

export type PrimLayer =
  | 'visible' | 'hidden' | 'center' | 'section' | 'hatch' | 'dim' | 'text' | 'phone' | 'frame' | 'title'
  | 'construction' | 'highlight' | 'pick' | 'label' | 'conflict';

export type Prim =
  | { k: 'line'; pts: Polyline; layer: PrimLayer; closed?: boolean; featureId?: string; dimId?: string; view?: string }
  | { k: 'arrow'; tip: P2; dir: P2; size: number; layer: PrimLayer; dimId?: string; view?: string }
  | { k: 'circle'; c: P2; r: number; layer: PrimLayer; featureId?: string; view?: string; dimId?: string }
  | { k: 'text'; p: P2; text: string; size: number; layer: PrimLayer; anchor: 'start' | 'middle' | 'end'; rot?: number; dimId?: string; bold?: boolean; view?: string };

export interface PlacedView {
  /** ViewId, 'section' or 'detail' */
  id: string;
  view: ViewId;
  label: string;
  /** paper position of the model origin of this view */
  origin: P2;
  /** paper mm per model mm in this view */
  scale: number;
  /** paper bounds of the projected geometry (without annotations) */
  bbox: [number, number, number, number];
}

export interface PlacedDim {
  dim: DimensionDef;
  view: string;
  /** label centre on paper */
  label: P2;
  /** label rotation (deg) */
  rot: number;
  /** label box half extents */
  half: P2;
}

export interface DrawingDoc {
  prims: Prim[];
  views: PlacedView[];
  dims: PlacedDim[];
  bounds: [number, number, number, number];
  scale: number;
}

export interface DetailSpec {
  /** source view of the detail */
  source: ViewId | 'section';
  /** detail centre in the SOURCE view's model paper coordinates (s, t) */
  center: P2;
  /** model radius of the detail circle (mm) */
  radius: number;
  /** magnification relative to the sheet scale (e.g. 3 → 3:1 at sheet scale 1) */
  k: number;
  letter?: string;
}

export interface ComposeInput {
  projections: Partial<Record<ViewId, ViewProjection>>;
  section?: SectionProjection | null;
  views: ViewId[];
  convention: ProjectionConvention;
  scale: number;
  dims: DimensionDef[];
  showDims: boolean;
  dimCategories?: DimCategory[] | null;
  show: { hidden: boolean; center: boolean; phone: boolean; case: boolean; construction: boolean; sectionIndicators: boolean; cameraDetails: boolean };
  selectedFeature?: string | null;
  labelOffsets?: Record<string, P2>;
  camera?: CameraLayoutResult | null;
  phone: PhoneProfile;
  features?: FeatureBox[];
  /** outer case size (for phone reference / construction) */
  shell?: { Wo: number; Ho: number; B: number; zTop: number };
  detail?: DetailSpec | null;
  textSize?: number;
  /** annotate dimensions only in these views (compact sheets); default: every view */
  dimViews?: ViewId[] | null;
}

const GAP = 14; // paper mm between views (before dimension margins)
const DETAIL_ONLY_SELECTED = [':pos-u', ':pos-v', ':clearance', ':protection', ':surround', ':pitch'];
const charW = 0.6;

export function viewLabel(id: string, sectionLetter = 'A', detail?: DetailSpec | null): string {
  if (id === 'section') return `SECTION ${sectionLetter}–${sectionLetter}`;
  if (id === 'detail') return `DETAIL ${detail?.letter ?? 'B'} (${fmtScale(detail?.k ?? 1)})`;
  return VIEWS[id as ViewId].label;
}

export function fmtScale(s: number): string {
  if (s >= 1) return `${+s.toFixed(2)}:1`;
  return `1:${+(1 / s).toFixed(2)}`;
}

const fmt = (v: number, p: number) => v.toFixed(p);

interface Panel {
  id: string;
  view: ViewId;
  lines: { pts: Polyline; layer: PrimLayer; featureId?: string }[];
  circles: { c: P2; r: number; layer: PrimLayer; featureId?: string }[];
  /** geometry bounds (local, paper) */
  gb: [number, number, number, number];
  scale: number;
  /** maps a model point to local paper coordinates (null if outside a detail circle) */
  map: (p: [number, number, number]) => P2 | null;
  clip?: { c: P2; r: number };
  dimsHere: DimensionDef[];
}

/** Local paper coordinates of a model point in a standard view at scale k. */
function viewMap(view: ViewId, k: number) {
  const v = VIEWS[view];
  return (p: [number, number, number]): P2 => { const [s, t] = project(v, p); return [s * k, t * k]; };
}

function scaleLines(ls: Polyline[], k: number, layer: PrimLayer): { pts: Polyline; layer: PrimLayer }[] {
  return ls.map((l) => ({ pts: l.map((c) => c * k), layer }));
}

function phoneOutline(view: ViewId, phone: PhoneProfile, k: number): Polyline[] {
  const { width: W, height: H, thickness: T, cornerRadius: R, edgeRadius: e } = phone.body;
  const rr = (cx: number, cy: number, w: number, h: number, r: number): Polyline => {
    const pts: number[] = [];
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const n = 8;
    const corners: [number, number, number][] = [[cx + w / 2 - r, cy + h / 2 - r, 0], [cx - w / 2 + r, cy + h / 2 - r, 90], [cx - w / 2 + r, cy - h / 2 + r, 180], [cx + w / 2 - r, cy - h / 2 + r, 270]];
    for (const [x, y, a0] of corners) for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; pts.push((x + r * Math.cos(a)) * k, (y + r * Math.sin(a)) * k); }
    pts.push(pts[0], pts[1]);
    return pts;
  };
  switch (view) {
    case 'front': case 'back': return [rr(0, 0, W, H, R)];
    case 'right': return [rr(-T / 2, 0, T, H, e)];
    case 'left': return [rr(T / 2, 0, T, H, e)];
    case 'top': return [rr(0, -T / 2, W, T, e)];
    case 'bottom': return [rr(0, T / 2, W, T, e)];
    default: return [];
  }
}

function buildPanel(id: string, view: ViewId, proj: ViewProjection | undefined, inp: ComposeInput, k: number, extra?: { section?: SectionProjection; detail?: DetailSpec; sourceLines?: Panel }): Panel {
  const map = viewMap(view, k);
  const lines: Panel['lines'] = [];
  const circles: Panel['circles'] = [];
  if (extra?.detail && extra.sourceLines) {
    // detail: source panel content (at the source scale) clipped to the circle and magnified
    const src = extra.sourceLines;
    const d = extra.detail;
    const kc = k; // detail scale
    const ks = src.scale;
    const c: P2 = [d.center[0] * ks, d.center[1] * ks];
    const rs = d.radius * ks;
    const f = kc / ks;
    for (const l of src.lines) {
      if (l.layer === 'pick') continue;
      for (const piece of clipToCircle([l.pts], c, rs)) lines.push({ pts: piece.map((v, i) => (v - c[i % 2]) * f + c[i % 2] * f), layer: l.layer, featureId: l.featureId });
    }
    for (const cc of src.circles) if (Math.hypot(cc.c[0] - c[0], cc.c[1] - c[1]) + cc.r <= rs) circles.push({ c: [cc.c[0] * f, cc.c[1] * f], r: cc.r * f, layer: cc.layer, featureId: cc.featureId });
    const gb: Panel['gb'] = [c[0] * f - rs * f, c[1] * f - rs * f, c[0] * f + rs * f, c[1] * f + rs * f];
    const srcMap = src.map;
    const dmap = (p: [number, number, number]): P2 | null => {
      const q = srcMap(p);
      if (!q || Math.hypot(q[0] - c[0], q[1] - c[1]) > rs * 1.0001) return null;
      return [q[0] * f, q[1] * f];
    };
    return { id, view, lines, circles, gb, scale: kc, map: dmap, clip: { c: [c[0] * f, c[1] * f], r: rs * f }, dimsHere: src.dimsHere };
  }
  if (extra?.section) {
    const s = extra.section;
    if (inp.show.case) {
      lines.push(...scaleLines(s.beyond.visible, k, 'visible'));
      for (const l of s.loops) lines.push({ pts: l.map((c) => c * k), layer: 'section' });
      const h = hatch(s.loops.map((l) => l.map((c) => c * k)), 1.6, 45);
      for (let i = 0; i < h.length; i += 4) lines.push({ pts: [h[i], h[i + 1], h[i + 2], h[i + 3]], layer: 'hatch' });
    }
  } else if (proj && inp.show.case) {
    lines.push(...scaleLines(proj.visible, k, 'visible'));
    if (inp.show.hidden) lines.push(...scaleLines(proj.hidden, k, 'hidden'));
  }
  if (inp.show.phone && view !== 'iso') {
    for (const l of phoneOutline(view, inp.phone, k)) lines.push({ pts: l, layer: 'phone' });
    if (view === 'back' && inp.camera) {
      for (const c of inp.camera.components) {
        if (c.kind === 'module') continue;
        const q = map([-c.center[0], c.center[1], 0]);
        if (c.shape === 'circle') circles.push({ c: q, r: (c.width / 2) * k, layer: 'phone' });
        else { const pts = hwPoly(c).flatMap((v) => map([-v[0], v[1], 0]).slice(0, 2)); lines.push({ pts: [...pts, pts[0], pts[1]], layer: 'phone' }); }
      }
    }
  }
  // camera openings: centre marks, pick regions, highlight / conflicts (back view only)
  if (view === 'back' && inp.camera && !extra?.section) {
    const bad = new Set(inp.camera.conflicts.filter((c) => c.severity === 'error').flatMap((c) => c.openings));
    for (const o of inp.camera.openings) {
      if (o.outline.length < 3) continue;
      const pts: number[] = [];
      for (const p of o.outline) { const q = map([-p[0], p[1], 0]); pts.push(q[0], q[1]); }
      pts.push(pts[0], pts[1]);
      lines.push({ pts, layer: 'pick', featureId: o.id });
      if (bad.has(o.id)) lines.push({ pts, layer: 'conflict', featureId: o.id });
      if (inp.selectedFeature === o.id) lines.push({ pts, layer: 'highlight', featureId: o.id });
      if (inp.show.center) {
        const c = map([-o.center[0], o.center[1], 0]);
        const r = (Math.max(o.width, o.height) / 2) * k + 2;
        lines.push({ pts: [c[0] - r, c[1], c[0] + r, c[1]], layer: 'center' });
        lines.push({ pts: [c[0], c[1] - r, c[0], c[1] + r], layer: 'center' });
      }
    }
  }
  // button / port / relief pick boxes on side views
  for (const f of inp.features ?? []) {
    const vis: Record<string, ViewId[]> = { left: ['left'], right: ['right'], top: ['top'], bottom: ['bottom'], back: ['back'] };
    if (!vis[f.side]?.includes(view) || extra?.section) continue;
    const cs = [map([f.min[0], f.min[1], f.min[2]]), map([f.max[0], f.max[1], f.max[2]])];
    const [x0, x1] = [Math.min(cs[0][0], cs[1][0]), Math.max(cs[0][0], cs[1][0])], [y0, y1] = [Math.min(cs[0][1], cs[1][1]), Math.max(cs[0][1], cs[1][1])];
    const pts = [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0];
    lines.push({ pts, layer: 'pick', featureId: f.id });
    if (inp.selectedFeature === f.id) lines.push({ pts, layer: 'highlight', featureId: f.id });
  }
  let gb = polylineBounds(lines.filter((l) => l.layer !== 'pick').map((l) => l.pts));
  if (!Number.isFinite(gb[0])) gb = [-10, -10, 10, 10];
  // symmetry centrelines
  if (inp.show.center && !extra?.detail && view !== 'iso') {
    const m = 3;
    if (['front', 'back', 'top', 'bottom'].includes(view)) lines.push({ pts: [0, gb[1] - m, 0, gb[3] + m], layer: 'center' });
    if (['front', 'back', 'left', 'right'].includes(view)) lines.push({ pts: [gb[0] - m, 0, gb[2] + m, 0], layer: 'center' });
  }
  const dimView: ViewId = extra?.section ? SECTION_VIEW[extra.section.axis] : view;
  const dimsAllowed = !inp.dimViews || inp.dimViews.includes(view) || id === 'section' || id === 'detail';
  const dimsHere = inp.showDims && dimsAllowed ? inp.dims.filter((d) => d.views.includes(dimView) && (!inp.dimCategories || inp.dimCategories.includes(d.category))
    && (inp.show.cameraDetails || !DETAIL_ONLY_SELECTED.some((sfx) => d.id.endsWith(sfx)) || d.featureId === inp.selectedFeature)) : [];
  return { id, view, lines, circles, gb, scale: k, map, dimsHere };
}

interface Box { x0: number; y0: number; x1: number; y1: number }
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Renders the dimensions of one panel into local primitives; returns the annotation bounds. */
function placeDims(panel: Panel, inp: ComposeInput, ts: number): { prims: Prim[]; placed: Omit<PlacedDim, 'view'>[]; bounds: [number, number, number, number] } {
  const prims: Prim[] = [];
  const placed: Omit<PlacedDim, 'view'>[] = [];
  const boxes: Box[] = [];
  const gb = panel.gb;
  const cxm = (gb[0] + gb[2]) / 2, cym = (gb[1] + gb[3]) / 2;
  const levels = { top: 0, bottom: 0, left: 0, right: 0 };
  const arrow = ts * 1.1;
  let bounds: [number, number, number, number] = [...gb];
  const grow = (x: number, y: number) => { bounds = [Math.min(bounds[0], x), Math.min(bounds[1], y), Math.max(bounds[2], x), Math.max(bounds[3], y)]; };
  const offs = inp.labelOffsets ?? {};
  const textBox = (p: P2, text: string, rot: number): Box => {
    const w = text.length * ts * charW / 2 + 0.6, h = ts / 2 + 0.6;
    return rot % 180 === 0 ? { x0: p[0] - w, y0: p[1] - h, x1: p[0] + w, y1: p[1] + h } : { x0: p[0] - h, y0: p[1] - w, x1: p[0] + h, y1: p[1] + w };
  };
  const emitText = (d: DimensionDef, p: P2, text: string, rot: number) => {
    const key = `${panel.id}:${d.id}`;
    const o = offs[key] ?? [0, 0];
    const q: P2 = [p[0] + o[0], p[1] + o[1]];
    const box = textBox(q, text, rot);
    boxes.push(box);
    grow(box.x0, box.y0); grow(box.x1, box.y1);
    // the text baseline sits slightly below the centre
    prims.push({ k: 'text', p: rot ? [q[0] + ts * 0.35, q[1]] : [q[0], q[1] - ts * 0.35], text, size: ts, layer: 'dim', anchor: 'middle', rot, dimId: d.id });
    if (Math.hypot(o[0], o[1]) > 1.5) prims.push({ k: 'line', pts: [p[0], p[1], q[0], q[1]], layer: 'dim', dimId: d.id });
    placed.push({ dim: d, label: q, rot, half: [(box.x1 - box.x0) / 2, (box.y1 - box.y0) / 2] });
  };
  const textOf = (d: DimensionDef) => {
    const v = fmt(d.value, d.precision);
    const sym = d.kind === 'diameter' ? '⌀' : d.kind === 'radius' ? 'R' : '';
    return d.role === 'reference' ? `(${sym}${v})` : `${sym}${v}`;
  };
  const line = (pts: number[], d: DimensionDef) => prims.push({ k: 'line', pts, layer: 'dim', dimId: d.id });
  const arrowPrim = (tip: P2, dir: P2, d: DimensionDef) => prims.push({ k: 'arrow', tip, dir, size: arrow, layer: 'dim', dimId: d.id });

  // order: overall first (outermost stacking is computed by level), then the rest
  const order = [...panel.dimsHere].sort((a, b) => (a.category === 'overall' ? 1 : 0) - (b.category === 'overall' ? 1 : 0));
  const callouts: { d: DimensionDef; c: P2; r: number; text: string }[] = [];
  for (const d of order) {
    const pa = panel.map(d.a), pb = panel.map(d.b);
    if (!pa || !pb) continue;
    const text = textOf(d);
    if (d.kind === 'diameter' || d.kind === 'radius') {
      const r = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
      const expected = (d.kind === 'diameter' ? d.value / 2 : d.value) * panel.scale;
      if (r < 0.2 || Math.abs(r - expected) > Math.max(0.05, expected * 0.02)) continue; // foreshortened in this view
      callouts.push({ d, c: pa, r, text });
      continue;
    }
    const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
    const L = d.value * panel.scale;
    if (Math.hypot(dx, dy) < 0.05) continue;
    let mode: 'h' | 'v' | 'a';
    if (Math.abs(Math.abs(dx) - L) <= Math.max(0.05, L * 0.02) && Math.abs(dy) < Math.abs(dx) * 0.5 + 0.01) mode = 'h';
    else if (Math.abs(Math.abs(dy) - L) <= Math.max(0.05, L * 0.02) && Math.abs(dx) < Math.abs(dy) * 0.5 + 0.01) mode = 'v';
    else if (Math.abs(Math.hypot(dx, dy) - L) <= Math.max(0.05, L * 0.02)) mode = 'a';
    else continue; // not true length in this view
    const inline = mode === 'a' || d.id.endsWith(':wall') || d.id.endsWith(':pitch');
    if (inline) {
      // aligned dimension drawn between the points with a small perpendicular offset
      const len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
      const off = d.id.endsWith(':pitch') ? -3 : 0;
      const A: P2 = [pa[0] + nx * off, pa[1] + ny * off], Bp: P2 = [pb[0] + nx * off, pb[1] + ny * off];
      line([A[0], A[1], Bp[0], Bp[1]], d);
      if (off) { line([pa[0], pa[1], A[0] + nx * -0.8, A[1] + ny * -0.8], d); line([pb[0], pb[1], Bp[0] + nx * -0.8, Bp[1] + ny * -0.8], d); }
      const outside = len < arrow * 2.4;
      arrowPrim(A, outside ? [ux, uy] : [-ux, -uy], d);
      arrowPrim(Bp, outside ? [-ux, -uy] : [ux, uy], d);
      if (outside) { line([A[0] - ux * arrow * 1.6, A[1] - uy * arrow * 1.6, A[0], A[1]], d); line([Bp[0], Bp[1], Bp[0] + ux * arrow * 1.6, Bp[1] + uy * arrow * 1.6], d); }
      let rot = (Math.atan2(uy, ux) * 180) / Math.PI;
      if (rot > 90) rot -= 180; if (rot < -90) rot += 180;
      let tp: P2 = [(A[0] + Bp[0]) / 2 + nx * (ts * 0.9) * Math.sign(off || 1), (A[1] + Bp[1]) / 2 + ny * (ts * 0.9) * Math.sign(off || 1)];
      for (let tries = 0; tries < 6 && boxes.some((b) => overlaps(b, textBox(tp, text, 0))); tries++) tp = [tp[0] + nx * ts, tp[1] + ny * ts];
      emitText(d, tp, text, Math.abs(rot) < 1 ? 0 : Math.round(rot));
      continue;
    }
    // stacked outside the view on the nearest side
    const mid: P2 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
    if (mode === 'h') {
      const side = mid[1] >= cym ? 'top' : 'bottom';
      const sgn = side === 'top' ? 1 : -1;
      const edge = side === 'top' ? gb[3] : gb[1];
      let y = 0;
      for (;;) {
        y = edge + sgn * (6 + levels[side] * 5.5);
        levels[side]++;
        const tb = textBox([(pa[0] + pb[0]) / 2, y + sgn * 0 + ts * 0.75], text, 0);
        if (!boxes.some((b) => overlaps(b, tb)) || levels[side] > 14) break;
      }
      const xa = Math.min(pa[0], pb[0]), xb = Math.max(pa[0], pb[0]);
      line([pa[0], pa[1] + sgn * 1, pa[0], y + sgn * 1.5], d);
      line([pb[0], pb[1] + sgn * 1, pb[0], y + sgn * 1.5], d);
      const outside = xb - xa < arrow * 2.4;
      line(outside ? [xa - arrow * 2, y, xb + arrow * 2, y] : [xa, y, xb, y], d);
      arrowPrim([xa, y], outside ? [1, 0] : [-1, 0], d);
      arrowPrim([xb, y], outside ? [-1, 0] : [1, 0], d);
      grow(xa, y); grow(xb, y);
      emitText(d, [(xa + xb) / 2 + (outside ? (xb - xa) / 2 + arrow * 2 + text.length * ts * charW / 2 + 1 : 0), y + ts * 0.85], text, 0);
    } else {
      const side = mid[0] >= cxm ? 'right' : 'left';
      const sgn = side === 'right' ? 1 : -1;
      const edge = side === 'right' ? gb[2] : gb[0];
      let x = 0;
      for (;;) {
        x = edge + sgn * (6 + levels[side] * 5.5);
        levels[side]++;
        const tb = textBox([x - ts * 0.75, (pa[1] + pb[1]) / 2], text, 90);
        if (!boxes.some((b) => overlaps(b, tb)) || levels[side] > 14) break;
      }
      const ya = Math.min(pa[1], pb[1]), yb = Math.max(pa[1], pb[1]);
      line([pa[0] + sgn * 1, pa[1], x + sgn * 1.5, pa[1]], d);
      line([pb[0] + sgn * 1, pb[1], x + sgn * 1.5, pb[1]], d);
      const outside = yb - ya < arrow * 2.4;
      line(outside ? [x, ya - arrow * 2, x, yb + arrow * 2] : [x, ya, x, yb], d);
      arrowPrim([x, ya], outside ? [0, 1] : [0, -1], d);
      arrowPrim([x, yb], outside ? [0, -1] : [0, 1], d);
      grow(x, ya); grow(x, yb);
      emitText(d, [x - ts * 0.85, (ya + yb) / 2 + (outside ? (yb - ya) / 2 + arrow * 2 + text.length * ts * charW / 2 + 1 : 0)], text, 90);
    }
  }
  // diameter / radius callouts: an aligned label column beside the view (left or right, whichever is nearer),
  // labels ordered by height and spaced so they never overlap; one leader per circle.
  for (const side of ['left', 'right'] as const) {
    const sx = side === 'right' ? 1 : -1;
    const list = callouts.filter((c) => (c.c[0] >= cxm ? 'right' : 'left') === side).sort((a, b) => b.c[1] - a.c[1]);
    if (!list.length) continue;
    const colX = (side === 'right' ? gb[2] : gb[0]) + sx * (6 + levels[side] * 5.5);
    const step = ts * 1.55;
    const ys: number[] = [];
    for (const c of list) ys.push(ys.length ? Math.min(c.c[1], ys[ys.length - 1] - step) : c.c[1]);
    // if the column ran below the view, shift it up as a block
    const low = gb[1] - 2;
    if (ys[ys.length - 1] < low) { const up = low - ys[ys.length - 1]; for (let i = 0; i < ys.length; i++) ys[i] += up; }
    let maxW = 0;
    list.forEach((c, i) => {
      const y = ys[i];
      const target: P2 = [colX, y];
      const vx = target[0] - c.c[0], vy = target[1] - c.c[1], vl = Math.hypot(vx, vy) || 1;
      const u: P2 = [vx / vl, vy / vl];
      const onCircle: P2 = [c.c[0] + u[0] * c.r, c.c[1] + u[1] * c.r];
      line([c.d.kind === 'radius' ? c.c[0] : onCircle[0], c.d.kind === 'radius' ? c.c[1] : onCircle[1], target[0], target[1], target[0] + sx * 1.2, target[1]], c.d);
      arrowPrim(onCircle, c.d.kind === 'radius' ? u : [-u[0], -u[1]], c.d);
      const w = c.text.length * ts * charW;
      maxW = Math.max(maxW, w);
      emitText(c.d, [target[0] + sx * (1.8 + w / 2), y + ts * 0.05], c.text, 0);
      grow(target[0], target[1]);
    });
    levels[side] += Math.ceil((maxW + 4) / 5.5);
  }
  return { prims, placed, bounds };
}

/** Lays out the requested views (plus optional section / detail) and returns paper-space primitives. */
export function composeDrawing(inp: ComposeInput): DrawingDoc {
  const k = inp.scale;
  const ts = inp.textSize ?? 2.5;
  const panels: Panel[] = [];
  for (const v of inp.views) panels.push(buildPanel(v, v, inp.projections[v], inp, k));
  if (inp.section) panels.push(buildPanel('section', SECTION_VIEW[inp.section.axis], undefined, inp, k, { section: inp.section }));
  if (inp.detail) {
    const src = inp.detail.source === 'section'
      ? (inp.section ? buildPanel('section-src', SECTION_VIEW[inp.section.axis], undefined, { ...inp, showDims: true }, k, { section: inp.section }) : null)
      : buildPanel('detail-src', inp.detail.source, inp.projections[inp.detail.source], { ...inp, showDims: true }, k);
    if (src) panels.push(buildPanel('detail', src.view, undefined, inp, k * inp.detail.k, { detail: inp.detail, sourceLines: src }));
  }

  // annotations per panel (local coordinates)
  const annotated = panels.map((p) => ({ p, a: placeDims(p, inp, ts) }));

  // grid placement: shared axes stay aligned (all views use the model origin)
  const cells = annotated.map(({ p }, i) => {
    if (p.id === 'section' || p.id === 'detail') return [i, 3] as [number, number];
    return viewCell(p.view, inp.convention);
  });
  // compact single-row layout when only "extra" panels or a single view are shown
  const single = inp.views.length <= 1;
  const placedCells = single ? annotated.map((_, i) => [i, 1] as [number, number]) : cells;
  const cols = new Map<number, { l: number; r: number }>(), rows = new Map<number, { t: number; b: number }>();
  annotated.forEach(({ a }, i) => {
    const [c, r] = placedCells[i];
    const [x0, y0, x1, y1] = a.bounds;
    const col = cols.get(c) ?? { l: 0, r: 0 }, row = rows.get(r) ?? { t: 0, b: 0 };
    cols.set(c, { l: Math.max(col.l, -x0), r: Math.max(col.r, x1) });
    rows.set(r, { t: Math.max(row.t, y1 + ts * 3), b: Math.max(row.b, -y0) });
  });
  const colIds = [...cols.keys()].sort((a, b) => a - b), rowIds = [...rows.keys()].sort((a, b) => a - b);
  const colX = new Map<number, number>(), rowY = new Map<number, number>();
  let x = 0;
  colIds.forEach((c, i) => { const w = cols.get(c)!; x += i === 0 ? w.l : GAP + w.l; colX.set(c, x); x += w.r; });
  let y = 0;
  rowIds.forEach((r, i) => { const h = rows.get(r)!; y -= i === 0 ? h.t : GAP + h.t; rowY.set(r, y); y -= h.b; });

  const prims: Prim[] = [];
  const views: PlacedView[] = [];
  const dims: PlacedDim[] = [];
  const shiftPts = (pts: Polyline, o: P2) => pts.map((v, i) => v + o[i % 2]);
  annotated.forEach(({ p, a }, i) => {
    const [c, r] = placedCells[i];
    // extra panels in row 3 are laid out left to right in sequence
    const o: P2 = [colX.get(c)!, rowY.get(r)!];
    for (const l of p.lines) prims.push({ k: 'line', pts: shiftPts(l.pts, o), layer: l.layer, featureId: l.featureId, view: p.id });
    for (const cc of p.circles) prims.push({ k: 'circle', c: [cc.c[0] + o[0], cc.c[1] + o[1]], r: cc.r, layer: cc.layer, featureId: cc.featureId, view: p.id });
    if (p.clip) prims.push({ k: 'circle', c: [p.clip.c[0] + o[0], p.clip.c[1] + o[1]], r: p.clip.r, layer: 'construction', view: p.id });
    for (const q of a.prims) {
      if (q.k === 'line') prims.push({ ...q, pts: shiftPts(q.pts, o), view: p.id });
      else if (q.k === 'arrow') prims.push({ ...q, tip: [q.tip[0] + o[0], q.tip[1] + o[1]], view: p.id });
      else if (q.k === 'text') prims.push({ ...q, p: [q.p[0] + o[0], q.p[1] + o[1]], view: p.id });
    }
    for (const pd of a.placed) dims.push({ ...pd, view: p.id, label: [pd.label[0] + o[0], pd.label[1] + o[1]] });
    const label = viewLabel(p.id, 'A', inp.detail);
    const scaleTxt = p.id === 'detail' ? '' : '';
    prims.push({ k: 'text', p: [o[0] + (p.gb[0] + p.gb[2]) / 2, o[1] + a.bounds[1] - ts * 2.4], text: label + scaleTxt, size: ts * 1.15, layer: 'label', anchor: 'middle', bold: true });
    views.push({ id: p.id, view: p.view, label, origin: o, scale: p.scale, bbox: [p.gb[0] + o[0], p.gb[1] + o[1], p.gb[2] + o[0], p.gb[3] + o[1]] });
  });

  // section indicator on the front (x / y cut) or right (z cut) view
  if (inp.section && inp.show.sectionIndicators) {
    const host = views.find((v) => v.id === (inp.section!.axis === 'z' ? 'right' : 'front'));
    if (host) {
      const { axis, pos } = inp.section;
      const [b0, b1, b2, b3] = host.bbox;
      const m = 5;
      let a: P2, b: P2, dir: P2;
      if (axis === 'x') { const xx = host.origin[0] + pos * k; a = [xx, b1 - m]; b = [xx, b3 + m]; dir = [1, 0]; }
      else if (axis === 'y') { const yy = host.origin[1] + pos * k; a = [b0 - m, yy]; b = [b2 + m, yy]; dir = [0, 1]; }
      else { const xx = host.origin[0] - pos * k; a = [xx, b1 - m]; b = [xx, b3 + m]; dir = [-1, 0]; }
      // material kept is coord <= pos; the viewer looks along -axis → arrows point to -axis
      const look: P2 = [-dir[0], -dir[1]];
      prims.push({ k: 'line', pts: [a[0], a[1], b[0], b[1]], layer: 'center' });
      for (const e of [a, b]) {
        prims.push({ k: 'line', pts: [e[0], e[1], e[0] + look[0] * 6, e[1] + look[1] * 6], layer: 'section' });
        prims.push({ k: 'arrow', tip: [e[0] + look[0] * 6, e[1] + look[1] * 6], dir: look, size: 2.6, layer: 'section' });
        prims.push({ k: 'text', p: [e[0] + look[0] * 9, e[1] + look[1] * 9 - 1.2], text: 'A', size: ts * 1.4, layer: 'label', anchor: 'middle', bold: true });
      }
    }
  }
  // detail callout circle on the source view
  if (inp.detail) {
    const srcId = inp.detail.source === 'section' ? 'section' : inp.detail.source;
    const host = views.find((v) => v.id === srcId);
    if (host) {
      const c: P2 = [host.origin[0] + inp.detail.center[0] * k, host.origin[1] + inp.detail.center[1] * k];
      prims.push({ k: 'circle', c, r: inp.detail.radius * k, layer: 'construction' });
      prims.push({ k: 'text', p: [c[0] + inp.detail.radius * k * 0.75 + 2, c[1] + inp.detail.radius * k * 0.75 + 2], text: inp.detail.letter ?? 'B', size: ts * 1.4, layer: 'label', anchor: 'start', bold: true });
    }
  }

  let bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const q of prims) {
    if (q.layer === 'pick') continue;
    if (q.k === 'line') bounds = polylineBounds([q.pts], bounds);
    else if (q.k === 'circle') bounds = polylineBounds([[q.c[0] - q.r, q.c[1] - q.r, q.c[0] + q.r, q.c[1] + q.r]], bounds);
    else if (q.k === 'text') { const w = (q.text.length * q.size * charW) / 2; bounds = polylineBounds([[q.p[0] - w, q.p[1] - q.size, q.p[0] + w, q.p[1] + q.size]], bounds); }
  }
  if (!Number.isFinite(bounds[0])) bounds = [0, 0, 100, 100];
  return { prims, views, dims, bounds, scale: k };
}

/** Back-frame helper for callers: convert a back-frame point to the back view's local model coords. */
export function backPoint(p: Vec2): P2 { return [p[0], p[1]]; }
