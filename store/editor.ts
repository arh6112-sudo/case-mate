/**
 * Central editor state (Zustand). The design document is immutable JSON; every edit produces a new
 * document and (optionally coalesced) history entry, which gives undo/redo for free.
 */
import { create } from 'zustand';
import { DEFAULT_CAMERA_DESIGN, newDesignId, type Design, type Layer, type Selection } from '@/types/design';
import { findPhone } from '@/data/registry';
import { reconcileCameraDesign } from '@/engine/camera/layout';
import type { DesignPatch, EngineResult } from '@/types/engine';
import type { EditResult } from '@/types/drawing';
import { setDesignValue, type DesignPath } from '@/engine/designPath';
import { guardEdit } from '@/engine/validation/editGuard';
import { createDefaultDesign } from '@/data/defaults';
import { caseStyles } from '@/data/case-styles';
import type { CalibrationKind, CalibrationResult } from '@/engine/calibration';

const WORKSPACE_KEY = 'casestudio.workspace';
export function readWorkspace(): Workspace {
  try { return typeof window !== 'undefined' && window.localStorage.getItem(WORKSPACE_KEY) === 'advanced' ? 'advanced' : 'basic'; } catch { return 'basic'; }
}

/** Categories shown in Basic mode; Advanced Engineering mode shows all of them. */
export const DEFAULT_VIEW: ViewState = {
  showPhone: true, exploded: false, wireframe: false, autoRotate: false, printPreview: false, showHelpers: true, ghostPhone: false,
  lighting: 'neutral', exposure: 1, ortho: false, grid: false, section: { enabled: false, axis: 'x', pos: 0, flip: false }, measure: false, heatmap: 'none',
};

export const BASIC_CATEGORIES: Category[] = ['phone', 'style', 'material', 'construction', 'appearance', 'patterns', 'text', 'images', 'shapes', 'accessories', 'check', 'export'];

const HISTORY_LIMIT = 120;
const COALESCE_MS = 700;

export type Category =
  | 'phone' | 'style' | 'camera' | 'material' | 'printer' | 'construction' | 'fit'
  | 'appearance' | 'patterns' | 'text' | 'images' | 'shapes' | 'accessories' | 'layers'
  | 'engineering' | 'calibration' | 'check' | 'export';

export type Workspace = 'basic' | 'advanced';
/** Which viewer(s) the studio shows. All of them read the same design, selection and geometry. */
export type WorkspaceView = '3d' | '2d' | 'split';
export type LightingPreset = 'neutral' | 'bright' | 'cinematic' | 'daylight' | 'product' | 'inspection';
export type Heatmap = 'none' | 'overhang' | 'clearance';

export interface Measurement { id: string; a: [number, number, number]; b: [number, number, number] }

export interface CalibrationPreview {
  kind: CalibrationKind;
  offsets: number[];
  result: CalibrationResult | null;
  status: 'idle' | 'working' | 'error';
  error?: string;
}

export interface ViewState {
  showPhone: boolean;
  exploded: boolean;
  wireframe: boolean;
  autoRotate: boolean;
  printPreview: boolean;
  showHelpers: boolean;
  /** semi-transparent phone (see the cavity through it) */
  ghostPhone: boolean;
  lighting: LightingPreset;
  /** tone-mapping exposure multiplier */
  exposure: number;
  ortho: boolean;
  grid: boolean;
  section: { enabled: boolean; axis: 'x' | 'y' | 'z'; pos: number; flip: boolean };
  measure: boolean;
  heatmap: Heatmap;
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
  workspace: Workspace;
  measurements: Measurement[];
  calibration: CalibrationPreview | null;
  projectId: string | null;
  dirty: boolean;
  savedAt: number | null;
  workspaceView: WorkspaceView;
  /** fraction of the stage given to the 2D drawing in split view */
  splitRatio: number;
  /** increments on every design change (edit, undo, redo, load) */
  designRevision: number;
  /** designRevision the current `geometry` was generated from (stale while < designRevision) */
  geometryRevision: number;

  update: (fn: (d: Design) => Design, coalesceKey?: string) => void;
  applyPatch: (p: DesignPatch) => void;
  updateLayer: (id: string, values: Partial<Layer>, coalesceKey?: string) => void;
  addLayer: (layer: Layer) => void;
  removeLayer: (id: string) => void;
  duplicateLayer: (id: string) => void;
  moveLayer: (id: string, dir: -1 | 1) => void;
  setStyle: (style: Design['style']) => void;
  /**
   * Validated single-value edit (dimension edits and camera controls). Schema-checks the value, rejects edits
   * that introduce a camera conflict, and otherwise commits one (coalescable) undo step. Returns why it failed.
   */
  setValue: (path: DesignPath, value: unknown, coalesceKey?: string) => EditResult;
  setWorkspaceView: (v: WorkspaceView) => void;
  setSplitRatio: (r: number) => void;
  undo: () => void;
  redo: () => void;
  load: (d: Design, projectId?: string | null) => void;
  select: (s: Selection) => void;
  setHovered: (id: string | null) => void;
  setCategory: (c: Category) => void;
  setView: (v: Partial<ViewState>) => void;
  presetCamera: (name: string) => void;
  setGeometry: (g: EngineResult | null, status: EditorState['geometryStatus'], error?: string | null, revision?: number) => void;
  markSaved: (projectId: string) => void;
  setWorkspace: (w: Workspace) => void;
  addMeasurement: (m: Omit<Measurement, 'id'>) => void;
  removeMeasurement: (id: string) => void;
  clearMeasurements: () => void;
  setCalibration: (c: CalibrationPreview | null) => void;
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
  view: DEFAULT_VIEW,
  cameraPreset: null,
  geometry: null,
  geometryStatus: 'idle',
  geometryError: null,
  workspace: 'basic', // restored from storage on mount (StudioShell) to keep SSR markup stable
  measurements: [],
  calibration: null,
  projectId: null,
  dirty: false,
  savedAt: null,
  workspaceView: '3d',
  splitRatio: 0.5,
  designRevision: 0,
  geometryRevision: -1,

  update: (fn, coalesceKey) => {
    const { design, past, lastKey, lastAt } = get();
    let next = fn(design);
    if (next === design) return;
    // per-opening camera adjustments belong to one phone's hardware: a new phone starts from the global camera settings,
    // and fresh adjustments are stamped with the hardware signature they were made for
    if (next.phoneId !== design.phoneId && next.camera === design.camera) next = { ...next, camera: { ...DEFAULT_CAMERA_DESIGN } };
    next = reconcileCameraDesign(next, findPhone(next.phoneId), 'stamp');
    if (!next.id) next = { ...next, id: design.id ?? newDesignId() };
    const now = Date.now();
    // slider edits coalesce while they keep coming; a drag gesture is always one undo step, however slow
    const coalesce = coalesceKey && coalesceKey === lastKey && (now - lastAt < COALESCE_MS || coalesceKey.includes(':drag-'));
    set({
      design: next,
      past: coalesce ? past : [...past, design].slice(-HISTORY_LIMIT),
      future: [],
      lastKey: coalesceKey ?? null,
      lastAt: now,
      dirty: true,
      designRevision: get().designRevision + 1,
    });
  },

  setValue: (path, value, coalesceKey) => {
    const before = get().design;
    const r = setDesignValue(before, path, value);
    if (!r.ok) return { ok: false, error: r.error };
    const guard = guardEdit(before, r.design);
    if (!guard.ok) return guard;
    get().update(() => r.design, coalesceKey ?? `set:${path}`);
    return { ok: true };
  },
  setWorkspaceView: (workspaceView) => set({ workspaceView }),
  setSplitRatio: (r) => set({ splitRatio: Math.min(0.8, Math.max(0.2, r)) }),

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
    set({ selection: { kind: 'layer', id: layer.id }, category: categoryForLayer(layer) });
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
    set({ design: past[past.length - 1], past: past.slice(0, -1), future: [design, ...future], lastKey: null, dirty: true, designRevision: get().designRevision + 1 });
  },
  redo: () => {
    const { past, design, future } = get();
    if (!future.length) return;
    set({ design: future[0], future: future.slice(1), past: [...past, design], lastKey: null, dirty: true, designRevision: get().designRevision + 1 });
  },

  // designs from storage: camera adjustments without a hardware signature (or for other hardware) are dropped
  load: (d, projectId = null) => set({ design: reconcileCameraDesign(d.id ? d : { ...d, id: newDesignId() }, findPhone(d.phoneId), 'drop'), past: [], future: [], selection: null, projectId, dirty: false, lastKey: null, designRevision: get().designRevision + 1 }),
  select: (selection) => set({ selection }),
  setHovered: (hovered) => set({ hovered }),
  setCategory: (category) => set({ category }),
  setView: (v) => set({ view: { ...get().view, ...v } }),
  presetCamera: (name) => set({ cameraPreset: { name, nonce: Date.now() } }),
  setGeometry: (geometry, geometryStatus, geometryError = null, revision) => {
    // never let an outdated worker result replace geometry of a newer design
    if (geometry && revision !== undefined && revision < get().geometryRevision) return;
    set(geometry ? { geometry, geometryStatus, geometryError, ...(revision !== undefined ? { geometryRevision: revision } : {}) } : { geometryStatus, geometryError });
  },
  markSaved: (projectId) => set({ projectId, dirty: false, savedAt: Date.now() }),
  setWorkspace: (workspace) => {
    try { window.localStorage.setItem(WORKSPACE_KEY, workspace); } catch { /* storage unavailable */ }
    // switching modes never touches the design; only the visible tools change
    const { category } = get();
    set({ workspace, category: workspace === 'basic' && !BASIC_CATEGORIES.includes(category) ? 'phone' : category });
  },
  addMeasurement: (m) => set({ measurements: [...get().measurements, { ...m, id: Math.random().toString(36).slice(2, 9) }] }),
  removeMeasurement: (id) => set({ measurements: get().measurements.filter((m) => m.id !== id) }),
  clearMeasurements: () => set({ measurements: [] }),
  setCalibration: (calibration) => set({ calibration }),
}));

export function categoryForLayer(l: Layer): Category {
  return l.type === 'text' ? 'text' : l.type === 'image' ? 'images' : 'shapes';
}
