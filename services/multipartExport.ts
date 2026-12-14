/**
 * Manufacturing downloads: the complete-case package (one ZIP, every printable part in its own STL, the print plate
 * 3MF, component information and the assembly guide) and single multipart files.
 *
 * Every download re-checks, in this order: the feature stage through the central gate (services/multipartAccess,
 * wired to the release registry at integration), the export permit (paywall / export credit: completed only when the
 * file was written, cancelled on any failure), that the geometry on screen matches the design, the engine's export
 * blockers, and each part's own validation. Files are built from final-quality geometry generated for this request.
 */
import type { Design } from '@/types/design';
import type { AssemblyExport } from '@/types/assembly';
import type { EngineResult } from '@/types/engine';
import { exportGeometry } from './geometryClient';
import { fileBase, saveBlob } from './download';
import { findMaterial, findPhone, findPrinter } from '@/data/registry';
import { assertMultipart } from './multipartAccess';
import { requestExportAccess } from '@/store/paywall';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { DENSITY } from '@/engine/cost';
import { assertClosed, componentFile, componentSTL, layoutPlates, multipart3MF } from '@/engine/export/multipart';
import { buildPackage, onePieceAssembly, packageName, planFromComponents, type PackageInfo } from '@/engine/export/package';

export type MultipartTarget = { kind: 'stl'; componentId: string } | { kind: '3mf'; mode: 'assembled' | 'separate' } | { kind: 'zip' };

export class MultipartExportError extends Error {}

export interface MultipartDeps {
  /** resolves with the geometry once it matches the current design */
  current: () => Promise<EngineResult | null>;
}

// ---------------------------------------------------------------- permit (paywall / export credit)

interface Permit { complete: () => Promise<void> | void; cancel: () => Promise<void> | void }
/**
 * requestExportAccess returns a boolean on the preview base and an ExportPermit (complete / cancel) on the release
 * branch; both are handled, so integration needs no change here. Only complete() counts an export.
 */
async function permitFor(kind: 'stl' | '3mf' | 'package', opts?: { parts: number }): Promise<Permit | null> {
  const r: unknown = await (requestExportAccess as unknown as (k: string, o?: unknown) => Promise<unknown>)(kind, opts);
  if (!r) return null;
  if (r === true) return { complete: () => {}, cancel: () => {} };
  return r as Permit;
}

/** Final-quality meshes for this request; the feature id lets the release branch authorise the worker call. */
const finalMeshes = (design: Design) => (exportGeometry as unknown as (d: Design, feature?: string) => ReturnType<typeof exportGeometry>)(design, 'multipart.export');
/** Saves a file; the feature id lets the release branch record the download. */
const save = (data: BlobPart, name: string, type: string) => (saveBlob as unknown as (d: BlobPart, n: string, t: string, feature?: string) => void)(data, name, type, 'multipart.export');

// ---------------------------------------------------------------- package (the complete-case export)

export interface PackagePlan {
  parts: { id: string; name: string; materialId: string; materialName: string; color: string; massGrams: number | null; ok: boolean; problem?: string }[];
  files: { name: string; kind: 'stl' | '3mf' | 'info' | 'guide'; detail: string }[];
  massGrams: number | null;
  ready: boolean;
  problems: string[];
  /** the ZIP's file name */
  archive: string;
}

function packageInfo(design: Design): PackageInfo {
  const phone = findPhone(design.phoneId);
  return {
    project: design.name, brand: phone.brand, model: phone.model, phoneId: design.phoneId,
    materialName: (id) => findMaterial(id).name, bed: findPrinter(design.printerId)?.buildVolume ?? null,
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
    id: 'main-body', name: 'Main case body', type: 'main-body' as const, materialId: design.materialId, color: design.appearance.primary,
    size: [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]] as [number, number, number], massGrams: g.stats.massGrams,
    exportable: !blockers.length, checks: blockers.map((detail) => ({ id: 'export', label: 'Export check', status: 'fail' as const, detail })),
  }];
}

/** The exact files a package download writes for the current preview geometry (shown before downloading). */
export function planPackage(design: Design, geometry: EngineResult | null): PackagePlan {
  const info = packageInfo(design);
  const archive = packageName(info);
  const parts = previewParts(design, geometry);
  if (!parts) return { parts: [], files: [], massGrams: null, ready: false, problems: ['The parts have not been generated yet.'], archive };
  const p = planFromComponents(parts, info.bed);
  const problems = [...(geometry ? exportBlockers(geometry) : []), ...(p.error ? [p.error] : [])];
  return {
    parts: parts.map((c) => ({ id: c.id, name: c.name, materialId: c.materialId, materialName: info.materialName(c.materialId), color: c.color, massGrams: c.massGrams ?? null, ok: c.exportable, ...(c.exportable ? {} : { problem: p.skipped.find((s) => s.id === c.id)?.reason ?? c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ') }) })),
    files: p.files.map((f) => ({ name: f.name, kind: f.kind === 'manifest' ? 'info' : f.kind, detail: f.detail })),
    massGrams: parts.filter((c) => c.exportable).reduce((s, c) => s + (c.massGrams ?? 0), 0),
    ready: !problems.length,
    problems,
    archive,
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
  try { return buildPackage(a, info); } catch (e) { throw new MultipartExportError((e as Error).message); }
}

/** Downloads the complete-case package. Returns the bytes written (0 when access was not granted). */
export async function downloadPackage(design: Design, deps: MultipartDeps): Promise<number> {
  assertMultipart('multipart.export');
  const geometry0 = await deps.current();
  const parts = previewParts(design, geometry0)?.filter((c) => c.exportable).length ?? 1;
  const permit = await permitFor('package', { parts });
  if (!permit) return 0;
  try {
    const geometry = await deps.current();
    const plan = planPackage(design, geometry);
    if (!plan.ready) throw new MultipartExportError(plan.problems.join(' '));
    const pkg = packageFromMeshes(design, await finalMeshes(design));
    save(pkg.data as BlobPart, pkg.name, 'application/zip');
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
  return out;
}

/** Builds and downloads the requested file. Returns the bytes written. */
export async function exportMultipart(design: Design, target: MultipartTarget, deps: MultipartDeps): Promise<number> {
  if (target.kind === 'zip') return downloadPackage(design, deps);
  assertMultipart('multipart.export');
  const permit = await permitFor(target.kind === 'stl' ? 'stl' : '3mf');
  if (!permit) return 0;
  try {
    const geometry = await deps.current();
    const blockers = target.kind === 'stl' ? singlePartBlockers(design, geometry, target.componentId) : multipartBlockers(design, geometry);
    if (blockers.length) throw new MultipartExportError(blockers.join(' '));
    const a = (await finalMeshes(design)).assembly;
    if (!a) throw new MultipartExportError('The parts could not be generated.');
    const files = buildMultipartFiles(design, a, target);
    for (const f of files) save(f.data as BlobPart, f.name, f.type);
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

/** Pure part: the single files for an stl / 3mf target (also used by the tests). */
export function buildMultipartFiles(design: Design, a: AssemblyExport, target: Exclude<MultipartTarget, { kind: 'zip' }>): { name: string; type: string; data: Uint8Array }[] {
  const base = fileBase(design);
  const bed = findPrinter(design.printerId)?.buildVolume ?? null;
  const materialName = (id: string) => findMaterial(id).name;
  const title = design.name;
  if (target.kind === 'stl') {
    const c = a.components.find((k) => k.id === target.componentId);
    if (!c) throw new MultipartExportError(`There is no part "${target.componentId}" in this design.`);
    if (!c.exportable) throw new MultipartExportError(`${c.name} cannot be printed: ${c.checks.filter((k) => k.status === 'fail').map((k) => k.detail).join(' ')}`);
    closed([c]);
    return [{ name: `${base}__${componentFile(design.phoneId, c.id)}`, type: 'model/stl', data: new Uint8Array(componentSTL(c)) }];
  }
  const parts: AssemblyExport = { ...a, components: a.components.filter((c) => c.exportable) };
  closed(parts.components);
  if (target.mode === 'assembled') return [{ name: `${base}__assembled.3mf`, type: 'model/3mf', data: multipart3MF(parts, { title, mode: 'assembled', bed: bed ?? undefined, materialName }) }];
  const plates = layoutPlates(parts, bed ?? undefined);
  if (plates.oversize.length) throw new MultipartExportError(`Too large for the build plate: ${plates.oversize.join(', ')}.`);
  return plates.plates.map((plate, i) => ({ name: `${base}__separate-parts${plates.plates.length > 1 ? `-plate-${i + 1}` : ''}.3mf`, type: 'model/3mf', data: multipart3MF(parts, { title, mode: 'separate', plate, bed: bed ?? undefined, materialName }) }));
}
