/**
 * 3MF (3D Manufacturing Format) writer. Core spec 1.x with <basematerials> colours:
 * one mesh object per filament colour, joined by one assembly object that is the only build item. With one build item per
 * colour, slicers treat the colours as separate prints and drop the raised ones (camera lip, buttons) onto the bed.
 * Checked in OrcaSlicer 2.5.4: one object with a part per colour, at the right height. The command line of
 * PrusaSlicer 2.8.1 loads the colours as separate objects either way.
 */
import { zipSync, strToU8 } from 'fflate';
import { SLICER_SETTINGS_PATH, slicerSettings } from './slicerSettings';
import type { ExportMeshes, MeshData } from '@/types/engine';

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

/** Full float32 precision: rounding to 0.1 µm would merge vertices of thin pattern edges and open the surface. */
export const coord = (v: number) => String(+v.toPrecision(9));

function meshXml(mesh: MeshData): string {
  const parts: string[] = ['<mesh><vertices>'];
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 3) parts.push(`<vertex x="${coord(p[i])}" y="${coord(p[i + 1])}" z="${coord(p[i + 2])}"/>`);
  parts.push('</vertices><triangles>');
  const idx = mesh.indices;
  for (let t = 0; t < idx.length; t += 3) parts.push(`<triangle v1="${idx[t]}" v2="${idx[t + 1]}" v3="${idx[t + 2]}"/>`);
  parts.push('</triangles></mesh>');
  return parts.join('');
}

export function to3MF(meshes: ExportMeshes, opts: { title: string; designer?: string }): Uint8Array {
  const groups = meshes.groups.length ? meshes.groups : [{ color: '#808080', name: 'Case', mesh: meshes.combined }];
  // Lift onto the build plate (z min = 0) and centre on the plate
  let minZ = Infinity;
  for (const g of groups) for (let i = 2; i < g.mesh.positions.length; i += 3) minZ = Math.min(minZ, g.mesh.positions[i]);
  const tz = -minZ;
  const objects = groups
    .map((g, i) => `<object id="${i + 2}" name="${esc(g.name)}" type="model" pid="1" pindex="${i}">${meshXml(g.mesh)}</object>`)
    .join('\n');
  const materials = groups.map((g, i) => `<base name="${esc(`Filament ${i + 1}`)}" displaycolor="${g.color.toUpperCase()}FF"/>`).join('');
  // a single colour needs no assembly
  const root = groups.length > 1 ? groups.length + 2 : 2;
  const assembly = groups.length > 1
    ? `\n<object id="${root}" name="${esc(opts.title)}" type="model"><components>${groups.map((_, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object>`
    : '';
  const items = `<item objectid="${root}" transform="1 0 0 0 1 0 0 0 1 128 128 ${tz.toFixed(4)}"/>`;
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${esc(opts.title)}</metadata>
<metadata name="Designer">${esc(opts.designer ?? 'CASEVO')}</metadata>
<metadata name="Application">CASEVO</metadata>
<resources>
<basematerials id="1">${materials}</basematerials>
${objects}${assembly}
</resources>
<build>${items}</build>
</model>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;
  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rels),
    '3D/3dmodel.model': strToU8(model),
    [SLICER_SETTINGS_PATH]: slicerSettings([{ id: root, name: opts.title, parts: groups.map((g, i) => ({ id: i + 2, name: g.name, filament: i + 1 })) }]),
  });
}
