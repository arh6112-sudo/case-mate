/**
 * Camera protection review of every built-in phone, measured on the finished solids (not on the plan):
 * rim height, opening clearance, narrowest wall, and how freely light leaves the flash and reaches the lenses.
 * CAMERA_REVIEW=1 writes docs/compatibility/camera-protection.csv. Calculated from phone profiles; no phone was measured.
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CS, M } from '@/engine/geometry/manifold';
import { scoped } from '@/engine/geometry/manifold';
import { QUALITY } from '@/engine/geometry/shapes';
import { buildCase } from '@/engine/geometry/case';
import { cameraTop } from '@/engine/geometry/camera';
import { resolveConstruction } from '@/engine/geometry/construction';
import { resolveCameraLayout } from '@/engine/camera/layout';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { input, wasmP } from './helpers';

const WRITE = process.env.CAMERA_REVIEW === '1';
/** half of a 120° picture diagonal, the widest common phone camera */
const WIDE = Math.tan((60 * Math.PI) / 180);

const distance = (cs: CS, x: number, y: number) => {
  let best = Infinity;
  for (const p of cs.toPolygons()) p.forEach(([ax, ay], i) => {
    const [bx, by] = p[(i + 1) % p.length], dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  });
  return best;
};
/** widest opening that removes nothing = narrowest wall (up to 3 mm) */
const narrowest = (cs: CS) => {
  if (cs.isEmpty()) return NaN;
  const lost = (w: number) => cs.subtract(cs.offset(-w / 2, 'Round', 2, 64).offset(w / 2 + 0.03, 'Round', 2, 64)).area();
  let w = 0.4; while (w < 3 && lost(w + 0.05) < 0.02) w += 0.05;
  return w;
};

const rows: Record<string, string | number>[] = [];
describe('camera protection', () => {
  it.each(builtinPhones.map((p) => [p.id, p] as const))('%s', async (id, p) => {
    const wasm = await wasmP;
    const row: Record<string, string | number> = { phone_id: id, phone: `${p.brand} ${p.model}`, camera_data: p.dataStatus?.camera ?? p.verification,
      ring_height: p.camera.bump, island_height: p.camera.plateau ?? '', glass_height: p.camera.glass ?? 'unknown' };
    for (const separate of [false, true]) scoped(() => {
      const i = input(createDefaultDesign({ phoneId: id, materialId: 'pla', ...(separate ? { assembly: { enabled: true, components: {} } } : {}) }));
      const { dims, resolved } = resolveConstruction(i.design, i.phone, i.material);
      const layout = resolveCameraLayout(i.design, i.phone, i.material, i.printer);
      const b = buildCase(wasm, QUALITY.preview, i.design, i.phone, dims, resolved, i.fonts, 'preview', layout, { material: i.material, printer: i.printer });
      const solids: M[] = [b.combined, ...(b.assembly?.components.map((c) => c.m) ?? [])];
      const all = solids.length > 1 ? wasm.Manifold.union(solids) : b.combined;
      const top = -all.boundingBox().min[2];
      const hs: number[] = []; for (let h = 0.05; h < top; h += 0.15) hs.push(h); hs.push(top - 0.02);
      const slices = hs.map((h) => [h, all.slice(-h)] as const);
      /** free half angle from a point at height h0, over every height above it */
      const free = (c: readonly [number, number], h0: number) => Math.min(90, ...slices.filter(([h]) => h > h0 + 1e-3).map(([h, s]) => (Math.atan2(distance(s, -c[0], c[1]), h - h0) * 180) / Math.PI));
      const pre = separate ? 'parts_' : '';
      const of = (k: string) => layout.components.filter((c) => c.kind === k);
      row[pre + 'rim_height'] = +top.toFixed(2);
      row[pre + 'rim_above_camera'] = +(top - cameraTop(p.camera)).toFixed(2);
      row[pre + 'flash_free_angle'] = of('flash').length ? Math.round(Math.min(...of('flash').map((c) => free(c.center, c.protrusion)))) : '';
      row[pre + 'sensor_free_angle'] = of('sensor').length ? Math.round(Math.min(...of('sensor').map((c) => free(c.center, c.protrusion)))) : '';
      // how deep below the ring top the entrance pupil may lie before a 120° picture would see the rim
      row[pre + 'pupil_depth_for_120deg'] = +Math.min(9, ...of('lens').flatMap((c) => slices.filter(([h]) => h > c.protrusion).map(([h, s]) => distance(s, -c.center[0], c.center[1]) / WIDE - (h - c.protrusion)))).toFixed(2);
      if (!separate) {
        row.opening_clearance = +Math.min(...layout.openings.map((o) => o.clearance)).toFixed(2);
        row.openings = layout.openings.map((o) => `${o.kind} ${o.width.toFixed(1)}x${o.height.toFixed(1)}`).join('; ');
        const rim = b.combined.slice(-(top - 0.3));
        row.rim_wall = top > dims.B + 0.3 ? +narrowest(rim).toFixed(2) : '';
        // a closed rim has an inner contour; next to the edge of the case it can be open on one or two sides
        row.rim_closed = top > dims.B + 0.3 ? (rim.toPolygons().length > rim.decompose().length ? 'yes' : 'no') : '';
      } else {
        const parts = b.assembly?.components ?? [];
        row.parts = parts.length;
        row.parts_wall = parts.length ? +Math.min(...parts.map((c) => narrowest(c.m.slice(-dims.B + 0.3)))).toFixed(2) : '';
        row.parts_gap = parts.length ? Math.min(...parts.map((c) => c.tolerance.radial)) : '';
        row.parts_under_flange = parts.length ? +Math.min(...parts.map((c) => c.attachment.ledge)).toFixed(2) : '';
      }
    });
    rows.push(row);
    expect(row.rim_above_camera, 'rim stands above the highest point of the camera').toBeGreaterThanOrEqual(0.4);
    expect(row.flash_free_angle === '' || (row.flash_free_angle as number) >= 45, `flash light leaves at ${row.flash_free_angle}°`).toBe(true);
    if (row.rim_wall !== '') expect(row.rim_wall, 'rim is at least two printed lines wide').toBeGreaterThanOrEqual(0.78);
    expect(row.opening_clearance as number).toBeGreaterThan(0);
  }, 120000);
  it.runIf(WRITE)('writes the table', () => {
    const dir = join(__dirname, '..', 'docs', 'compatibility'); mkdirSync(dir, { recursive: true });
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    writeFileSync(join(dir, 'camera-protection.csv'), [keys.join(','), ...rows.map((r) => keys.map((k) => r[k] ?? '').join(','))].join('\n') + '\n');
  });
});
