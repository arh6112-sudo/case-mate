/**
 * Multipart view state and component edits. View state (exploded, isolation, hidden parts, selection) never touches the
 * design; component edits go through the editor's undoable `update` and are rejected when they would break the assembly.
 */
import { create } from 'zustand';
import type { AssemblyResult } from '@/types/assembly';
import type { ComponentOverride, Design } from '@/types/design';
import { useEditor } from './editor';

export type AssemblyShow = 'all' | 'body' | 'components' | 'isolate';

interface AssemblyViewState {
  exploded: boolean;
  show: AssemblyShow;
  /** component id shown alone when show = 'isolate' */
  isolate: string | null;
  hidden: string[];
  selected: string | null;
  /** draw the mating interfaces (pockets and flanges) highlighted */
  inspect: boolean;
  /** why the last component edit was undone */
  notice: string | null;
  set: (p: Partial<Omit<AssemblyViewState, 'set' | 'toggleHidden'>>) => void;
  toggleHidden: (id: string) => void;
}

export const useAssemblyView = create<AssemblyViewState>((set, get) => ({
  exploded: false, show: 'all', isolate: null, hidden: [], selected: null, inspect: false, notice: null,
  set: (p) => set(p),
  toggleHidden: (id) => set({ hidden: get().hidden.includes(id) ? get().hidden.filter((h) => h !== id) : [...get().hidden, id] }),
}));

/** Is a component (by id; the body is 'main-body') drawn in the current view mode? */
export function componentVisible(id: string, s: Pick<AssemblyViewState, 'show' | 'isolate' | 'hidden'>): boolean {
  if (s.hidden.includes(id)) return false;
  if (s.show === 'body') return id === 'main-body';
  if (s.show === 'components') return id !== 'main-body';
  if (s.show === 'isolate') return id === s.isolate;
  return true;
}

/**
 * Why an edit of component `id` must be undone, or null when the new assembly is acceptable. An edit is rejected when
 * the edited component (or one that existed before) disappears or fails validation, so the last valid assembly stays.
 */
export function rejectEdit(prev: AssemblyResult | undefined, next: AssemblyResult | undefined, id: string): string | null {
  if (!next) return 'The parts could not be generated with this value.';
  const before = new Map((prev?.components ?? []).map((c) => [c.id, c]));
  const after = new Map(next.components.map((c) => [c.id, c]));
  if (before.has(id) && !after.has(id)) {
    const why = next.unavailable.find((u) => u.id === id)?.reason;
    // switching a part off on purpose is not a failure
    if (!why || why === 'Kept in the main body.' || why === 'Kept in the camera plate.') return null;
    return why;
  }
  for (const c of next.components) {
    if (c.status !== 'fail') continue;
    const was = before.get(c.id);
    if (!was || was.status !== 'fail') return `${c.name}: ${c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ')}`;
  }
  for (const [k, c] of before) if (k !== id && !after.has(k)) return `${c.name} would no longer fit next to it.`;
  return null;
}

let pending = 0;
/**
 * Applies a component override as one undo step, waits for the regenerated geometry and reverts the override (only that
 * component's entry) when rejectEdit finds a problem. Rapid edits of the same field coalesce; only the newest is judged.
 */
export function editComponent(id: string, patch: Partial<ComponentOverride>, coalesce = true): void {
  const ed = useEditor.getState();
  const prevResult = ed.geometry?.assembly;
  const prevOverride = ed.design.assembly?.components?.[id];
  const ticket = ++pending;
  ed.update((d: Design) => {
    const a = d.assembly ?? { enabled: true, components: {} };
    const cur = a.components?.[id] ?? {};
    return { ...d, assembly: { ...a, components: { ...a.components, [id]: { ...cur, ...patch } } } };
  }, coalesce ? `assembly:${id}:${Object.keys(patch).join(',')}` : undefined);
  useAssemblyView.getState().set({ notice: null });
  const rev = useEditor.getState().designRevision;
  let started = false;
  const unsub = useEditor.subscribe((s) => {
    if (s.geometryStatus === 'working') { started = true; return; }
    // a failed generation keeps the older geometry (and its revision): it is still the answer to this edit
    if (s.geometryRevision < rev && !(started && s.geometryStatus === 'error')) return;
    unsub();
    if (ticket !== pending) return;
    const why = s.geometryStatus === 'error' ? s.geometryError ?? 'Generation failed.' : rejectEdit(prevResult, s.geometry?.assembly, id);
    if (!why) return;
    s.update((d) => {
      const a = d.assembly;
      if (!a) return d;
      const components = { ...a.components };
      if (prevOverride) components[id] = prevOverride; else delete components[id];
      return { ...d, assembly: { ...a, components } };
    });
    useAssemblyView.getState().set({ notice: `Change undone. ${why}` });
  });
}

export function setMultipartEnabled(enabled: boolean) {
  useEditor.getState().update((d) => ({ ...d, assembly: { components: {}, ...d.assembly, enabled } }));
  useAssemblyView.getState().set({ selected: null, notice: null, show: 'all', isolate: null });
}
