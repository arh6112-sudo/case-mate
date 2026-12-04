/// <reference lib="webworker" />
/**
 * Drawing worker: hidden-line projection and sections of the manufacturing meshes, off the UI thread.
 * The prepared (welded) mesh is cached per geometry revision, so changing views or moving the section
 * plane does not re-weld the mesh.
 */
import { prepareMeshes, projectSection, projectView, type PreparedMesh } from '@/engine/drawing/projection';
import type { DrawingRequest, DrawingResponse } from '@/services/drawingClient';

let cache: { key: string; mesh: PreparedMesh } | null = null;
const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = (e: MessageEvent<DrawingRequest & { id: number }>) => {
  const { id, key, meshes, views, section } = e.data;
  try {
    if (meshes) cache = { key, mesh: prepareMeshes(meshes) };
    if (!cache || cache.key !== key) throw new Error('mesh not loaded');
    const m = cache.mesh;
    const res: DrawingResponse = { key, views: views.map((v) => projectView(m, v)), section: section ? projectSection(m, section.axis, section.pos) : null };
    ctx.postMessage({ id, ok: true, result: res });
  } catch (err) {
    ctx.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
