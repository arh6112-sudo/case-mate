/** Fit-test pieces are only useful when they are exact: measured on the exported files, for every clearance. */
import { beforeAll, describe, expect, it } from 'vitest';
import { getWasm } from '@/engine/pipeline';
import { exportCalibration, type CalibrationKind } from '@/engine/calibration';
import { resolveConstruction } from '@/engine/geometry/construction';
import { buttonOpening, portOpening } from '@/engine/geometry/openings';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { createDefaultDesign } from '@/data/defaults';
import { findMaterial, phoneOf } from '@/data/registry';
import { blankPhone } from '@/store/customPhone';
import type { Design } from '@/types/design';
import type { MeshData } from '@/types/engine';
import type { Wasm } from '@/engine/geometry/manifold';

let wasm: Wasm;
beforeAll(async () => { wasm = await getWasm(); });
const custom = blankPhone();
const CASES: [string, Partial<Design>][] = [
  ['iPhone 16 Pro, PETG', { phoneId: 'apple-iphone-16-pro', materialId: 'petg' }], ['iPhone 15, PLA', { phoneId: 'apple-iphone-15', materialId: 'pla' }],
  ['custom phone, PETG, own walls', { phoneId: custom.id, phone: custom, materialId: 'petg', shell: { walls: { left: 1.6, right: 2.4 } } }],
];
const OFFSETS = [-0.1, 0, 0.15];
/** where a straight line along one axis enters and leaves the piece */
function crossings(m: MeshData, axis: 0 | 1 | 2, at: [number, number]): number[] {
  const [u, v] = ([[1, 2], [0, 2], [0, 1]] as const)[axis], P = m.positions, out: number[] = [];
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * m.indices[i + k]);
    const det = (P[b + u] - P[a + u]) * (P[c + v] - P[a + v]) - (P[c + u] - P[a + u]) * (P[b + v] - P[a + v]);
    if (Math.abs(det) < 1e-12) continue;
    const s = ((at[0] - P[a + u]) * (P[c + v] - P[a + v]) - (P[c + u] - P[a + u]) * (at[1] - P[a + v])) / det, t = ((P[b + u] - P[a + u]) * (at[1] - P[a + v]) - (at[0] - P[a + u]) * (P[b + v] - P[a + v])) / det;
    if (s < 0 || t < 0 || s + t > 1) continue;
    out.push(P[a + axis] + s * (P[b + axis] - P[a + axis]) + t * (P[c + axis] - P[a + axis]));
  }
  return out.sort((x, y) => x - y);
}
const bbox = (m: MeshData) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; m.positions.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); }); return { lo, hi }; };

describe.each(CASES)('%s', (_name, o) => {
  const d = createDefaultDesign(o);
  const phone = phoneOf(d), material = findMaterial(d.materialId);
  const pieces = (kind: CalibrationKind) => exportCalibration(wasm, { design: d, phone, material, printer: null, fonts: {}, quality: 'final' }, { kind, offsets: OFFSETS }).groups.map((g, i) => {
    const own = { ...d, fit: { ...d.fit, clearanceX: d.fit.clearanceX + OFFSETS[i], clearanceY: d.fit.clearanceY + OFFSETS[i], clearanceZ: d.fit.clearanceZ + OFFSETS[i] } };
    return { mesh: g.mesh, own, dims: resolveConstruction(own, phone, material).dims };
  });
  it('wall clearance: inner width and both walls', () => {
    for (const { mesh, dims } of pieces('width')) {
      const b = bbox(mesh), y = (b.lo[1] + b.hi[1]) / 2 + 2.137;
      const x = crossings(mesh, 0, [y, phone.body.thickness * 0.395]); // below the zone where a partial lip is cut away
      expect(x, `y ${y} box ${JSON.stringify(b)}`).toHaveLength(4);
      expect(x[2] - x[1]).toBeCloseTo(dims.Wc, 2);
      expect([x[1] - x[0], x[3] - x[2]].map((v) => +v.toFixed(2))).toEqual([+dims.walls.left.toFixed(2), +dims.walls.right.toFixed(2)]);
      const z = crossings(mesh, 2, [(x[1] + x[2]) / 2 + 9.3, y]);
      expect(z[1] - z[0]).toBeCloseTo(dims.B, 2);
    }
  }, 120_000);
  it('corner: the inner radius is the corner of the phone plus the clearance', () => {
    for (const { mesh, dims } of pieces('corner')) {
      const b = bbox(mesh), zc = phone.body.thickness * 0.395, r = dims.cavityCorners.bl;
      // left wall and bottom wall of the cavity, then the arc on the way between them
      const x0 = crossings(mesh, 0, [b.lo[1] + dims.walls.bottom + r + 1.337, zc])[1], y0 = crossings(mesh, 1, [b.lo[0] + dims.walls.left + r + 1.337, zc])[1];
      const inX = r * (1 - Math.SQRT1_2), hit = crossings(mesh, 0, [y0 + inX, zc])[1];
      expect(hit - x0, 'arc').toBeCloseTo(inX, 1);
    }
  }, 120_000);
  it('charging port and buttons: openings have the calculated size', () => {
    const port = phone.bottom.find((f) => f.kind === 'usb-c')!;
    for (const { mesh, own, dims } of pieces('port')) {
      const b = bbox(mesh), y = b.lo[1] + Math.max(0.4, dims.walls.bottom - 0.8) + (dims.walls.bottom - Math.max(0.4, dims.walls.bottom - 0.8)) / 2; // behind the plug recess
      // through the middle of the port from back to front (on iPhones the speaker openings run into it sideways)
      const z = crossings(mesh, 2, [(b.lo[0] + b.hi[0]) / 2 + port.x + 0.0137, y]), mid = phone.body.thickness / 2;
      const up = z.find((v) => v > mid)!, down = [...z].reverse().find((v) => v < mid)!;
      expect(up - down).toBeCloseTo(portOpening(own, phone, port, dims).height, 1);
    }
    const side = phone.buttons.filter((q) => q.side === 'left').length > phone.buttons.filter((q) => q.side === 'right').length ? 'left' : 'right';
    const spans = resolveConstruction(d, phone, material).resolved.reliefSpans;
    const free = phone.buttons.filter((q) => q.side === side && !spans.some((s) => s.side === side && s.y0 <= phone.body.height / 2 - q.fromTop + q.length / 2 + 2 && s.y1 >= phone.body.height / 2 - q.fromTop - q.length / 2 - 2)); // others run into the relief
    for (const { mesh, own, dims } of pieces('buttons')) {
      const b = bbox(mesh), w = crossings(mesh, 0, [b.lo[1] + 1.037, phone.body.thickness * 0.395]);
      const x = side === 'right' ? (w[w.length - 1] + w[w.length - 2]) / 2 : (w[0] + w[1]) / 2; // middle of the wall, not of a reinforcement rib
      const y = crossings(mesh, 1, [x, phone.body.thickness / 2 + 0.0011]);
      const gaps = y.slice(1).map((v, i) => +(v - y[i]).toFixed(1));
      expect(Math.min(y[1] - y[0], y[y.length - 1] - y[y.length - 2]), 'solid wall at both ends').toBeGreaterThan(4);
      for (const q of free) expect(gaps, q.id).toContain(+buttonOpening(own, phone, q, dims).length.toFixed(1));
    }
  }, 120_000);
  it('camera: the opening has the size of the layout', () => {
    for (const { mesh, own } of pieces('camera')) {
      const l = resolveCameraLayout(own, phone, material, null), m = l.openings.find((q) => q.kind === 'module') ?? l.openings[0];
      const z = -0.4137, b = bbox(mesh);
      const widest = Math.max(...Array.from({ length: 40 }, (_, k) => { const x = crossings(mesh, 0, [b.lo[1] + (b.hi[1] - b.lo[1]) * (0.35 + k * 0.01), z]); return x.length < 3 ? 0 : Math.max(...x.slice(1).map((v, i) => v - x[i])); }));
      expect(widest).toBeCloseTo(Math.max(...m.outline.map((p) => p[0])) - Math.min(...m.outline.map((p) => p[0])), 1);
    }
  }, 120_000);
});
