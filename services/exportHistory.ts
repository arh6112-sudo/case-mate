/** The signed-in user's own list of downloads (supabase/migrations/006_accounts.sql). An overview, not billing. */
import type { Design } from '@/types/design';
import { missing } from './auth';
import { getSupabase } from './supabase';

export interface ExportRecord { id: string; project_name: string; phone_id: string; format: string; revision: number | null; status: 'completed' | 'failed'; error: string | null; created_at: string }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Never disturbs the download: without an account, or when the list cannot be reached, nothing is recorded. */
export async function recordExport(e: { design: Design; projectId: string | null; revision: number | null; format: string; status: 'completed' | 'failed'; error?: string }): Promise<void> {
  try {
    const sb = getSupabase();
    const { data } = (await sb?.auth.getSession()) ?? { data: null };
    const user = data?.session?.user;
    if (!sb || !user) return;
    await sb.from('export_history').insert({
      user_id: user.id, project_id: e.projectId && UUID.test(e.projectId) ? e.projectId : null, project_name: e.design.name.trim().slice(0, 120) || 'Untitled case',
      phone_id: e.design.phoneId.slice(0, 80), format: e.format.slice(0, 40), revision: e.revision, status: e.status, error: e.error?.slice(0, 300) ?? null,
    });
  } catch { /* see above */ }
}

/** null = not set up on this site (migration 006) */
export async function fetchExportHistory(limit = 25): Promise<ExportRecord[] | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.from('export_history').select('id,project_name,phone_id,format,revision,status,error,created_at').order('created_at', { ascending: false }).limit(limit);
  if (error && missing(error)) return null;
  if (error) throw new Error('Your downloads could not be loaded.');
  return data as ExportRecord[];
}

export async function clearExportHistory(userId: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb.from('export_history').delete().eq('user_id', userId);
  if (error) throw new Error('The list could not be cleared. Please try again.');
}
