/**
 * Manufacturing export gate: the ONE authoritative rule for what blocks STL / 3MF export. Pure (no WASM), so
 * the UI imports it directly; engine/pipeline.ts re-exports it.
 * Unverified phone measurements are NOT blockers; they stay visible as warnings.
 */
import type { EngineResult } from '@/types/engine';

export const BLOCKING_CHECKS = new Set(['watertight', 'self-intersection', 'camera', 'camera-conflicts', 'floor', /* rigid lip does not reach the phone */ 'mech-hold']);

/** Reasons that block export (failed geometry checks, camera conflicts, back too thin, ...). Empty = exportable. */
export function exportBlockers(result: EngineResult): string[] {
  const out: string[] = [];
  for (const c of result.checks) {
    if (c.status !== 'fail') continue;
    if (BLOCKING_CHECKS.has(c.id) || c.group === 'geometry') out.push(`${c.label}: ${c.detail}`);
  }
  if (result.camera && !result.camera.valid && !result.checks.some((c) => c.id === 'camera-conflicts' && c.status === 'fail'))
    out.push(...result.camera.conflicts.filter((c) => c.severity === 'error').map((c) => c.message));
  return [...new Set(out)];
}
