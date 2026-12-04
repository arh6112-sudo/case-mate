'use client';
/**
 * Manufacturing export gate (UI side).
 *
 * STL / 3MF are blocked while critical geometry errors remain. Critical = failed geometry checks (watertight,
 * self-intersection, disconnected bodies, profile), failed camera checks, floor / wall failures, and error-level
 * camera conflicts. Printer-fit (build volume) and layer-feature checks stay warnings: they do not make the
 * geometry itself invalid.
 *
 */
import type { EngineResult } from '@/types/engine';
import { useEditor } from '@/store/editor';
import { exportBlockers } from '@/engine/validation/exportBlockers';

/** Delegates to the engine's authoritative rule (engine/validation/exportBlockers.ts). */
export function criticalIssues(result: EngineResult | null): string[] {
  return result ? exportBlockers(result) : [];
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
