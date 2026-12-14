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

export async function exportDrawing(format: DrawingFormat, a: ExportArgs): Promise<{ bytes: number; scale: number }> {
  assertAvailable('export.drawing', releaseState());
  const page = await buildDrawingPage(format, a);
  const name = `${fileBase(a.ctx.design)}-drawing`;
  if (format === 'svg') { const s = toSVG(page); saveBlob(s, `${name}.svg`, 'image/svg+xml', 'export.drawing'); return { bytes: s.length, scale: page.scale }; }
  if (format === 'dxf') { const s = toDXF(page); saveBlob(s, `${name}.dxf`, 'application/dxf', 'export.drawing'); return { bytes: s.length, scale: 1 }; }
  if (format === 'pdf') { const b = toPDF(page, { title: a.ctx.design.name }); saveBlob(b as BlobPart, `${name}.pdf`, 'application/pdf', 'export.drawing'); return { bytes: b.byteLength, scale: page.scale }; }
  const { toPNG } = await import('@/engine/drawing/export/png');
  const blob = await toPNG(page, 200);
  saveBlob(blob, `${name}.png`, 'image/png', 'export.drawing');
  return { bytes: blob.size, scale: page.scale };
}
