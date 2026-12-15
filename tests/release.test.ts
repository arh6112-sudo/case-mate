/** Release gating: which features are available at every crowdfunding stage, and that nothing gets around it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FEATURES, feature, fundingFor } from '@/data/release/features';
import { STAGE_IDS, STAGES } from '@/data/release/stages';
import { DEFAULT_DEVICE_GROUP, GROUP_STAGE } from '@/data/release/devices';
import { BASELINE, buildOverride, releaseStateSchema, type ReleaseState } from '@/data/release/state';
import { availability, dimensionLock, pathFeature, automaticParams, compatibleCopy, designViolations, deviceExportProblem, FeatureLockedError, isAvailable, isDeviceAvailable, materialFeature, releasedLayer, upcoming } from '@/engine/release/eligibility';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { caseStyles } from '@/data/case-styles';
import { createDefaultDesign, createQRLayer, createShapeLayer, createTextLayer } from '@/data/defaults';
import { templates } from '@/data/templates';
import { PATTERNS, type Design } from '@/types/design';
import { CATEGORY_FEATURE, useEditor, type Category } from '@/store/editor';
import { useRelease } from '@/store/release';
import { exportDesign, FORMAT_FEATURE, saveBlob, type ExportFormat } from '@/services/download';
import { exportCalibrationGeometry, exportGeometry } from '@/services/geometryClient';

const at = (stage: number, more: Partial<ReleaseState> = {}): ReleaseState => ({ ...BASELINE, stage, ...more });
const allApproved = (stage: number) => at(stage, { approvedFeatures: FEATURES.map((f) => f.id) });
const set = (s: ReleaseState) => useRelease.getState().setState(s);
const fresh = (over: Partial<Design> = {}) => createDefaultDesign(over);
const withParams = (p: Partial<Design['params']>, over: Partial<Design> = {}) => { const d = fresh(over); return { ...d, params: { ...d.params, ...p } }; };
const ids = (d: Design, s: ReleaseState) => designViolations(d, s).map((v) => v.featureId);

describe('registry', () => {
  it('has unique ids, known dependencies and goals that match the plan', () => {
    expect(new Set(FEATURES.map((f) => f.id)).size).toBe(FEATURES.length);
    for (const f of FEATURES) {
      f.dependsOn.forEach((d) => expect(() => feature(d)).not.toThrow());
      if (f.stage === null && f.id !== 'fulfilment.printing') expect(f.visibility, f.id).toBe('internal');
      expect(fundingFor(f)?.amount ?? null).toBe(f.stage === null ? null : STAGES[f.stage].fundingTarget);
    }
    expect(STAGES.map((s) => s.fundingTarget)).toEqual([null, 5000, 7000, 10000, 15000, 18000, 22000, 27000, 30000, 33000, 40000]);
  });
  it('every future feature needs individual approval or is not implemented', () => {
    for (const f of FEATURES) if (f.stage !== null && f.stage > 1) expect(f.readiness, f.id).not.toBe('ready');
  });
});

describe.each(STAGE_IDS.map((s) => [s]))('stage %i', (stage) => {
  it('opens finished features up to this goal, and nothing later, unassigned or unimplemented', () => {
    for (const f of FEATURES) {
      const got = isAvailable(f.id, allApproved(stage));
      const due = f.stage !== null && f.stage <= stage && f.readiness !== 'not-implemented' && f.dependsOn.every((d) => isAvailable(d, allApproved(stage)));
      expect(got, `${f.id} at ${stage}`).toBe(due);
    }
  });
  it('funding and approval alone activate nothing', () => {
    const funded = at(stage, { fundingReached: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] });
    for (const f of FEATURES) expect(isAvailable(f.id, funded), f.id).toBe(isAvailable(f.id, at(stage)));
    for (const f of FEATURES) if (f.stage === null || f.stage > stage) expect(isAvailable(f.id, allApproved(stage)), f.id).toBe(false);
  });
  it('a needs-approval feature waits for its approval', () => {
    for (const f of FEATURES) if (f.stage !== null && f.stage <= stage && f.readiness === 'needs-approval') expect(availability(f.id, at(stage)), f.id).not.toBe('available');
  });
  it('opens exactly the device groups due', () => {
    for (const p of builtinPhones) {
      const g = DEFAULT_DEVICE_GROUP.get(p.id);
      const due = g && GROUP_STAGE[g];
      expect(isDeviceAvailable(p.id, allApproved(stage)), p.id).toBe(due !== null && due !== undefined && due <= stage);
    }
  });
  it('a compatible copy of any design fits the release and leaves the original alone', () => {
    const d = withParams({ wall: 3, back: 2.9, edgeShape: 'chamfer', cameraShape: 'hexagon', pattern: 'carbon', patternMode: 'perforate', texture: 'knurl', textureDepth: 0.9, screenLip: 2, magnetRecessDepth: 0.5 }, {
      phoneId: 'my-own-phone', materialId: 'mine', style: 'magnetic', layers: [createTextLayer(), createShapeLayer(), createQRLayer()],
      accessories: [{ id: 'a', kind: 'lanyard-tab', visible: true, anchor: 'left', hole: 3.5, length: 9, thickness: 2.4 }],
    });
    const before = JSON.stringify(d);
    const c = compatibleCopy(d, allApproved(stage));
    expect(designViolations(c, allApproved(stage))).toEqual([]);
    expect(JSON.stringify(d)).toBe(before);
    expect(c.id).not.toBe(d.id);
  });
  it('switching a feature off wins over everything', () => {
    expect(isAvailable('studio.design', { ...allApproved(stage), disabledFeatures: ['studio.design'] })).toBe(false);
  });
});

describe('stage 0: public preview', () => {
  const s = at(0);
  it('has no sharing or checkout; downloads are open except files of unreleased tools', () => {
    for (const f of FEATURES.filter((x) => x.id.startsWith('commerce.') || x.id.startsWith('sharing.'))) expect(isAvailable(f.id, s), f.id).toBe(false);
    expect(FEATURES.filter((x) => x.id.startsWith('export.') && isAvailable(x.id, s)).map((x) => x.id).sort()).toEqual(['export.3mf', 'export.drawing', 'export.project', 'export.stl', 'export.visual']);
    expect(isAvailable('multipart.export', s)).toBe(true);
  });
  it('offers 12 phones, 5 styles, the core materials and 6 patterns', () => {
    expect(builtinPhones.filter((p) => isDeviceAvailable(p.id, s))).toHaveLength(12);
    expect(caseStyles.filter((x) => !ids(fresh({ style: x.id, params: { ...fresh().params, ...x.defaults } }), s).length).map((x) => x.id)).toEqual(['slim', 'rugged', 'bumper', 'lattice', 'designer']);
    expect(PATTERNS.filter((p) => p !== 'none' && !ids(withParams({ pattern: p }), s).length)).toHaveLength(6);
    expect(new Set(builtinMaterials.filter((m) => !ids(fresh({ materialId: m.id }), s).length).map((m) => m.family))).toEqual(new Set(['PLA', 'PETG', 'TPU']));
  });
  it('every available style works with every available material and phone', () => {
    for (const p of builtinPhones.filter((x) => isDeviceAvailable(x.id, s))) for (const m of builtinMaterials) for (const st of caseStyles) {
      const d = fresh({ phoneId: p.id, materialId: m.id, style: st.id });
      const params = automaticParams({ ...d, params: { ...d.params, ...st.defaults } }, s);
      expect(ids({ ...d, params }, s).filter((x) => x !== 'materials.additional' && x !== 'styles.magnetic'), `${p.id} ${m.id} ${st.id}`).toEqual([]);
    }
  });
  it.each<[string, Design, string]>([
    ['launch phone', fresh({ phoneId: 'apple-iphone-13' }), 'catalog.launch'],
    ['goal 2 phone', fresh({ phoneId: 'google-pixel-9' }), 'catalog.stage2'],
    ['goal 5 phone', fresh({ phoneId: 'xiaomi-15' }), 'catalog.stage5'],
    ['custom phone', fresh({ phoneId: 'custom-phone-1' }), 'devices.custom'],
    ['wall', withParams({ wall: 3 }), 'shell.thickness'],
    ['back', withParams({ back: 3 }), 'shell.thickness'],
    ['edge', withParams({ edgeShape: 'flat' }), 'shell.edges'],
    ['camera shape', withParams({ cameraShape: 'circle' }), 'camera.protection-shape'],
    ['camera protection', withParams({ cameraProtection: 1.5 }), 'camera.protection-shape'],
    ['extended pattern', withParams({ pattern: 'kumiko' }), 'patterns.extended'],
    ['carbon', withParams({ pattern: 'carbon' }), 'effects.carbon-fiber'],
    ['engraved pattern', withParams({ pattern: 'hex', patternMode: 'engrave' }), 'geometry.engrave-emboss'],
    ['perforated pattern', withParams({ pattern: 'hex', patternMode: 'perforate' }), 'patterns.perforated'],
    ['texture depth', withParams({ texture: 'dots', textureDepth: 0.8 }), 'geometry.engrave-emboss'],
    ['magnet', withParams({ magnetRecessDepth: 0.5 }), 'styles.magnetic'],
    ['shrinkage', fresh({ fit: { ...fresh().fit, shrinkageOverride: 1 } }), 'engineering.precision-fit'],
    ['unknown fit value', { ...fresh(), fit: { ...fresh().fit, left: 0.2 } as Design['fit'] }, 'engineering.precision-fit'],
    ['lip', withParams({ screenLip: 2 }), 'engineering.construction'],
    ['construction mode', { ...fresh(), construction: { ...fresh().construction, mode: 'rigid' } }, 'engineering.construction'],
    ['text', fresh({ layers: [createTextLayer({ mode: 'inlay' })] }), 'personalization.text'],
    ['shape', fresh({ layers: [createShapeLayer({ mode: 'inlay' })] }), 'personalization.shapes'],
    ['QR', fresh({ layers: [createQRLayer({ mode: 'inlay' })] }), 'personalization.qr'],
    ['part dimensions', { ...fresh(), assembly: { enabled: true, components: { 'main-contour': { height: 2 } } } } as Design, 'multipart.dimensions'],
    ['part material', { ...fresh(), assembly: { enabled: true, components: { 'main-contour': { materialId: builtinMaterials.find((m) => materialFeature(m.id) === 'materials.additional')!.id } } } } as Design, 'materials.additional'],
  ])('rejects a design with: %s', (_n, d, id) => { expect(ids(d, s)).toContain(id); });
});

describe('stage 1: official launch', () => {
  const s = at(1);
  it('keeps every format of the preview; calibration prints and phone profiles stay with their unreleased tools', () => {
    for (const f of Object.keys(FORMAT_FEATURE) as ExportFormat[]) expect(isAvailable(FORMAT_FEATURE[f], s), f).toBe(true);
    for (const id of ['export.calibration', 'export.phone-profile']) expect(isAvailable(id, s), id).toBe(false);
  });
  it('has 30+ phones; phones with estimated dimensions stay blocked for export until approved', () => {
    const open = builtinPhones.filter((p) => isDeviceAvailable(p.id, s));
    expect(open.length).toBeGreaterThanOrEqual(30);
    for (const p of open) expect(!!deviceExportProblem(p, s), p.id).toBe(p.verification === 'demonstration');
    const est = open.find((p) => p.verification === 'demonstration')!;
    expect(deviceExportProblem(est, at(1, { approvedDevices: [est.id] }))).toBeNull();
  });
  it('subscriptions stay closed until approved', () => {
    expect(isAvailable('commerce.subscriptions', s)).toBe(false);
    expect(isAvailable('commerce.subscriptions', at(1, { approvedFeatures: ['commerce.subscriptions'] }))).toBe(true);
  });
  it('still locks goal 2 and later', () => {
    for (const f of FEATURES) if (f.stage !== null && f.stage > 1) expect(isAvailable(f.id, s), f.id).toBe(false);
  });
});

describe('multipart release assignment (owner, 2026-12-14)', () => {
  const mp = (components: Record<string, object> = {}) => ({ ...fresh(), assembly: { enabled: true, components } }) as Design;
  const approved = (stage: number, ids: string[]) => at(stage, { approvedFeatures: ids });
  it('viewing and export are open in the preview; dimensions need goal 2 and approval', () => {
    expect(feature('multipart.view').stage).toBe(0);
    expect(feature('multipart.export')).toMatchObject({ stage: 0, readiness: 'ready' });
    expect(feature('multipart.dimensions').stage).toBe(2);
    expect(feature('multipart.dimensions').readiness).toBe('needs-approval');
    for (const id of ['multipart.view', 'multipart.export']) expect(isAvailable(id, at(0)), id).toBe(true);
    // the preview never shares or sells, even with every approval
    const all = allApproved(0);
    for (const id of ['multipart.dimensions', 'sharing.links', 'commerce.subscriptions']) expect(isAvailable(id, all), id).toBe(false);
    expect(isAvailable('multipart.export', at(1, { disabledFeatures: ['multipart.view'] }))).toBe(false); // depends on view
    expect(isAvailable('multipart.dimensions', approved(1, ['multipart.view', 'multipart.dimensions']))).toBe(false);
    expect(isAvailable('multipart.dimensions', approved(2, ['multipart.view', 'multipart.dimensions']))).toBe(true);
    // advanced engineering inspection stays unassigned
    expect(isAvailable('engineering.inspection', approved(2, ['multipart.view', 'multipart.dimensions']))).toBe(false);
  });
  it('not the ring grip accessory', () => {
    expect(FEATURES.find((x) => x.id === 'accessories.ring')?.stage).toBe(6);
  });
  it('colour, material and on/off per part are basic; dimensions and attachment need goal 2', () => {
    const s = approved(0, ['multipart.view']);
    expect(ids(mp({ 'main-contour': { color: '#ff0000', materialId: 'pla', enabled: false } }), s)).toEqual([]);
    expect(ids(mp({ 'main-contour': { method: 'auto' } }), s)).toEqual([]);
    for (const k of [{ height: 1 }, { width: 2 }, { clearance: 0.2 }, { method: 'snap' }]) expect(ids(mp({ 'main-contour': k }), s)).toContain('multipart.dimensions');
    expect(ids(mp({ 'main-contour': { height: 1 } }), approved(2, ['multipart.view', 'multipart.dimensions']))).toEqual([]);
  });
  it('a compatible copy keeps basic part choices and drops dimensions or the whole assembly', () => {
    const d = mp({ 'main-contour': { color: '#00ff00', height: 1.2, clearance: 0.3 } });
    const view = compatibleCopy(d, approved(0, ['multipart.view'])) as Design & { assembly?: { components: Record<string, object> } };
    expect(view.assembly?.components['main-contour']).toEqual({ color: '#00ff00' });
    expect((compatibleCopy(d, at(0, { disabledFeatures: ['multipart.view'] })) as { assembly?: unknown }).assembly).toBeUndefined();
    const other = builtinMaterials.find((m) => materialFeature(m.id) === 'materials.additional')!.id;
    const copy = compatibleCopy(mp({ 'main-contour': { color: '#00ff00', materialId: other } }), at(0)) as typeof view;
    expect(copy.assembly?.components['main-contour']).toEqual({ color: '#00ff00' });
    expect((d as unknown as { assembly: { components: Record<string, object> } }).assembly.components['main-contour']).toEqual({ color: '#00ff00', height: 1.2, clearance: 0.3 });
  });
});

describe('dimension corrections in the 2D viewer (owner decision 2026-12-14)', () => {
  const s = at(0), off = at(0, { disabledFeatures: ['engineering.dimension-edit'] });
  const base = fresh();
  const corrections: [string, Design, string][] = [
    ['fit', fresh({ fit: { ...base.fit, clearanceX: 0.1 } }), 'engineering.precision-fit'],
    ['relief', fresh({ construction: { ...base.construction, relief: { ...base.construction.relief, margin: 8 } } }), 'engineering.construction'],
    ['button opening', fresh({ openings: { 'btn:pwr': { length: 3 } } }), 'engineering.construction'],
    ['camera opening', fresh({ camera: { adjust: 'individual', openings: { module: { clearance: 1, offset: [0.2, 0] } }, combined: [] } }), 'engineering.camera-openings'],
  ];
  it.each(corrections)('%s: free in the preview, for nobody once switched off', (_n, d, id) => {
    expect(ids(d, s)).toEqual([]);
    expect(ids(d, off)).toEqual([id]);
    expect(designViolations(compatibleCopy(d, off), off)).toEqual([]);
  });
  it('does not open the neighbouring features', () => {
    for (const f of ['shell.thickness', 'shell.edges', 'camera.protection-shape', 'engineering.precision-fit', 'engineering.construction', 'engineering.camera-openings', 'multipart.dimensions', 'engineering.advanced-mode']) expect(isAvailable(f, s), f).toBe(false);
    const cam = (o: object, combined: string[][] = []) => fresh({ camera: { adjust: 'individual', openings: { module: o }, combined } });
    for (const d of [cam({ protection: 1 }), cam({ surroundWidth: 2 }), cam({ shape: 'pill' }), cam({}, [['lens-1', 'lens-2']])]) expect(ids(d, s)).toEqual(['engineering.camera-openings']);
    expect(ids(fresh({ construction: { ...base.construction, relief: { ...base.construction.relief, notch: false } } }), s)).toEqual(['engineering.construction']);
    // an optional setting that the default design does not contain is locked as well
    const arms = fresh({ construction: { ...base.construction, retention: 'spring-arms' } });
    expect(ids(arms, s)).toEqual(['engineering.construction']);
    expect(compatibleCopy(arms, s).construction.retention).toBeUndefined();
    expect(ids(fresh({ construction: { ...base.construction, retention: 'auto' } }), s)).toEqual([]);
  });
  it('a crowdfunding lock cannot be bypassed through the 2D drawing, and opens in both places together', () => {
    const PATHS = ['params.wall', 'params.back', 'params.edgeRadius', 'params.cameraProtection', 'assembly.components.main-contour.clearance', 'assembly.components.main-contour.height', 'assembly.components.main-contour.width'];
    set(s); useEditor.getState().load(fresh());
    for (const p of PATHS) {
      expect(dimensionLock(p, s), p).toContain('goal 2');
      expect(isAvailable(pathFeature(p)!, s), p).toBe(false); // the same feature id hides the slider in the panels
      expect(dimensionLock(p, allApproved(2)), p).toBeNull();
      expect(isAvailable(pathFeature(p)!, allApproved(2)), p).toBe(true);
    }
    const before = useEditor.getState().design;
    for (const [p, v] of [['params.wall', 2.2], ['params.back', 2.2]] as const) expect(useEditor.getState().setValue(p as never, v).ok, p).toBe(false);
    expect(useEditor.getState().design).toBe(before);
  });
});

describe('personalization before and after goal 5', () => {
  it('is inlay only until engraving opens', () => {
    const three = allApproved(3), five = allApproved(5);
    expect(releasedLayer(createTextLayer(), three).mode).toBe('inlay');
    expect(ids(fresh({ layers: [createTextLayer({ mode: 'emboss' })] }), three)).toEqual(['geometry.engrave-emboss']);
    expect(ids(fresh({ layers: [createTextLayer({ mode: 'inlay' })] }), three)).toEqual([]);
    expect(ids(fresh({ layers: [createTextLayer({ mode: 'emboss' }), createShapeLayer()] }), five)).toEqual([]);
  });
});

describe('release state', () => {
  it('the build override accepts only stages and "internal"; anything else fails closed', () => {
    expect(buildOverride('')).toBeNull();
    for (const bad of ['11', '-1', '1.5', 'all', 'true', 'INTERNAL']) expect(buildOverride(bad), bad).toBeNull();
    expect(buildOverride('3')).toMatchObject({ stage: 3, internal: false });
    expect(buildOverride('internal')!.internal).toBe(true);
    expect(BASELINE).toMatchObject({ stage: 0, internal: false, checkoutEnabled: false });
  });
  it('a server state can never claim to be an internal build', () => {
    expect(releaseStateSchema.parse({ ...BASELINE, internal: true })).not.toHaveProperty('internal');
  });
  it('ignores browser storage and URL parameters', async () => {
    vi.resetModules(); vi.stubEnv('NEXT_PUBLIC_RELEASE_STAGE', '');
    const mod = await import('@/store/release');
    await mod.loadRelease();
    expect(mod.releaseState()).toEqual(BASELINE);
    vi.unstubAllEnvs(); vi.resetModules();
  });
  it('announces only public, scheduled, unavailable features', () => {
    for (const f of upcoming(FEATURES, at(0))) { expect(f.visibility).toBe('public'); expect(f.stage).not.toBeNull(); }
    expect(upcoming(FEATURES, at(0)).map((f) => f.id)).not.toContain('engineering.calibration');
  });
});

describe('the editor and the services enforce the release', () => {
  const st = () => useEditor.getState();
  beforeEach(() => { set(at(0)); st().load(fresh()); useRelease.getState().showNotice(null); });

  it('refuses locked edits and explains why', () => {
    const d = st().design;
    st().update((x) => ({ ...x, params: { ...x.params, edgeShape: 'flat' } }));
    expect(st().design).toBe(d);
    expect(useRelease.getState().notice).toBe('shell.edges');
    st().addLayer(createTextLayer()); expect(st().design.layers).toHaveLength(0);
    st().applyPatch({ kind: 'params', values: { cameraProtection: 1.5 } }); expect(st().design).toBe(d);
    expect(st().setValue('params.screenLip' as never, 2).ok).toBe(false);
    st().update((x) => ({ ...x, phoneId: 'google-pixel-9' })); expect(st().design.phoneId).toBe(d.phoneId);
    expect(st().past).toHaveLength(0);
  });
  it('allows launch edits, undo and redo', () => {
    st().update((x) => ({ ...x, params: { ...x.params, pattern: 'hex' } }));
    expect(st().design.params.pattern).toBe('hex');
    st().undo(); expect(st().design.params.pattern).toBe('none');
    st().redo(); expect(st().design.params.pattern).toBe('hex');
  });
  it('any sequence of styles and materials stays inside the release', () => {
    for (const a of ['rugged', 'slim', 'bumper', 'rugged', 'lattice', 'designer', 'slim'] as const) for (const m of ['pla', 'tpu-95a', 'petg']) {
      st().setStyle(a); expect(st().design.style).toBe(a);
      st().update((x) => ({ ...x, materialId: m })); expect(st().design.materialId).toBe(m);
      expect(designViolations(st().design, at(0))).toEqual([]);
    }
  });
  it('locked tools cannot be opened', () => {
    st().setWorkspace('advanced'); expect(st().workspace).toBe('basic');
    st().setWorkspaceView('2d'); expect(st().workspaceView).toBe('2d'); // public since the owner decision of 2026-12-14
    st().setWorkspaceView('3d');
    st().setView({ measure: true, showPhone: false }); expect(st().view.measure).toBe(false); expect(st().view.showPhone).toBe(false);
    for (const c of Object.keys(CATEGORY_FEATURE) as Category[]) { st().setCategory(c); expect(st().category, c).not.toBe(c); }
  });
  it('a project with locked features opens read-only and is never changed', () => {
    const d = withParams({ edgeShape: 'flat' }, { layers: [createTextLayer()] });
    const before = JSON.stringify(d);
    st().load(d, 'p1');
    expect(st().releaseReview!.violations.map((v) => v.featureId)).toEqual(['shell.edges', 'personalization.text', 'geometry.engrave-emboss']);
    st().update((x) => ({ ...x, name: 'changed' }));
    expect(st().design.name).toBe(d.name);
    const original = st().continueWithCopy()!;
    expect(JSON.stringify(original)).toBe(before);
    expect(st()).toMatchObject({ projectId: null, releaseReview: null });
    expect(designViolations(st().design, at(0))).toEqual([]);
  });
  it('rolling the release back locks an open design without changing it', () => {
    set(allApproved(2));
    st().update((x) => ({ ...x, params: { ...x.params, edgeShape: 'flat' } }));
    const d = st().design;
    set(at(0));
    expect(st().releaseReview).not.toBeNull();
    expect(st().design).toBe(d);
    set(allApproved(2));
    expect(st().releaseReview).toBeNull();
  });
  it('a locked template opens read-only', () => {
    st().load(templates.find((t) => t.id === 'mag')!.build());
    expect(st().releaseReview).not.toBeNull();
  });
  it('a format that is switched off cannot be written by any download function', async () => {
    set(at(0, { disabledFeatures: FEATURES.filter((f) => f.id.startsWith('export.')).map((f) => f.id) }));
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    for (const f of Object.keys(FORMAT_FEATURE) as ExportFormat[]) await expect(exportDesign(fresh(), f, async () => null), f).rejects.toThrow(FeatureLockedError);
    for (const f of FEATURES.filter((x) => x.id.startsWith('export.'))) expect(() => saveBlob('x', 'x', 'text/plain', f.id), f.id).toThrow(FeatureLockedError);
    await expect(exportGeometry(fresh(), 'export.stl')).rejects.toThrow(FeatureLockedError);
    await expect(exportCalibrationGeometry(fresh(), {} as never)).rejects.toThrow(FeatureLockedError);
    expect(create).not.toHaveBeenCalled();
    create.mockRestore();
  });
  it.each([0, 1])('at stage %i, locked features and unverified phones cannot be exported', async (stage) => {
    set(at(stage));
    await expect(exportGeometry(withParams({ edgeShape: 'flat' }), 'export.stl')).rejects.toThrow(FeatureLockedError);
    await expect(exportGeometry(fresh({ phoneId: 'samsung-galaxy-s25-ultra' }), 'export.3mf')).rejects.toThrow(/files for printing are not released/);
  });
});
