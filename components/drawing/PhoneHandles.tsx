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
  /** paper mm per screen pixel */
  u: number;
  toPaper: (x: number, y: number) => [number, number];
  color: string; paper: string; disabled: boolean;
  onEdit: (h: PhoneHandle, right: number, up: number, mode: DragMode) => void;
}

export function PhoneHandles({ phone, handles, views, u, toPaper, color, paper, disabled, onEdit }: Props) {
  const start = useRef<[number, number] | null>(null);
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
        const [s, t] = project(VIEWS[h.view], h.center);
        const k = v.scale, cx = v.origin[0] + (s + (on?.mode === 'move' ? on.by[0] : 0)) * k, cy = v.origin[1] + (t + (on?.mode === 'move' ? on.by[1] : 0)) * k;
        const grow: [number, number] = on?.mode !== 'resize' ? [0, 0] : h.axes === 'h' ? [on.by[0], 0] : h.axes === 'v' ? [0, -on.by[1]] : h.round * 2 >= Math.max(...h.half) * 2 - 0.01 && h.half[0] === h.half[1] ? [Math.max(on.by[0], -on.by[1]), Math.max(on.by[0], -on.by[1])] : [on.by[0], -on.by[1]];
        const hx = Math.max(0.2, h.half[0] + grow[0]) * k, hy = Math.max(0.2, h.half[1] + grow[1]) * k;
        const dot: [number, number] = h.axes === 'h' ? [cx + hx, -cy] : h.axes === 'v' ? [cx, -cy + hy] : h.half[0] === h.half[1] && h.round >= h.half[0] - 0.01 ? [cx + hx * Math.SQRT1_2, -cy + hy * Math.SQRT1_2] : [cx + hx, -cy + hy];
        const common = { onPointerMove: (e: React.PointerEvent) => move(e, h, k), onPointerUp: (e: React.PointerEvent) => end(e, h), onPointerCancel: () => { start.current = null; setDrag(null); } };
        return (
          <g key={`${v.id}:${h.id}`} style={{ cursor: disabled ? 'progress' : 'move' }}>
            <rect data-testid={`handle-${h.id}`} tabIndex={0} role="button" aria-label={`${h.label}: ${h.text(next)}. Drag, or use the arrow keys.`} x={cx - hx} y={-cy - hy} width={2 * hx} height={2 * hy} rx={Math.min(h.round * k, hx, hy)}
              fill={color} fillOpacity={on ? 0.22 : 0.07} stroke={color} strokeWidth={(on ? 1.6 : 0.9) * u} strokeDasharray={on ? undefined : `${3 * u} ${2 * u}`}
              onPointerDown={(e) => begin(e, h, 'move')} onKeyDown={(e) => key(e, h)} {...common}><title>{h.label}: {h.text(next)}. Drag to move.</title></rect>
            <circle data-testid={`resize-${h.id}`} cx={dot[0]} cy={dot[1]} r={4.5 * u} fill={paper} stroke={color} strokeWidth={1.4 * u} style={{ cursor: h.axes === 'h' ? 'ew-resize' : h.axes === 'v' ? 'ns-resize' : 'nwse-resize' }}
              onPointerDown={(e) => begin(e, h, 'resize')} {...common}><title>Pull to resize</title></circle>
            {on && <text data-testid="handle-text" x={cx} y={-cy - hy - 7 * u} textAnchor="middle" fontSize={12 * u} fontWeight={700} fill={color} stroke={paper} strokeWidth={3 * u} paintOrder="stroke" pointerEvents="none">{h.text(next)}</text>}
          </g>
        );
      }))}
    </g>
  );
}
