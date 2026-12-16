/**
 * Feature eligibility: the single rule set that decides what is available. Pure functions of (registry, release state),
 * used by the UI, the editor store, the geometry client, the worker and the tests.
 */
import { caseStyles, defaultParams } from '@/data/case-styles';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { createDefaultDesign } from '@/data/defaults';
import { DEFAULT_DEVICE_GROUP, GROUP_STAGE, type DeviceGroup } from '@/data/release/devices';
import { feature, isFeatureId, type FeatureDef } from '@/data/release/features';
import type { ReleaseState } from '@/data/release/state';
import type { PhoneProfile } from '@/types/profiles';
import { DEFAULT_CAMERA_DESIGN, DEFAULT_FIT, newDesignId, type CaseParams, type CaseStyleId, type Design, type Layer, type PatternId } from '@/types/design';

export type Availability = 'available' | 'coming-soon' | 'not-implemented' | 'awaiting-approval' | 'disabled' | 'unassigned' | 'needs-plan';

/** Commercial side: does the user's plan include features marked 'complete'? (undefined = not a question, e.g. preview) */
export interface AccessContext { completeAccess?: boolean }

export function availability(id: string, st: ReleaseState, ctx: AccessContext = {}): Availability {
  const f = feature(id);
  if (f.readiness === 'not-implemented') return 'not-implemented';
  if (st.disabledFeatures.includes(id)) return 'disabled';
  for (const d of f.dependsOn) { const a = availability(d, st, ctx); if (a !== 'available') return a; }
  if (st.internal || st.developmentAccess?.includes(id)) return 'available';
  if (f.stage === null) return 'unassigned';
  if (f.stage > st.stage) return 'coming-soon';
  if (f.readiness === 'needs-approval' && !st.approvedFeatures.includes(id)) return 'awaiting-approval';
  if (f.access === 'complete' && ctx.completeAccess === false) return 'needs-plan';
  return 'available';
}
export const isAvailable = (id: string, st: ReleaseState, ctx?: AccessContext) => availability(id, st, ctx) === 'available';

export class FeatureLockedError extends Error {
  constructor(public featureId: string) {
    super(`${isFeatureId(featureId) ? feature(featureId).name : featureId}: not available yet.`);
    this.name = 'FeatureLockedError';
  }
}
export function assertAvailable(id: string, st: ReleaseState) {
  if (!isAvailable(id, st)) throw new FeatureLockedError(id);
}

// ---------------------------------------------------------------- devices
export const deviceGroup = (phoneId: string, st: ReleaseState): DeviceGroup => st.deviceGroups[phoneId] ?? DEFAULT_DEVICE_GROUP.get(phoneId) ?? 'unassigned';

const BUILTIN = new Map(builtinPhones.map((p) => [p.id, p]));
const GROUP_FEATURE: Record<DeviceGroup, string> = {
  preview: 'catalog.preview', launch: 'catalog.launch', stage2: 'catalog.stage2', 'stage4-tablets': 'tablets.ipad', stage5: 'catalog.stage5', unassigned: 'devices.unassigned',
};
/** The registry feature a device belongs to. Custom and unknown phones are never public. */
export const deviceFeature = (phoneId: string, st: ReleaseState): string => (BUILTIN.has(phoneId) ? GROUP_FEATURE[deviceGroup(phoneId, st)] : 'devices.custom');
export const isDeviceAvailable = (phoneId: string, st: ReleaseState) => isAvailable(deviceFeature(phoneId, st), st);
export const deviceStage = (phoneId: string, st: ReleaseState) => GROUP_STAGE[deviceGroup(phoneId, st)];

/**
 * A design for a custom phone (the profile travels in the design). Owner decision 2026-12-15 (custom phone generator): its
 * case dimensions (walls, back, edges, lip, clearances, camera protection, openings) are open, because without them a
 * self-measured phone cannot be fitted. Library phones keep the goal locks.
 */
export const isCustomPhone = (d: Pick<Design, 'phoneId' | 'phone'>) => !BUILTIN.has(d.phoneId) && !!d.phone && d.phone.id === d.phoneId;
const customOpen = (d: Pick<Design, 'phoneId' | 'phone'>, st: ReleaseState) => isCustomPhone(d) && isAvailable('devices.custom', st);
const CUSTOM_OPEN: readonly string[] = ['shell.thickness', 'shell.edges', 'camera.protection-shape', 'engineering.precision-fit', 'engineering.construction', 'engineering.camera-openings'];

/** Camera, buttons and ports all come from the manufacturer's drawing (the profile may still await approval). */
export const measuredProfile = (phone: Pick<PhoneProfile, 'dataStatus'>) => !!phone.dataStatus && (['camera', 'buttons', 'ports'] as const).every((k) => phone.dataStatus![k] === 'official-drawing');
/** A funding goal never replaces verified geometry: unapproved phones can be designed for, but not exported. */
export function deviceExportProblem(phone: Pick<PhoneProfile, 'id' | 'brand' | 'model' | 'verification' | 'dataStatus' | 'custom'>, st: ReleaseState): string | null {
  // self-measured phones: the user is told to print the fit tests first; the fit is never called verified
  if (phone.custom && !BUILTIN.has(phone.id) && isAvailable('devices.custom', st)) return null;
  if (st.internal || phone.verification !== 'demonstration' || st.approvedDevices.includes(phone.id)) return null;
  return measuredProfile(phone)
    ? `The ${phone.brand} ${phone.model} is measured from the manufacturer’s drawing, but its fit has not been confirmed yet, so files for printing are not released for it.`
    : `The ${phone.brand} ${phone.model} profile still uses estimated dimensions, so files for printing are not released for it yet.`;
}

// ---------------------------------------------------------------- what a design uses
/** The launch patterns named in the plan; the preview offers these, the launch adds the other released patterns. */
export const PREVIEW_PATTERNS: readonly PatternId[] = ['hex', 'voronoi', 'waves', 'ripple', 'topographic', 'diamond'];
/**
 * The feature a design path belongs to, for edits that do not go through a panel (2D dimensions). Paths not listed are
 * covered by designViolations() when the edit is applied; listing them here lets the 2D viewer show them as reference
 * values up front instead of rejecting the typed value.
 */
export function pathFeature(path: string): string | null {
  if (path.startsWith('phone.')) return 'devices.custom';
  if (path === 'params.wall' || path === 'params.back' || path.startsWith('shell.')) return 'shell.thickness';
  if (path === 'params.edgeShape' || path === 'params.edgeRadius') return 'shell.edges';
  if (path === 'params.cameraShape' || path === 'params.cameraProtection') return 'camera.protection-shape';
  if (path === 'params.screenLip' || path === 'params.lipOverhang' || path.startsWith('construction.')) return 'engineering.construction';
  if (path.startsWith('fit.')) return 'engineering.precision-fit';
  if (path.startsWith('camera.')) return 'engineering.camera-openings';
  if (path.startsWith('openings.')) return 'engineering.construction'; // room around buttons and ports
  if (path.startsWith('assembly.')) return /\.(height|width|clearance|method)$/.test(path) ? 'multipart.dimensions' : 'multipart.view';
  return null;
}
/**
 * Fit corrections that may be typed into the 2D drawing while 'engineering.dimension-edit' is open (owner decision
 * 2026-12-14). Only parameters the plan does not schedule: whatever a crowdfunding goal locks in the panels (wall and back
 * thickness, camera protection, part dimensions) is locked in the drawing too and opens in both places together. Not
 * included either: the retaining lip, which the engine sets per material so that the case holds the phone.
 */
const DIRECT_EDIT = /^(fit\.clearance[XYZ]|construction\.relief\.(depth|margin|notchWidth)|camera\.openings\.[^.]+\.(diameter|width|height|clearance|offset\.[01])|openings\.[^.]+\.(length|height))$/;
const directEdit = (st: ReleaseState) => isAvailable('engineering.dimension-edit', st);
const OPENING_EDITS: readonly string[] = ['diameter', 'width', 'height', 'clearance', 'offset'];
const RELIEF_EDITS: readonly string[] = ['depth', 'margin', 'notchWidth'];
const FIT_EDITS: readonly string[] = ['clearanceX', 'clearanceY', 'clearanceZ'];

/** Why a dimension that drives this path cannot be edited in this release (null = editable). */
export function dimensionLock(path: string, st: ReleaseState, design?: Pick<Design, 'phoneId' | 'phone'>): string | null {
  const id = pathFeature(path);
  if (!id || (design && customOpen(design, st) && CUSTOM_OPEN.includes(id)) || isAvailable(id, st) || (directEdit(st) && feature(id).stage === null && DIRECT_EDIT.test(path))) return null;
  const x = feature(id);
  return x.stage !== null && x.visibility === 'public' ? `Shown for reference. Editing it comes with ${x.name.toLowerCase()} (goal ${x.stage}).` : 'Shown for reference; this value is set automatically.';
}

/** per-part overrides that are dimensional controls (multipart.dimensions); colour, material and enabled are basic */
export const MULTIPART_DIMENSIONS = ['height', 'width', 'clearance', 'method'] as const;
export const CORE_MATERIALS: readonly string[] = ['PLA', 'PETG', 'TPU'];

export const patternFeature = (p: PatternId): string => (p === 'carbon' ? 'effects.carbon-fiber' : p === 'none' || PREVIEW_PATTERNS.includes(p) ? 'patterns.basic' : 'patterns.extended');
/** the feature a pattern geometry mode belongs to (inlay is always allowed) */
export const patternModeFeature = (m: CaseParams['patternMode']): string | null => (m === 'inlay' ? null : m === 'perforate' ? 'patterns.perforated' : 'geometry.engrave-emboss');
export function materialFeature(materialId: string): string {
  const m = builtinMaterials.find((x) => x.id === materialId);
  return !m ? 'materials.custom' : CORE_MATERIALS.includes(m.family) ? 'materials.core' : 'materials.additional';
}
export const styleFeature = (s: CaseStyleId): string => (s === 'magnetic' ? 'styles.magnetic' : 'styles.basic');
export const layerFeature = (t: Layer['type']): string => (t === 'text' ? 'personalization.text' : t === 'image' ? 'personalization.images' : t === 'shape' ? 'personalization.shapes' : 'personalization.qr');

const styleDefaults = (s: CaseStyleId): Partial<CaseParams> => caseStyles.find((x) => x.id === s)?.defaults ?? {};

/** Shell thickness the engine uses while the thickness controls are locked: the style's value, never below the material's minimum. */
export function shellDefaults(style: CaseStyleId, materialId: string): Pick<CaseParams, 'wall' | 'back'> {
  const d = styleDefaults(style);
  const minWall = builtinMaterials.find((m) => m.id === materialId)?.minWall ?? 0;
  return { wall: Math.max(d.wall ?? defaultParams.wall, minWall), back: d.back ?? defaultParams.back };
}

const CAMERA_PARAMS = ['cameraShape', 'cameraOpening', 'cameraCornerRadius', 'cameraProtection', 'cameraClearance', 'cameraRingWidth'] as const;
const CONSTRUCTION = createDefaultDesign().construction;
/** camera openings as released: automatic, or corrected one by one in the 2D drawing (no merged openings, no raised surrounds) */
const openingsReleased = (c: Design['camera'], st: ReleaseState) => isAvailable('engineering.camera-openings', st)
  || (c.adjust === 'global' && !Object.keys(c.openings).length && !c.combined.length)
  || (directEdit(st) && !c.combined.length && Object.values(c.openings).every((o) => Object.entries(o).every(([k, v]) => v === undefined || OPENING_EDITS.includes(k))));
const fitReleased = (f: Partial<Design['fit']>, st: ReleaseState) => isAvailable('engineering.precision-fit', st)
  || (Object.keys({ ...DEFAULT_FIT, ...f }) as (keyof typeof DEFAULT_FIT)[]).every((k) => (f[k] ?? DEFAULT_FIT[k]) === DEFAULT_FIT[k] || (directEdit(st) && FIT_EDITS.includes(k)));
const constructionReleased = (c: Design['construction'], st: ReleaseState) => isAvailable('engineering.construction', st)
  || ((Object.keys({ ...CONSTRUCTION, ...c }) as (keyof typeof CONSTRUCTION)[]).every((k) => k === 'relief' || (c[k] ?? 'auto') === (CONSTRUCTION[k] ?? 'auto'))
    && (Object.keys(CONSTRUCTION.relief) as (keyof typeof CONSTRUCTION.relief)[]).every((k) => c.relief[k] === CONSTRUCTION.relief[k] || (directEdit(st) && RELIEF_EDITS.includes(k))));
/** button and port openings (room around the hardware) */
const buttonPortsReleased = (d: Design, st: ReleaseState) => {
  const o = d.openings;
  return !o || isAvailable('engineering.construction', st) || Object.values(o).every((x) => Object.values(x).every((v) => v === undefined || directEdit(st)));
};
/** part dimensions that are still locked in this release */
const lockedPartDimensions = (st: ReleaseState): readonly (typeof MULTIPART_DIMENSIONS)[number][] => (isAvailable('multipart.dimensions', st) ? [] : MULTIPART_DIMENSIONS);

export interface Violation { featureId: string; detail: string }

/** Every unavailable feature a design makes use of (empty = the design is fully within the current release). */
export function designViolations(d: Design, st: ReleaseState): Violation[] {
  const out: Violation[] = [];
  if (st.internal) return out;
  const own = customOpen(d, st);
  const need = (featureId: string, detail: string) => {
    if (own && CUSTOM_OPEN.includes(featureId)) return;
    if (!isAvailable(featureId, st) && !out.some((v) => v.featureId === featureId)) out.push({ featureId, detail });
  };
  const p = d.params;
  const sd = styleDefaults(d.style);
  /** the value is one the engine picks by itself (global or style default) */
  const auto = (k: keyof CaseParams, ...more: unknown[]) => ([defaultParams[k], sd[k], ...more] as unknown[]).includes(p[k]);

  const phone = BUILTIN.get(d.phoneId);
  need(deviceFeature(d.phoneId, st), phone ? `the ${phone.brand} ${phone.model}` : 'a custom phone');
  need(materialFeature(d.materialId), 'its material');
  need(styleFeature(d.style), `the ${d.style} style`);
  if (p.magnetRecessDepth > 0) need('styles.magnetic', 'a magnet recess');
  const sh = shellDefaults(d.style, d.materialId);
  if (d.shell && Object.keys(d.shell).length) need('shell.thickness', 'its own thickness per side');
  if (!auto('wall', sh.wall) || !auto('back', sh.back)) need('shell.thickness', 'custom wall or back thickness');
  if (p.edgeShape !== defaultParams.edgeShape) need('shell.edges', 'a custom edge form');
  if (!CAMERA_PARAMS.every((k) => auto(k))) need('camera.protection-shape', 'custom camera protection');
  if (!openingsReleased(d.camera, st)) need('engineering.camera-openings', 'edited camera openings');
  if (!fitReleased(d.fit, st) || !auto('clearanceAdjust')) need('engineering.precision-fit', 'custom fit values');
  if (!constructionReleased(d.construction, st) || !buttonPortsReleased(d, st) || !auto('lipOverhang') || !auto('screenLip')) need('engineering.construction', 'manual construction settings');
  if (p.pattern !== 'none' && d.style !== 'lattice') {
    need(patternFeature(p.pattern), `the ${p.pattern} pattern`);
    const m = patternModeFeature(p.patternMode);
    if (m) need(m, p.patternMode === 'perforate' ? 'a perforated pattern' : 'an engraved or raised pattern');
  }
  if (p.texture !== 'none') {
    need('textures.basic', 'a surface texture');
    if (!auto('textureDepth')) need('geometry.engrave-emboss', 'a custom texture depth');
  }
  for (const l of d.layers) {
    need(layerFeature(l.type), `the layer “${l.name}”`);
    if (l.mode !== 'inlay' || (l.type === 'image' && l.conversion === 'relief')) need('geometry.engrave-emboss', `raised, recessed or decal artwork (“${l.name}”)`);
  }
  if ((d.accessories ?? []).length) need('accessories.lanyard', 'accessories');
  // multipart cases (types/design.ts `assembly`): read structurally so this file does not depend on the multipart types.
  // Colour, material and on/off per part belong to multipart.view; dimensions and attachment to multipart.dimensions.
  const assembly = (d as { assembly?: { enabled?: boolean; components?: Record<string, Record<string, unknown>> } }).assembly;
  if (assembly?.enabled) {
    need('multipart.view', 'a multi-part case');
    for (const [id, o] of Object.entries(assembly.components ?? {})) {
      if (typeof o?.materialId === 'string') need(materialFeature(o.materialId), `the material of the part “${id}”`);
      if (lockedPartDimensions(st).some((k) => o?.[k] !== undefined && !(k === 'method' && o[k] === 'auto'))) need('multipart.dimensions', `custom dimensions for the part “${id}”`);
    }
  }
  return out;
}

/**
 * Parameters whose controls are locked are chosen by the engine: style and material defaults. Used when the style or the
 * material changes (so nothing of the previous style is left behind) and for compatible copies.
 */
export function automaticParams(d: Pick<Design, 'style' | 'materialId' | 'params'> & Partial<Pick<Design, 'phoneId' | 'phone'>>, st: ReleaseState): CaseParams {
  const own = !!d.phoneId && customOpen({ phoneId: d.phoneId, phone: d.phone }, st);
  const can = (id: string) => isAvailable(id, st) || (own && CUSTOM_OPEN.includes(id));
  const sd = styleDefaults(d.style);
  const p = { ...d.params };
  const reset = (...ks: readonly (keyof CaseParams)[]) => ks.forEach((k) => Object.assign(p, { [k]: sd[k] ?? defaultParams[k] }));
  if (!can('styles.magnetic')) p.magnetRecessDepth = 0;
  if (!can('shell.thickness')) Object.assign(p, shellDefaults(d.style, d.materialId));
  if (!can('shell.edges')) reset('edgeShape');
  if (!can('camera.protection-shape')) reset(...CAMERA_PARAMS);
  if (!can('engineering.precision-fit')) reset('clearanceAdjust');
  if (!can('engineering.construction')) reset('lipOverhang', 'screenLip');
  if (!can('geometry.engrave-emboss')) reset('textureDepth');
  const pm = patternModeFeature(p.patternMode);
  if (pm && !can(pm)) p.patternMode = 'inlay';
  return p;
}

/** A new layer in the form that is currently released (flush inlay until engraving and embossing are available). */
export function releasedLayer<T extends Layer>(l: T, st: ReleaseState): T {
  if (isAvailable('geometry.engrave-emboss', st)) return l;
  return { ...l, mode: 'inlay', ...(l.type === 'image' && l.conversion === 'relief' ? { conversion: 'silhouette' } : {}) };
}

/** A design that moves from a custom phone to a library phone: dimensions only custom phones may set return to automatic. */
export function leaveCustomPhone(d: Design, st: ReleaseState): Design {
  const { phone: _p, shell: _s, ...rest } = d;
  const c: Design = { ...rest };
  c.params = automaticParams(c, st);
  c.camera = structuredClone(DEFAULT_CAMERA_DESIGN);
  if (!fitReleased(c.fit, st)) c.fit = { ...DEFAULT_FIT };
  if (!buttonPortsReleased(c, st)) delete c.openings;
  if (!constructionReleased(c.construction, st)) c.construction = structuredClone(CONSTRUCTION);
  return c;
}

/**
 * A copy of the design with everything unavailable reset to the engine's defaults. Never mutates the original and always
 * gets a new id, so the copy cannot overwrite it.
 */
export function compatibleCopy(d: Design, st: ReleaseState): Design {
  const c: Design = structuredClone(d);
  const own = customOpen(d, st);
  const can = (id: string) => isAvailable(id, st) || (own && CUSTOM_OPEN.includes(id));
  c.id = newDesignId();
  c.name = `${d.name} (preview copy)`;
  const base = createDefaultDesign();
  if (!isDeviceAvailable(c.phoneId, st)) { c.phoneId = base.phoneId; delete c.phone; c.camera = structuredClone(DEFAULT_CAMERA_DESIGN); }
  if (!can('shell.thickness')) delete c.shell;
  if (!can(materialFeature(c.materialId))) c.materialId = base.materialId;
  if (!can(styleFeature(c.style))) c.style = 'slim';
  c.params = automaticParams(c, st);
  if (!own && !openingsReleased(c.camera, st)) c.camera = structuredClone(DEFAULT_CAMERA_DESIGN);
  if (!own && !fitReleased(c.fit, st)) { c.fit = { ...DEFAULT_FIT }; }
  if (!own && !buttonPortsReleased(c, st)) delete c.openings;
  if (!own && !constructionReleased(c.construction, st)) { c.construction = structuredClone(CONSTRUCTION); }
  if (c.params.pattern !== 'none' && c.style !== 'lattice' && !can(patternFeature(c.params.pattern))) c.params.pattern = 'none';
  c.layers = c.layers
    .filter((l) => can(layerFeature(l.type)))
    .map((l) => releasedLayer(l, st));
  if (!can('accessories.lanyard')) c.accessories = [];
  if (!can('multipart.view')) delete (c as { assembly?: unknown }).assembly;
  else {
    const a = (c as { assembly?: { components?: Record<string, Record<string, unknown>> } }).assembly;
    for (const o of Object.values(a?.components ?? {})) {
      if (typeof o.materialId === 'string' && !can(materialFeature(o.materialId))) delete o.materialId;
      for (const k of lockedPartDimensions(st)) delete o[k];
    }
  }
  return c;
}

/** Features the public may see announced: scheduled by the plan but not available yet. */
export const upcoming = (all: readonly FeatureDef[], st: ReleaseState) => all.filter((x) => x.visibility === 'public' && x.stage !== null && !isAvailable(x.id, st));
