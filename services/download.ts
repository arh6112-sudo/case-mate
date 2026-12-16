import { strToU8, zipSync } from 'fflate';
import type { Design } from '@/types/design';
import type { EngineResult } from '@/types/engine';
import { assertExportable, exportGeometry } from './geometryClient';
import { toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { toOBJ } from '@/engine/export/obj';
import { toGLB } from '@/engine/export/glb';
import { fileProblem } from '@/engine/export/verify';
import { FOLDER, packageProblem, partFileNames } from '@/engine/export/package';
import { findMaterial } from '@/data/registry';
import { assertClosed, assertMeshClosed } from '@/engine/export/multipart';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { FINISH_PARAMS } from '@/engine/rendering/finishes';
import { serializeProject } from '@/engine/export/project';
import { assertAvailable } from '@/engine/release/eligibility';
import { releaseState } from '@/store/release';
import { exportStep, trackExport } from '@/store/exports';
import { requestExportAccess } from '@/store/paywall';
import { load } from '@/services/load';

/**
 * The only place in the app that writes a file to the user's disk. `featureId` must be released, and the finished bytes
 * must be a complete file of their type: an empty or damaged file is an error, never a download.
 */
export function saveBlob(data: string | ArrayBuffer | Uint8Array, filename: string, type: string, featureId: string) {
  assertAvailable(featureId, releaseState());
  const problem = fileProblem(filename, typeof data === 'string' ? strToU8(data) : data instanceof Uint8Array ? data : new Uint8Array(data));
  if (problem) throw new Error(`${filename} was not downloaded: ${problem}. Please try again.`);
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const slug = (s: string) => s.replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'case';

/** File base name: the project name, or phone + material while the project still has the default name (QA-012). */
/** Custom phones have a random id: their files carry the name the user gave the phone. */
export const phoneSlug = (d: Pick<Design, 'phoneId' | 'phone'>) => (d.phone && d.phone.id === d.phoneId ? slug(`${d.phone.brand}-${d.phone.model}`) : d.phoneId);

export function fileBase(design: Pick<Design, 'name' | 'phoneId' | 'materialId' | 'phone'>): string {
  const n = slug(design.name);
  return n === 'case' || n === 'untitled-case' ? slug(`${phoneSlug(design)}-${design.materialId}-case`) : n;
}

export type ExportFormat = 'stl' | '3mf' | 'obj' | 'glb' | 'png' | 'project';
export const FORMAT_FEATURE: Record<ExportFormat, string> = { stl: 'export.stl', '3mf': 'export.3mf', obj: 'export.visual', glb: 'export.visual', png: 'export.visual', project: 'export.project' };

export interface BuiltFile { name: string; type: string; data: string | Uint8Array }

/** One ZIP with the OBJ, its material file and, for a case with separate parts, every part on its own. */
export function buildOBJ(design: Design, meshes: Awaited<ReturnType<typeof exportGeometry>>): BuiltFile {
  const name = fileBase(design);
  const files: Record<string, Uint8Array> = {};
  const add = (stem: string, groups: Parameters<typeof toOBJ>[0]['groups'], folder = '') => {
    const { obj, mtl } = toOBJ({ groups }, stem);
    files[`${folder}${stem}.obj`] = strToU8(obj);
    files[`${folder}${stem}.mtl`] = strToU8(mtl);
  };
  const parts = design.assembly?.enabled ? meshes.assembly?.components : null;
  if (design.assembly?.enabled && !parts?.length) throw new Error('The parts could not be generated.');
  if (parts) {
    const problem = packageProblem(parts, 'separate-parts', meshes.assembly?.unavailable);
    if (problem) throw new Error(problem);
    assertClosed(parts);
    const groupsOf = (c: (typeof parts)[number]) => c.volumes.map((v, i) => ({ color: v.color, name: c.volumes.length > 1 ? `${c.name} ${i + 1}` : c.name, mesh: v.mesh }));
    const names = partFileNames(parts, (id) => findMaterial(id).name);
    parts.forEach((c, i) => add(names[i].replace(/\.stl$/, ''), groupsOf(c), 'Parts_OBJ/'));
    add(`${name}_assembled`, parts.flatMap(groupsOf), FOLDER.reference);
  } else add(name, meshes.groups);
  return { name: `${name}${parts ? '-separate-parts' : ''}-obj.zip`, type: 'application/zip', data: zipSync(files) };
}

/** The visual model: the printable parts as they sit on the phone, with the chosen finish. */
export function buildGLB(design: Design, result: Pick<EngineResult, 'parts'>): BuiltFile {
  const finish = FINISH_PARAMS[design.appearance.finish] ?? FINISH_PARAMS.matte;
  return { name: `${fileBase(design)}.glb`, type: 'model/gltf-binary', data: toGLB(result.parts.filter((p) => p.printable), { title: design.name, material: finish }) };
}

async function build(design: Design, format: ExportFormat, current: () => Promise<EngineResult | null>): Promise<BuiltFile> {
  const name = fileBase(design);
  const feature = FORMAT_FEATURE[format];
  if (format === 'project') return { name: `${name}.casevo.json`, type: 'application/json', data: serializeProject(design) };
  // the one-piece files contain the main body only: a case with separate parts leaves through services/multipartExport.ts
  if (design.assembly?.enabled && (format === 'stl' || format === '3mf')) throw new Error('This case has separate parts. Download the complete package (ZIP) instead.');
  exportStep('Checking the design');
  if (format !== 'glb' && format !== 'png') assertExportable(design, feature);
  const geometry = await current();
  if (!geometry) throw new Error('The case has not been generated yet. Please wait a moment and try again.');
  if (format === 'glb') { exportStep('Writing the 3D model'); return buildGLB(design, geometry); }
  if (format === 'png') {
    exportStep('Rendering the picture');
    const { renderPNG } = await load(() => import('@/engine/rendering/bridge'));
    return { name: `${name}.png`, type: 'image/png', data: new Uint8Array(await (await renderPNG(2)).arrayBuffer()) };
  }
  const blockers = exportBlockers(geometry);
  if (blockers.length) throw new Error(`Export blocked: ${blockers[0]}`);
  exportStep('Generating the case in final quality');
  const meshes = await exportGeometry(design, feature);
  if (!design.assembly?.enabled) assertMeshClosed([meshes.combined, ...meshes.groups.map((g) => g.mesh)]);
  exportStep('Writing the file');
  if (format === 'obj') return buildOBJ(design, meshes);
  if (format === 'stl') return { name: `${name}.stl`, type: 'model/stl', data: new Uint8Array(toBinarySTL(meshes.combined, design.name)) };
  return { name: `${name}.3mf`, type: 'model/3mf', data: to3MF(meshes, { title: design.name }) };
}

/**
 * Builds the file from the current design and downloads it. Returns its size in bytes, 0 when the export was not granted.
 * `current` resolves with the geometry once it matches the design; the permit is asked only for a finished file.
 */
export const exportDesign = (design: Design, format: ExportFormat, current: () => Promise<EngineResult | null>): Promise<number> =>
  trackExport(format, async () => {
    const feature = FORMAT_FEATURE[format];
    assertAvailable(feature, releaseState());
    const file = await build(design, format, current);
    const permit = format === 'project' ? null : await requestExportAccess(format);
    if (format !== 'project' && !permit) return 0;
    try { saveBlob(file.data, file.name, file.type, feature); } catch (e) { await permit?.cancel(); throw e; }
    void permit?.complete();
    return file.data.length;
  });
