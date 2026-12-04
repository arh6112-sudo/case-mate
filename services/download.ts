import type { Design } from '@/types/design';
import { exportGeometry } from './geometryClient';
import { toBinarySTL } from '@/engine/export/stl';
import { to3MF } from '@/engine/export/threemf';
import { toOBJ } from '@/engine/export/obj';
import { serializeProject } from '@/engine/export/project';

export function saveBlob(data: BlobPart, filename: string, type: string) {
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

/** Generates final-quality geometry in the worker and downloads the file. Returns the file size in bytes. */
export async function exportDesign(design: Design, format: ExportFormat): Promise<number> {
  const name = fileBase(design);
  if (format === 'project') {
    const txt = serializeProject(design);
    saveBlob(txt, `${name}.casestudio.json`, 'application/json');
    return txt.length;
  }
  const meshes = await exportGeometry(design);
  if (format === 'stl') {
    const buf = toBinarySTL(meshes.combined, design.name);
    saveBlob(buf, `${name}.stl`, 'model/stl');
    return buf.byteLength;
  }
  if (format === '3mf') {
    const buf = to3MF(meshes, { title: design.name });
    saveBlob(buf as BlobPart, `${name}.3mf`, 'model/3mf');
    return buf.byteLength;
  }
  const { obj, mtl } = toOBJ(meshes, name);
  saveBlob(obj, `${name}.obj`, 'text/plain');
  saveBlob(mtl, `${name}.mtl`, 'text/plain');
  return obj.length + mtl.length;
}
