/**
 * Technical drawing exports. All formats are generated from the same composed primitives as the on-screen drawing:
 *  - PDF / SVG / PNG: a sheet (A4 / A3, portrait / landscape) at a standard scale with title block and 50 mm check bar.
 *  - DXF: model space at 1:1 (mm), so CAD tools measure true model dimensions; detail views remain magnified and labelled.
 */
import type { ViewId } from '@/types/drawing';
import { VERIFICATION_LABEL } from '@/types/profiles';
import { composeDrawing, type Prim } from '@/engine/drawing/compose';
import { composeSheet, type SheetOptions } from '@/engine/drawing/sheet';
import { composeInput, modeSpec, type ComposeSettings, type DrawingContext, type Mode, type DetailPreset } from '@/engine/drawing/document';
import { generateDimensions } from '@/engine/drawing/dimensions';
import { ALL_VIEWS } from '@/engine/drawing/views';
import { toSVG } from '@/engine/drawing/export/svg';
import { toDXF } from '@/engine/drawing/export/dxf';
import { toPDF } from '@/engine/drawing/export/pdf';
import { projectDrawing } from '@/services/drawingClient';
import { saveBlob, fileBase } from '@/services/download';
import { assertAvailable } from '@/engine/release/eligibility';
import { releaseState } from '@/store/release';
import { sheetCategories, useDrawing } from '@/store/drawing';
import { exportStep, trackExport } from '@/store/exports';
import { requestExportAccess } from '@/store/paywall';
import {  findMaterial, findPhone, findPrinter , phoneOf } from '@/data/registry';
import type { Design } from '@/types/design';
import type { EngineResult } from '@/types/engine';
import { load } from '@/services/load';

export type DrawingFormat = 'pdf' | 'svg' | 'dxf' | 'png';

export interface ExportArgs {
  ctx: DrawingContext;
  revision: number;
  mode: Mode;
  allViews: boolean;
  section: { axis: 'x' | 'y' | 'z'; pos: number };
  detailPreset: DetailPreset;
  settings: ComposeSettings;
  sheet: Omit<SheetOptions, 'meta'>;
}

export function sheetMeta(a: ExportArgs): SheetOptions['meta'] {
  const { design, phone, material } = a.ctx;
  return {
    project: design.name, phone: `${phone.brand} ${phone.model}`, material: material.name, revision: a.revision,
    verification: `${VERIFICATION_LABEL[phone.verification]}${phone.custom ? ' (custom)' : ''}`,
    date: new Date().toISOString().slice(0, 10), convention: a.settings.convention,
  };
}

/** Builds the vector page for a format (no download). Exposed for tests and previews. */
export async function buildDrawingPage(format: DrawingFormat, a: ExportArgs) {
  const relief = null;
  const spec = a.allViews ? { views: ALL_VIEWS, project: ALL_VIEWS, section: null, detail: false } : modeSpec(a.mode, a.section, a.detailPreset, relief);
  const meshes = (a.ctx.result?.parts ?? []).filter((p) => p.printable).map((p) => p.mesh);
  const res = await projectDrawing(`export:${a.revision}:${Date.now()}`, meshes, spec.project, spec.section, false);
  if (!res) throw new Error('Projection superseded');
  const projections = Object.fromEntries(res.views.map((v) => [v.view, v])) as Partial<Record<ViewId, (typeof res.views)[number]>>;
  const dims = generateDimensions(a.ctx);
  const settings = { ...a.settings, selectedFeature: null };
  if (format === 'dxf') {
    const doc = composeDrawing(composeInput(a.ctx, spec, projections, res.section, dims, settings, 1));
    const m = sheetMeta(a);
    const title: Prim[] = [
      { k: 'text', p: [doc.bounds[0], doc.bounds[1] - 8], text: `${m.project} · ${m.phone} · ${m.material} · REV ${m.revision} · ${m.verification} · ${m.date} · MODEL SPACE 1:1 · mm · ${m.convention.toUpperCase()} PROJECTION`, size: 3, layer: 'title', anchor: 'start' },
    ];
    return { width: doc.bounds[2] + 10, height: doc.bounds[3] + 10, prims: [...doc.prims, ...title], scale: 1 };
  }
  const sh = composeSheet(composeInput(a.ctx, spec, projections, res.section, dims, settings, 1), { ...a.sheet, meta: sheetMeta(a) });
  return { width: sh.width, height: sh.height, prims: sh.prims, scale: sh.scale, overflow: sh.overflow };
}

const TYPES: Record<DrawingFormat, string> = { pdf: 'application/pdf', svg: 'image/svg+xml', dxf: 'application/dxf', png: 'image/png' };

async function drawingBytes(format: DrawingFormat, page: Awaited<ReturnType<typeof buildDrawingPage>>, title: string): Promise<string | Uint8Array> {
  if (format === 'svg') return toSVG(page);
  if (format === 'dxf') return toDXF(page);
  if (format === 'pdf') return toPDF(page, { title });
  const { toPNG } = await load(() => import('@/engine/drawing/export/png'));
  return new Uint8Array(await (await toPNG(page, 200)).arrayBuffer());
}

/** Builds and downloads a drawing; null when the export was not granted. */
export async function exportDrawing(format: DrawingFormat, a: ExportArgs): Promise<{ bytes: number; scale: number } | null> {
  let scale = 1;
  const bytes = await trackExport(`drawing-${format}`, async () => {
    assertAvailable('export.drawing', releaseState());
    exportStep('Projecting the views');
    const page = await buildDrawingPage(format, a);
    scale = format === 'dxf' ? 1 : page.scale;
    exportStep('Writing the drawing');
    const data = await drawingBytes(format, page, a.ctx.design.name);
    const permit = await requestExportAccess(`drawing-${format}`);
    if (!permit) return 0;
    try { saveBlob(data, `${fileBase(a.ctx.design)}-drawing.${format}`, TYPES[format], 'export.drawing'); } catch (e) { await permit.cancel(); throw e; }
    void permit.complete();
    return data.length;
  });
  return bytes ? { bytes, scale } : null;
}

/** The complete drawing of the current design with the drawing tab's own settings, for the export center. */
export function currentDrawingArgs(design: Design, result: EngineResult, revision: number): ExportArgs {
  const d = useDrawing.getState();
  return {
    ctx: { design, phone: phoneOf(design), material: findMaterial(design.materialId), printer: findPrinter(design.printerId), result },
    revision, mode: { kind: 'all' }, allViews: true, section: d.section, detailPreset: d.detail.preset,
    settings: { convention: d.convention, showDims: d.showDims, dimCategories: sheetCategories(d.dimCategories), show: d.show, selectedFeature: null, labelOffsets: {}, detailPreset: d.detail.preset },
    sheet: { size: d.exportOpts.size, orientation: d.exportOpts.orientation, scale: d.exportOpts.scale, titleBlock: d.exportOpts.titleBlock },
  };
}
