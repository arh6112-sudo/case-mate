/**
 * Prints a Markdown document as PDF with an installed Chrome: node scripts/doc-pdf.mjs in.md out.pdf
 * Covers what the docs use: headings, paragraphs, lists, tables, bold, code, links, images.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const [src, out] = process.argv.slice(2);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const base = dirname(resolve(src));
const inline = (s) => esc(s)
  .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, a, u) => `<img alt="${a}" src="data:image/png;base64,${readFileSync(resolve(base, u)).toString('base64')}">`)
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) => (/^https?:/.test(u) ? `<a href="${u}">${t}</a>` : t))
  .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const html = [];
const lines = readFileSync(src, 'utf8').replace(/\r/g, '').split('\n');
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  if (!l.trim()) continue;
  const h = /^(#+) (.*)/.exec(l);
  if (h) { html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
  if (l.startsWith('|')) {
    const rows = [];
    while (lines[i]?.startsWith('|')) rows.push(lines[i++].slice(1, -1).split('|').map((c) => inline(c.trim())));
    i--;
    html.push(`<table><thead><tr>${rows[0].map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.slice(2).map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
    continue;
  }
  const li = /^(- \[ \] |- |\d+\. )/;
  if (li.test(l)) {
    const ordered = /^\d/.test(l), items = [];
    while (lines[i] && (li.test(lines[i]) || /^ {2,}\S/.test(lines[i]))) {
      const m = li.exec(lines[i]);
      if (m) items.push((m[1].startsWith('- [') ? '<span class="box"></span>' : '') + inline(lines[i].slice(m[1].length)));
      else items[items.length - 1] += ' ' + inline(lines[i].trim());
      i++;
    }
    i--;
    html.push(`<${ordered ? 'ol' : 'ul'}>${items.map((x) => `<li${x.startsWith('<span class="box"') ? ' class="check"' : ''}>${x}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
    continue;
  }
  let p = l;
  while (lines[i + 1]?.trim() && !/^(#|\||- |\d+\. )/.test(lines[i + 1])) p += ' ' + lines[++i];
  html.push(`<p>${inline(p)}</p>`);
}
const css = `body{font:10.5pt/1.5 "Segoe UI",Arial,sans-serif;color:#1d2126}h1{font-size:21pt;margin:0 0 8pt;line-height:1.2}h2{font-size:14pt;margin:18pt 0 5pt;break-after:avoid}h3{font-size:11.5pt;margin:12pt 0 3pt;break-after:avoid}
p{margin:0 0 7pt}table{border-collapse:collapse;width:100%;margin:5pt 0 10pt;font-size:9.2pt}thead{display:table-header-group}th,td{border:.6pt solid #c3c9d0;padding:3.5pt 6pt;text-align:left;vertical-align:top}th{background:#eef0f3}tr{break-inside:avoid}
ul,ol{margin:0 0 8pt;padding-left:17pt}li{margin:2pt 0}li.check{list-style:none;margin-left:-13pt}.box{display:inline-block;width:8pt;height:8pt;border:.9pt solid #444;margin-right:6pt;vertical-align:-1pt}code{font:9pt Consolas,monospace;background:#eef0f3;padding:0 2pt}img{max-width:100%;break-inside:avoid}`;
const b = await chromium.launch({ channel: process.env.VISUAL_BROWSER === 'chromium' ? undefined : process.env.PDF_CHANNEL ?? 'chrome' });
const page = await b.newPage();
await page.setContent(`<!doctype html><html lang="en"><title>${esc(/^# (.*)/m.exec(lines.join('\n'))?.[1] ?? '')}</title><style>${css}</style>${html.join('\n')}</html>`);
await page.pdf({ path: out, format: 'A4', margin: { top: '17mm', bottom: '17mm', left: '17mm', right: '17mm' }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font:8px Segoe UI;width:100%;text-align:center;color:#777"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
await b.close();
console.log(pathToFileURL(resolve(out)).pathname.split('/').pop());
