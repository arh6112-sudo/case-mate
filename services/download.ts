import type { Design } from '@/types/design';
import { exportGeometry } from './geometryClient';
import { toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { toOBJ } from '@/engine/export/obj';
import { serializeProject } from '@/engine/export/project';
import { assertAvailable } from '@/engine/release/eligibility';
import { releaseState } from '@/store/release';

/** The only place in the app that writes a file to the user's disk. `featureId` must be released. */
export function saveBlob(data: BlobPart, filename: string, type: string, featureId: string) {
  assertAvailable(featureId, releaseState());
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'case';

/** File base name: the project name, or phone + material while the project still has the default name (QA-012). */
export function fileBase(design: Pick<Design, 'name' | 'phoneId' | 'materialId'>): string {
  const n = slug(design.name);
  return n === 'case' || n === 'untitled-case' ? slug(`${design.phoneId}-${design.materialId}-case`) : n;
}

export type ExportFormat = 'stl' | '3mf' | 'obj' | 'project';
export const FORMAT_FEATURE: Record<ExportFormat, string> = { stl: 'export.stl', '3mf': 'export.3mf', obj: 'export.visual', project: 'export.project' };

/** Generates final-quality geometry in the worker and downloads the file. Returns the file size in bytes. */
export async function exportDesign(design: Design, format: ExportFormat): Promise<number> {
  const name = fileBase(design);
  const feature = FORMAT_FEATURE[format];
  assertAvailable(feature, releaseState());
  if (format === 'project') {
    const txt = serializeProject(design);
    saveBlob(txt, `${name}.casevo.json`, 'application/json', feature);
    return txt.length;
  }
  // the one-piece files contain the main body only: a case with separate parts leaves as the complete ZIP package
  if (design.assembly?.enabled && format !== 'obj') throw new Error('This case has separate parts. Download the complete package (ZIP) instead.');
  const meshes = await exportGeometry(design, feature);
  if (format === 'stl') {
    const buf = toBinarySTL(meshes.combined, design.name);
    saveBlob(buf, `${name}.stl`, 'model/stl', feature);
    return buf.byteLength;
  }
  if (format === '3mf') {
    const buf = to3MF(meshes, { title: design.name });
    saveBlob(buf as BlobPart, `${name}.3mf`, 'model/3mf', feature);
    return buf.byteLength;
  }
  const { obj, mtl } = toOBJ(meshes, name);
  saveBlob(obj, `${name}.obj`, 'text/plain', feature);
  saveBlob(mtl, `${name}.mtl`, 'text/plain', feature);
  return obj.length + mtl.length;
}
