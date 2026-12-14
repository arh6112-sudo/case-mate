/// <reference lib="webworker" />
/**
 * Geometry worker: all Manifold work runs here so the UI never blocks.
 * Messages: { id, type, input, req? } -> { id, ok, result | error }
 */
import { exportMeshes, generate, getWasm } from '@/engine/pipeline';
import { exportCalibration, generateCalibration, type CalibrationRequest, type CalibrationResult } from '@/engine/calibration';
import { assertAvailable, designViolations, FeatureLockedError } from '@/engine/release/eligibility';
import type { ReleaseState } from '@/data/release/state';
import type { EngineInput, EngineResult, ExportMeshes } from '@/types/engine';

type Req = { id: number; type: 'generate' | 'export' | 'calibration' | 'calibration-export'; input: Omit<EngineInput, 'fonts'>; fontKeys: string[]; req?: CalibrationRequest; release?: { featureId: string; state: ReleaseState } };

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

function transferables(r: EngineResult | ExportMeshes | CalibrationResult): Transferable[] {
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
  const { id, type, input, fontKeys, req, release } = e.data;
  try {
    // exports need a released feature and a released design; previews do not
    if (type === 'export' || type === 'calibration-export') {
      if (!release) throw new Error('Export is not authorized.');
      assertAvailable(release.featureId, release.state);
      const v = designViolations(input.design, release.state);
      if (v.length) throw new FeatureLockedError(v[0].featureId);
    }
    const wasm = await getWasm('/wasm/manifold.wasm');
    const fonts = await loadFonts(fontKeys);
    const full: EngineInput = { ...input, fonts };
    let result: EngineResult | ExportMeshes | CalibrationResult;
    if (type === 'generate') result = generate(wasm, full);
    else if (type === 'export') result = exportMeshes(wasm, full);
    else if (!req) throw new Error('Missing calibration request');
    else if (type === 'calibration') result = generateCalibration(wasm, full, req);
    else result = exportCalibration(wasm, full, req);
    ctx.postMessage({ id, ok: true, result }, transferables(result));
  } catch (err) {
    ctx.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
