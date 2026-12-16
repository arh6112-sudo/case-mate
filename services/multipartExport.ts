/**
 * Manufacturing downloads: the complete-case package (one ZIP, every printable part in its own STL, the print plate
 * 3MF, component information and the assembly guide) and single multipart files.
 *
 * Every download runs in this order: the release gate (services/multipartAccess), the phone's export release, the engine's
 * export blockers on geometry that matches the design, the complete build with each part's own validation, and only then
 * the export permit (store/paywall.ts: nothing, an account or a plan, as the release state says). So nobody is asked for
 * anything for a case that cannot be manufactured. Files use final-quality geometry generated for this request.
 */
import type { Design } from '@/types/design';
import type { AssemblyExport } from '@/types/assembly';
import type { EngineResult } from '@/types/engine';
import { zipSync } from 'fflate';
import { exportStep, trackExport } from '@/store/exports';
import { assertExportable, exportGeometry } from './geometryClient';
import { fileBase, phoneSlug, saveBlob } from './download';
import { materialCode } from '@/engine/export/printPlan';
import {  findMaterial, findPhone, findPrinter , phoneOf } from '@/data/registry';
import { assertMultipart } from './multipartAccess';
import { requestExportAccess, type ExportPermit } from '@/store/paywall';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { DENSITY } from '@/engine/cost';
import { assertClosed, component3MF, componentFile, componentSTL, layoutPlates, multipart3MF } from '@/engine/export/multipart';
import { buildPackage, onePieceAssembly, packageName, packageProblem, planFromComponents, type Construction, type PackageFile, type PackageInfo } from '@/engine/export/package';

export type MultipartTarget = { kind: 'stl' | 'part-3mf'; componentId: string } | { kind: '3mf'; mode: 'assembled' | 'separate' } | { kind: 'zip' };

export class MultipartExportError extends Error {}

export interface MultipartDeps {
  /** resolves with the geometry once it matches the current design */
  current: () => Promise<EngineResult | null>;
}

// ---------------------------------------------------------------- permit

/** 'package' = the complete case (ZIP or a multipart 3MF), 'part' = one component. Asked for when the files are ready to save. */
const permitFor = (kind: 'package' | 'part', parts = 1): Promise<ExportPermit | null> => requestExportAccess(kind, { parts });

/** Final-quality meshes for this request; the feature id lets the release branch authorise the worker call. */
const finalMeshes = (design: Design) => exportGeometry(design, 'multipart.export');
/** Saves a file; the feature id lets the release branch record the download. */
const save = (data: Uint8Array, name: string, type: string) => saveBlob(data, name, type, 'multipart.export');

// ---------------------------------------------------------------- package (the complete-case export)

export interface PackagePlan {
  parts: { id: string; name: string; materialId: string; materialName: string; color: string; massGrams: number | null; /** case-frame size (mm) */ size?: [number, number, number]; ok: boolean; problem?: string }[];
  files: { name: string; kind: 'stl' | '3mf' | 'info' | 'guide'; role: PackageFile['role']; detail: string }[];
  construction: Construction;
  /** camera and flash areas that stay in the main body, with the reason */
  notSeparate: { name: string; reason: string }[];
  massGrams: number | null;
  ready: boolean;
  problems: string[];
  /** the ZIP's file name */
  archive: string;
}

export const constructionOf = (design: Pick<Design, 'assembly'>): Construction => (design.assembly?.enabled ? 'separate-parts' : 'one-piece');

function packageInfo(design: Design): PackageInfo {
  const phone = phoneOf(design);
  return {
    project: design.name, brand: phone.brand, model: phone.model, phoneId: design.phoneId,
    materialName: (id) => findMaterial(id).name, bed: findPrinter(design.printerId)?.buildVolume ?? null, material: findMaterial, printer: findPrinter(design.printerId),
  };
}

/** Parts of the design as the preview sees them: the multipart assembly, or the one-piece case as a single body. */
function previewParts(design: Design, g: EngineResult | null) {
  const multipart = !!design.assembly?.enabled;
  if (multipart && g?.assembly) return g.assembly.components;
  if (multipart || !g) return null;
  const b = g.stats.bbox;
  const blockers = exportBlockers(g);
  return [{
    id: 'main-body', name: 'One-piece case', type: 'main-body' as const, materialId: design.materialId, color: design.appearance.primary,
    size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]] as [number, number, number], massGrams: g.stats.massGrams,
    exportable: !blockers.length, checks: blockers.map((detail) => ({ id: 'export', label: 'Export check', status: 'fail' as const, detail })),
  }];
}

/** The exact files a package download writes for the current preview geometry (shown before downloading). */
export function planPackage(design: Design, geometry: EngineResult | null): PackagePlan {
  const info = packageInfo(design);
  const construction = constructionOf(design);
  const archive = packageName(info, construction);
  const notSeparate = (construction === 'separate-parts' ? geometry?.assembly?.unavailable ?? [] : []).map(({ name, reason }) => ({ name, reason }));
  const parts = previewParts(design, geometry);
  if (!parts) return { parts: [], files: [], massGrams: null, ready: false, problems: ['The parts have not been generated yet.'], archive, construction, notSeparate };
  const p = planFromComponents(parts, info.bed, info.materialName, construction, notSeparate);
  const problems = [...(geometry ? exportBlockers(geometry) : []), ...(p.error ? [p.error] : [])];
  return {
    parts: parts.map((c) => ({ id: c.id, name: c.name, materialId: c.materialId, materialName: info.materialName(c.materialId), color: c.color, massGrams: c.massGrams ?? null, size: c.size, ok: c.exportable, ...(c.exportable ? {} : { problem: c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ') }) })),
    files: p.files.map((f) => ({ name: f.name, kind: f.kind === 'manifest' ? 'info' : f.kind, role: f.role, detail: f.detail })),
    massGrams: parts.filter((c) => c.exportable).reduce((s, c) => s + (c.massGrams ?? 0), 0),
    ready: !problems.length,
    problems,
    archive, construction, notSeparate,
  };
}

/** Builds the package from final meshes (pure apart from the geometry call; used by the download and the tests). */
export function packageFromMeshes(design: Design, meshes: { combined: import('@/types/engine').MeshData; groups: { color: string; name: string; mesh: import('@/types/engine').MeshData }[]; assembly?: AssemblyExport }, generated?: string) {
  const info = { ...packageInfo(design), ...(generated ? { generated } : {}) };
  const material = findMaterial(design.materialId);
  const a = design.assembly?.enabled
    ? meshes.assembly
    : onePieceAssembly(meshes, { color: design.appearance.primary, materialId: design.materialId, densityGcm3: DENSITY[material.family] ?? 1.2 });
  if (!a) throw new MultipartExportError('The parts could not be generated.');
  try { return buildPackage(a, info, constructionOf(design)); } catch (e) { throw new MultipartExportError((e as Error).message); }
}

/** The files hold exactly the parts the 3D view and the parts list showed; anything else is an error, never a smaller package. */
function assertSameParts(shown: string[], a: AssemblyExport | undefined) {
  const made = a?.components.map((c) => c.id) ?? [];
  if (shown.length !== made.length || shown.some((id) => !made.includes(id))) throw new MultipartExportError('Not exported: the parts in final quality are not the parts shown in the 3D view. Change the camera contour width or clearance slightly and try again.');
}

/** Downloads the complete-case package. Returns the bytes written (0 when access was not granted). */
export const downloadPackage = (design: Design, deps: MultipartDeps) => trackExport('package', () => packageDownload(design, deps));
async function packageDownload(design: Design, deps: MultipartDeps): Promise<number> {
  assertMultipart('multipart.export');
  assertExportable(design, 'multipart.export');
  exportStep('Checking the design');
  const plan = planPackage(design, await deps.current());
  if (!plan.ready) throw new MultipartExportError(plan.problems.join(' '));
  exportStep('Generating every part in final quality');
  const meshes = await finalMeshes(design);
  if (plan.construction === 'separate-parts') assertSameParts(plan.parts.map((p) => p.id), meshes.assembly);
  exportStep('Writing the print files and the guide');
  const pkg = packageFromMeshes(design, meshes);
  const permit = await permitFor('package', plan.parts.filter((p) => p.ok).length);
  if (!permit) return 0;
  try {
    save(pkg.data, pkg.name, 'application/zip');
    await permit.complete();
    return pkg.data.byteLength;
  } catch (e) {
    await permit.cancel();
    throw e;
  }
}

/** For the export centre (registerPackageBuilder on the release branch). */
export function packageBuilder(deps: MultipartDeps) {
  return { plan: (d: Design, g: EngineResult | null) => planPackage(d, g), download: (d: Design) => downloadPackage(d, deps) };
}

// ---------------------------------------------------------------- single multipart files

/** Reasons a single-part multipart download may not run for this geometry. */
export function multipartBlockers(design: Design, geometry: EngineResult | null): string[] {
  if (!design.assembly?.enabled) return ['Separate parts are switched off for this design.'];
  if (!geometry?.assembly) return ['The parts have not been generated yet.'];
  const out = exportBlockers(geometry);
  for (const c of geometry.assembly.components) if (!c.exportable) out.push(`${c.name}: ${c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ') || 'not exportable'}`);
  // only a body is left: that file would be the whole case under the wrong name
  if (!out.length) { const p = packageProblem(geometry.assembly.components, 'separate-parts', geometry.assembly.unavailable); if (p) out.push(p); }
  return out;
}

/** Builds and downloads the requested file. Returns the bytes written. */
export function exportMultipart(design: Design, target: MultipartTarget, deps: MultipartDeps): Promise<number> {
  if (target.kind === 'zip') return downloadPackage(design, deps);
  return trackExport(target.kind === '3mf' ? `3mf-${target.mode}` : 'part', () => multipartDownload(design, target, deps));
}
async function multipartDownload(design: Design, target: Exclude<MultipartTarget, { kind: 'zip' }>, deps: MultipartDeps): Promise<number> {
  assertMultipart('multipart.export');
  assertExportable(design, 'multipart.export');
  exportStep('Checking the design');
  const geometry = await deps.current();
  const blockers = target.kind !== '3mf' ? singlePartBlockers(design, geometry, target.componentId) : multipartBlockers(design, geometry);
  if (blockers.length) throw new MultipartExportError(blockers.join(' '));
  exportStep('Generating the parts in final quality');
  const a = (await finalMeshes(design)).assembly;
  if (!a) throw new MultipartExportError('The parts could not be generated.');
  exportStep('Writing the file');
  const files = bundle(buildMultipartFiles(design, a, target), `${fileBase(design)}__print-plates.zip`);
  const permit = target.kind !== '3mf' ? await permitFor('part') : await permitFor('package', a.components.filter((c) => c.exportable).length);
  if (!permit) return 0;
  try {
    for (const f of files) save(f.data, f.name, f.type);
    await permit.complete();
    return files.reduce((s, f) => s + f.data.byteLength, 0);
  } catch (e) {
    await permit.cancel();
    throw e;
  }
}

/** A single part may download when it and the body pass, even if another optional part fails. */
function singlePartBlockers(design: Design, geometry: EngineResult | null, id: string): string[] {
  if (!design.assembly?.enabled) return ['Separate parts are switched off for this design.'];
  if (!geometry?.assembly) return ['The parts have not been generated yet.'];
  const out = exportBlockers(geometry);
  for (const c of geometry.assembly.components) if ((c.id === id || c.type === 'main-body') && !c.exportable) out.push(`${c.name}: ${c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ') || 'not exportable'}`);
  return out;
}

/** Refuses to write a part whose final mesh is not closed (the permit is then cancelled by the caller). */
const closed = (c: AssemblyExport['components']) => { try { assertClosed(c); } catch (e) { throw new MultipartExportError((e as Error).message); } };

/** Several plates leave as one ZIP: browsers block a second automatic download. */
const bundle = (files: { name: string; type: string; data: Uint8Array }[], name: string) =>
  files.length < 2 ? files : [{ name, type: 'application/zip', data: zipSync(Object.fromEntries(files.map((f) => [f.name, [f.data, { level: 0 as const }]]))) }];

/** Pure part: the single files for an stl / 3mf target (also used by the tests). */
export function buildMultipartFiles(design: Design, a: AssemblyExport, target: Exclude<MultipartTarget, { kind: 'zip' }>): { name: string; type: string; data: Uint8Array }[] {
  const base = fileBase(design);
  const bed = findPrinter(design.printerId)?.buildVolume ?? null;
  const materialName = (id: string) => findMaterial(id).name;
  const title = design.name;
  if (target.kind !== '3mf') {
    const c = a.components.find((k) => k.id === target.componentId);
    if (!c) throw new MultipartExportError(`There is no part "${target.componentId}" in this design.`);
    if (!c.exportable) throw new MultipartExportError(`${c.name} cannot be printed: ${c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ')}`);
    closed([c]);
    const stem = `${base}__${componentFile(phoneSlug(design), c.id).replace(/\.stl$/, '')}_${materialCode(findMaterial(c.materialId))}`;
    return target.kind === 'stl' ? [{ name: `${stem}.stl`, type: 'model/stl', data: new Uint8Array(componentSTL(c)) }]
      : [{ name: `${stem}.3mf`, type: 'model/3mf', data: component3MF(a, c, { title: `${c.name}, ${title}`, bed: bed ?? undefined, materialName }) }];
  }
  const parts = a;
  const problem = packageProblem(a.components, 'separate-parts', a.unavailable);
  if (problem) throw new MultipartExportError(problem);
  closed(parts.components);
  if (target.mode === 'assembled') return [{ name: `${base}__assembly-reference.3mf`, type: 'model/3mf', data: multipart3MF(parts, { title, mode: 'assembled', bed: bed ?? undefined, materialName }) }];
  const plates = layoutPlates(parts, bed ?? undefined);
  if (plates.oversize.length) throw new MultipartExportError(`Too large for the build plate: ${plates.oversize.join(', ')}.`);
  return plates.plates.map((plate, i) => ({ name: `${base}__print-plate${plates.plates.length > 1 ? `-${i + 1}-${materialCode(findMaterial(a.components.find((c) => c.id === plate[0].id)!.materialId))}` : ''}.3mf`, type: 'model/3mf', data: multipart3MF(parts, { title, mode: 'separate', plate, bed: bed ?? undefined, materialName }) }));
}
