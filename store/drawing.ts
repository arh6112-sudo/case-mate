/**
 * 2D drawing VIEW state only (which views, layers, dimension filters, label offsets, export settings).
 * It never holds geometry or dimension values: those always come from the editor store's design + geometry.
 * Moving a dimension label changes only its offset here, never the physical geometry.
 */
import { create } from 'zustand';
import type { DimCategory, ProjectionConvention, ViewId } from '@/types/drawing';
import type { SheetSize, Orientation } from '@/engine/drawing/sheet';

export type DrawingMode = { kind: 'all' } | { kind: 'single'; view: ViewId } | { kind: 'section' } | { kind: 'detail' };
export type DetailPreset = 'camera' | 'lip' | 'relief' | 'port';
export type DrawingThemeChoice = 'auto' | 'light' | 'dark';

export interface DrawingMeasurement { id: string; view: string; a: [number, number]; b: [number, number]; scale: number }

export interface DrawingState {
  mode: DrawingMode;
  convention: ProjectionConvention;
  showDims: boolean;
  dimCategories: DimCategory[];
  show: { hidden: boolean; center: boolean; phone: boolean; case: boolean; construction: boolean; sectionIndicators: boolean; cameraDetails: boolean; grid: boolean };
  theme: DrawingThemeChoice;
  section: { axis: 'x' | 'y' | 'z'; pos: number };
  detail: { preset: DetailPreset; k: number };
  /** `${viewPanelId}:${dimensionId}` → label offset (paper mm) */
  labelOffsets: Record<string, [number, number]>;
  measure: boolean;
  measurements: DrawingMeasurement[];
  exportOpts: { size: SheetSize; orientation: Orientation; scale: 'auto' | number; titleBlock: boolean; allViews: boolean };
  set: (p: Partial<Omit<DrawingState, 'set' | 'setShow' | 'setLabelOffset' | 'toggleCategory' | 'addMeasurement' | 'clearMeasurements'>>) => void;
  setShow: (p: Partial<DrawingState['show']>) => void;
  setLabelOffset: (key: string, o: [number, number] | null) => void;
  toggleCategory: (c: DimCategory) => void;
  addMeasurement: (m: Omit<DrawingMeasurement, 'id'>) => void;
  clearMeasurements: () => void;
}

export const DEFAULT_DIM_CATEGORIES: DimCategory[] = ['overall', 'camera', 'walls', 'relief', 'lip'];
/** on screen also the sizes that can be corrected in the preview; a printed sheet with all views has no room for them */
export const SCREEN_DIM_CATEGORIES: DimCategory[] = [...DEFAULT_DIM_CATEGORIES, 'buttons', 'ports'];
/** categories for an exported sheet: the user's own choice, otherwise the standard set */
export const sheetCategories = (c: DimCategory[]) => {
  // 'phone' is switched on by itself for custom phones: it does not count as the user's choice
  const rest = c.filter((x) => x !== 'phone');
  return rest.length === SCREEN_DIM_CATEGORIES.length && rest.every((x, i) => x === SCREEN_DIM_CATEGORIES[i]) ? DEFAULT_DIM_CATEGORIES : c;
};

export const useDrawing = create<DrawingState>((set, get) => ({
  mode: { kind: 'all' },
  convention: 'first-angle',
  showDims: true,
  dimCategories: SCREEN_DIM_CATEGORIES,
  show: { hidden: true, center: true, phone: false, case: true, construction: true, sectionIndicators: true, cameraDetails: false, grid: false },
  theme: 'auto',
  section: { axis: 'x', pos: 0 },
  detail: { preset: 'camera', k: 3 },
  labelOffsets: {},
  measure: false,
  measurements: [],
  exportOpts: { size: 'A3', orientation: 'landscape', scale: 'auto', titleBlock: true, allViews: true },
  set: (p) => set(p),
  setShow: (p) => set({ show: { ...get().show, ...p } }),
  setLabelOffset: (key, o) => {
    const next = { ...get().labelOffsets };
    if (o) next[key] = o; else delete next[key];
    set({ labelOffsets: next });
  },
  toggleCategory: (c) => {
    const cur = get().dimCategories;
    set({ dimCategories: cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c] });
  },
  addMeasurement: (m) => set({ measurements: [...get().measurements, { ...m, id: Math.random().toString(36).slice(2, 8) }] }),
  clearMeasurements: () => set({ measurements: [] }),
}));
