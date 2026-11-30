import type { M } from './manifold';
import type { MeshData } from '@/types/engine';

/** Plain mesh (positions + indices) of a manifold, optionally with smooth/sharp normals for rendering. */
export function toMeshData(m: M, withNormals: boolean): MeshData {
  const src = withNormals ? m.calculateNormals(0, 40) : m;
  const mesh = src.getMesh();
  const np = mesh.numProp;
  const nv = mesh.vertProperties.length / np;
  const positions = new Float32Array(nv * 3);
  const normals = withNormals && np >= 6 ? new Float32Array(nv * 3) : undefined;
  for (let i = 0; i < nv; i++) {
    positions[i * 3] = mesh.vertProperties[i * np];
    positions[i * 3 + 1] = mesh.vertProperties[i * np + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * np + 2];
    if (normals) {
      normals[i * 3] = mesh.vertProperties[i * np + 3];
      normals[i * 3 + 1] = mesh.vertProperties[i * np + 4];
      normals[i * 3 + 2] = mesh.vertProperties[i * np + 5];
    }
  }
  return { positions, normals, indices: new Uint32Array(mesh.triVerts) };
}

/**
 * Independent watertightness check on exported data: welds vertices by position and verifies
 * that every undirected edge is shared by exactly two triangles with opposite orientation.
 */
export function checkWatertight(mesh: MeshData): { ok: boolean; openEdges: number; nonManifoldEdges: number; at?: [number, number, number] } {
  // exact float32 welding — what STL readers in slicers do
  const key = (i: number) => `${mesh.positions[i * 3]},${mesh.positions[i * 3 + 1]},${mesh.positions[i * 3 + 2]}`;
  const weld = new Map<string, number>();
  const id = new Uint32Array(mesh.positions.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = key(i);
    let v = weld.get(k);
    if (v === undefined) { v = weld.size; weld.set(k, v); }
    id[i] = v;
  }
  const edges = new Map<string, number>();
  const firstVert = new Map<string, number>();
  const idx = mesh.indices;
  for (let t = 0; t < idx.length; t += 3) {
    for (let j = 0; j < 3; j++) {
      const a = id[idx[t + j]], b = id[idx[t + ((j + 1) % 3)]];
      if (a === b) continue;
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      const dir = a < b ? 1 : 1000;
      edges.set(k, (edges.get(k) ?? 0) + dir);
      if (!firstVert.has(k)) firstVert.set(k, idx[t + j]);
    }
  }
  let open = 0, nonManifold = 0;
  let at: [number, number, number] | undefined;
  for (const [k, v] of edges) {
    if (v === 1001) continue;
    const fwd = v % 1000, bwd = Math.floor(v / 1000);
    if (fwd + bwd === 1) open++;
    else nonManifold++;
    if (!at) {
      const vi = firstVert.get(k)! * 3;
      at = [mesh.positions[vi], mesh.positions[vi + 1], mesh.positions[vi + 2]];
    }
  }
  return { ok: open === 0 && nonManifold === 0, openEdges: open, nonManifoldEdges: nonManifold, at };
}

/**
 * Downward-facing area that is not on the build plate, for printing back-down (−Z is down).
 * Faces steeper than `maxAngle` from vertical need support.
 */
export function overhangArea(mesh: MeshData, maxAngleDeg = 50, bedTolerance = 0.3): number {
  const p = mesh.positions, idx = mesh.indices;
  let minZ = Infinity;
  for (let i = 2; i < p.length; i += 3) minZ = Math.min(minZ, p[i]);
  const limit = -Math.cos((maxAngleDeg * Math.PI) / 180);
  let area = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len === 0) continue;
    const cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    if (nz / len < limit && cz > minZ + bedTolerance) area += len / 2;
  }
  return area;
}
