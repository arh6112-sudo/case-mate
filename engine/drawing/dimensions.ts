/**
 * Semantic dimensions of the case, generated from the SAME resolved values the engine builds from:
 * resolveConstruction() dims, resolveCameraLayout() openings (or EngineResult.camera), ResolvedConstruction relief
 * spans, EngineResult.features and the manufacturing mesh bounding box. Nothing here is stored: dimensions are
 * regenerated from the design + geometry every time, so they can never drift from the model.
 *
 * Driving dimensions carry a linear binding to one design path: parameter = (displayed - offset) / scale.
 * Reference dimensions explain why they are read-only (phone hardware, derived or measured values).
 */
import type { Design } from '@/types/design';
import { caseParamsSchema, constructionSchema, fitSchema } from '@/types/design';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import type { EngineResult, FeatureBox } from '@/types/engine';
import type { CameraLayoutResult, CameraOpening, CameraOpeningField, ValueRange, Vec2 } from '@/types/camera';
import type { DimCategory, DimensionDef, DimensionBinding, Vec3, ViewId } from '@/types/drawing';
import { resolveConstruction } from '@/engine/geometry/construction';
import { islandsOf } from '@/engine/customPhone';
import { cameraFieldRange, resolveCameraLayout } from '@/engine/camera/layout';
import { polygonDistance } from './geom2d';
import { buttonLengthRange, buttonOpening, heightRange, maxButtonHeight, maxPortHeight, portLengthRange, portOpening, DEFAULT_ROOM, MAX_ROOM, type OpeningRange } from '@/engine/geometry/openings';

export interface DimContext {
  design: Design;
  phone: PhoneProfile;
  material: MaterialProfile;
  printer: PrinterProfile | null;
  /** engine output for this design (bbox, features, camera); null while the first geometry is pending */
  result: EngineResult | null;
  /** camera layout override (tests); default result.camera ?? resolveCameraLayout(...) */
  camera?: CameraLayoutResult;
}

export const DIM_CATEGORIES: { id: DimCategory; label: string }[] = [
  { id: 'overall', label: 'Overall' }, { id: 'cavity', label: 'Internal cavity' }, { id: 'walls', label: 'Walls & radii' },
  { id: 'camera', label: 'Camera' }, { id: 'buttons', label: 'Buttons' }, { id: 'ports', label: 'Ports' },
  { id: 'relief', label: 'Removal relief' }, { id: 'lip', label: 'Retaining lip' }, { id: 'fit', label: 'Fit clearance' },
  { id: 'accessories', label: 'Accessories' }, { id: 'parts', label: 'Separate parts' }, { id: 'phone', label: 'My phone' },
];

type NumSchema = { minValue?: number | null; maxValue?: number | null; _def?: { innerType?: unknown } };
/** min / max of a zod number schema (unwraps .default()) */
function zr(s: unknown): [number, number] {
  let cur = s as NumSchema;
  while (cur && cur.minValue === undefined && cur._def?.innerType) cur = cur._def.innerType as NumSchema;
  return [cur?.minValue ?? -Infinity, cur?.maxValue ?? Infinity];
}
const P = caseParamsSchema.shape;
const F = fitSchema.shape;
const R = constructionSchema.shape.relief.shape;

const r2 = (v: number) => Math.round(v * 1e4) / 1e4;
function bind(path: string, scale: number, offset: number, paramRange: [number, number], changes: string, extra?: ValueRange): DimensionBinding {
  const a = paramRange[0] * scale + offset, b = paramRange[1] * scale + offset;
  let min = Math.min(a, b), max = Math.max(a, b);
  let reason: string | undefined;
  if (extra) {
    if (extra.min > min) { min = extra.min; reason = extra.reason; }
    if (extra.max < max) { max = extra.max; reason = extra.reason; }
  }
  return { path, scale, offset: r2(offset), range: { min: r2(min), max: r2(max), reason }, changes };
}

/** back frame (u, v) at height z → front frame */
const bf = (p: Vec2, z: number): Vec3 => [-p[0], p[1], z];

export function generateDimensions(ctx: DimContext): DimensionDef[] {
  const { design, phone, material, printer, result } = ctx;
  const { resolved, dims: D } = resolveConstruction(design, phone, material);
  const p = design.params;
  const fit = design.fit;
  const out: DimensionDef[] = [];
  const add = (d: Omit<DimensionDef, 'precision'> & { precision?: number }) => out.push({ precision: d.value >= 20 ? 1 : 2, ...d, value: r2(d.value) });
  const ref = (reason: string) => ({ role: 'reference' as const, readOnlyReason: reason });
  const { Wc, Hc, B, t, zTop, zCav, W, H, T, xL, xR, yT, yB } = D;
  /** outside of the case (custom phones may have a different wall on every side) */
  const Wo = xL + xR, Ho = yT + yB;
  const own = design.phone?.id === phone.id ? design.phone : null;
  const sides = design.shell?.walls;
  const perSide = ref('The walls have their own thickness per side. Change one of the wall dimensions.');
  const s = D.shrink;
  const base = material.fitClearance + p.clearanceAdjust;
  const pc = fit.printerCompensation;

  // ---------- overall ----------
  add({ id: 'shell:width', featureId: 'shell', category: 'overall', kind: 'linear', label: 'Case width', value: Wo,
    a: [-xL, yT, zTop], b: [xR, yT, zTop], views: ['front', 'back', 'top', 'bottom'],
    ...(sides ? perSide : { role: 'driving' as const, binding: bind('params.wall', 2, Wc, zr(P.wall), 'Changes the side wall thickness (params.wall), which also changes the case length. The phone and the fit clearance stay fixed.') }) });
  add({ id: 'shell:height', featureId: 'shell', category: 'overall', kind: 'linear', label: 'Case length', value: Ho,
    a: [xR, -yB, zTop], b: [xR, yT, zTop], views: ['front', 'back', 'left', 'right'],
    ...(sides ? perSide : { role: 'driving' as const, binding: bind('params.wall', 2, Hc, zr(P.wall), 'Changes the side wall thickness (params.wall), which also changes the case width. The phone and the fit clearance stay fixed.') }) });
  add({ id: 'shell:depth', featureId: 'shell', category: 'overall', role: 'driving', kind: 'linear', label: 'Case depth', value: B + zTop,
    a: [xR, yT, -B], b: [xR, yT, zTop], views: ['left', 'right', 'top', 'bottom'],
    binding: bind('params.back', 1, zTop, zr(P.back), 'Changes the back thickness (params.back). Screen lip and cavity depth stay fixed.') });
  if (result) {
    const bb = result.stats.bbox;
    const ex = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]];
    const why = 'Measured from the manufacturing mesh (includes button covers, the camera lip and accessories).';
    if (Math.abs(ex[0] - Wo) > 0.05) add({ id: 'envelope:width', featureId: 'shell', category: 'overall', kind: 'linear', label: 'Overall width', value: ex[0], a: [bb.min[0], bb.min[1], bb.max[2]], b: [bb.max[0], bb.min[1], bb.max[2]], views: ['front', 'back', 'top', 'bottom'], ...ref(why) });
    if (Math.abs(ex[1] - Ho) > 0.05) add({ id: 'envelope:height', featureId: 'shell', category: 'overall', kind: 'linear', label: 'Overall length', value: ex[1], a: [bb.min[0], bb.min[1], bb.max[2]], b: [bb.min[0], bb.max[1], bb.max[2]], views: ['front', 'back', 'left', 'right'], ...ref(why) });
    if (Math.abs(ex[2] - (B + zTop)) > 0.05) add({ id: 'envelope:depth', featureId: 'shell', category: 'overall', kind: 'linear', label: 'Overall depth', value: ex[2], a: [bb.min[0], bb.min[1], bb.min[2]], b: [bb.min[0], bb.min[1], bb.max[2]], views: ['left', 'right', 'top', 'bottom'], ...ref(why) });
  }

  // ---------- the custom phone itself ----------
  if (own) {
    const note = 'A measurement of your phone. The case follows.';
    const ph = (d: Omit<DimensionDef, 'precision' | 'category' | 'featureId' | 'role' | 'kind' | 'binding'> & { kind?: DimensionDef['kind']; precision?: number }, path: string, range: [number, number], scale = 1, offset = 0) =>
      add({ featureId: 'phone', category: 'phone', role: 'driving', kind: 'linear', ...d, binding: bind(path, scale, offset, range, note) });
    const z = T, zb = -B;
    ph({ id: 'phone:width', label: 'Phone width', value: W, a: [-W / 2, -H / 2 + 24, z], b: [W / 2, -H / 2 + 24, z], views: ['front'] }, 'phone.body.width', [40, 110]);
    ph({ id: 'phone:height', label: 'Phone height', value: H, a: [W / 2 - 12, -H / 2, z], b: [W / 2 - 12, H / 2, z], views: ['front'] }, 'phone.body.height', [90, 200]);
    ph({ id: 'phone:thickness', label: 'Phone thickness', value: T, a: [0, -H / 2 + 8, 0], b: [0, -H / 2 + 8, T], views: ['left', 'right'] }, 'phone.body.thickness', [4, 16]);
    for (const [k, sx, sy, name] of [['tl', -1, 1, 'upper left'], ['tr', 1, 1, 'upper right'], ['bl', -1, -1, 'lower left'], ['br', 1, -1, 'lower right']] as const) {
      const r = D.corners[k], cx = sx * (W / 2 - r), cy = sy * (H / 2 - r);
      ph({ id: `phone:corner-${k}`, kind: 'radius', label: `Phone corner, ${name}`, value: r, a: [cx, cy, z], b: [cx + sx * r * Math.SQRT1_2, cy + sy * r * Math.SQRT1_2, z], views: ['front'] }, `phone.body.corners.${k}`, [0.5, Math.min(W, H) / 2]);
    }
    const at = (id: string, name: string, path: string, q: { u: number; v: number }) => {
      ph({ id: `${id}x`, label: `${name} from left phone edge`, value: q.u + W / 2, a: bf([-W / 2, q.v], zb), b: bf([q.u, q.v], zb), views: ['back'] }, `${path}.u`, [-W / 2, W / 2], 1, W / 2);
      ph({ id: `${id}y`, label: `${name} from top phone edge`, value: H / 2 - q.v, a: bf([q.u, H / 2], zb), b: bf([q.u, q.v], zb), views: ['back'] }, `${path}.v`, [-H / 2, H / 2], -1, H / 2);
    };
    /** width and height along the sides of the part, also when it is turned */
    const box = (id: string, name: string, path: string, q: { u: number; v: number; rotation?: number }, w: number, h: number, keys: [string, string]) => {
      const r = ((q.rotation ?? 0) * Math.PI) / 180, pt = (x: number, y: number): Vec3 => bf([q.u + x * Math.cos(r) - y * Math.sin(r), q.v + x * Math.sin(r) + y * Math.cos(r)], zb);
      ph({ id: `${id}width`, label: `${name} width`, value: w, a: pt(-w / 2, -h / 2), b: pt(w / 2, -h / 2), views: ['back'] }, `${path}.${keys[0]}`, [1, W]);
      ph({ id: `${id}height`, label: `${name} height`, value: h, a: pt(w / 2, -h / 2), b: pt(w / 2, h / 2), views: ['back'] }, `${path}.${keys[1]}`, [1, H]);
    };
    const part = (path: string, name: string, q: { u: number; v: number; d: number; shape?: string; w?: number; h?: number; rotation?: number }) => {
      if (q.shape && q.shape !== 'circle') box(`${path}:`, name, path, q, q.w ?? q.d, q.h ?? q.d, ['w', 'h']);
      else ph({ id: `${path}:d`, kind: 'diameter', label: name, value: q.d, a: bf([q.u - q.d / 2, q.v], zb), b: bf([q.u + q.d / 2, q.v], zb), views: ['back'] }, `${path}.d`, [0.5, 40]);
      at(`${path}:`, name, path, q);
    };
    let lens = 0;
    islandsOf(own).forEach((c, i) => {
      const path = i ? `phone.extraIslands.${i - 1}` : 'phone.camera', name = own.extraIslands?.length ? `Camera island ${i + 1}` : 'Camera island', id = i ? `phone:island-${i + 1}-` : 'phone:island-';
      if (i || c.layout !== 'rings') { box(id, name, path, c, c.width, c.height, ['width', 'height']); at(id, name, path, c); }
      (c.lenses ?? []).forEach((l, j) => part(`${path}.lenses.${j}`, `Lens ${++lens}`, l));
    });
    (own.backFeatures ?? []).forEach((q, i) => part(`phone.backFeatures.${i}`, `${q.kind[0].toUpperCase()}${q.kind.slice(1)}`, q));
  }

  // ---------- cavity (driven by the Precision Fit clearances) ----------
  const cxFree = base + fit.clearanceX + pc > 0, cyFree = base + fit.clearanceY + pc > 0, czFree = base + fit.clearanceZ > 0;
  const clampNote = 'The clearance is already at zero; increase it in Precision Fit first.';
  add({ id: 'cavity:width', featureId: 'cavity', category: 'cavity', kind: 'linear', label: 'Cavity width', value: Wc, a: [-Wc / 2, 0, zCav / 2], b: [Wc / 2, 0, zCav / 2], views: ['top', 'bottom'],
    ...(cxFree ? { role: 'driving' as const, binding: bind('fit.clearanceX', 2 * (1 + s), (W + 2 * (base + pc)) * (1 + s), zr(F.clearanceX), 'Changes the extra fit clearance across the width (fit.clearanceX). The phone width is fixed.') } : ref(clampNote)) });
  add({ id: 'cavity:height', featureId: 'cavity', category: 'cavity', kind: 'linear', label: 'Cavity length', value: Hc, a: [Wc / 2, -Hc / 2, zCav / 2], b: [Wc / 2, Hc / 2, zCav / 2], views: ['left', 'right'],
    ...(cyFree ? { role: 'driving' as const, binding: bind('fit.clearanceY', 2 * (1 + s), (H + 2 * (base + pc)) * (1 + s), zr(F.clearanceY), 'Changes the extra fit clearance along the length (fit.clearanceY). The phone length is fixed.') } : ref(clampNote)) });
  add({ id: 'cavity:depth', featureId: 'cavity', category: 'cavity', kind: 'linear', label: 'Cavity depth', value: zCav, a: [Wc / 2, Hc / 2 - 8, 0], b: [Wc / 2, Hc / 2 - 8, zCav], views: ['left', 'right', 'top', 'bottom'],
    ...(czFree ? { role: 'driving' as const, binding: bind('fit.clearanceZ', 1, T + base + fit.screenProtector, zr(F.clearanceZ), 'Changes the extra fit clearance over the phone thickness (fit.clearanceZ). The phone thickness is fixed.') } : ref(clampNote)) });
  add({ id: 'cavity:edge-radius', featureId: 'cavity', category: 'cavity', kind: 'radius', label: 'Cavity edge radius', value: Math.min(phone.body.edgeRadius + D.c, 3),
    a: [Wc / 2 - Math.min(phone.body.edgeRadius + D.c, 3), 0, Math.min(phone.body.edgeRadius + D.c, 3)], b: [Wc / 2, 0, Math.min(phone.body.edgeRadius + D.c, 3)], views: ['top'],
    ...ref('Derived from the phone’s edge radius plus the fit clearance (phone hardware: edit in the custom phone editor).') });

  // ---------- walls ----------
  if (own) {
    // custom phones: one dimension per wall
    const w = (side: 'left' | 'right' | 'top' | 'bottom', a: Vec3, b: Vec3, views: ViewId[]) => add({ id: `walls:${side}`, featureId: 'shell', category: 'walls', role: 'driving', kind: 'linear',
      label: `${side[0].toUpperCase()}${side.slice(1)} wall`, value: D.walls[side], a, b, views, binding: bind(`shell.walls.${side}`, 1, 0, zr(P.wall), `Thickness of the ${side} wall only. The phone does not change.`) });
    w('left', [-xL, 0, zCav / 2], [-Wc / 2, 0, zCav / 2], ['bottom', 'front']);
    w('right', [Wc / 2, 0, zCav / 2], [xR, 0, zCav / 2], ['bottom', 'front']);
    w('top', [0, Hc / 2, zCav / 2], [0, yT, zCav / 2], ['left', 'front']);
    w('bottom', [0, -yB, zCav / 2], [0, -Hc / 2, zCav / 2], ['left', 'front']);
  } else add({ id: 'walls:side', featureId: 'shell', category: 'walls', role: 'driving', kind: 'linear', label: 'Side wall', value: t, a: [Wc / 2, 0, zCav / 2], b: [xR, 0, zCav / 2], views: ['top', 'bottom', 'front'],
    binding: bind('params.wall', 1, 0, zr(P.wall), 'Side wall thickness (params.wall).') });
  add({ id: 'walls:back', featureId: 'shell', category: 'walls', role: 'driving', kind: 'linear', label: 'Back thickness', value: B, a: [0, -Hc / 2 + 12, -B], b: [0, -Hc / 2 + 12, 0], views: ['left', 'right'],
    binding: bind('params.back', 1, 0, zr(P.back), 'Back thickness (params.back).') });
  const Ro = D.outerCorners.tr, k45 = Math.SQRT1_2;
  add({ id: 'walls:corner-radius', featureId: 'shell', category: 'walls', kind: 'radius', label: 'Corner radius', value: Ro,
    a: [xR - Ro, yT - Ro, zTop], b: [xR - Ro + Ro * k45, yT - Ro + Ro * k45, zTop], views: ['front', 'back'],
    ...ref('Derived: phone corner radius + fit clearance + side wall. Change the wall or clearance to change it.') });

  // ---------- lip ----------
  add({ id: 'lip:screen', featureId: 'lip', category: 'lip', role: 'driving', kind: 'linear', label: 'Screen lip', value: zTop - zCav, a: [xR, -yB + 20, zCav], b: [xR, -yB + 20, zTop], views: ['left', 'right'],
    binding: bind('params.screenLip', 1, 0, zr(P.screenLip), 'Height of the case above the screen (params.screenLip).') });
  const ovLimited = Math.abs(D.lipOverhang - p.lipOverhang) > 1e-6;
  add({ id: 'lip:overhang', featureId: 'lip', category: 'lip', kind: 'linear', label: 'Lip overhang', value: D.lipOverhang, a: [W / 2 - D.lipOverhang, 0, zTop], b: [W / 2, 0, zTop], views: ['front'],
    ...(ovLimited ? ref(`Limited to ${D.lipOverhang.toFixed(2)} mm by ${material.name} (rigid material rule).`) : { role: 'driving' as const, binding: bind('params.lipOverhang', 1, 0, zr(P.lipOverhang), 'Inward retaining overhang over the phone edge (params.lipOverhang).') }) });

  // ---------- fit ----------
  const fitBind = (axis: 'X' | 'Y' | 'Z', free: boolean, cur: number, off: number) => free
    ? { role: 'driving' as const, binding: bind(`fit.clearance${axis}`, 1, off, zr(F[`clearance${axis}`]), `Extra per-side fit clearance (fit.clearance${axis}) on top of the material's ${material.fitClearance.toFixed(2)} mm.`) }
    : ref(clampNote);
  add({ id: 'fit:clearance-x', featureId: 'cavity', category: 'fit', kind: 'linear', label: 'Fit clearance X', value: D.cx, a: [W / 2, 0, T / 2], b: [W / 2 + D.cx, 0, T / 2], views: ['top'], ...fitBind('X', cxFree, D.cx, base + pc) });
  add({ id: 'fit:clearance-y', featureId: 'cavity', category: 'fit', kind: 'linear', label: 'Fit clearance Y', value: D.cy, a: [0, H / 2, T / 2], b: [0, H / 2 + D.cy, T / 2], views: ['left', 'right'], ...fitBind('Y', cyFree, D.cy, base + pc) });
  add({ id: 'fit:clearance-z', featureId: 'cavity', category: 'fit', kind: 'linear', label: 'Fit clearance Z', value: D.cz, a: [0, -H / 2 + 30, T], b: [0, -H / 2 + 30, T + D.cz], views: ['left', 'right'], ...fitBind('Z', czFree, D.cz, base) });

  // ---------- camera ----------
  const cam = ctx.camera ?? result?.camera ?? resolveCameraLayout(design, phone, material, printer);
  const zb = -B;
  const range = (o: CameraOpening, f: CameraOpeningField): ValueRange | undefined => {
    try { return cameraFieldRange(design, phone, material, printer, o.id, f); } catch { return undefined; }
  };
  const ovr = (cid: string) => design.camera?.openings?.[cid] ?? {};
  for (const o of cam.openings) {
    const cid = o.componentIds.length === 1 && o.kind !== 'combined' ? o.componentIds[0] : null;
    const idb = `cam:${cid ?? o.id.slice(4)}`;
    const comb = 'Combined opening: edit its members in the camera panel.';
    const c3 = bf(o.center, zb);
    const label = o.kind === 'module' ? 'Camera opening' : o.kind === 'combined' ? 'Combined opening' : `${o.kind[0].toUpperCase()}${o.kind.slice(1)} opening`;
    if (o.shape === 'circle' && o.diameter) {
      const R0 = o.diameter / 2;
      add({ id: `${idb}:diameter`, featureId: o.id, category: 'camera', kind: 'diameter', label: `${label} ⌀`, value: o.diameter,
        a: c3, b: bf([o.center[0] + R0 * k45, o.center[1] + R0 * k45], zb), views: ['back'],
        ...(cid ? { role: 'driving' as const, binding: bind(`camera.openings.${cid}.diameter`, 1, 0, [1, 60], `Diameter of this opening only (camera.openings.${cid}.diameter). Other openings and the phone hardware do not change.`, range(o, 'diameter')) } : ref(comb)) });
    } else {
      add({ id: `${idb}:width`, featureId: o.id, category: 'camera', kind: 'linear', label: `${label} width`, value: o.width,
        a: bf([o.center[0] - o.width / 2, o.center[1] + o.height / 2], zb), b: bf([o.center[0] + o.width / 2, o.center[1] + o.height / 2], zb), views: ['back'],
        ...(cid ? { role: 'driving' as const, binding: bind(`camera.openings.${cid}.width`, 1, 0, [1, 90], `Width of this opening only (camera.openings.${cid}.width).`, range(o, 'width')) } : ref(comb)) });
      add({ id: `${idb}:height`, featureId: o.id, category: 'camera', kind: 'linear', label: `${label} height`, value: o.height,
        a: bf([o.center[0] - o.width / 2, o.center[1] - o.height / 2], zb), b: bf([o.center[0] - o.width / 2, o.center[1] + o.height / 2], zb), views: ['back'],
        ...(cid ? { role: 'driving' as const, binding: bind(`camera.openings.${cid}.height`, 1, 0, [1, 120], `Height of this opening only (camera.openings.${cid}.height).`, range(o, 'height')) } : ref(comb)) });
    }
    if (!cid) continue;
    const off = ovr(cid).offset ?? [0, 0];
    const hw: Vec2 = [o.center[0] - off[0], o.center[1] - off[1]];
    const rngShift = (f: CameraOpeningField, shift: number, sign = 1): ValueRange | undefined => {
      const r = range(o, f);
      if (!r) return undefined;
      const a = r.min * sign + shift, b = r.max * sign + shift;
      return { min: Math.min(a, b), max: Math.max(a, b), reason: r.reason };
    };
    // position of the opening centre from the case edges (back view: left edge at u = -Wo/2, top edge at v = Ho/2)
    add({ id: `${idb}:pos-u`, featureId: o.id, category: 'camera', kind: 'linear', label: 'Opening centre from left edge (back view)', value: o.center[0] + xR,
      a: bf([-xR, o.center[1]], zb), b: c3, views: ['back'], role: 'driving',
      binding: bind(`camera.openings.${cid}.offset.0`, 1, hw[0] + xR, [-5, 5], 'Moves this OPENING sideways (offset u). The phone’s camera hardware does not move.', rngShift('offsetU', hw[0] + Wo / 2)) });
    add({ id: `${idb}:pos-v`, featureId: o.id, category: 'camera', kind: 'linear', label: 'Opening centre from top edge', value: yT - o.center[1],
      a: bf([o.center[0], yT], zb), b: c3, views: ['back'], role: 'driving',
      binding: bind(`camera.openings.${cid}.offset.1`, -1, yT - hw[1], [-5, 5], 'Moves this OPENING vertically (offset v). The phone’s camera hardware does not move.', rngShift('offsetV', Ho / 2 - hw[1], -1)) });
    add({ id: `${idb}:clearance`, featureId: o.id, category: 'camera', kind: 'linear', label: 'Camera clearance', value: o.clearance,
      a: bf([o.center[0] + o.width / 2 - o.clearance, o.center[1]], zb), b: bf([o.center[0] + o.width / 2, o.center[1]], zb), views: ['back'], role: 'driving',
      binding: bind(`camera.openings.${cid}.clearance`, 1, 0, [0.05, 3], 'Clearance between this opening and its hardware (sets the opening size from the hardware).', range(o, 'clearance')) });
    const comp = cam.components.find((c) => c.id === cid);
    const prot = ovr(cid).protection ?? p.cameraProtection;
    const zl = -(comp?.protrusion ?? phone.camera.bump);
    add({ id: `${idb}:protection`, featureId: o.id, category: 'camera', kind: 'linear', label: 'Protection above lens', value: prot,
      a: bf(o.center, zl), b: bf(o.center, zl - prot), views: ['left', 'right'], role: 'driving',
      binding: bind(`camera.openings.${cid}.protection`, 1, 0, [0, 3], 'How far the surround rises above this component (camera.openings.' + cid + '.protection).', range(o, 'protection')) });
    if (o.surround) {
      add({ id: `${idb}:surround`, featureId: o.id, category: 'camera', kind: 'linear', label: 'Surround width', value: o.surround.width,
        a: bf([o.center[0] - o.width / 2, o.center[1]], zb), b: bf([o.center[0] - o.width / 2 - o.surround.width, o.center[1]], zb), views: ['back'], role: 'driving',
        binding: bind(`camera.openings.${cid}.surroundWidth`, 1, 0, [0, 4], 'Radial width of this opening’s raised surround.', range(o, 'surroundWidth')) });
    }
  }
  // neighbouring openings: remaining separating material and hardware pitch
  const near = Math.max(3, 3 * cam.minWall);
  for (let i = 0; i < cam.openings.length; i++) for (let j = i + 1; j < cam.openings.length; j++) {
    const A = cam.openings[i], Bo = cam.openings[j];
    if (A.outline.length < 3 || Bo.outline.length < 3) continue;
    const d = polygonDistance(A.outline, Bo.outline);
    if (d.d > near) continue;
    const pair = `${A.id.slice(4)}~${Bo.id.slice(4)}`;
    add({ id: `cam:${pair}:wall`, featureId: A.id, category: 'camera', kind: 'linear', label: 'Separating material', value: d.d, precision: 2,
      a: bf(d.pa, zb), b: bf(d.pb, zb), views: ['back'],
      ...ref(`Result of both openings (required ≥ ${cam.minWall.toFixed(2)} mm: ${cam.minWallBasis}). Edit either opening to change it.`) });
    add({ id: `cam:${pair}:pitch`, featureId: A.id, category: 'camera', kind: 'linear', label: 'Centre distance', value: Math.hypot(A.center[0] - Bo.center[0], A.center[1] - Bo.center[1]),
      a: bf(A.center, zb), b: bf(Bo.center, zb), views: ['back'],
      ...ref('Opening centres follow the phone’s camera hardware (fixed). Hardware positions are edited only in the custom phone editor.') });
  }

  // ---------- buttons / ports / accessories (as cut by the engine) ----------
  const feats: FeatureBox[] = result?.features ?? [];
  // Button and port openings: the size of the OPENING is editable (stored as room around the hardware); the position and
  // the hardware itself are not. The typed size minus the hardware size is written to design.openings.
  const roomBind = (id: string, axis: 'length' | 'height', hardware: number, r: OpeningRange, what: string) => ({
    role: 'driving' as const, binding: bind(`openings.${id}.${axis}`, 1, hardware, [0, MAX_ROOM], `${what} The phone’s own ${id.startsWith('btn:') ? 'button' : 'port'} (${hardware.toFixed(2)} mm) stays fixed.`, { min: r.min, max: r.max, reason: r.reason }),
  });
  const openingBinding = (f: FeatureBox, axis: 'length' | 'height') => {
    const b = phone.buttons.find((x) => `btn:${x.id}` === f.id);
    if (b && f.kind === 'button-opening') {
      return axis === 'length'
        ? { value: buttonOpening(design, phone, b, D).length, ...roomBind(f.id, axis, b.length, buttonLengthRange(design, phone, b, D, resolved), 'Length of this button opening.') }
        : { value: buttonOpening(design, phone, b, D).height, ...roomBind(f.id, axis, b.height, heightRange(b.height, DEFAULT_ROOM.button.height, maxButtonHeight(D)), 'Height of this button opening.') };
    }
    if (b && f.kind === 'button-cover' && axis === 'length') return { value: buttonOpening(design, phone, b, D).length, ...roomBind(f.id, axis, b.length, buttonLengthRange(design, phone, b, D, resolved), 'Length of this button cover and of the pocket behind it.') };
    const o = phone.bottom.find((x) => `port:${x.id}` === f.id);
    if (o) {
      return axis === 'length'
        ? { value: portOpening(design, phone, o, D).length, ...roomBind(f.id, axis, o.width, portLengthRange(design, phone, o, D), 'Width of this opening.') }
        : { value: portOpening(design, phone, o, D).height, ...roomBind(f.id, axis, o.height, heightRange(o.height, DEFAULT_ROOM.port.height, maxPortHeight(D)), 'Height of this opening.') };
    }
    return null;
  };
  /** custom phones: the position of a button or port is the phone's own measurement and can be typed here */
  const alongBinding = (f: FeatureBox) => {
    if (!own) return null;
    const b = own.buttons.findIndex((x) => `btn:${x.id}` === f.id), o = own.bottom.findIndex((x) => `port:${x.id}` === f.id);
    if (b >= 0) return { role: 'driving' as const, binding: bind(`phone.buttons.${b}.fromTop`, 1, yT - H / 2, [1, H], 'Moves this button of your phone along its side.') };
    if (o >= 0) return { role: 'driving' as const, binding: bind(`phone.bottom.${o}.x`, -1, yT, [-H / 2, H / 2], 'Moves this opening of your phone along its side.') };
    return null;
  };
  for (const f of feats) {
    const [x0, y0, z0] = f.min, [x1, y1, z1] = f.max;
    const why = f.kind === 'accessory' ? 'Measured from the accessory geometry; edit it in the Accessories panel.' : 'Derived from the phone’s button / port position and the construction rules (hardware: custom phone editor).';
    const cat: DimCategory = f.kind === 'port-opening' ? 'ports' : f.kind === 'relief-slot' ? 'relief' : f.kind === 'accessory' ? 'accessories' : 'buttons';
    if (f.kind === 'relief-slot') continue; // relief dimensions come from the resolved spans below (driving)
    if (f.side === 'left' || f.side === 'right') {
      const x = f.side === 'left' ? x0 : x1;
      const view: ViewId = f.side === 'left' ? 'left' : 'right';
      add({ id: `${f.id}:length`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} length`, value: y1 - y0, a: [x, y0, z1], b: [x, y1, z1], views: [view], ...(openingBinding(f, 'length') ?? ref(why)) });
      add({ id: `${f.id}:height`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} height`, value: z1 - z0, a: [x, y0, z0], b: [x, y0, z1], views: [view], ...(openingBinding(f, 'height') ?? ref(f.kind === 'button-cover' ? 'The cover height follows the flat part of the side wall and the button height.' : why)) });
      add({ id: `${f.id}:from-top`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} from top`, value: yT - (y0 + y1) / 2, a: [x, yT, z1], b: [x, (y0 + y1) / 2, z1], views: [view], ...(alongBinding(f) ?? ref(why)) });
    } else if (f.side === 'top' || f.side === 'bottom') {
      const y = f.side === 'bottom' ? y0 : y1;
      const view: ViewId = f.side === 'bottom' ? 'bottom' : 'top';
      add({ id: `${f.id}:width`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} width`, value: x1 - x0, a: [x0, y, z1], b: [x1, y, z1], views: [view], ...(openingBinding(f, 'length') ?? ref(why)) });
      add({ id: `${f.id}:height`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} height`, value: z1 - z0, a: [x0, y, z0], b: [x0, y, z1], views: [view], ...(openingBinding(f, 'height') ?? ref(why)) });
      if (own) {
        // from the left edge of the case (looking at the screen)
        const b = own.buttons.findIndex((q) => `btn:${q.id}` === f.id), o = own.bottom.findIndex((q) => `port:${q.id}` === f.id);
        const path = b >= 0 ? `phone.buttons.${b}.fromTop` : `phone.bottom.${o}.x`;
        if (b >= 0 || o >= 0) add({ id: `${f.id}:from-left`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} from left`, value: (x0 + x1) / 2 + xL, a: [-xL, y, z0], b: [(x0 + x1) / 2, y, z0], views: [view],
          role: 'driving', binding: bind(path, 1, b >= 0 ? xL - W / 2 : xL, b >= 0 ? [1, W] : [-W / 2, W / 2], 'Moves this button or opening of your phone along its side.') });
      }
    } else {
      add({ id: `${f.id}:width`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} width`, value: x1 - x0, a: [x0, y1, z0], b: [x1, y1, z0], views: ['back'], ...ref(why) });
      add({ id: `${f.id}:height`, featureId: f.id, category: cat, kind: 'linear', label: `${f.label} length`, value: y1 - y0, a: [x0, y0, z0], b: [x0, y1, z0], views: ['back'], ...ref(why) });
    }
  }

  // ---------- removal relief (rigid construction) ----------
  const limit = phone.body.height / 2 - D.R - 4;
  const rel = design.construction.relief;
  for (const sp of resolved.reliefSpans) {
    const x = sp.side === 'right' ? xR : -xL;
    const view: ViewId = sp.side;
    const fid = `relief:${sp.side}`;
    const clamped = sp.y0 <= -limit + 1e-6 || sp.y1 >= limit - 1e-6;
    const len = sp.y1 - sp.y0;
    add({ id: `${fid}:length`, featureId: fid, category: 'relief', kind: 'linear', label: 'Relief slot length', value: len, a: [x, sp.y0, zTop], b: [x, sp.y1, zTop], views: [view],
      ...(clamped ? ref('Limited by the corner region (the corners stay closed). Reduce the margin to change it.') : { role: 'driving' as const, binding: bind('construction.relief.margin', 2, len - 2 * rel.margin, zr(R.margin), 'Extra relief length beyond the buttons, each end (construction.relief.margin).') }) });
    add({ id: `${fid}:depth`, featureId: fid, category: 'relief', kind: 'linear', label: 'Relief slot depth', value: zTop - sp.zFrom, a: [x, sp.y0, sp.zFrom], b: [x, sp.y0, zTop], views: [view], role: 'driving',
      binding: bind('construction.relief.depth', zTop, 0, zr(R.depth), 'Fraction of the sidewall height opened (construction.relief.depth).') });
  }
  if (resolved.reliefSpans.length && rel.notch) {
    const notch = feats.find((f) => f.kind === 'relief-slot' && f.id.includes('notch'));
    if (notch) {
      const side = notch.side === 'left' ? 'left' : 'right';
      const x = side === 'left' ? notch.min[0] : notch.max[0];
      add({ id: 'relief:notch:width', featureId: notch.id, category: 'relief', kind: 'linear', label: 'Removal notch width', value: notch.max[1] - notch.min[1], a: [x, notch.min[1], zTop], b: [x, notch.max[1], zTop], views: [side], role: 'driving',
        binding: bind('construction.relief.notchWidth', 1, 0, zr(R.notchWidth), 'Width of the finger notch (construction.relief.notchWidth).') });
    }
  }
  partDimensions(result, B, add, ref);
  return out;
}

/**
 * Multipart: outer size of each separate part, the pocket the body has for it and its joint (depth, material left under
 * it, retaining overhang, clearance). Reference values: they follow the part settings in the Parts panel.
 */
function partDimensions(result: EngineResult | null, B: number, add: (d: Omit<DimensionDef, 'precision'> & { precision?: number }) => void, ref: (reason: string) => { role: 'reference'; readOnlyReason: string }) {
  const a = result?.assembly;
  if (!a) return;
  const why = 'Separate part: set in the Parts panel. Generated from the same geometry that is exported.';
  for (const c of a.components.slice(1)) {
    const parts = result!.parts.filter((p) => p.componentId === c.id);
    if (!parts.length || !c.attachment || !c.tolerance) continue;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of parts) for (let i = 0; i < p.mesh.positions.length; i++) { const k = i % 3; min[k] = Math.min(min[k], p.mesh.positions[i]); max[k] = Math.max(max[k], p.mesh.positions[i]); }
    const f = `part:${c.id}`, z = min[2], r = c.tolerance.radial, j = c.attachment;
    const common = { featureId: f, category: 'parts' as const, kind: 'linear' as const };
    const W = max[0] - min[0], L = max[1] - min[1];
    // Driving part dimensions write the part's own override (design.assembly.components.<id>.*): the main body pocket
    // and the part regenerate together, and other parts keep their values. The commit path re-checks the result and
    // keeps the last valid design (store/assembly editComponent).
    const ov = `assembly.components.${c.id}`;
    const fixed = r - c.tolerance.assembly; // printer compensation + shrinkage allowance: not a user setting
    const clr = (scale: number, offset: number, what: string) => ({ role: 'driving' as const, binding: bind(`${ov}.clearance`, scale, offset, [0, 0.5], `Changes the assembly clearance of ${c.name} (both the part and its pocket in the case regenerate). ${what}`) });
    add({ ...common, id: `${f}:width`, label: `${c.name} width`, value: W, a: [min[0], max[1], z], b: [max[0], max[1], z], views: ['back'],
      ...(c.width !== undefined ? { role: 'driving' as const, binding: bind(`${ov}.width`, 2, W - 2 * c.width, [0.9, 4], `Changes the contour width of ${c.name} on each side (its pocket follows).`) } : ref(why)) });
    add({ ...common, id: `${f}:length`, label: `${c.name} length`, value: L, a: [min[0], min[1], z], b: [min[0], max[1], z], views: ['back'], ...ref(`${why} Follows the camera hardware and the contour width.`) });
    add({ ...common, id: `${f}:depth`, label: `${c.name} depth`, value: max[2] - min[2], a: [max[0], max[1], min[2]], b: [max[0], max[1], max[2]], views: ['left', 'right'], ...ref(why) });
    if (min[2] < -B - 0.01) {
      const h = -B - min[2];
      add({ ...common, id: `${f}:protection`, label: `${c.name} height above the back`, value: h, a: [min[0], max[1], min[2]], b: [min[0], max[1], -B], views: ['left', 'right'],
        ...(c.height !== undefined ? { role: 'driving' as const, binding: bind(`${ov}.height`, 1, h - c.height, [0, 5], `Changes how far ${c.name} rises above the back.`) } : ref(why)) });
    }
    add({ ...common, id: `${f}:pocket-width`, label: `Pocket for ${c.name}, width`, value: W + 2 * r, a: [min[0] - r, min[1], -B], b: [max[0] + r, min[1], -B], views: ['back'], ...clr(2, W + 2 * fixed, `Pocket = part width + 2 × clearance.`) });
    add({ ...common, id: `${f}:pocket-length`, label: `Pocket for ${c.name}, length`, value: L + 2 * r, a: [max[0], min[1] - r, -B], b: [max[0], max[1] + r, -B], views: ['back'], ...clr(2, L + 2 * fixed, `Pocket = part length + 2 × clearance.`) });
    add({ ...common, id: `${f}:clearance`, label: `${c.name} clearance per side`, value: r, a: [max[0], max[1], -B], b: [max[0] + r, max[1], -B], views: ['back'], ...clr(1, fixed, c.tolerance.basis) });
    const zIn = j.insertFrom === 'inside' ? 0 : -B;
    add({ ...common, id: `${f}:joint-depth`, label: `${c.name} ${j.insertFrom === 'inside' ? 'flange recess' : 'collar'} depth`, value: j.pocketDepth, a: [min[0], min[1], zIn - (j.insertFrom === 'inside' ? j.pocketDepth : 0)], b: [min[0], min[1], zIn + (j.insertFrom === 'inside' ? 0 : j.pocketDepth)], views: ['left', 'right'], ...ref(why) });
    add({ ...common, id: `${f}:ledge`, label: `Case material under ${c.name}`, value: j.ledge, a: [max[0], min[1], -B], b: [max[0], min[1], -B + j.ledge], views: ['left', 'right'], ...ref(`${why} Minimum 0.60 mm.`) });
    if (j.retention > 0) add({ ...common, id: `${f}:retention`, label: `${c.name} retaining overhang`, value: j.retention, a: [max[0], min[1], -B / 2], b: [max[0] + j.retention, min[1], -B / 2], views: ['back'], ...ref(why) });
  }
}

/** Which dimension ids belong to a selected feature (for highlighting). */
export function dimsForFeature(dims: DimensionDef[], featureId: string | null): Set<string> {
  return new Set(featureId ? dims.filter((d) => d.featureId === featureId).map((d) => d.id) : []);
}
