/**
 * Main-thread client for the geometry worker. Superseded generate requests are dropped
 * (only the newest result is applied), so dragging sliders never queues stale work.
 */
import type { Design } from '@/types/design';
import type { PhoneProfile } from '@/types/profiles';
import type { EngineResult, ExportMeshes } from '@/types/engine';
import type { CalibrationRequest, CalibrationResult } from '@/engine/calibration';
import { findMaterial, findPhone, findPrinter } from '@/data/registry';
import { fontKey } from '@/data/fonts';

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('../workers/geometry.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result);
      else p.reject(new Error(e.data.error));
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Geometry worker crashed'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

export function resolveInput(design: Design, quality: 'preview' | 'final', phone?: PhoneProfile) {
  const fontKeys = [...new Set(design.layers.filter((l) => l.type === 'text').map((l) => fontKey(l.fontId, l.weight)))];
  return {
    input: { design, phone: phone ?? findPhone(design.phoneId), material: findMaterial(design.materialId), printer: findPrinter(design.printerId), quality },
    fontKeys,
  };
}

type CallType = 'generate' | 'export' | 'calibration' | 'calibration-export';
function call<T>(type: CallType, design: Design, quality: 'preview' | 'final', req?: CalibrationRequest, phone?: PhoneProfile): Promise<T> {
  const id = ++seq;
  const { input, fontKeys } = resolveInput(design, quality, phone);
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ id, type, input, fontKeys, req });
  });
}

let latest = 0;
/** Resolves with null if a newer generate request was issued meanwhile. */
/** `phone` overrides the registry profile (custom phone editor preview of an unsaved profile). */
export async function generateGeometry(design: Design, phone?: PhoneProfile): Promise<EngineResult | null> {
  const ticket = ++latest;
  const r = await call<EngineResult>('generate', design, 'preview', undefined, phone);
  return ticket === latest ? r : null;
}

export function exportGeometry(design: Design): Promise<ExportMeshes> {
  return call<ExportMeshes>('export', design, 'final');
}

let latestCal = 0;
/** Calibration coupons for preview; resolves with null if superseded. */
export async function generateCalibrationGeometry(design: Design, req: CalibrationRequest): Promise<CalibrationResult | null> {
  const ticket = ++latestCal;
  const r = await call<CalibrationResult>('calibration', design, 'preview', req);
  return ticket === latestCal ? r : null;
}

export function exportCalibrationGeometry(design: Design, req: CalibrationRequest): Promise<ExportMeshes> {
  return call<ExportMeshes>('calibration-export', design, 'final', req);
}
