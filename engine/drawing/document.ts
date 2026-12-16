/**
 * Glue between the workspace state and the pure drawing modules: which projections a mode needs, detail presets,
 * and the full ComposeInput for the interactive view or an export sheet.
 */
import type { Design } from '@/types/design';
import type { DimCategory, DimensionDef, ProjectionConvention, ViewId } from '@/types/drawing';
import type { EngineResult } from '@/types/engine';
import type { CameraLayoutResult } from '@/types/camera';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import { resolveConstruction } from '@/engine/geometry/construction';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { ALL_VIEWS, SECTION_VIEW } from './views';
import type { ComposeInput, DetailSpec } from './compose';
import type { SectionProjection, ViewProjection } from './projection';

export type Mode = { kind: 'all' } | { kind: 'single'; view: ViewId } | { kind: 'section' } | { kind: 'detail' };
export type DetailPreset = 'camera' | 'lip' | 'relief' | 'port';

export interface ModeSpec {
  /** main views laid out on the sheet */
  views: ViewId[];
  /** projections the worker must compute (views + detail source) */
  project: ViewId[];
  section: { axis: 'x' | 'y' | 'z'; pos: number } | null;
  detail: boolean;
}

export function modeSpec(mode: Mode, section: { axis: 'x' | 'y' | 'z'; pos: number }, preset: DetailPreset, reliefSide: 'left' | 'right' | null): ModeSpec {
  switch (mode.kind) {
    case 'all': return { views: ALL_VIEWS, project: ALL_VIEWS, section: null, detail: false };
    case 'single': return { views: [mode.view], project: [mode.view], section: null, detail: false };
    case 'section': {
      const host: ViewId = section.axis === 'z' ? 'right' : 'front';
      return { views: [host], project: [host], section, detail: false };
    }
    case 'detail': {
      if (preset === 'lip') return { views: [], project: [], section: { axis: 'x', pos: 0 }, detail: true };
      const src: ViewId = preset === 'camera' ? 'back' : preset === 'port' ? 'bottom' : (reliefSide ?? 'right');
      return { views: [src], project: [src], section: null, detail: true };
    }
  }
}

export interface DrawingContext {
  design: Design;
  phone: PhoneProfile;
  material: MaterialProfile;
  printer: PrinterProfile | null;
  result: EngineResult | null;
  camera?: CameraLayoutResult;
}

export function cameraOf(ctx: DrawingContext): CameraLayoutResult {
  return ctx.camera ?? ctx.result?.camera ?? resolveCameraLayout(ctx.design, ctx.phone, ctx.material, ctx.printer);
}

export function detailFor(preset: DetailPreset, ctx: DrawingContext, sheetScale = 1): DetailSpec | null {
  const { dims: D, resolved } = resolveConstruction(ctx.design, ctx.phone, ctx.material);
  const target = 40 / sheetScale;
  const kOf = (r: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(target / Math.max(r, 1))));
  if (preset === 'relief' && resolved.reliefSpans.length) {
    const sp = resolved.reliefSpans[0];
    const r = (sp.y1 - sp.y0) / 2 + 5;
    // side views: s = -z (right) or z (left), t = y
    const s = sp.side === 'right' ? -(D.zTop - D.B) / 2 : (D.zTop - D.B) / 2;
    return { source: sp.side, center: [s, (sp.y0 + sp.y1) / 2], radius: r, k: kOf(r, 1.5, 4), letter: 'B' };
  }
  if (preset === 'port') {
    const usb = ctx.result?.features?.find((f) => f.kind === 'port-opening' && /usb/i.test(f.id + f.label));
    const x = usb ? (usb.min[0] + usb.max[0]) / 2 : ctx.phone.bottom.find((b) => b.kind === 'usb-c')?.x ?? 0;
    return { source: 'bottom', center: [x, ctx.phone.body.thickness / 2], radius: 10, k: kOf(10, 2, 5), letter: 'B' };
  }
  if (preset === 'lip') {
    // right-view coordinates of the x = 0 section: s = -z, t = y; top end of the case
    return { source: 'section', center: [-(D.zTop - D.B) / 2, D.Ho / 2 - 4], radius: 8, k: kOf(8, 3, 6), letter: 'B' };
  }
  // camera region (back view: s = u, t = v)
  const cam = cameraOf(ctx);
  let cu = ctx.phone.camera.u, cv = ctx.phone.camera.v, r = Math.hypot(ctx.phone.camera.width, ctx.phone.camera.height) / 2 + 4;
  if (cam.openings.length) {
    const xs = cam.openings.flatMap((o) => o.outline.map((p) => p[0])), ys = cam.openings.flatMap((o) => o.outline.map((p) => p[1]));
    cu = (Math.min(...xs) + Math.max(...xs)) / 2; cv = (Math.min(...ys) + Math.max(...ys)) / 2;
    r = Math.max(...cam.openings.flatMap((o) => o.outline.map((p) => Math.hypot(p[0] - cu, p[1] - cv)))) + 4;
  }
  return { source: 'back', center: [cu, cv], radius: r, k: kOf(r, 1.5, 4), letter: 'B' };
}

export interface ComposeSettings {
  convention: ProjectionConvention;
  showDims: boolean;
  dimCategories: DimCategory[] | null;
  show: ComposeInput['show'];
  selectedFeature: string | null;
  labelOffsets: Record<string, [number, number]>;
  detailPreset: DetailPreset;
  detailK?: number;
}

export function composeInput(ctx: DrawingContext, spec: ModeSpec, projections: Partial<Record<ViewId, ViewProjection>>, section: SectionProjection | null, dims: DimensionDef[], s: ComposeSettings, scale = 1): ComposeInput {
  const { dims: D } = resolveConstruction(ctx.design, ctx.phone, ctx.material);
  let detail = spec.detail ? detailFor(s.detailPreset, ctx, scale) : null;
  if (detail && s.detailK) detail = { ...detail, k: s.detailK };
  return {
    projections, section: spec.section && section && section.axis === spec.section.axis ? section : null,
    views: spec.views, convention: s.convention, scale, dims, showDims: s.showDims, dimCategories: s.dimCategories, show: s.show,
    selectedFeature: s.selectedFeature, labelOffsets: s.labelOffsets, camera: cameraOf(ctx), phone: ctx.phone, features: ctx.result?.features,
    shell: { Wo: 2 * Math.max(D.xL, D.xR), Ho: 2 * Math.max(D.yT, D.yB), B: D.B, zTop: D.zTop }, detail,
  };
}

export { SECTION_VIEW };
