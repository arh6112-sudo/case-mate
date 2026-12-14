/** Values typed into the 2D drawing, through the editor and the real engine: accepted ones stay, invalid ones are undone. */
import { beforeEach, describe, expect, it } from 'vitest';
import { generate } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { BASELINE } from '@/data/release/state';
import { applyDimensionEdit, rejectDimensionEdit, useDimensionEdit } from '@/store/dimensionEdit';
import { useEditor } from '@/store/editor';
import { useRelease } from '@/store/release';
import { exportBlockers } from '@/engine/pipeline';
import { guardEdit } from '@/engine/validation/editGuard';
import { openingProblems } from '@/engine/validation/openings';
import { findMaterial, findPhone } from '@/data/registry';
import { builtinPhones } from '@/data/phones';
import { input, wasmP } from './helpers';

const st = () => useEditor.getState();
/** what hooks/useGeometry.ts does after an edit */
async function rebuild() {
  const { design, designRevision } = st();
  st().setGeometry(null, 'working');
  st().setGeometry(generate(await wasmP, input(design)), 'idle', null, designRevision);
}

/** goal 2 opens the wall, so wall values can show the judgement of the rebuilt case */
const GOAL2 = { ...BASELINE, stage: 2, approvedFeatures: ['shell.thickness'] };

describe('2D dimension edits', () => {
  beforeEach(async () => {
    useRelease.setState({ state: GOAL2, notice: null });
    useDimensionEdit.setState({ notice: null });
    st().load(createDefaultDesign({ phoneId: 'apple-iphone-16-pro', materialId: 'tpu-95a' }));
    await rebuild();
  });

  it('an accepted value changes the design and the geometry, and undo takes it back', async () => {
    const wall = st().design.params.wall, width = (g = st().geometry!) => g.stats.bbox.max[0] - g.stats.bbox.min[0], w0 = width();
    expect(applyDimensionEdit('params.wall', wall + 0.5, 'dim:wall')).toBeNull();
    await rebuild();
    expect(st().design.params.wall).toBe(wall + 0.5);
    expect(width() - w0).toBeCloseTo(1, 1);
    expect(useDimensionEdit.getState().notice).toBeNull();
    st().undo();
    expect(st().design.params.wall).toBe(wall);
  });

  it('a wall too thin to print is undone with the reason; redo cannot bring it back', async () => {
    const before = st().design;
    expect(applyDimensionEdit('params.wall', 0.6, 'dim:wall')).toBeNull();
    await rebuild();
    expect(st().design).toBe(before);
    expect(useDimensionEdit.getState().notice).toMatch(/Change undone.*wall/i);
    expect(st().future).toEqual([]);
  });

  it('values outside the schema and locked parameters are refused at once', () => {
    useRelease.setState({ state: BASELINE });
    expect(applyDimensionEdit('params.wall', 2, 'dim:wall')).toBeTruthy(); // goal 2
    useRelease.setState({ state: GOAL2 });
    const before = st().design;
    expect(applyDimensionEdit('params.wall', 9, 'dim:wall')).toBeTruthy();
    expect(applyDimensionEdit('params.screenLip', 2, 'dim:lip')).toBeTruthy();
    expect(st().design).toBe(before);
  });

  it('a failed generation undoes the edit; a problem that existed before does not', () => {
    const wall = st().design.params.wall;
    applyDimensionEdit('params.wall', wall + 0.5, 'dim:wall');
    st().setGeometry(null, 'working');
    st().setGeometry(null, 'error', 'no solid');
    expect(st().design.params.wall).toBe(wall);
    expect(useDimensionEdit.getState().notice).toContain('no solid');
    const g = st().geometry!;
    const bad = { ...g, checks: [...g.checks, { id: 'x', label: 'X', status: 'fail' as const, detail: 'y', group: 'geometry' as const, basis: 'geometry' as const }] };
    expect(rejectDimensionEdit(g, bad as typeof g)).toContain('X');
    expect(rejectDimensionEdit(bad as typeof g, bad as typeof g)).toBeNull();
  });

  it('a later edit is not undone by the judgement of an earlier one', async () => {
    applyDimensionEdit('params.wall', 0.6, 'dim:wall');
    st().update((d) => ({ ...d, params: { ...d.params, wall: 2 } }));
    await rebuild();
    expect(st().design.params.wall).toBe(2);
  });
});

describe('openings cannot run into each other, in any order', () => {
  const S25 = () => createDefaultDesign({ phoneId: 'samsung-galaxy-s25', materialId: 'petg' });
  const ctx = (d: ReturnType<typeof S25>) => [findPhone(d.phoneId), findMaterial(d.materialId)] as const;
  it('the standard openings of every phone and material pass', () => {
    for (const p of builtinPhones) for (const materialId of ['pla', 'petg', 'tpu-95a']) { const d = createDefaultDesign({ phoneId: p.id, materialId }); expect(openingProblems(d, ...ctx(d)), `${p.id} ${materialId}`).toEqual([]); }
  });
  it('an imported design with overlapping buttons is reported and cannot be exported', async () => {
    const d = S25(), phone = findPhone(d.phoneId);
    const side = phone.buttons.map((b) => b.side).find((s, i, all) => all.indexOf(s) !== i)!;
    d.openings = Object.fromEntries(phone.buttons.filter((b) => b.side === side).map((b) => [`btn:${b.id}`, { length: 8 }]));
    const problems = openingProblems(d, ...ctx(d));
    expect(problems.length, JSON.stringify(phone.buttons)).toBeGreaterThan(0);
    const r = generate(await wasmP, input(d));
    expect(exportBlockers(r).join(' ')).toContain('Button and port openings');
    expect(guardEdit(S25(), d).ok).toBe(false);
  });
  it('widening the relief after a button opening was enlarged is refused before the two meet', () => {
    let refused = 0;
    for (const materialId of ['pla', 'petg']) for (const phoneId of ['samsung-galaxy-s25', 'apple-iphone-16-pro', 'samsung-galaxy-s25-ultra']) {
      let d = createDefaultDesign({ phoneId, materialId });
      const phone = findPhone(phoneId);
      for (const b of phone.buttons) { const next = { ...d, openings: { ...d.openings, [`btn:${b.id}`]: { length: 5 } } }; if (guardEdit(d, next).ok) d = next; }
      for (let margin = 6; margin <= 20; margin += 1) {
        const next = { ...d, construction: { ...d.construction, relief: { ...d.construction.relief, margin } } };
        if (!guardEdit(d, next).ok) { refused++; break; }
        expect(openingProblems(next, ...ctx(next))).toEqual([]);
        d = next;
      }
    }
    expect(refused).toBeGreaterThan(0);
  });
});
