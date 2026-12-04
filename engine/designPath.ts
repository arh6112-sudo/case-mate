/**
 * Design paths: the single way dimension edits and generic controls address a design value.
 *
 *   'params.wall'                         'fit.clearanceX'
 *   'construction.relief.margin'          'camera.openings.lens-1.diameter'
 *   'camera.openings.lens-1.offset.0'     (array index)
 *
 * setDesignValue returns a NEW, schema-validated design (immutability keeps undo/redo correct).
 * `undefined` removes the key (e.g. reset a per-opening override back to the global value);
 * empty override objects are pruned so a reset design is identical to one that was never edited.
 */
import { designSchema, type Design } from '@/types/design';

export type DesignPath = string;

const seg = (path: DesignPath) => path.split('.').map((s) => (/^\d+$/.test(s) ? Number(s) : s));

export function getDesignValue(design: Design, path: DesignPath): unknown {
  let cur: unknown = design;
  for (const k of seg(path)) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string | number, unknown>)[k];
  }
  return cur;
}

function setIn(obj: unknown, keys: (string | number)[], value: unknown): unknown {
  const [k, ...rest] = keys;
  const base: Record<string | number, unknown> | unknown[] = Array.isArray(obj)
    ? [...obj]
    : obj && typeof obj === 'object' ? { ...(obj as Record<string, unknown>) } : typeof k === 'number' ? [] : {};
  const b = base as Record<string | number, unknown>;
  if (!rest.length) {
    if (value === undefined && !Array.isArray(base)) delete b[k];
    else b[k] = value;
  } else {
    const child = setIn(b[k], rest, value);
    const empty = child && typeof child === 'object' && !Array.isArray(child) && Object.keys(child).length === 0;
    if (empty && value === undefined && !Array.isArray(base)) delete b[k];
    else b[k] = child;
  }
  return base;
}

export type SetResult = { ok: true; design: Design } | { ok: false; error: string };

/** Immutable set + full schema validation. Never throws. */
export function setDesignValue(design: Design, path: DesignPath, value: unknown): SetResult {
  const next = setIn(design, seg(path), value);
  const parsed = designSchema.safeParse(next);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `${issue.path.join('.') || path}: ${issue.message}` };
  }
  return { ok: true, design: parsed.data };
}
