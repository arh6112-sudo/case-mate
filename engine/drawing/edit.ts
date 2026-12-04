/**
 * Direct dimension editing: turns "the user typed X mm into this dimension" into ONE design edit.
 *
 * The edit is committed through store.setValue(path, value) — the single validated edit path (schema check +
 * camera conflict guard + one undo step). This module only converts the displayed value to the bound parameter
 * and checks the dimension's own range first, so the user gets a precise message with the allowed limit.
 *
 * Per-opening camera edits are written as ONE replacement of `design.camera` that also switches the camera to
 * individual adjustment (`adjust: 'individual'`), so a single undo step reverts both. Offsets are written as a
 * complete [u, v] tuple. Editing an opening's clearance removes its explicit size overrides (size would otherwise
 * take precedence over clearance and the edit would have no visible effect).
 */
import type { CameraDesign, CameraOpeningOverride, Design } from '@/types/design';
import type { DimensionDef } from '@/types/drawing';

export type EditPlan = { ok: true; path: string; value: unknown; param: number } | { ok: false; error: string; limit?: number };

export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.').replace(/\s*mm$/i, '').replace(/^[⌀ØR]\s*/, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export function planDimensionEdit(design: Design, dim: DimensionDef, displayed: number): EditPlan {
  if (dim.role !== 'driving' || !dim.binding) return { ok: false, error: dim.readOnlyReason ?? 'This is a reference dimension and cannot be edited.' };
  if (!Number.isFinite(displayed)) return { ok: false, error: 'Enter a number in millimetres.' };
  const { range, scale, offset, path } = dim.binding;
  const tol = 0.5 * 10 ** -dim.precision;
  if (displayed < range.min - tol || displayed > range.max + tol) {
    const limit = displayed < range.min ? range.min : range.max;
    const why = range.reason ? ` (${range.reason})` : '';
    return { ok: false, error: `${dim.label} must be between ${range.min.toFixed(dim.precision)} and ${range.max.toFixed(dim.precision)} mm${why}.`, limit };
  }
  const param = Math.round(((displayed - offset) / scale) * 1e4) / 1e4;
  const m = /^camera\.openings\.([^.]+)\.(.+)$/.exec(path);
  if (!m) return { ok: true, path, value: param, param };
  const [, cid, field] = m;
  const cam: CameraDesign = structuredClone(design.camera ?? { adjust: 'global', openings: {}, combined: [] });
  cam.adjust = 'individual';
  const o: CameraOpeningOverride = { ...(cam.openings[cid] ?? {}) };
  if (field === 'offset.0' || field === 'offset.1') {
    const cur = o.offset ?? [0, 0];
    o.offset = field === 'offset.0' ? [param, cur[1]] : [cur[0], param];
  } else {
    (o as Record<string, unknown>)[field] = param;
    if (field === 'clearance') { delete o.diameter; delete o.width; delete o.height; }
  }
  cam.openings = { ...cam.openings, [cid]: o };
  return { ok: true, path: 'camera', value: cam, param };
}
