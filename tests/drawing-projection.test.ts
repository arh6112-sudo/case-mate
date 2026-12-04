import { describe, expect, it } from 'vitest';
import { prepareMeshes, projectView, projectSection, sectionLoops } from '@/engine/drawing/projection';
import { loopArea, polylineBounds } from '@/engine/drawing/geom2d';
import { ALL_VIEWS, VIEWS, project, viewCell } from '@/engine/drawing/views';
import type { ViewId } from '@/types/drawing';
import { build } from './drawing-helpers';

describe('orthographic projection of the manufacturing mesh', () => {
  it('projects every view with the documented orientation (paper extents = mesh extents)', async () => {
    const { result, meshes } = await build({ phoneId: 'samsung-galaxy-s25-ultra' });
    const m = prepareMeshes(meshes);
    const { min, max } = result.stats.bbox;
    const expected: Record<Exclude<ViewId, 'iso'>, [number, number, number, number]> = {
      front: [min[0], min[1], max[0], max[1]],
      back: [-max[0], min[1], -min[0], max[1]],
      right: [-max[2], min[1], -min[2], max[1]],
      left: [min[2], min[1], max[2], max[1]],
      top: [min[0], -max[2], max[0], -min[2]],
      bottom: [min[0], min[2], max[0], max[2]],
    };
    for (const v of ALL_VIEWS) {
      const p = projectView(m, v);
      expect(p.visible.length, v).toBeGreaterThan(5);
      if (v === 'iso') continue;
      const e = expected[v];
      p.bbox.forEach((x, i) => expect(x, `${v} bbox[${i}]`).toBeCloseTo(e[i], 3));
      // the drawn visible lines span the full silhouette
      const lb = polylineBounds(p.visible);
      lb.forEach((x, i) => expect(Math.abs(x - e[i]), `${v} line bounds[${i}]`).toBeLessThan(0.3));
    }
  });

  it('shows the camera from the back as visible and from the front as hidden lines', async () => {
    const { meshes, ctx } = await build({ phoneId: 'apple-iphone-16-pro' });
    const m = prepareMeshes(meshes);
    const cam = ctx.phone.camera;
    // back view: s = u, t = v; front view: s = x = -u, t = v
    const near = (lines: number[][], s: number, t: number, r: number) => lines.some((l) => { for (let i = 0; i < l.length; i += 2) if (Math.hypot(l[i] - s, l[i + 1] - t) < r) return true; return false; });
    const back = projectView(m, 'back'), front = projectView(m, 'front');
    const r = Math.hypot(cam.width, cam.height) / 2 + 3;
    expect(near(back.visible, cam.u, cam.v, r)).toBe(true);
    expect(near(front.hidden, -cam.u, cam.v, r)).toBe(true);
    expect(front.hidden.length).toBeGreaterThan(0);
  });

  it('cuts exact closed section loops whose extents match the case', async () => {
    const { result, meshes } = await build({ phoneId: 'google-pixel-9-pro' });
    const m = prepareMeshes(meshes);
    const loops = sectionLoops(m, 'x', 0);
    expect(loops.length).toBeGreaterThan(0);
    for (const l of loops) { expect(l[0]).toBeCloseTo(l[l.length - 2], 4); expect(l[1]).toBeCloseTo(l[l.length - 1], 4); }
    const b = polylineBounds(loops);
    const { min, max } = result.stats.bbox;
    expect(b[1]).toBeCloseTo(min[1], 1); expect(b[3]).toBeCloseTo(max[1], 1);
    expect(b[0]).toBeGreaterThanOrEqual(-max[2] - 1e-3); expect(b[2]).toBeLessThanOrEqual(-min[2] + 1e-3);
    // material area of the cut: positive, smaller than the full envelope rectangle
    const area = Math.abs(loops.reduce((a, l) => a + loopArea(l), 0));
    expect(area).toBeGreaterThan(50);
    expect(area).toBeLessThan((max[1] - min[1]) * (max[2] - min[2]));
    const s = projectSection(m, 'x', 0);
    expect(s.beyond.visible.length).toBeGreaterThan(0);
  });

  it('places views per first-angle (default) and third-angle conventions', () => {
    expect(viewCell('top', 'first-angle')[1]).toBeGreaterThan(viewCell('front', 'first-angle')[1]); // top view below
    expect(viewCell('top', 'third-angle')[1]).toBeLessThan(viewCell('front', 'third-angle')[1]); // top view above
    expect(viewCell('left', 'first-angle')[0]).toBeGreaterThan(viewCell('front', 'first-angle')[0]);
    expect(viewCell('left', 'third-angle')[0]).toBeLessThan(viewCell('front', 'third-angle')[0]);
    // view frames are right-handed and orthonormal
    for (const v of ALL_VIEWS) {
      const d = VIEWS[v];
      const [s, t, depth] = project(d, [d.r[0], d.r[1], d.r[2]]);
      expect(s).toBeCloseTo(1, 6); expect(t).toBeCloseTo(0, 6); expect(depth).toBeCloseTo(0, 6);
    }
  });

  it('projects a real preview mesh quickly', async () => {
    const { meshes } = await build({ phoneId: 'xiaomi-15-ultra' });
    const t0 = performance.now();
    const m = prepareMeshes(meshes);
    for (const v of ALL_VIEWS) projectView(m, v);
    expect(performance.now() - t0).toBeLessThan(4000);
  });
});
