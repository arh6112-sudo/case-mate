import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { toPDF, MM_TO_PT } from '@/engine/drawing/export/pdf';
import { toSVG } from '@/engine/drawing/export/svg';
import { toDXF } from '@/engine/drawing/export/dxf';
import { buildDrawingPage, type ExportArgs } from '@/components/drawing/exportDrawing';
import { STANDARD_SCALES } from '@/engine/drawing/sheet';
import { DEFAULT_DIM_CATEGORIES } from '@/store/drawing';
import { build } from './drawing-helpers';

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

async function args(phoneId: string, extra: Partial<ExportArgs> = {}): Promise<ExportArgs> {
  const { ctx } = await build({ phoneId }, { cameraOpening: 'separate' });
  return {
    ctx, revision: 7, mode: { kind: 'all' }, allViews: true, section: { axis: 'x', pos: 0 }, detailPreset: 'camera',
    settings: { convention: 'first-angle', showDims: true, dimCategories: DEFAULT_DIM_CATEGORIES, show: { hidden: true, center: true, phone: false, case: true, construction: true, sectionIndicators: true, cameraDetails: false }, selectedFeature: null, labelOffsets: {}, detailPreset: 'camera' },
    sheet: { size: 'A3', orientation: 'landscape', scale: 'auto', titleBlock: true },
    ...extra,
  };
}

describe('technical drawing exports', () => {
  it('PDF keeps the physical scale: 1 mm on the sheet = 72/25.4 pt; valid xref table', () => {
    const page = { width: 297, height: 210, prims: [{ k: 'line' as const, pts: [10, 10, 110, 10], layer: 'visible' as const }] };
    const s = latin1(toPDF(page));
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s).toContain(`/MediaBox [0 0 ${+(297 * MM_TO_PT).toFixed(3)} ${+(210 * MM_TO_PT).toFixed(3)}]`);
    // content is scaled by 2.835 pt/mm, so the 100 mm line spans 283.46 pt
    expect(s).toContain(`${+MM_TO_PT.toFixed(3)} 0 0 ${+MM_TO_PT.toFixed(3)} 0 0 cm`);
    expect(s).toContain('10 10 m 110 10 l S');
    expect(100 * MM_TO_PT).toBeCloseTo(283.46, 2);
    const xref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(xref, xref + 4)).toBe('xref');
    const offs = [...s.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offs.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it('all-view A3 sheet: standard scale, fits the sheet, title block and scale bar; PDF/SVG/DXF generated', async () => {
    const a = await args('samsung-galaxy-s25-ultra');
    const page = await buildDrawingPage('pdf', a);
    expect(STANDARD_SCALES).toContain(page.scale);
    expect((page as { overflow?: boolean }).overflow).toBe(false);
    const texts = page.prims.filter((p) => p.k === 'text').map((p) => (p as { text: string }).text);
    expect(texts.some((t) => t.includes('Galaxy S25 Ultra'))).toBe(true);
    expect(texts.some((t) => t.includes('FIRST-ANGLE'))).toBe(true);
    expect(texts.some((t) => t.includes('REV 7'))).toBe(true);
    for (const v of ['FRONT VIEW', 'BACK VIEW', 'LEFT VIEW', 'RIGHT VIEW', 'TOP VIEW', 'BOTTOM VIEW', 'ISOMETRIC VIEW']) expect(texts).toContain(v);
    // 50 mm scale-check bar is exactly 50 mm on paper
    const bar = page.prims.find((p) => p.k === 'line' && p.layer === 'title' && p.pts.length === 4 && Math.abs(p.pts[2] - p.pts[0] - 50) < 1e-9 && p.pts[1] === p.pts[3]);
    expect(bar).toBeTruthy();
    // every drawn primitive lies on the sheet
    for (const p of page.prims) if (p.k === 'line') for (let i = 0; i < p.pts.length; i += 2) {
      expect(p.pts[i]).toBeGreaterThanOrEqual(0); expect(p.pts[i]).toBeLessThanOrEqual(420);
      expect(p.pts[i + 1]).toBeGreaterThanOrEqual(0); expect(p.pts[i + 1]).toBeLessThanOrEqual(297);
    }
    const pdf = toPDF(page);
    const svg = toSVG(page);
    expect(svg).toContain('width="420mm" height="297mm" viewBox="0 0 420 297"');
    expect((svg.match(/<g /g) ?? []).length).toBe((svg.match(/<\/g>/g) ?? []).length);
    expect(svg).toContain('id="layer-hidden"');
    expect(svg).toContain('⌀');
    const dxfPage = await buildDrawingPage('dxf', a);
    expect(dxfPage.scale).toBe(1);
    const dxf = toDXF(dxfPage);
    const lines = dxf.split('\r\n');
    expect(lines[0]).toBe('0'); expect(lines[1]).toBe('SECTION');
    expect(dxf).toContain('$INSUNITS\r\n70\r\n4');
    expect(dxf).toContain('AC1009');
    for (const L of ['VISIBLE', 'HIDDEN', 'CENTER', 'DIM']) expect(dxf).toContain(`\r\n2\r\n${L}\r\n`);
    expect(dxf).toContain('%%c');
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
    // group codes are integers on every even line
    for (let i = 0; i < lines.length - 1; i += 2) if (lines[i] !== '') expect(/^\s*-?\d+$/.test(lines[i]), `line ${i}: ${lines[i]}`).toBe(true);
    mkdirSync('docs/audit/drawings', { recursive: true });
    writeFileSync('docs/audit/drawings/galaxy-s25-ultra-A3.pdf', pdf);
    writeFileSync('docs/audit/drawings/galaxy-s25-ultra-A3.svg', svg);
    writeFileSync('docs/audit/drawings/galaxy-s25-ultra-model.dxf', dxf);
  });

  it('DXF model space is 1:1: the case outline width equals the case width', async () => {
    const a = await args('google-pixel-9-pro');
    const page = await buildDrawingPage('dxf', { ...a, allViews: false, mode: { kind: 'single', view: 'front' }, settings: { ...a.settings, showDims: false } });
    const vis = page.prims.filter((p) => p.k === 'line' && p.layer === 'visible') as { pts: number[] }[];
    const xs = vis.flatMap((p) => p.pts.filter((_, i) => i % 2 === 0));
    const bb = a.ctx.result!.stats.bbox;
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(bb.max[0] - bb.min[0], 1);
  });

  it('section, detail and third-angle sheets build on A4 portrait', async () => {
    const a = await args('xiaomi-15-ultra', { allViews: false, sheet: { size: 'A4', orientation: 'portrait', scale: 'auto', titleBlock: true } });
    for (const mode of [{ kind: 'section' as const }, { kind: 'detail' as const }]) {
      const page = await buildDrawingPage('svg', { ...a, mode, settings: { ...a.settings, convention: 'third-angle' } });
      const texts = page.prims.filter((p) => p.k === 'text').map((p) => (p as { text: string }).text);
      expect(texts.some((t) => t.startsWith(mode.kind === 'section' ? 'SECTION A' : 'DETAIL B'))).toBe(true);
      expect(texts.some((t) => t.includes('THIRD-ANGLE'))).toBe(true);
      if (mode.kind === 'section') expect(page.prims.some((p) => p.layer === 'hatch')).toBe(true);
    }
  });
});
