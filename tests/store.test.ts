import { beforeEach, describe, expect, it } from 'vitest';
import { useEditor } from '@/store/editor';
import { createDefaultDesign, createTextLayer } from '@/data/defaults';
import { templates } from '@/data/templates';
import { designSchema } from '@/types/design';
import { parseProject, serializeProject } from '@/engine/export/project';

const s = () => useEditor.getState();

describe('editor store', () => {
  beforeEach(() => s().load(createDefaultDesign()));

  it('undoes and redoes design edits', () => {
    s().update((d) => ({ ...d, materialId: 'pla' }));
    s().update((d) => ({ ...d, style: 'rugged' }));
    expect(s().design.style).toBe('rugged');
    s().undo();
    expect(s().design.style).toBe('slim');
    expect(s().design.materialId).toBe('pla');
    s().undo();
    expect(s().design.materialId).toBe('tpu-95a');
    s().redo();
    s().redo();
    expect(s().design.style).toBe('rugged');
    expect(s().future).toHaveLength(0);
  });

  it('coalesces rapid edits with the same key into one history entry (slider drags)', () => {
    for (let i = 0; i < 10; i++) s().update((d) => ({ ...d, params: { ...d.params, wall: 1 + i / 10 } }), 'param:wall');
    expect(s().past).toHaveLength(1);
    s().undo();
    expect(s().design.params.wall).toBe(createDefaultDesign().params.wall);
  });

  it('adds, selects, duplicates, reorders and removes layers', () => {
    const t = createTextLayer({ text: 'A' });
    s().addLayer(t);
    expect(s().selection).toEqual({ kind: 'layer', id: t.id });
    s().duplicateLayer(t.id);
    expect(s().design.layers).toHaveLength(2);
    const copy = s().design.layers[1];
    s().moveLayer(copy.id, -1);
    expect(s().design.layers[0].id).toBe(copy.id);
    s().removeLayer(copy.id);
    expect(s().design.layers.map((l) => l.id)).toEqual([t.id]);
  });

  it('applies automatic-fix patches to construction without losing relief settings', () => {
    s().applyPatch({ kind: 'construction', values: { relief: { position: 'both' } } });
    const k = s().design.construction;
    expect(k.relief.position).toBe('both');
    expect(k.relief.notch).toBe(true);
  });

  it('keeps style edits valid against the schema', () => {
    for (const st of ['slim', 'rugged', 'bumper', 'lattice', 'magnetic', 'designer'] as const) {
      s().setStyle(st);
      expect(designSchema.safeParse(s().design).success).toBe(true);
    }
  });
});

describe('templates and project files', () => {
  it('every template builds a schema-valid design that round-trips through a project file', () => {
    for (const t of templates) {
      const d = t.build();
      expect(designSchema.safeParse(d).success, t.id).toBe(true);
      const r = parseProject(serializeProject(d));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.design).toEqual(d);
    }
  });

  it('rejects files that are not CaseStudio projects', () => {
    expect(parseProject('{"hello":1}').ok).toBe(false);
    expect(parseProject('not json').ok).toBe(false);
  });
});

describe('drag gestures', () => {
  it('a slow drag is still a single undo step', () => {
    const s = useEditor.getState();
    s.load(createDefaultDesign({ layers: [createTextLayer({ id: 'drag-t', position: [0, -30] })] }));
    const realNow = Date.now;
    let t = realNow();
    Date.now = () => (t += 2000); // 2 s between pointer moves: far beyond slider coalescing
    try {
      for (const v of [-28, -25, -21]) useEditor.getState().updateLayer('drag-t', { position: [0, v] }, 'drag-g1');
    } finally { Date.now = realNow; }
    expect(useEditor.getState().design.layers[0].position).toEqual([0, -21]);
    useEditor.getState().undo();
    expect(useEditor.getState().design.layers[0].position).toEqual([0, -30]);
  });
});
