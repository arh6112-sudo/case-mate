/**
 * Who may see and export multipart cases: the release registry (data/release/features.ts) through `can()`.
 *   multipart.view        parts, exploded view, colour and material per part   (public preview)
 *   multipart.export      manufacturing files: ZIP package, 3MF, STL per part  (goal 1 + administrator approval)
 *   multipart.dimensions  height, width, clearance, attachment per part        (goal 2 + administrator approval)
 * Fail-closed: an error in the gate means "not allowed". services/multipartExport.ts re-checks before it builds any
 * file, the geometry worker and the server check again, so a hidden button is never the only lock.
 */
import { can } from '@/store/release';

export type MultipartFeature = 'multipart.view' | 'multipart.export' | 'multipart.dimensions';

let gate: (f: MultipartFeature) => boolean = can;
/** Replaces the gate (tests only). */
export function setMultipartGate(fn: (f: MultipartFeature) => boolean) { gate = fn; }

export function multipartAllowed(f: MultipartFeature): boolean {
  try { return gate(f) === true; } catch { return false; }
}

export class MultipartLockedError extends Error {
  constructor(public feature: MultipartFeature) { super('Multipart manufacturing files are not available yet.'); this.name = 'MultipartLockedError'; }
}

export function assertMultipart(f: MultipartFeature) {
  if (!multipartAllowed(f)) throw new MultipartLockedError(f);
}
