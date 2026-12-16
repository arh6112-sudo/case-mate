/** Server side of release management (tables and functions: supabase/migrations/004_release.sql). */
import { BASELINE, DEVELOPMENT_ACCESS, releaseStateSchema, type ReleaseConfig, type ReleaseState } from '@/data/release/state';
import { getSupabase } from './supabase';

const TIMEOUT_MS = 3000;

/** A server state that does not mention the features open for testing: they stay open during the preview (stage 0) and follow their goals from the launch on. */
export const withDevelopmentAccess = (config: Record<string, unknown>) => ('developmentAccess' in config || Number(config.stage ?? 0) > 0 ? config : { ...config, developmentAccess: [...DEVELOPMENT_ACCESS] });

/** The authorized release state, or null when there is no server, no answer in time, or an invalid answer. */
export async function fetchReleaseState(): Promise<ReleaseState | null> {
  const sb = getSupabase();
  if (!sb) return null;
  try {
    const query = sb.from('release_state').select('revision, config').eq('id', 1).maybeSingle();
    const res = await Promise.race([query, new Promise<null>((r) => setTimeout(() => r(null), TIMEOUT_MS))]);
    if (!res || res.error || !res.data) return null;
    const parsed = releaseStateSchema.safeParse({ ...BASELINE, ...withDevelopmentAccess(res.data.config as Record<string, unknown>), revision: res.data.revision });
    return parsed.success ? { ...parsed.data, internal: false } : null;
  } catch {
    return null;
  }
}

/** Is the signed-in user a release administrator? Decided by the database, not by the page. */
export async function isReleaseAdmin(): Promise<boolean> {
  const sb = getSupabase();
  if (!sb) return false;
  const { data } = await sb.auth.getSession();
  if (!data.session) return false;
  const r = await sb.rpc('is_release_admin');
  return !r.error && r.data === true;
}

export interface ReleaseAudit { revision: number; at: string; actor_email: string | null; reason: string; config: ReleaseConfig; rolled_back_to: number | null }

export async function fetchReleaseHistory(): Promise<ReleaseAudit[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb.from('release_audit').select('revision, at, actor_email, reason, config, rolled_back_to').order('revision', { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as ReleaseAudit[];
}

/** Replaces the release configuration. Fails when someone else changed it meanwhile (expected revision). */
export async function updateRelease(config: Omit<ReleaseConfig, 'revision'>, expectedRevision: number, reason: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error('No server is configured.');
  const { error } = await sb.rpc('update_release_state', { p_config: config, p_expected_revision: expectedRevision, p_reason: reason });
  if (error) throw new Error(error.message);
}

export async function rollbackRelease(toRevision: number, expectedRevision: number, reason: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) throw new Error('No server is configured.');
  const { error } = await sb.rpc('rollback_release_state', { p_revision: toRevision, p_expected_revision: expectedRevision, p_reason: reason });
  if (error) throw new Error(error.message);
}
