/**
 * Release state: what the administrators have authorized. In production it lives in the `release_state` table (written
 * only through audited, admin-only database functions, see supabase/migrations/004_release.sql). Without a server, or when
 * it cannot be reached, the app falls back to DEVELOPMENT: the public preview (BASELINE) plus the features open for testing.
 */
import { z } from 'zod';
import { DEVICE_GROUPS } from './devices';

export const releaseStateSchema = z.object({
  revision: z.number().int().nonnegative(),
  /** highest stage an administrator has authorized for the public */
  stage: z.number().int().min(0).max(10),
  /** goals whose funding is confirmed. Informational: never activates anything by itself */
  fundingReached: z.array(z.number().int().min(1).max(10)),
  /** features that need individual approval (readiness 'needs-approval') and have it */
  approvedFeatures: z.array(z.string()),
  /** features switched off, whatever their stage */
  disabledFeatures: z.array(z.string()),
  /** phones without dimension-verified geometry that the owner approved for manufacturing export */
  approvedDevices: z.array(z.string()),
  deviceGroups: z.record(z.string(), z.enum(DEVICE_GROUPS)),
  /** live checkout. Also needs stage >= 1 and the approved feature 'commerce.subscriptions' */
  checkoutEnabled: z.boolean(),
  /**
   * What a released export asks for (owner decision 2026-12-14: 'open' during the preview; the commercial procedure is not decided):
   *   open     nothing · account  a signed-in account, no payment · metered  plan or purchase (services/billing.ts, migration 005)
   */
  exportAccess: z.enum(['open', 'account', 'metered']).default('open'),
  campaignUrl: z.string().url().startsWith('https://').nullable(),
  /**
   * Features open while the website is in development, whatever their goal (owner decision 2026-12-16). The goal locks stay in
   * place behind this list: an empty list brings every one of them back. A feature that is not implemented stays closed.
   */
  developmentAccess: z.array(z.string()).default([]),
});
export type ReleaseConfig = z.infer<typeof releaseStateSchema>;
/** `internal`: QA / engineering build, everything implemented is unlocked. Only ever set at build time. */
export type ReleaseState = ReleaseConfig & { internal: boolean };

export const BASELINE: ReleaseState = {
  revision: 0, stage: 0, fundingReached: [], approvedFeatures: [], disabledFeatures: [], approvedDevices: [], deviceGroups: {},
  checkoutEnabled: false, exportAccess: 'open', campaignUrl: null, developmentAccess: [], internal: false,
};

/** Dimensions, engineering materials and fit tests: what has to be tried out on the live website during development. */
export const DEVELOPMENT_ACCESS: readonly string[] = [
  'shell.thickness', 'shell.edges', 'camera.protection-shape', 'multipart.dimensions', 'materials.additional',
  'engineering.precision-fit', 'engineering.construction', 'engineering.camera-openings', 'engineering.calibration', 'export.calibration',
];
/**
 * Phones whose printing files the owner released (2026-12-19): the six Galaxy profiles measured from Samsung's 1:1 sheets
 * (docs/SAMSUNG-MEASUREMENTS.md). None is print-tested, and the export center says so. Estimated profiles are not listed.
 */
export const APPROVED_DEVICES: readonly string[] = [
  'samsung-galaxy-s26-ultra', 'samsung-galaxy-s26-plus', 'samsung-galaxy-s26', 'samsung-galaxy-s25-ultra', 'samsung-galaxy-s25-plus', 'samsung-galaxy-s25',
];
/** What the public website runs on while no server state exists. At the official launch: use BASELINE again (or a server state). */
export const DEVELOPMENT: ReleaseState = { ...BASELINE, developmentAccess: [...DEVELOPMENT_ACCESS], approvedDevices: [...APPROVED_DEVICES] };

/**
 * Build-time override for staging and QA: NEXT_PUBLIC_RELEASE_STAGE = 0..10 or "internal". Leave it UNSET in production.
 * Returns null when unset or not understood (→ server state, then DEVELOPMENT).
 */
export function buildOverride(raw = process.env.NEXT_PUBLIC_RELEASE_STAGE): ReleaseState | null {
  const v = raw?.trim();
  if (!v) return null;
  if (v === 'internal') return { ...BASELINE, stage: 10, internal: true };
  return /^(10|[0-9])$/.test(v) ? { ...BASELINE, stage: Number(v) } : null;
}
