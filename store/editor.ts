/**
 * Central editor state (Zustand). The design document is immutable JSON; every edit produces a new
 * document and (optionally coalesced) history entry, which gives undo/redo for free.
 */
import { create } from 'zustand';
import type { Design, Layer, Selection } from '@/types/design';
import type { DesignPatch, EngineResult } from '@/types/engine';
import { createDefaultDesign } from '@/data/defaults';
import { caseStyles } from '@/data/case-styles';

const HISTORY_LIMIT = 120;
const COALESCE_MS = 700;

export type Category = 'phone' | 'style' | 'material' | 'construction' | 'appearance' | 'text' | 'images' | 'layers' | 'check' | 'export';

export interface ViewState {
  showPhone: boolean;
  exploded: boolean;
  wireframe: boolean;
  autoRotate: boolean;
  printPreview: boolean;
  showHelpers: boolean;
}

interface EditorState {
  design: Design;
  past: Design[];
  future: Design[];
  lastKey: string | null;
  lastAt: number;
  selection: Selection;
  hovered: string | null;
  category: Category;
  view: ViewState;
  cameraPreset: { name: string; nonce: number } | null;
  geometry: EngineResult | null;
  geometryStatus: 'idle' | 'working' | 'error';
  geometryError: string | null;
  projectId: string | null;
  dirty: boolean;
  savedAt: number | null;

  update: (fn: (d: Design) => Design, coalesceKey?: string) => void;
  applyPatch: (p: DesignPatch) => void;
  updateLayer: (id: string, values: Partial<Layer>, coalesceKey?: string) => void;
  addLayer: (layer: Layer) => void;
  removeLayer: (id: string) => void;
  duplicateLayer: (id: string) => void;
  moveLayer: (id: string, dir: -1 | 1) => void;
  setStyle: (style: Design['style']) => void;
  undo: () => void;
  redo: () => void;
  load: (d: Design, projectId?: string | null) => void;
  select: (s: Selection) => void;
  setHovered: (id: string | null) => void;
  setCategory: (c: Category) => void;
  setView: (v: Partial<ViewState>) => void;
  presetCamera: (name: string) => void;
  setGeometry: (g: EngineResult | null, status: EditorState['geometryStatus'], error?: string | null) => void;
  markSaved: (projectId: string) => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  design: createDefaultDesign(),
  past: [],
  future: [],
  lastKey: null,
  lastAt: 0,
  selection: null,
  hovered: null,
  category: 'phone',
  view: { showPhone: true, exploded: false, wireframe: false, autoRotate: false, printPreview: false, showHelpers: true },
  cameraPreset: null,
  geometry: null,
  geometryStatus: 'idle',
  geometryError: null,
  projectId: null,
  dirty: false,
  savedAt: null,

  update: (fn, coalesceKey) => {
    const { design, past, lastKey, lastAt } = get();
    const next = fn(design);
    if (next === design) return;
    const now = Date.now();
    const coalesce = coalesceKey && coalesceKey === lastKey && now - lastAt < COALESCE_MS;
    set({
      design: next,
      past: coalesce ? past : [...past, design].slice(-HISTORY_LIMIT),
      future: [],
      lastKey: coalesceKey ?? null,
      lastAt: now,
      dirty: true,
    });
  },

  applyPatch: (p) => {
    const { update } = get();
    if (p.kind === 'params') update((d) => ({ ...d, params: { ...d.params, ...p.values } }));
    else if (p.kind === 'construction')
      update((d) => ({ ...d, construction: { ...d.construction, ...p.values, relief: { ...d.construction.relief, ...(p.values.relief ?? {}) } } }));
    else update((d) => ({ ...d, layers: d.layers.map((l) => (l.id === p.id ? ({ ...l, ...p.values } as Layer) : l)) }));
  },

  updateLayer: (id, values, key) =>
    get().update((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...values } as Layer) : l)) }), key ? `${id}:${key}` : undefined),

  addLayer: (layer) => {
    get().update((d) => ({ ...d, layers: [...d.layers, layer] }));
    set({ selection: { kind: 'layer', id: layer.id }, category: layer.type === 'text' ? 'text' : 'images' });
  },

  removeLayer: (id) => {
    get().update((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) }));
    const s = get().selection;
    if (s?.kind === 'layer' && s.id === id) set({ selection: null });
  },

  duplicateLayer: (id) => {
    const l = get().design.layers.find((x) => x.id === id);
    if (!l) return;
    const copy = { ...l, id: `${l.id.split('_')[0]}_${Math.random().toString(36).slice(2, 9)}`, name: `${l.name} copy`, position: [l.position[0] + 4, l.position[1] - 4] as [number, number] };
    get().addLayer(copy as Layer);
  },

  moveLayer: (id, dir) =>
    get().update((d) => {
      const i = d.layers.findIndex((l) => l.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.layers.length) return d;
      const layers = [...d.layers];
      [layers[i], layers[j]] = [layers[j], layers[i]];
      return { ...d, layers };
    }),

  setStyle: (style) => {
    const def = caseStyles.find((s) => s.id === style);
    get().update((d) => ({ ...d, style, params: { ...d.params, pattern: 'none', cornerReinforcement: 0, magnetRecessDepth: 0, ...def?.defaults } }));
  },

  undo: () => {
    const { past, design, future } = get();
    if (!past.length) return;
    set({ design: past[past.length - 1], past: past.slice(0, -1), future: [design, ...future], lastKey: null, dirty: true });
  },
  redo: () => {
    const { past, design, future } = get();
    if (!future.length) return;
    set({ design: future[0], future: future.slice(1), past: [...past, design], lastKey: null, dirty: true });
  },

  load: (d, projectId = null) => set({ design: d, past: [], future: [], selection: null, projectId, dirty: false, lastKey: null }),
  select: (selection) => set({ selection }),
  setHovered: (hovered) => set({ hovered }),
  setCategory: (category) => set({ category }),
  setView: (v) => set({ view: { ...get().view, ...v } }),
  presetCamera: (name) => set({ cameraPreset: { name, nonce: Date.now() } }),
  setGeometry: (geometry, geometryStatus, geometryError = null) =>
    set(geometry ? { geometry, geometryStatus, geometryError } : { geometryStatus, geometryError }),
  markSaved: (projectId) => set({ projectId, dirty: false, savedAt: Date.now() }),
}));
