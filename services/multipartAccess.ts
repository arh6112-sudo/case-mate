/**
 * Who may see and export multipart cases. Fail-closed: without a decision everything is off.
 *
 * Until the release-management feature registry (multipart.view / multipart.export / multipart.dimensions) is wired in,
 * the stage comes from NEXT_PUBLIC_MULTIPART:
 *   unset / "off"  nothing multipart is shown
 *   "view"         parts, exploded view and colours/materials per part (public preview)
 *   "export"       + manufacturing files (STL per part, 3MF, ZIP)            ($5,000 official launch)
 *   "full"         + dimensional controls per part (internal / later milestone)
 * The release session replaces the source with `setMultipartGate()`; every check below goes through it, and
 * services/multipartExport.ts re-checks before it builds any file, so a hidden button is never the only lock.
 */
export type MultipartFeature = 'multipart.view' | 'multipart.export' | 'multipart.dimensions';

const LEVEL: Record<string, number> = { off: 0, view: 1, export: 2, full: 3 };
const NEED: Record<MultipartFeature, number> = { 'multipart.view': 1, 'multipart.export': 2, 'multipart.dimensions': 3 };

const fromEnv = (f: MultipartFeature) => (LEVEL[process.env.NEXT_PUBLIC_MULTIPART ?? 'off'] ?? 0) >= NEED[f];
let gate: (f: MultipartFeature) => boolean = fromEnv;

/** Hook for the centralized feature authorization (release management). */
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
