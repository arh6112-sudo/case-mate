/**
 * Values typed into the 2D drawing. The edit goes through the editor's single validated path (schema, camera conflicts,
 * release state, one undo step). Some limits are only known once the case has been rebuilt, so the new geometry is judged
 * as well: when a check fails that did not fail before, the edit is undone and the reason shown. The last valid design stays.
 */
import { create } from 'zustand';
import type { EngineResult } from '@/types/engine';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { useEditor } from './editor';

export const useDimensionEdit = create<{ notice: string | null }>(() => ({ notice: null }));

/** Problems of a design: failed checks, and whatever blocks its export. Keyed, because the texts contain measurements. */
function problems(r: EngineResult | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!r) return out;
  for (const c of r.checks) if (c.status === 'fail') out.set(c.id, `${c.label}: ${c.detail}`);
  if (!out.size && exportBlockers(r).length) out.set('export', exportBlockers(r)[0]);
  return out;
}

/** Why the rebuilt case is not acceptable, or null. Problems that were there before the edit do not count against it. */
export function rejectDimensionEdit(prev: EngineResult | null, next: EngineResult | null): string | null {
  if (!next) return 'The case could not be generated with this value.';
  const before = problems(prev);
  for (const [id, text] of problems(next)) if (!before.has(id)) return text;
  return null;
}

let latest = 0;
/** Returns an error for a value refused at once; null when accepted (it may still be undone after the rebuild). */
export function applyDimensionEdit(path: string, value: unknown, key: string): string | null {
  const before = useEditor.getState();
  const r = before.setValue(path, value, key);
  if (!r.ok) return r.error + (r.limit !== undefined ? ` Nearest allowed: ${r.limit} mm.` : '');
  const rev = useEditor.getState().designRevision;
  if (rev === before.designRevision) return null;
  useDimensionEdit.setState({ notice: null });
  const ticket = ++latest;
  let started = false; // an error status from before this edit must not be taken for its result
  const unsub = useEditor.subscribe((s) => {
    if (ticket !== latest || s.designRevision !== rev) { unsub(); return; } // edited further, undone or another design loaded
    if (s.geometryStatus === 'working') { started = true; return; }
    if (s.geometryRevision < rev && !(started && s.geometryStatus === 'error')) return;
    unsub();
    const why = s.geometryStatus === 'error' ? s.geometryError ?? 'The case could not be generated.' : rejectDimensionEdit(before.geometry, s.geometry);
    if (!why) return;
    s.undo();
    useEditor.setState({ future: before.future }); // a rejected value cannot come back through redo
    useDimensionEdit.setState({ notice: `Change undone. ${why}` });
  });
  return null;
}
