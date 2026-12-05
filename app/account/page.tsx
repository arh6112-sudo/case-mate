'use client';
import { useEffect, useState } from 'react';
import { LogIn, LogOut, Mail, Trash2 } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Button, Segmented, Badge } from '@/components/glass-ui';
import { useTheme, type Theme } from '@/hooks/useTheme';
import { getSupabase } from '@/services/supabase';
import { AUTOSAVE_KEY } from '@/services/projects';
import { CUSTOM_KEYS } from '@/data/registry';
import { BillingSection } from '@/components/billing/BillingSection';

export default function AccountPage() {
  const { theme, setTheme } = useTheme();
  const sb = getSupabase();
  const [email, setEmail] = useState('');
  const [user, setUser] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!sb) return;
    sb.auth.getUser().then(({ data }) => setUser(data.user?.email ?? null));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setUser(s?.user?.email ?? null));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  const signIn = async () => {
    if (!sb) return;
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/account` } });
    setMsg(error ? error.message : 'Check your inbox for a sign-in link.');
  };

  const clearLocal = () => {
    if (!confirm('Remove all locally stored projects, the autosave and custom profiles from this browser? This cannot be undone.')) return;
    Object.keys(localStorage).filter((k) => k.startsWith('casestudio.')).forEach((k) => localStorage.removeItem(k));
    setMsg('Local data cleared.');
  };

  return (
    <PageShell title="Account" subtitle="Preferences, sign-in and stored data.">
      <div className="grid gap-4 md:grid-cols-2">
        <section className="glass space-y-4 rounded-[24px] p-6">
          <h2 className="text-[17px] font-semibold">Appearance</h2>
          <Segmented value={theme} onChange={(t: Theme) => setTheme(t)} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </section>
        <section className="glass space-y-4 rounded-[24px] p-6">
          <div className="flex items-center justify-between"><h2 className="text-[17px] font-semibold">Cloud sync</h2>{sb ? <Badge tone="ok">configured</Badge> : <Badge>local mode</Badge>}</div>
          {!sb && <p className="text-[13px] leading-relaxed ink-2">Supabase is not configured, so projects are stored in this browser. Set <code className="text-[12px]">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="text-[12px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (see README) to enable accounts and cloud projects.</p>}
          {sb && user && (
            <div className="space-y-3">
              <p className="text-[13px] ink-2">Signed in as <b className="text-[var(--ink)]">{user}</b>. Saved projects go to your account.</p>
              <Button onClick={() => sb.auth.signOut()}><LogOut size={15} />Sign out</Button>
            </div>
          )}
          {sb && !user && (
            <div className="space-y-3">
              <div className="field flex items-center gap-2 rounded-xl px-3">
                <Mail size={15} className="ink-3" />
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Email" className="h-10 flex-1 bg-transparent text-[14px] outline-none" />
              </div>
              <Button variant="primary" onClick={signIn} disabled={!email.includes('@')}><LogIn size={15} />Email me a sign-in link</Button>
            </div>
          )}
        </section>
        {sb && user && <BillingSection />}
        <section className="glass space-y-4 rounded-[24px] p-6 md:col-span-2">
          <h2 className="text-[17px] font-semibold">Data in this browser</h2>
          <p className="text-[13px] ink-2">Autosave ({AUTOSAVE_KEY}), local projects and custom profiles ({Object.values(CUSTOM_KEYS).join(', ')}) are stored in localStorage.</p>
          <Button onClick={clearLocal}><Trash2 size={15} />Clear local data</Button>
        </section>
      </div>
      {msg && <p role="status" className="mt-4 text-[13px] ink-2">{msg}</p>}
    </PageShell>
  );
}
