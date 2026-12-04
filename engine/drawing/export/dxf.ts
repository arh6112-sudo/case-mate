/**
 * DXF (AutoCAD R12 ASCII) writer. Units: millimetres ($INSUNITS = 4, $MEASUREMENT = 1). Entities: LINE,
 * POLYLINE/VERTEX/SEQEND (R12 has no LWPOLYLINE), CIRCLE, SOLID (arrowheads), TEXT. One layer per line convention.
 */
import type { Prim } from '../compose';
import { LAYER_STYLE } from '../style';
import { arrowPoints, type VectorPage } from './svg';

const f = (v: number) => (Math.round(v * 10000) / 10000).toString();

export function dxfText(s: string): string {
  return s.replace(/⌀/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p').replace(/[–—]/g, '-').replace(/[’‘]/g, "'").replace(/[^\x20-\x7e%]/g, '?');
}

export function toDXF(page: VectorPage): string {
  const o: string[] = [];
  const g = (code: number, v: string | number) => { o.push(String(code), typeof v === 'number' ? f(v) : v); };
  const layers = [...new Set(Object.values(LAYER_STYLE).filter((s) => s.export).map((s) => s.dxf))];
  // HEADER
  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1009');
  g(9, '$INSUNITS'); g(70, '4');
  g(9, '$MEASUREMENT'); g(70, '1');
  g(9, '$EXTMIN'); g(10, 0); g(20, 0);
  g(9, '$EXTMAX'); g(10, page.width); g(20, page.height);
  g(0, 'ENDSEC');
  // TABLES
  g(0, 'SECTION'); g(2, 'TABLES');
  const ltypes: [string, string, number[]][] = [['CONTINUOUS', 'Solid line', []], ['DASHED', '__ __ __', [2.4, -1.2]], ['CENTER', '____ _ ____', [8, -1.5, 1.5, -1.5]], ['PHANTOM', '____ _ _ ____', [6, -1.2, 1, -1.2, 1, -1.2]]];
  g(0, 'TABLE'); g(2, 'LTYPE'); g(70, String(ltypes.length));
  for (const [name, desc, pat] of ltypes) {
    g(0, 'LTYPE'); g(2, name); g(70, '0'); g(3, desc); g(72, '65'); g(73, String(pat.length)); g(40, pat.reduce((a, b) => a + Math.abs(b), 0));
    for (const p of pat) g(49, p);
  }
  g(0, 'ENDTAB');
  g(0, 'TABLE'); g(2, 'LAYER'); g(70, String(layers.length));
  for (const name of layers) {
    const st = Object.values(LAYER_STYLE).find((s) => s.dxf === name)!;
    g(0, 'LAYER'); g(2, name); g(70, '0'); g(62, String(st.aci)); g(6, st.ltype);
  }
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');
  // ENTITIES
  g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const q of page.prims as Prim[]) {
    const st = LAYER_STYLE[q.layer];
    if (!st.export) continue;
    const L = st.dxf;
    if (q.k === 'line') {
      if (q.pts.length === 4) { g(0, 'LINE'); g(8, L); g(10, q.pts[0]); g(20, q.pts[1]); g(30, 0); g(11, q.pts[2]); g(21, q.pts[3]); g(31, 0); continue; }
      g(0, 'POLYLINE'); g(8, L); g(66, '1'); g(10, 0); g(20, 0); g(30, 0); g(70, q.closed ? '1' : '0');
      for (let i = 0; i < q.pts.length; i += 2) { g(0, 'VERTEX'); g(8, L); g(10, q.pts[i]); g(20, q.pts[i + 1]); g(30, 0); }
      g(0, 'SEQEND'); g(8, L);
    } else if (q.k === 'circle') { g(0, 'CIRCLE'); g(8, L); g(10, q.c[0]); g(20, q.c[1]); g(30, 0); g(40, q.r); }
    else if (q.k === 'arrow') {
      const [a, b, c] = arrowPoints(q.tip, q.dir, q.size);
      g(0, 'SOLID'); g(8, L); g(10, a[0]); g(20, a[1]); g(30, 0); g(11, b[0]); g(21, b[1]); g(31, 0); g(12, c[0]); g(22, c[1]); g(32, 0); g(13, c[0]); g(23, c[1]); g(33, 0);
    } else {
      const h = q.anchor === 'middle' ? '1' : q.anchor === 'end' ? '2' : '0';
      g(0, 'TEXT'); g(8, L); g(10, q.p[0]); g(20, q.p[1]); g(30, 0); g(40, q.size * 0.72); g(1, dxfText(q.text));
      if (q.rot) g(50, q.rot);
      if (h !== '0') { g(72, h); g(11, q.p[0]); g(21, q.p[1]); g(31, 0); }
    }
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return o.join('\r\n') + '\r\n';
}
