'use client';
/**
 * Release administration. The database decides who may read the audit log and change the release state
 * (supabase/migrations/004_release.sql); hiding this page is not the protection.
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PageShell } from '@/components/navigation/SiteNav';
import { Button } from '@/components/glass-ui';
import { ReleaseDashboard } from '@/components/admin/ReleaseDashboard';
import { LocalDatabase } from '@/components/admin/LocalDatabase';
import { isReleaseAdmin } from '@/services/release';
import { getSupabase } from '@/services/supabase';
import { useRelease } from '@/store/release';

export default function AdminPage() {
  const internal = useRelease((s) => s.state.internal);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const check = useCallback(() => { isReleaseAdmin().then(setAdmin).catch(() => setAdmin(false)); }, []);
  useEffect(() => {
    check();
    const sub = getSupabase()?.auth.onAuthStateChange(() => { setTimeout(check, 0); });
    return () => sub?.data.subscription.unsubscribe();
  }, [check]);
  if (admin) return <PageShell title="Release management" subtitle="What the public can use. Every change is recorded and can be rolled back."><ReleaseDashboard /></PageShell>;
  if (internal) return <PageShell title="Local profiles" subtitle="Custom phones, printers and materials stored in this browser."><LocalDatabase /></PageShell>;
  return (
    <PageShell title="Admin">
      <div className="glass mx-auto max-w-md space-y-4 rounded-[28px] p-8 text-center" data-testid="admin-denied">
        <p className="text-[14px] ink-2">{admin === null ? 'Checking access…' : 'Sign in with an administrator account to manage releases.'}</p>
        {admin === false && <Link href="/account"><Button variant="primary">Go to sign-in</Button></Link>}
      </div>
    </PageShell>
  );
}
