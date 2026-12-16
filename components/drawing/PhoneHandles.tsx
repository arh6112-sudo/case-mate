'use client';
/**
 * Handles on the drawing of a custom phone (engine/drawing/handles.ts): drag to move, pull the corner dot to resize, arrow
 * keys for 0.1 mm steps. While dragging only an outline moves; letting go makes one checked edit, one undo step.
 */
import { useRef, useState } from 'react';
import type { PlacedView } from '@/engine/drawing/compose';
import type { DragMode, PhoneHandle } from '@/engine/drawing/handles';
import { project, VIEWS } from '@/engine/drawing/views';
import type { PhoneProfile } from '@/types/profiles';

interface Props {
  phone: PhoneProfile; handles: PhoneHandle[]; views: PlacedView[];
  /** the handles of an edited phone: the moving outline is the result of the edit itself */
  rebuild: (p: PhoneProfile) => PhoneHandle[];
  /** paper mm per screen pixel */
  u: number;
  toPaper: (x: number, y: number) => [number, number];
  color: string; paper: string; disabled: boolean;
  onEdit: (h: PhoneHandle, right: number, up: number, mode: DragMode) => void;
}

export function PhoneHandles({ phone, handles, rebuild, views, u, toPaper, color, paper, disabled, onEdit }: Props) {
  const start = useRef<[number, number] | null>(null);
  /** the part reached with the keyboard or touched last: marked by its own outline instead of the browser's box */
  const [focus, setFocus] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; mode: DragMode; by: [number, number] } | null>(null);
  const begin = (e: React.PointerEvent, h: PhoneHandle, mode: DragMode) => {
    if (e.button !== 0 || disabled) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    start.current = toPaper(e.clientX, e.clientY);
    setDrag({ id: h.id, mode, by: [0, 0] });
  };
  const move = (e: React.PointerEvent, h: PhoneHandle, scale: number) => {
    if (!start.current || drag?.id !== h.id) return;
    e.stopPropagation();
    const p = toPaper(e.clientX, e.clientY);
    const by: [number, number] = [(p[0] - start.current[0]) / scale, (p[1] - start.current[1]) / scale];
    if (h.axes === 'h') by[1] = 0; if (h.axes === 'v') by[0] = 0;
    setDrag({ ...drag, by });
  };
  const end = (e: React.PointerEvent, h: PhoneHandle) => {
    if (!start.current || drag?.id !== h.id) return;
    e.stopPropagation();
    start.current = null;
    const { by, mode } = drag;
    setDrag(null);
    if (Math.hypot(by[0], by[1]) >= 0.05) onEdit(h, by[0], by[1], mode);
  };
  const key = (e: React.KeyboardEvent, h: PhoneHandle) => {
    const step = e.shiftKey ? 1 : 0.1;
    const by = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, [number, number]>)[e.key];
    if (!by || disabled || (h.axes === 'h' && by[1]) || (h.axes === 'v' && by[0])) return;
    e.preventDefault(); e.stopPropagation();
    onEdit(h, by[0], by[1], 'move');
  };
  return (
    <g data-testid="phone-handles">
      {views.flatMap((v) => handles.filter((h) => h.view === v.view && v.id === v.view).map((h) => {
        const on = drag?.id === h.id ? drag : null;
        // what it would be after letting go: the same edit, so the outline shows the rounded result
        const next = on ? h.edit(phone, on.by[0], on.by[1], on.mode) : phone;
        const g = (on && rebuild(next).find((x) => x.id === h.id)) || h;
        const [s, t] = project(VIEWS[g.view], g.center);
        const k = v.scale, cx = v.origin[0] + s * k, cy = v.origin[1] + t * k, hx = g.half[0] * k, hy = g.half[1] * k;
        // the point to pull at: the lower right of the turned outline
        const round = !!g.ellipse && g.axes === 'both', px = g.axes === 'v' ? 0 : round ? hx * Math.SQRT1_2 : hx, py = g.axes === 'h' ? 0 : round ? hy * Math.SQRT1_2 : hy;
        const turned = g.rotation ? `rotate(${-g.rotation} ${cx} ${-cy})` : undefined, w = ((g.rotation ?? 0) * Math.PI) / 180;
        const dot: [number, number] = [cx + px * Math.cos(w) + py * Math.sin(w), -cy - px * Math.sin(w) + py * Math.cos(w)];
        const top = Math.hypot(hx * Math.sin(w), hy * Math.cos(w)) * (g.rotation ? 1.2 : 1);
        const common = { onPointerMove: (e: React.PointerEvent) => move(e, h, k), onPointerUp: (e: React.PointerEvent) => end(e, h), onPointerCancel: () => { start.current = null; setDrag(null); } };
        return (
          <g key={`${v.id}:${h.id}`} style={{ cursor: disabled ? 'progress' : 'move' }}>
            <rect data-testid={`handle-${h.id}`} tabIndex={0} role="button" aria-label={`${h.label}: ${h.text(next)}. Drag, or use the arrow keys.`} x={cx - hx} y={-cy - hy} width={2 * hx} height={2 * hy} transform={turned}
              rx={g.ellipse ? hx : Math.min(g.round * k, hx, hy)} ry={g.ellipse ? hy : Math.min(g.round * k, hx, hy)}
              fill={color} fillOpacity={on ? 0.22 : 0.07} stroke={color} strokeWidth={(on || focus === h.id ? 1.8 : 0.9) * u} onFocus={() => setFocus(h.id)} onBlur={() => setFocus(null)} style={{ outline: 'none' }} strokeDasharray={on || focus === h.id ? undefined : `${3 * u} ${2 * u}`}
              onPointerDown={(e) => begin(e, h, 'move')} onKeyDown={(e) => key(e, h)} {...common}><title>{h.label}: {h.text(next)}. Drag to move.</title></rect>
            <circle data-testid={`resize-${h.id}`} cx={dot[0]} cy={dot[1]} r={4.5 * u} fill={paper} stroke={color} strokeWidth={1.4 * u} style={{ cursor: h.axes === 'h' ? 'ew-resize' : h.axes === 'v' ? 'ns-resize' : 'nwse-resize' }}
              onPointerDown={(e) => begin(e, h, 'resize')} {...common}><title>Pull to resize</title></circle>
            {on && <text data-testid="handle-text" x={cx} y={-cy - top - 7 * u} textAnchor="middle" fontSize={12 * u} fontWeight={700} fill={color} stroke={paper} strokeWidth={3 * u} paintOrder="stroke" pointerEvents="none">{h.text(next)}</text>}
          </g>
        );
      }))}
    </g>
  );
}
