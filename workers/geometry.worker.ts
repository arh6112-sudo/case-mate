/// <reference lib="webworker" />
/**
 * Geometry worker: all Manifold work runs here so the UI never blocks.
 * Messages: { id, type: 'generate' | 'export', input } → { id, ok, result | error }
 */
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import type { EngineInput, EngineResult, ExportMeshes } from '@/types/engine';

type Req = { id: number; type: 'generate' | 'export'; input: Omit<EngineInput, 'fonts'>; fontKeys: string[] };

const fontBuffers: Record<string, ArrayBuffer> = {};
async function loadFonts(keys: string[]) {
  await Promise.all(
    keys.filter((k) => !fontBuffers[k]).map(async (k) => {
      const res = await fetch(`/fonts/${k}.woff`);
      if (!res.ok) throw new Error(`Font ${k} failed to load (${res.status})`);
      fontBuffers[k] = await res.arrayBuffer();
    }),
  );
  return fontBuffers;
}

function transferables(r: EngineResult | ExportMeshes): Transferable[] {
  const out: Transferable[] = [];
  const add = (m: { positions: Float32Array; normals?: Float32Array; indices: Uint32Array }) => {
    out.push(m.positions.buffer, m.indices.buffer);
    if (m.normals) out.push(m.normals.buffer);
  };
  if ('parts' in r) r.parts.forEach((p) => add(p.mesh));
  else { add(r.combined); r.groups.forEach((g) => add(g.mesh)); }
  return out;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = async (e: MessageEvent<Req>) => {
  const { id, type, input, fontKeys } = e.data;
  try {
    const wasm = await getWasm('/wasm/manifold.wasm');
    const fonts = await loadFonts(fontKeys);
    const full: EngineInput = { ...input, fonts };
    const result = type === 'generate' ? generate(wasm, full) : exportMeshes(wasm, full);
    ctx.postMessage({ id, ok: true, result }, transferables(result));
  } catch (err) {
    ctx.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
