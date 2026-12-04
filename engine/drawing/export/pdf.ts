/**
 * Minimal vector PDF writer (PDF 1.4, one page, Helvetica). The page is exactly the sheet size and the content
 * stream is scaled by 72 / 25.4, so 1 mm on the sheet is 2.8346 pt: printing at "actual size / 100 %" reproduces the
 * drawing scale. Verify with the 50 mm scale-check bar on the sheet.
 */
import type { Prim } from '../compose';
import { LAYER_STYLE } from '../style';
import { arrowPoints, type VectorPage } from './svg';

export const MM_TO_PT = 72 / 25.4;

// Helvetica glyph widths (1/1000 em) for ASCII 32..126
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

/** WinAnsi encoding of the strings we draw (⌀ → Ø, dashes, quotes). */
export function winAnsi(s: string): number[] {
  const map: Record<string, number> = { '⌀': 0xd8, 'Ø': 0xd8, '–': 0x96, '—': 0x97, '’': 0x92, '‘': 0x91, '°': 0xb0, '±': 0xb1, '·': 0xb7, '…': 0x85, '×': 0xd7 };
  return [...s].map((ch) => map[ch] ?? (ch.charCodeAt(0) < 256 ? ch.charCodeAt(0) : 0x3f));
}
export function textWidth(s: string, size: number): number {
  return winAnsi(s).reduce((w, c) => w + (c >= 32 && c <= 126 ? HW[c - 32] : 556), 0) * size / 1000;
}

const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

export function toPDF(page: VectorPage, meta: { title?: string } = {}): Uint8Array {
  const ops: string[] = [];
  ops.push(`${n(MM_TO_PT)} 0 0 ${n(MM_TO_PT)} 0 0 cm`, '1 J 1 j');
  let curLayer = '';
  for (const q of page.prims as Prim[]) {
    const st = LAYER_STYLE[q.layer];
    if (!st.export) continue;
    if (q.layer !== curLayer) {
      curLayer = q.layer;
      ops.push(`${n(st.w)} w`, `[${(st.dash ?? []).map(n).join(' ')}] 0 d`, '0 G 0 g');
    }
    if (q.k === 'line') {
      const p = q.pts;
      ops.push(`${n(p[0])} ${n(p[1])} m` + Array.from({ length: p.length / 2 - 1 }, (_, i) => ` ${n(p[i * 2 + 2])} ${n(p[i * 2 + 3])} l`).join('') + (q.closed ? ' h S' : ' S'));
    } else if (q.k === 'circle') {
      const { c, r } = q, k = 0.5523 * r, [x, y] = c;
      ops.push(`${n(x + r)} ${n(y)} m ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} c ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} c ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} c ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} c S`);
    } else if (q.k === 'arrow') {
      const [a, b, c] = arrowPoints(q.tip, q.dir, q.size);
      ops.push(`[] 0 d ${n(a[0])} ${n(a[1])} m ${n(b[0])} ${n(b[1])} l ${n(c[0])} ${n(c[1])} l h f`, `[${(st.dash ?? []).map(n).join(' ')}] 0 d`);
    } else {
      const w = textWidth(q.text, q.size);
      const dx = q.anchor === 'middle' ? -w / 2 : q.anchor === 'end' ? -w : 0;
      const a = ((q.rot ?? 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
      const bytes = winAnsi(q.text).map((c) => (c === 0x28 || c === 0x29 || c === 0x5c ? '\\' + String.fromCharCode(c) : c < 32 || c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c))).join('');
      ops.push(`BT /${q.bold ? 'F2' : 'F1'} ${n(q.size)} Tf ${n(ca)} ${n(sa)} ${n(-sa)} ${n(ca)} ${n(q.p[0] + dx * ca)} ${n(q.p[1] + dx * sa)} Tm (${bytes}) Tj ET`);
    }
  }
  const content = ops.join('\n');
  const W = page.width * MM_TO_PT, H = page.height * MM_TO_PT;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(W)} ${n(H)}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title (${(meta.title ?? 'CaseStudio drawing').replace(/[()\\]/g, '').replace(/[^\x20-\x7e]/g, '?')}) /Producer (CaseStudio) >>`,
  ];
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
