'use client';
/**
 * Interactive SVG rendering of a composed drawing (paper mm, y up → SVG y down).
 * Zoom (wheel / buttons), pan (drag the background), fit, feature picking, clickable dimension labels,
 * draggable labels (view-only offsets), and a two-click measurement tool.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { DrawingDoc, PlacedDim, Prim, PrimLayer } from '@/engine/drawing/compose';
import { arrowPoints } from '@/engine/drawing/export/svg';
import { LAYER_STYLE, type DrawingTheme } from '@/engine/drawing/style';
import type { DrawingMeasurement } from '@/store/drawing';

export interface CanvasHandle { fit: () => void; zoom: (f: number) => void; reset: () => void; toScreen: (p: [number, number]) => [number, number] | null }

interface Props {
  doc: DrawingDoc;
  theme: DrawingTheme;
  grid: boolean;
  stale: boolean;
  fitKey: string;
  selectedFeature: string | null;
  highlightDims: Set<string>;
  editingDim: string | null;
  measure: boolean;
  measurements: DrawingMeasurement[];
  onPickFeature: (id: string | null) => void;
  onDimClick: (pd: PlacedDim) => void;
  onLabelDrag: (key: string, offset: [number, number]) => void;
  labelOffsets: Record<string, [number, number]>;
  onMeasure: (m: Omit<DrawingMeasurement, 'id'>) => void;
  /** interactive layer on top of the drawing; gets the scale and the paper position of the pointer */
  overlay?: (o: { u: number; toPaper: (x: number, y: number) => [number, number] }) => React.ReactNode;
}

type VB = { x: number; y: number; w: number; h: number };

const n = (v: number) => Math.round(v * 1000) / 1000;

export const DrawingCanvas = forwardRef<CanvasHandle, Props>(function DrawingCanvas(props, ref) {
  const { doc, theme, grid, stale, fitKey, selectedFeature, highlightDims, editingDim, measure, measurements } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [vb, setVb] = useState<VB>({ x: 0, y: -100, w: 200, h: 100 });
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [pendingPt, setPendingPt] = useState<[number, number] | null>(null);
  const drag = useRef<{ kind: 'pan' | 'label'; x0: number; y0: number; vb0: VB; key?: string; o0?: [number, number]; moved: boolean; pd?: PlacedDim; feature?: string | null } | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 600 }));
    ro.observe(el);
    setSize({ w: el.clientWidth || 800, h: el.clientHeight || 600 });
    return () => ro.disconnect();
  }, []);

  const fitTo = useCallback((b: DrawingDoc['bounds']) => {
    const pad = 8;
    const w = b[2] - b[0] + 2 * pad, h = b[3] - b[1] + 2 * pad;
    const aspect = size.w / Math.max(1, size.h);
    let W = w, Hh = h;
    if (W / Hh > aspect) Hh = W / aspect; else W = Hh * aspect;
    setVb({ x: (b[0] + b[2]) / 2 - W / 2, y: -(b[1] + b[3]) / 2 - Hh / 2, w: W, h: Hh });
  }, [size.w, size.h]);

  // fit when the mode / view set changes or the canvas is resized, not on every regeneration
  const boundsRef = useRef(doc.bounds);
  boundsRef.current = doc.bounds;
  useEffect(() => { fitTo(boundsRef.current); }, [fitKey, size.w, size.h, fitTo]);

  const pxPerMm = size.w / vb.w;
  const u = 1 / Math.max(pxPerMm, 1e-6);
  const toPaper = useCallback((cx: number, cy: number): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    const X = vb.x + ((cx - r.left) / r.width) * vb.w, Y = vb.y + ((cy - r.top) / r.height) * vb.h;
    return [X, -Y];
  }, [vb]);
  const toScreen = useCallback((p: [number, number]): [number, number] | null => {
    const el = svgRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [((p[0] - vb.x) / vb.w) * r.width, ((-p[1] - vb.y) / vb.h) * r.height];
  }, [vb]);
  const zoomAt = useCallback((f: number, cx?: number, cy?: number) => {
    setVb((v) => {
      const r = svgRef.current?.getBoundingClientRect();
      const fx = r && cx !== undefined ? (cx - r.left) / r.width : 0.5, fy = r && cy !== undefined ? (cy - r.top) / r.height : 0.5;
      const w = Math.min(4000, Math.max(4, v.w / f)), h = (w / v.w) * v.h;
      return { x: v.x + (v.w - w) * fx, y: v.y + (v.h - h) * fy, w, h };
    });
  }, []);
  useImperativeHandle(ref, () => ({ fit: () => fitTo(doc.bounds), zoom: (f) => zoomAt(f), reset: () => fitTo(doc.bounds), toScreen }), [doc.bounds, fitTo, zoomAt, toScreen]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // nearest vertex snapping for measurements (visible / section lines)
  const snap = useCallback((p: [number, number]): [number, number] => {
    let best = 2.5 * u * 6, q = p;
    for (const pr of doc.prims) {
      if (pr.k !== 'line' || (pr.layer !== 'visible' && pr.layer !== 'section' && pr.layer !== 'hidden')) continue;
      for (let i = 0; i < pr.pts.length; i += 2) {
        const d = Math.hypot(pr.pts[i] - p[0], pr.pts[i + 1] - p[1]);
        if (d < best) { best = d; q = [pr.pts[i], pr.pts[i + 1]]; }
      }
    }
    return q;
  }, [doc.prims, u]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as Element;
    const dimEl = target.closest('[data-dim-label]');
    if (dimEl && !measure) {
      const id = dimEl.getAttribute('data-dim-label')!;
      const pd = doc.dims.find((d) => `${d.view}:${d.dim.id}` === id);
      if (pd) {
        drag.current = { kind: 'label', x0: e.clientX, y0: e.clientY, vb0: vb, key: id, o0: props.labelOffsets[id] ?? [0, 0], moved: false, pd };
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        return;
      }
    }
    // pointer capture retargets pointerup to the <svg>, so remember what was under the pointer now
    const feature = target.closest('[data-feature]')?.getAttribute('data-feature') ?? null;
    drag.current = { kind: 'pan', x0: e.clientX, y0: e.clientY, vb0: vb, moved: false, feature };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const r = svgRef.current!.getBoundingClientRect();
    const dx = ((e.clientX - d.x0) / r.width) * d.vb0.w, dy = ((e.clientY - d.y0) / r.height) * d.vb0.h;
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 3) d.moved = true;
    if (!d.moved) return;
    if (d.kind === 'pan') setVb({ ...d.vb0, x: d.vb0.x - dx, y: d.vb0.y - dy });
    else if (d.key && d.o0) props.onLabelDrag(d.key, [n(d.o0[0] + dx), n(d.o0[1] - dy)]);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    if (d.kind === 'label' && d.pd) { props.onDimClick(d.pd); return; }
    const p = toPaper(e.clientX, e.clientY);
    if (measure) {
      const q = snap(p);
      if (!pendingPt) setPendingPt(q);
      else {
        const v = doc.views.find((vv) => q[0] >= vv.bbox[0] - 15 && q[0] <= vv.bbox[2] + 15 && q[1] >= vv.bbox[1] - 15 && q[1] <= vv.bbox[3] + 15);
        props.onMeasure({ view: v?.id ?? '', a: pendingPt, b: q, scale: v?.scale ?? doc.scale });
        setPendingPt(null);
      }
      return;
    }
    props.onPickFeature(d.feature ?? null);
  };

  // ---- rendering ----
  const strokeFor = (layer: PrimLayer) => {
    const st = LAYER_STYLE[layer];
    const px: Partial<Record<PrimLayer, number>> = { visible: 1.35, section: 1.8, hidden: 0.9, center: 0.7, hatch: 0.55, dim: 0.75, phone: 0.8, frame: 1.4, title: 0.9, construction: 0.8, highlight: 3, conflict: 2.2 };
    const color: Partial<Record<PrimLayer, string>> = { visible: theme.ink, section: theme.ink, hidden: theme.muted, center: theme.muted, hatch: theme.hatch, dim: theme.reference, phone: theme.phone, construction: theme.muted, highlight: theme.accent, conflict: theme.bad, frame: theme.ink, title: theme.ink, label: theme.ink, text: theme.ink };
    return { stroke: color[layer] ?? theme.ink, sw: (px[layer] ?? 1) * u, dash: st.dash ? st.dash.map((v) => Math.max(v, v * 2.6 * u * 2)).join(' ') : undefined };
  };
  const layerPaths = useMemo(() => {
    const by = new Map<PrimLayer, string[]>();
    for (const q of doc.prims) {
      if (q.dimId || q.layer === 'pick') continue;
      if (q.k === 'line') {
        let s = '';
        for (let i = 0; i < q.pts.length; i += 2) s += `${i ? 'L' : 'M'}${n(q.pts[i])} ${n(-q.pts[i + 1])}`;
        (by.get(q.layer) ?? by.set(q.layer, []).get(q.layer)!).push(s);
      } else if (q.k === 'circle') {
        const { c, r } = q;
        (by.get(q.layer) ?? by.set(q.layer, []).get(q.layer)!).push(`M${n(c[0] - r)} ${n(-c[1])}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`);
      } else if (q.k === 'arrow') {
        const pts = arrowPoints(q.tip, q.dir, q.size);
        (by.get(q.layer) ?? by.set(q.layer, []).get(q.layer)!).push(`M${pts.map(([x, y]) => `${n(x)} ${n(-y)}`).join('L')}Z`);
      }
    }
    return by;
  }, [doc.prims]);
  const texts = useMemo(() => doc.prims.filter((q): q is Extract<Prim, { k: 'text' }> => q.k === 'text' && !q.dimId), [doc.prims]);
  const picks = useMemo(() => doc.prims.filter((q): q is Extract<Prim, { k: 'line' }> => q.k === 'line' && q.layer === 'pick'), [doc.prims]);
  const dimGroups = useMemo(() => {
    const g = new Map<string, Prim[]>();
    for (const q of doc.prims) if (q.dimId && q.k !== 'circle') {
      const key = `${q.view ?? ''}:${q.dimId}`;
      (g.get(key) ?? g.set(key, []).get(key)!).push(q);
    }
    return g;
  }, [doc.prims]);

  const gridPath = useMemo(() => {
    if (!grid) return '';
    const step = vb.w > 600 ? 50 : vb.w > 150 ? 10 : 5;
    let s = '';
    for (let x = Math.floor(vb.x / step) * step; x <= vb.x + vb.w; x += step) s += `M${x} ${vb.y}V${vb.y + vb.h}`;
    for (let y = Math.floor(vb.y / step) * step; y <= vb.y + vb.h; y += step) s += `M${vb.x} ${y}H${vb.x + vb.w}`;
    return s;
  }, [grid, vb]);

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden" style={{ background: theme.paper, cursor: measure ? 'crosshair' : drag.current?.kind === 'pan' ? 'grabbing' : 'default' }}>
      <svg ref={svgRef} role="img" aria-label="Engineering drawing" width="100%" height="100%" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} style={{ touchAction: 'none', userSelect: 'none', display: 'block' }}>
        {grid && <path d={gridPath} stroke={theme.grid} strokeWidth={u} fill="none" />}
        <g style={{ opacity: stale ? 0.45 : 1, transition: 'opacity 160ms' }}>
          {/* invisible per-view frames: stable test ids / accessible names (CONTRACT.md `drawing-view-panel-<viewId>`) */}
          {doc.views.map((v) => {
            const [x0, y0, x1, y1] = v.bbox;
            return <rect key={`vp-${v.id}`} data-testid={`drawing-view-panel-${v.id}`} aria-label={v.label} x={Math.min(x0, x1)} y={-Math.max(y0, y1)} width={Math.abs(x1 - x0)} height={Math.abs(y1 - y0)} fill="none" stroke="none" pointerEvents="none" />;
          })}
          {picks.map((q, i) => {
            let d = '';
            for (let j = 0; j < q.pts.length; j += 2) d += `${j ? 'L' : 'M'}${n(q.pts[j])} ${n(-q.pts[j + 1])}`;
            const sel = q.featureId === selectedFeature;
            return <path key={`p${i}`} d={d + 'Z'} data-feature={q.featureId} fill={sel ? theme.accent : theme.driving} fillOpacity={sel ? 0.12 : 0.0001} stroke="none" style={{ cursor: 'pointer' }}>
              <title>{q.featureId}</title>
            </path>;
          })}
          {[...layerPaths.entries()].map(([layer, ds]) => {
            const s = strokeFor(layer);
            const filled = doc.prims.some((q) => q.k === 'arrow' && q.layer === layer && !q.dimId);
            return <path key={layer} data-layer={layer} d={ds.join('')} stroke={s.stroke} strokeWidth={s.sw} strokeDasharray={s.dash} fill={filled ? s.stroke : 'none'} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />;
          })}
          {texts.map((q, i) => (
            <text key={`t${i}`} x={q.p[0]} y={-q.p[1]} fontSize={q.size} textAnchor={q.anchor} fontWeight={q.bold ? 700 : 500} fill={theme.ink} pointerEvents="none"
              transform={q.rot ? `rotate(${-q.rot} ${q.p[0]} ${-q.p[1]})` : undefined} style={{ fontFamily: 'Inter, Helvetica, Arial, sans-serif', letterSpacing: '0.02em' }}>{q.text}</text>
          ))}
          {doc.dims.map((pd) => {
            const d = pd.dim;
            const prims = dimGroups.get(`${pd.view}:${d.id}`) ?? [];
            const hl = highlightDims.has(d.id) || editingDim === d.id;
            const color = hl ? theme.accent : d.role === 'driving' ? theme.driving : theme.reference;
            const key = `${pd.view}:${d.id}`;
            let lines = '', arrows = '';
            const label = prims.find((q) => q.k === 'text') as Extract<Prim, { k: 'text' }> | undefined;
            for (const q of prims) {
              if (q.k === 'line') for (let i = 0; i < q.pts.length; i += 2) lines += `${i ? 'L' : 'M'}${n(q.pts[i])} ${n(-q.pts[i + 1])}`;
              else if (q.k === 'arrow') arrows += `M${arrowPoints(q.tip, q.dir, q.size).map(([x, y]) => `${n(x)} ${n(-y)}`).join('L')}Z`;
            }
            const [hx, hy] = pd.half;
            return (
              <g key={key} data-testid={`dim-${d.id}`} data-role={d.role} data-value={d.value} data-view={pd.view} aria-label={`${d.label} ${d.value} mm (${d.role})`}>
                <path d={lines} stroke={color} strokeWidth={(hl ? 1.1 : 0.7) * u} fill="none" pointerEvents="none" />
                <path d={arrows} fill={color} stroke="none" pointerEvents="none" />
                {label && (
                  <g data-dim-label={key} style={{ cursor: d.role === 'driving' ? 'pointer' : 'help' }}>
                    <rect x={pd.label[0] - hx} y={-pd.label[1] - hy} width={2 * hx} height={2 * hy} rx={0.8}
                      transform={pd.rot ? `rotate(${-pd.rot} ${pd.label[0]} ${-pd.label[1]})` : undefined}
                      fill={d.role === 'driving' ? color : 'transparent'} fillOpacity={d.role === 'driving' ? (hl ? 0.18 : 0.08) : 0} stroke={d.role === 'driving' ? color : 'none'} strokeOpacity={0.35} strokeWidth={0.6 * u} />
                    <text x={label.p[0]} y={-label.p[1]} fontSize={label.size} textAnchor="middle" fill={color} fontWeight={d.role === 'driving' ? 650 : 500}
                      transform={label.rot ? `rotate(${-label.rot} ${label.p[0]} ${-label.p[1]})` : undefined} style={{ fontFamily: 'Inter, Helvetica, Arial, sans-serif', fontVariantNumeric: 'tabular-nums' }}>{label.text}</text>
                    <title>{d.label}: {d.value} mm — {d.role === 'driving' ? `click to edit (${d.binding?.changes ?? ''})` : d.readOnlyReason}</title>
                  </g>
                )}
              </g>
            );
          })}
          {measurements.map((m) => {
            const dist = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) / (m.scale || 1);
            return (
              <g key={m.id} data-testid="drawing-measurement" data-value={dist.toFixed(3)} pointerEvents="none">
                <path d={`M${m.a[0]} ${-m.a[1]}L${m.b[0]} ${-m.b[1]}`} stroke={theme.accent} strokeWidth={1.2 * u} strokeDasharray={`${4 * u} ${2 * u}`} />
                <circle cx={m.a[0]} cy={-m.a[1]} r={2.5 * u} fill={theme.accent} /><circle cx={m.b[0]} cy={-m.b[1]} r={2.5 * u} fill={theme.accent} />
                <text x={(m.a[0] + m.b[0]) / 2} y={-(m.a[1] + m.b[1]) / 2 - 1.2} fontSize={2.6} textAnchor="middle" fill={theme.accent} fontWeight={700}>{dist.toFixed(2)} mm</text>
              </g>
            );
          })}
          {!measure && props.overlay?.({ u, toPaper })}
          {pendingPt && <circle cx={pendingPt[0]} cy={-pendingPt[1]} r={3 * u} fill={theme.accent} pointerEvents="none" />}
        </g>
      </svg>
    </div>
  );
});
