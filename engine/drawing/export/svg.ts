/** True-vector SVG of a drawing sheet. Units: millimetres (width/height in mm, viewBox in mm, y flipped). */
import type { Prim } from '../compose';
import { LAYER_STYLE } from '../style';

export interface VectorPage { width: number; height: number; prims: Prim[] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

export function arrowPoints(tip: [number, number], dir: [number, number], size: number): [number, number][] {
  const l = Math.hypot(dir[0], dir[1]) || 1;
  const ux = dir[0] / l, uy = dir[1] / l;
  const bx = tip[0] - ux * size, by = tip[1] - uy * size, w = size * 0.3;
  return [tip, [bx - uy * w, by + ux * w], [bx + uy * w, by - ux * w]];
}

export function toSVG(page: VectorPage, opts: { background?: string } = {}): string {
  const H = page.height;
  const Y = (y: number) => n(H - y);
  const groups = new Map<string, string[]>();
  const push = (layer: string, s: string) => (groups.get(layer) ?? groups.set(layer, []).get(layer)!).push(s);
  for (const q of page.prims) {
    const st = LAYER_STYLE[q.layer];
    if (!st.export) continue;
    if (q.k === 'line') {
      const d: string[] = [];
      for (let i = 0; i < q.pts.length; i += 2) d.push(`${i ? 'L' : 'M'}${n(q.pts[i])} ${Y(q.pts[i + 1])}`);
      push(q.layer, `<path d="${d.join('')}${q.closed ? 'Z' : ''}"/>`);
    } else if (q.k === 'circle') push(q.layer, `<circle cx="${n(q.c[0])}" cy="${Y(q.c[1])}" r="${n(q.r)}"/>`);
    else if (q.k === 'arrow') push(q.layer, `<polygon class="fill" points="${arrowPoints(q.tip, q.dir, q.size).map(([x, y]) => `${n(x)},${Y(y)}`).join(' ')}"/>`);
    else {
      const anchor = q.anchor;
      const rot = q.rot ? ` transform="rotate(${-q.rot} ${n(q.p[0])} ${Y(q.p[1])})"` : '';
      push(q.layer, `<text x="${n(q.p[0])}" y="${Y(q.p[1])}" font-size="${n(q.size)}" text-anchor="${anchor}"${q.bold ? ' font-weight="700"' : ''}${rot}>${esc(q.text)}</text>`);
    }
  }
  const body = [...groups.entries()].map(([layer, items]) => {
    const st = LAYER_STYLE[layer as Prim['layer']];
    const dash = st.dash ? ` stroke-dasharray="${st.dash.join(' ')}"` : '';
    return `<g id="layer-${layer}" stroke="${st.color}" stroke-width="${st.w}"${dash} fill="none" stroke-linecap="round" stroke-linejoin="round">${items.join('')}</g>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(page.width)}mm" height="${n(page.height)}mm" viewBox="0 0 ${n(page.width)} ${n(page.height)}">
<style>text{font-family:Helvetica,Arial,sans-serif;stroke:none;fill:#111}.fill{fill:#111;stroke:none}</style>
${opts.background ? `<rect width="100%" height="100%" fill="${opts.background}"/>` : ''}
${body}
</svg>
`;
}
