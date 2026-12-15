/** 3MF of the one-piece case: one object with a part per filament colour, standing on the build plate. */
import type { ExportMeshes } from '@/types/engine';
import { write3MF, type SlicerTarget } from './write3mf';

export function to3MF(meshes: ExportMeshes, opts: { title: string; slicer?: SlicerTarget }): Uint8Array {
  const groups = meshes.groups.length ? meshes.groups : [{ color: '#808080', name: 'Case', mesh: meshes.combined }];
  let minZ = Infinity;
  for (const g of groups) for (let i = 2; i < g.mesh.positions.length; i += 3) minZ = Math.min(minZ, g.mesh.positions[i]);
  return write3MF({
    title: opts.title,
    materials: groups.map((g, i) => ({ name: `Filament ${i + 1}`, color: g.color })),
    items: [{ name: opts.title, transform: [1, 0, 0, 0, 1, 0, 0, 0, 1, 128, 128, -minZ], parts: groups.map((g, i) => ({ name: g.name, material: i, mesh: g.mesh })) }],
  }, opts.slicer);
}
