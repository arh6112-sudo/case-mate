/**
 * Release state: what the administrators have authorized. In production it lives in the `release_state` table (written
 * only through audited, admin-only database functions, see supabase/migrations/004_release.sql). Without a server, or when
 * it cannot be reached, the app falls back to BASELINE: the public preview.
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
});
export type ReleaseConfig = z.infer<typeof releaseStateSchema>;
/** `internal`: QA / engineering build, everything implemented is unlocked. Only ever set at build time. */
export type ReleaseState = ReleaseConfig & { internal: boolean };

export const BASELINE: ReleaseState = {
  revision: 0, stage: 0, fundingReached: [], approvedFeatures: [], disabledFeatures: [], approvedDevices: [], deviceGroups: {},
  checkoutEnabled: false, exportAccess: 'open', campaignUrl: null, internal: false,
};

/**
 * Build-time override for staging and QA: NEXT_PUBLIC_RELEASE_STAGE = 0..10 or "internal". Leave it UNSET in production.
 * Returns null when unset or not understood (→ server state, then BASELINE).
 */
export function buildOverride(raw = process.env.NEXT_PUBLIC_RELEASE_STAGE): ReleaseState | null {
  const v = raw?.trim();
  if (!v) return null;
  if (v === 'internal') return { ...BASELINE, stage: 10, internal: true };
  return /^(10|[0-9])$/.test(v) ? { ...BASELINE, stage: Number(v) } : null;
}
