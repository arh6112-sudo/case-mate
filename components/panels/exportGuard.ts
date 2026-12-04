'use client';
/**
 * Manufacturing export gate (UI side).
 *
 * STL / 3MF are blocked while critical geometry errors remain. Critical = failed geometry checks (watertight,
 * self-intersection, disconnected bodies, profile), failed camera checks, floor / wall failures, and error-level
 * camera conflicts. Printer-fit (build volume) and layer-feature checks stay warnings: they do not make the
 * geometry itself invalid.
 *
 * INTEGRATION NOTE: the geometry workstream adds `exportBlockers(result)` in engine/pipeline.ts. When it lands,
 * `criticalIssues` should delegate to it (it is the authoritative list) and keep only the stale-geometry rule here.
 */
import type { EngineResult } from '@/types/engine';
import { useEditor } from '@/store/editor';

const CRITICAL_IDS = new Set(['watertight', 'self-intersection', 'disconnected', 'profile', 'floor', 'wall', 'camera', 'camera-conflicts']);

export function criticalIssues(result: EngineResult | null): string[] {
  if (!result) return [];
  const out = result.checks
    .filter((c) => c.status === 'fail' && (c.group === 'geometry' || CRITICAL_IDS.has(c.id) || c.id.startsWith('camera')))
    .map((c) => `${c.label}: ${c.detail}`);
  for (const c of result.camera?.conflicts ?? []) if (c.severity === 'error') out.push(c.message);
  return [...new Set(out)];
}

/** Resolves once the geometry shown matches the current design (no pending regeneration). */
export function waitForCurrentGeometry(timeoutMs = 60000): Promise<EngineResult | null> {
  const ready = () => {
    const s = useEditor.getState();
    return s.geometryRevision >= s.designRevision && s.geometryStatus !== 'working';
  };
  return new Promise((resolve, reject) => {
    if (ready()) { resolve(useEditor.getState().geometry); return; }
    const t = setTimeout(() => { unsub(); reject(new Error('Geometry is still regenerating. Try again in a moment.')); }, timeoutMs);
    const unsub = useEditor.subscribe((s) => {
      if (s.geometryStatus === 'error') { clearTimeout(t); unsub(); reject(new Error(s.geometryError ?? 'Geometry failed')); return; }
      if (ready()) { clearTimeout(t); unsub(); resolve(s.geometry); }
    });
  });
}
