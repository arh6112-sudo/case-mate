'use client';
/**
 * UI helpers for camera openings: the synchronous camera layout for the current design, polygon distance /
 * containment for picking and for the "remaining material" read-outs, and design-path builders.
 *
 * The layout always comes from engine/camera/layout.ts (resolveCameraLayout), so the panel, the 3D overlay and
 * the engine's cut geometry describe the same openings. When the worker has returned geometry for the current
 * revision, EngineResult.camera (the identical object computed in the worker) is preferred.
 */
import { useMemo } from 'react';
import { useEditor } from '@/store/editor';
import {  findMaterial, findPhone, findPrinter , phoneOf } from '@/data/registry';
import { resolveCameraLayout } from '@/engine/camera/layout';
import type { CameraLayoutResult, CameraOpening, CameraOpeningField, Vec2 } from '@/types/camera';

export function useCameraLayout(): CameraLayoutResult {
  const design = useEditor((s) => s.design);
  const engine = useEditor((s) => s.geometry?.camera);
  const current = useEditor((s) => s.geometryRevision >= s.designRevision);
  return useMemo(() => {
    if (engine && current) return engine;
    return resolveCameraLayout(design, phoneOf(design), findMaterial(design.materialId), findPrinter(design.printerId));
  }, [design, engine, current]);
}

/** 'cam:lens-1' → 'lens-1'; combined openings have no single component (null). */
export function componentIdOf(o: Pick<CameraOpening, 'id' | 'kind' | 'componentIds'>): string | null {
  if (o.kind === 'combined') return null;
  return o.componentIds[0] ?? (o.id.startsWith('cam:') ? o.id.slice(4) : o.id);
}

export const overridePath = (componentId: string, field?: string) => `camera.openings.${componentId}${field ? `.${field}` : ''}`;

/** Design path + value for one opening field (offsets are stored as one [u, v] tuple). */
export function fieldWrite(componentId: string, field: CameraOpeningField, value: number, currentOffset: Vec2): { path: string; value: unknown } {
  if (field === 'offsetU') return { path: overridePath(componentId, 'offset'), value: [value, currentOffset[1]] };
  if (field === 'offsetV') return { path: overridePath(componentId, 'offset'), value: [currentOffset[0], value] };
  return { path: overridePath(componentId, field), value };
}

/** Schema limits per field (types/design.ts cameraOpeningOverrideSchema); geometric limits come from cameraFieldRange. */
export const FIELD_LIMITS: Record<CameraOpeningField, { min: number; max: number; step: number; unit: string; label: string }> = {
  diameter: { min: 1, max: 60, step: 0.05, unit: 'mm', label: 'Opening diameter' },
  width: { min: 1, max: 90, step: 0.05, unit: 'mm', label: 'Opening width' },
  height: { min: 1, max: 120, step: 0.05, unit: 'mm', label: 'Opening height' },
  clearance: { min: 0.05, max: 3, step: 0.05, unit: 'mm', label: 'Clearance' },
  offsetU: { min: -5, max: 5, step: 0.05, unit: 'mm', label: 'Offset across (u)' },
  offsetV: { min: -5, max: 5, step: 0.05, unit: 'mm', label: 'Offset along (v)' },
  rotation: { min: -180, max: 180, step: 1, unit: '°', label: 'Rotation' },
  cornerRadius: { min: 0, max: 30, step: 0.1, unit: 'mm', label: 'Corner radius' },
  protection: { min: 0, max: 3, step: 0.05, unit: 'mm', label: 'Protection height' },
  surroundWidth: { min: 0, max: 4, step: 0.05, unit: 'mm', label: 'Surround width' },
};

// ---------------------------------------------------------------- polygon helpers (back frame, mm)

function segDist(p: Vec2, a: Vec2, b: Vec2) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

export function pointInPolygon(p: Vec2, poly: Vec2[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}

export function distanceToPolygon(p: Vec2, poly: Vec2[]) {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) d = Math.min(d, segDist(p, poly[j], poly[i]));
  return d;
}

/** Boundary-to-boundary distance between two outlines; negative when they overlap. */
export function outlineGap(a: Vec2[], b: Vec2[]) {
  if (!a.length || !b.length) return Infinity;
  if (a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a))) return -1;
  let d = Infinity;
  for (const p of a) d = Math.min(d, distanceToPolygon(p, b));
  for (const p of b) d = Math.min(d, distanceToPolygon(p, a));
  return d;
}

/** Nearest neighbouring opening and the material left between them. */
export function nearestNeighbour(o: CameraOpening, all: CameraOpening[]): { id: string; gap: number; centerDistance: number } | null {
  let best: { id: string; gap: number; centerDistance: number } | null = null;
  for (const other of all) {
    if (other.id === o.id) continue;
    const gap = outlineGap(o.outline, other.outline);
    if (!best || gap < best.gap) best = { id: other.id, gap, centerDistance: Math.hypot(o.center[0] - other.center[0], o.center[1] - other.center[1]) };
  }
  return best;
}

/** The opening under a back-frame point (inside its outline, else the nearest within `tol` mm). */
export function openingAt(p: Vec2, openings: CameraOpening[], tol = 2): CameraOpening | null {
  const inside = openings.filter((o) => pointInPolygon(p, o.outline));
  if (inside.length) return inside.sort((a, b) => a.width * a.height - b.width * b.height)[0];
  let best: CameraOpening | null = null, bd = tol;
  for (const o of openings) {
    const d = o.surround?.outline?.length && pointInPolygon(p, o.surround.outline) ? 0 : distanceToPolygon(p, o.outline);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

export const OPENING_KIND_LABEL: Record<CameraOpening['kind'], string> = {
  module: 'Camera module', lens: 'Lens', flash: 'Flash', sensor: 'Sensor', microphone: 'Microphone', combined: 'Combined opening',
};

export function openingLabel(o: CameraOpening) {
  const n = o.id.match(/-(\d+)$/)?.[1];
  return `${OPENING_KIND_LABEL[o.kind]}${n && o.kind !== 'module' ? ` ${n}` : ''}`;
}
