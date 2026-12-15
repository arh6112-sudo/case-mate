import type { ExportMeshes } from '@/types/engine';
import { coord } from './write3mf';

/** Wavefront OBJ + MTL with one object per colour, or per part and colour (millimetres). */
export function toOBJ(meshes: Pick<ExportMeshes, 'groups'>, name: string): { obj: string; mtl: string } {
  const lines = [`# CASEVO export - units: mm`, `mtllib ${name}.mtl`];
  const mtl: string[] = [];
  let offset = 1;
  meshes.groups.forEach((g, gi) => {
    const mat = `filament_${gi + 1}`;
    const r = parseInt(g.color.slice(1, 3), 16) / 255, gg = parseInt(g.color.slice(3, 5), 16) / 255, b = parseInt(g.color.slice(5, 7), 16) / 255;
    mtl.push(`newmtl ${mat}`, `Kd ${r.toFixed(4)} ${gg.toFixed(4)} ${b.toFixed(4)}`, '');
    lines.push(`o ${g.name.replace(/\s+/g, '_')}`, `usemtl ${mat}`);
    const p = g.mesh.positions;
    for (let i = 0; i < p.length; i += 3) lines.push(`v ${coord(p[i])} ${coord(p[i + 1])} ${coord(p[i + 2])}`);
    const idx = g.mesh.indices;
    for (let t = 0; t < idx.length; t += 3) lines.push(`f ${idx[t] + offset} ${idx[t + 1] + offset} ${idx[t + 2] + offset}`);
    offset += p.length / 3;
  });
  return { obj: lines.join('\n'), mtl: mtl.join('\n') };
}
