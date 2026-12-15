/**
 * The only writer of 3MF files (core specification 1.x, <basematerials> colours). A file holds build items; an item is one
 * object on the build plate, made of one or more colour parts that always stay together.
 *
 * Slicers disagree on how parts of one object are packed, so there are two packagings with identical geometry:
 *  - standard: a mesh object per part, joined by an assembly object (<components>) that is the build item. The names and
 *    filament numbers are repeated in Metadata/model_settings.config, where Bambu Studio and OrcaSlicer read them.
 *  - prusa: one mesh per item, its triangle ranges named as parts in Metadata/Slic3r_PE_model.config. PrusaSlicer takes
 *    components apart into separate objects (it asks first, and drops raised parts onto the bed if the answer is no).
 * What was checked in which slicer: docs/SLICERS.md.
 */
import { strToU8, zipSync } from 'fflate';
import type { Transform } from '@/types/assembly';
import type { MeshData } from '@/types/engine';

export type SlicerTarget = 'standard' | 'prusa';
export interface File3MF {
  title: string;
  materials: { name: string; /** #rrggbb */ color: string }[];
  items: { name: string; partNumber?: string; transform: Transform; parts: { name: string; partNumber?: string; /** index in materials; the filament number is this + 1 */ material: number; mesh: MeshData; /** place inside the item */ transform?: Transform }[] }[];
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
const tf = (t: Transform) => t.map((v) => String(+v.toFixed(5))).join(' ');
/** Full float32 precision: rounding to 0.1 µm would merge vertices of thin pattern edges and open the surface. */
export const coord = (v: number) => String(+v.toPrecision(9));

const vertices = (p: ArrayLike<number>) => { const out: string[] = []; for (let i = 0; i < p.length; i += 3) out.push(`<vertex x="${coord(p[i])}" y="${coord(p[i + 1])}" z="${coord(p[i + 2])}"/>`); return out.join(''); };
const triangles = (ix: ArrayLike<number>, first = 0, attrs = '') => { const out: string[] = []; for (let t = 0; t < ix.length; t += 3) out.push(`<triangle v1="${ix[t] + first}" v2="${ix[t + 1] + first}" v3="${ix[t + 2] + first}"${attrs}/>`); return out.join(''); };

/** Row-major 3×4 (3MF order), in double precision: rounding to float32 after moving would merge close vertices. */
function place(p: ArrayLike<number>, t: Transform): Float64Array {
  const out = new Float64Array(p.length);
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = p[i] * t[k] + p[i + 1] * t[k + 3] + p[i + 2] * t[k + 6] + t[k + 9];
  return out;
}

function standard(f: File3MF) {
  const objects: string[] = [], settings: string[] = [];
  let next = 2;
  const meta = (key: string, value: string | number) => `<metadata key="${key}" value="${esc(String(value))}"/>`;
  const number = (n?: string) => (n ? ` partnumber="${esc(n)}"` : '');
  const items = f.items.map((item) => {
    const ids = item.parts.map((p) => {
      const id = next++;
      objects.push(`<object id="${id}" name="${esc(p.name)}"${number(p.partNumber)} type="model" pid="1" pindex="${p.material}"><mesh><vertices>${vertices(p.mesh.positions)}</vertices><triangles>${triangles(p.mesh.indices)}</triangles></mesh></object>`);
      return id;
    });
    let root = ids[0];
    if (ids.length > 1 || item.parts[0].transform) {
      root = next++;
      objects.push(`<object id="${root}" name="${esc(item.name)}"${number(item.partNumber)} type="model"><components>${item.parts.map((p, i) => `<component objectid="${ids[i]}"${p.transform ? ` transform="${tf(p.transform)}"` : ''}/>`).join('')}</components></object>`);
    }
    settings.push(`<object id="${root}">${meta('name', item.name)}${meta('extruder', item.parts[0].material + 1)}\n${item.parts.map((p, i) => `<part id="${ids[i]}" subtype="normal_part">${meta('name', p.name)}${meta('extruder', p.material + 1)}</part>`).join('\n')}\n</object>`);
    return `<item objectid="${root}" transform="${tf(item.transform)}"/>`;
  });
  return { objects, items, path: 'Metadata/model_settings.config', settings };
}

function prusa(f: File3MF) {
  const objects: string[] = [], settings: string[] = [];
  const items = f.items.map((item, n) => {
    const id = n + 2;
    const meta = (type: 'object' | 'volume', key: string, value: string | number) => `<metadata type="${type}" key="${key}" value="${esc(String(value))}"/>`;
    const v: string[] = [], t: string[] = [], volumes: string[] = [];
    let first = 0, face = 0;
    for (const p of item.parts) {
      // the final position is written into the coordinates: PrusaSlicer applies a placement twice to some parts
      v.push(vertices(place(p.transform ? place(p.mesh.positions, p.transform) : p.mesh.positions, item.transform)));
      t.push(triangles(p.mesh.indices, first, ` pid="1" p1="${p.material}"`));
      const faces = p.mesh.indices.length / 3;
      volumes.push(`<volume firstid="${face}" lastid="${face + faces - 1}">${meta('volume', 'name', p.name)}${meta('volume', 'volume_type', 'ModelPart')}${meta('volume', 'extruder', p.material + 1)}</volume>`);
      first += p.mesh.positions.length / 3; face += faces;
    }
    objects.push(`<object id="${id}" name="${esc(item.name)}" type="model" pid="1" pindex="${item.parts[0].material}"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>`);
    settings.push(`<object id="${id}" instances_count="1">${meta('object', 'name', item.name)}${meta('object', 'extruder', item.parts[0].material + 1)}\n${volumes.join('\n')}\n</object>`);
    return `<item objectid="${id}"/>`;
  });
  return { objects, items, path: 'Metadata/Slic3r_PE_model.config', settings };
}

export function write3MF(f: File3MF, target: SlicerTarget = 'standard'): Uint8Array {
  const { objects, items, path, settings } = target === 'prusa' ? prusa(f) : standard(f);
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Title">${esc(f.title)}</metadata>
<metadata name="Designer">CASEVO</metadata>
<metadata name="Application">CASEVO</metadata>
<resources>
<basematerials id="1">${f.materials.map((m) => `<base name="${esc(m.name)}" displaycolor="${m.color.toUpperCase()}FF"/>`).join('')}</basematerials>
${objects.join('\n')}
</resources>
<build>${items.join('')}</build>
</model>`),
    [path]: strToU8(`<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${settings.join('\n')}\n</config>`),
  });
}
