'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { KeyRound, Loader2, Trash2 } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Button, Segmented } from '@/components/glass-ui';
import { ask } from '@/components/glass-ui/ask';
import { AuthForm, Field, Message } from '@/components/account/AuthForm';
import { Dashboard } from '@/components/account/Dashboard';
import { BillingSection } from '@/components/billing/BillingSection';
import { changePassword, MIN_PASSWORD } from '@/services/auth';
import { useTheme, type Theme } from '@/hooks/useTheme';
import { useAuth } from '@/store/auth';
import { eraseBrowser } from '@/store/sync';

/** Opened by a password reset link: the person is signed in, but has to choose a new password first. */
function NewPassword() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true); setError(null);
    try { await changePassword(password, null, null); useAuth.setState({ recovery: false }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section data-testid="new-password" className="glass mx-auto max-w-md space-y-4 rounded-[28px] p-7">
      <h2 className="text-[19px] font-semibold">Choose a new password</h2>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (password.length >= MIN_PASSWORD) void submit(); }}>
        <Field label="New password" icon={<KeyRound size={15} />} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} hint={`At least ${MIN_PASSWORD} characters. You will be signed out on your other devices.`} />
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || password.length < MIN_PASSWORD}>{busy && <Loader2 size={16} className="animate-spin" />}Save password</Button>
      </form>
      {error && <Message ok={false}>{error}</Message>}
    </section>
  );
}

function BrowserSettings() {
  const { theme, setTheme } = useTheme();
  const clear = async () => {
    if (await ask({ title: 'Delete everything in this browser?', body: 'All designs and settings stored in this browser are removed. Designs in your account stay. This cannot be undone.', confirm: 'Delete', danger: true }) === null) return;
    await eraseBrowser();
    location.reload();
  };
  return (
    <>
      <section className="glass space-y-4 rounded-[24px] p-6">
        <h2 className="text-[17px] font-semibold">Appearance</h2>
        <Segmented value={theme} onChange={(t: Theme) => setTheme(t)} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </section>
      <section className="glass space-y-4 rounded-[24px] p-6">
        <h2 className="text-[17px] font-semibold">Data in this browser</h2>
        <p className="text-[13px] leading-relaxed ink-2">Designs you made without an account, a draft of the open design and your preferences. <Link href="/legal/privacy" className="underline underline-offset-2">Privacy</Link></p>
        <Button onClick={clear}><Trash2 size={15} />Delete data in this browser</Button>
      </section>
    </>
  );
}

/** "Sign up" links open the form with "Create account" chosen. */
function SignInOrUp() {
  const initial = useSearchParams().has('new') ? 'signup' : 'signin';
  return <AuthForm key={initial} initial={initial} />;
}

export default function AccountPage() {
  const { status, recovery, linkError, linkHalf, user } = useAuth();
  if (recovery && user) return <PageShell title="Account"><NewPassword /></PageShell>;
  return (
    <PageShell title={status === 'user' ? 'Your account' : 'Account'} subtitle={status === 'guest' ? 'Save your designs online and open them on every device. You can use the studio without an account, too.' : undefined}>
      {linkHalf && <div className="mb-6"><Message ok>Confirmed. One more step: open the link we sent to your other address, then the change is complete.</Message></div>}
      {linkError && <div className="mb-6"><Message ok={false}>{linkError}</Message></div>}
      {status === 'loading' && <p role="status" className="mb-6 flex items-center gap-2 text-[14px] ink-2"><Loader2 size={16} className="animate-spin" />Loading</p>}
      {status === 'user' && user && <><Dashboard key={user.id} user={user} /><div className="mt-4 empty:hidden"><BillingSection /></div></>}
      <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
        {status === 'guest' && <section className="glass rounded-[28px] p-6 sm:p-7 md:row-span-2"><Suspense fallback={<AuthForm />}><SignInOrUp /></Suspense></section>}
        {status === 'disabled' && <section className="glass rounded-[24px] p-6 md:col-span-2"><h2 className="text-[17px] font-semibold">Accounts are not open on this site yet</h2><p className="mt-2 text-[13.5px] ink-2">Your designs are saved in this browser.</p></section>}
        <BrowserSettings />
      </div>
    </PageShell>
  );
}
