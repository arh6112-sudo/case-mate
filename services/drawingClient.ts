/**
 * Main-thread client for the drawing worker. Requests are keyed by the geometry revision they project, and a
 * result is delivered only if no newer request was issued meanwhile (stale projections are dropped).
 * Falls back to synchronous projection where Workers are unavailable.
 */
import type { MeshData } from '@/types/engine';
import type { ViewId } from '@/types/drawing';
import { prepareMeshes, projectSection, projectView, type SectionProjection, type ViewProjection } from '@/engine/drawing/projection';

export interface DrawingRequest {
  /** identifies the mesh set (geometry revision) */
  key: string;
  /** omitted when the worker already holds this key */
  meshes: MeshData[] | null;
  views: ViewId[];
  section: { axis: 'x' | 'y' | 'z'; pos: number } | null;
}
export interface DrawingResponse { key: string; views: ViewProjection[]; section: SectionProjection | null }

let worker: Worker | null = null;
let workerKey: string | null = null;
let seq = 0;
let latest = 0;
const pending = new Map<number, { resolve: (r: DrawingResponse) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    worker = new Worker(new URL('../workers/drawing.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: DrawingResponse; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result!); else p.reject(new Error(e.data.error));
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Drawing worker crashed'));
      pending.clear(); worker?.terminate(); worker = null; workerKey = null;
    };
  }
  return worker;
}

/** Projects the given meshes; resolves null when superseded by a newer request. */
export async function projectDrawing(key: string, meshes: MeshData[], views: ViewId[], section: DrawingRequest['section'], tracked = true): Promise<DrawingResponse | null> {
  const ticket = tracked ? ++latest : -1;
  const w = getWorker();
  let res: DrawingResponse;
  if (!w) {
    const m = prepareMeshes(meshes);
    res = { key, views: views.map((v) => projectView(m, v)), section: section ? projectSection(m, section.axis, section.pos) : null };
  } else {
    const id = ++seq;
    // meshes are copied (the 3D viewport keeps using them), not transferred
    const send = workerKey === key ? null : meshes;
    workerKey = key;
    res = await new Promise<DrawingResponse>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      w.postMessage({ id, key, meshes: send, views, section });
    }).catch((e) => { workerKey = null; throw e; });
  }
  return !tracked || ticket === latest ? res : null;
}
