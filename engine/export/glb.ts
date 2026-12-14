/**
 * Binary glTF 2.0 of the case for visual use (viewers, product pictures, AR): one mesh per part and colour, PBR materials,
 * metres. Built from the engine's parts, so it never depends on what the 3D view happens to show (exploded or hidden parts).
 */
import type { MeshData, Part } from '@/types/engine';

export interface GlbMaterial { roughness: number; metalness?: number }
type GlbPart = Pick<Part, 'id' | 'label' | 'color' | 'mesh'>;

/** sRGB hex → linear base colour, as glTF wants it */
const linear = (hex: string) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

/** Smooth normals for meshes that come without them. */
function normalsOf(m: MeshData): Float32Array {
  if (m.normals?.length === m.positions.length) return m.normals;
  const p = m.positions, n = new Float32Array(p.length);
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3];
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += x; n[i + 1] += y; n[i + 2] += z; }
  }
  return n;
}

export function toGLB(parts: GlbPart[], o: { title: string; material: GlbMaterial }): Uint8Array {
  const solid = parts.filter((p) => p.mesh.indices.length);
  if (!solid.length) throw new Error('There is no geometry to export yet.');
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const bufferViews: object[] = [], accessors: object[] = [], materials: object[] = [], meshes: object[] = [], nodes: object[] = [];
  const view = (data: Float32Array | Uint32Array, target: number) => {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, target });
    chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    offset += data.byteLength; // float32 / uint32: always a multiple of 4
    return bufferViews.length - 1;
  };
  for (const part of solid) {
    const src = part.mesh.positions, count = src.length / 3;
    const pos = new Float32Array(src.length), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < src.length; i++) { const v = (pos[i] = src[i] / 1000); const k = i % 3; if (pos[i] < min[k]) min[k] = v; if (pos[i] > max[k]) max[k] = v; }
    for (let k = 0; k < 3; k++) { min[k] = Math.fround(min[k]); max[k] = Math.fround(max[k]); }
    const nrm = new Float32Array(normalsOf(part.mesh));
    for (let i = 0; i < nrm.length; i += 3) {
      const l = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]);
      if (l > 1e-12) { nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; } else { nrm[i] = 0; nrm[i + 1] = 0; nrm[i + 2] = 1; }
    }
    const a = accessors.length;
    accessors.push({ bufferView: view(pos, 34962), componentType: 5126, count, type: 'VEC3', min, max });
    accessors.push({ bufferView: view(nrm, 34962), componentType: 5126, count, type: 'VEC3' });
    accessors.push({ bufferView: view(new Uint32Array(part.mesh.indices), 34963), componentType: 5125, count: part.mesh.indices.length, type: 'SCALAR' });
    materials.push({ name: `${part.label} ${part.color}`, pbrMetallicRoughness: { baseColorFactor: [...linear(part.color), 1], roughnessFactor: o.material.roughness, metallicFactor: o.material.metalness ?? 0 } });
    meshes.push({ name: part.label, primitives: [{ attributes: { POSITION: a, NORMAL: a + 1 }, indices: a + 2, material: materials.length - 1 }] });
    nodes.push({ name: part.label, mesh: meshes.length - 1 });
  }
  const json = { asset: { version: '2.0', generator: 'CASEVO' }, scene: 0, scenes: [{ name: o.title, nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength: offset }] };
  let text = new TextEncoder().encode(JSON.stringify(json));
  if (text.length % 4) { const padded = new Uint8Array(text.length + 4 - (text.length % 4)).fill(0x20); padded.set(text); text = padded; }
  const out = new Uint8Array(12 + 8 + text.length + 8 + offset), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, text.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(text, 20);
  let at = 20 + text.length;
  dv.setUint32(at, offset, true); dv.setUint32(at + 4, 0x004e4942, true); at += 8;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
