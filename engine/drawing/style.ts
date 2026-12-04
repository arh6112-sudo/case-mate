/** Line conventions (ISO 128 inspired) shared by the interactive viewer and all exporters. Widths / dashes in paper mm. */
import type { PrimLayer } from './compose';

export interface LayerStyle { w: number; dash?: number[]; color: string; dxf: string; ltype: 'CONTINUOUS' | 'DASHED' | 'CENTER' | 'PHANTOM'; aci: number; export: boolean }

export const LAYER_STYLE: Record<PrimLayer, LayerStyle> = {
  visible: { w: 0.35, color: '#111', dxf: 'VISIBLE', ltype: 'CONTINUOUS', aci: 7, export: true },
  hidden: { w: 0.22, dash: [2.4, 1.2], color: '#555', dxf: 'HIDDEN', ltype: 'DASHED', aci: 8, export: true },
  center: { w: 0.16, dash: [8, 1.5, 1.5, 1.5], color: '#555', dxf: 'CENTER', ltype: 'CENTER', aci: 1, export: true },
  section: { w: 0.5, color: '#111', dxf: 'SECTION', ltype: 'CONTINUOUS', aci: 7, export: true },
  hatch: { w: 0.13, color: '#444', dxf: 'HATCH', ltype: 'CONTINUOUS', aci: 8, export: true },
  dim: { w: 0.16, color: '#111', dxf: 'DIM', ltype: 'CONTINUOUS', aci: 4, export: true },
  text: { w: 0.18, color: '#111', dxf: 'TEXT', ltype: 'CONTINUOUS', aci: 7, export: true },
  label: { w: 0.25, color: '#111', dxf: 'TEXT', ltype: 'CONTINUOUS', aci: 7, export: true },
  phone: { w: 0.16, dash: [6, 1.2, 1, 1.2, 1, 1.2], color: '#7a7f8a', dxf: 'PHONE_REFERENCE', ltype: 'PHANTOM', aci: 9, export: true },
  frame: { w: 0.5, color: '#111', dxf: 'FRAME', ltype: 'CONTINUOUS', aci: 7, export: true },
  title: { w: 0.25, color: '#111', dxf: 'TITLE', ltype: 'CONTINUOUS', aci: 7, export: true },
  construction: { w: 0.18, dash: [3, 1.5], color: '#666', dxf: 'CONSTRUCTION', ltype: 'DASHED', aci: 3, export: true },
  highlight: { w: 0.7, color: '#ff7a1a', dxf: 'HIGHLIGHT', ltype: 'CONTINUOUS', aci: 30, export: false },
  conflict: { w: 0.6, color: '#e5484d', dxf: 'CONFLICT', ltype: 'CONTINUOUS', aci: 1, export: false },
  pick: { w: 0, color: 'transparent', dxf: 'PICK', ltype: 'CONTINUOUS', aci: 7, export: false },
};

export interface DrawingTheme { paper: string; ink: string; muted: string; phone: string; accent: string; driving: string; reference: string; hatch: string; grid: string; bad: string }
export const THEMES: Record<'light' | 'dark', DrawingTheme> = {
  light: { paper: '#fbfbf8', ink: '#16181d', muted: '#5d626c', phone: '#8a909c', accent: '#ff7a1a', driving: '#0a66d6', reference: '#6b7079', hatch: '#6b7079', grid: 'rgba(20,30,50,0.06)', bad: '#e5484d' },
  dark: { paper: '#12151b', ink: '#e8ebf1', muted: '#9aa1ad', phone: '#6f7682', accent: '#ff9a4d', driving: '#6cb2ff', reference: '#9aa1ad', hatch: '#7d8490', grid: 'rgba(255,255,255,0.05)', bad: '#ff6b6f' },
};
