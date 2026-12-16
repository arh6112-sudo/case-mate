'use client';
/** Sign in, create an account, reset the password, or get a sign-in link. Used by the account page and the download dialog. */
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { KeyRound, Loader2, LogIn, Mail, UserPlus } from 'lucide-react';
import { Button, cx } from '@/components/glass-ui';
import { AccountError, MIN_PASSWORD, requestPasswordReset, resendConfirmation, sendSignInLink, signIn, signUp } from '@/services/auth';

export function Field({ icon, label, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode; label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="space-y-1.5 text-[12.5px] ink-2">
      <label htmlFor={id} className="block">{label}</label>
      <span className="field flex items-center gap-2 rounded-xl px-3 focus-within:ring-2 focus-within:ring-[var(--color-accent)]">
        <span className="ink-3">{icon}</span>
        <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...p} className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-[var(--ink)] outline-none" />
      </span>
      {hint && <p id={`${id}-hint`} className="text-[11.5px] ink-3">{hint}</p>}
    </div>
  );
}

export function Message({ ok, children }: { ok: boolean; children: ReactNode }) {
  return <div role={ok ? 'status' : 'alert'} className={cx('rounded-2xl p-3 text-[13px] leading-relaxed', ok ? 'bg-[var(--color-ok)]/10' : 'bg-[var(--color-bad)]/10 text-[var(--color-bad)]')}>{children}</div>;
}

type Mode = 'signin' | 'signup' | 'reset';

export function AuthForm({ onSignedIn, initial = 'signin' }: { onSignedIn?: () => void; initial?: 'signin' | 'signup' }) {
  const [mode, setMode] = useState<Mode>(initial);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; resend?: boolean } | null>(null);
  const change = (m: Mode) => { setMode(m); setMsg(null); setPassword(''); };

  const run = async (fn: () => Promise<{ text: string; resend?: boolean } | null>) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try { const r = await fn(); if (r) setMsg({ ok: true, ...r }); else onSignedIn?.(); } catch (e) {
      setMsg({ ok: false, text: (e as Error).message, resend: e instanceof AccountError && e.code === 'email_not_confirmed' });
    } finally { setBusy(false); }
  };
  const submit = () => run(async () => {
    if (mode === 'signin') { await signIn(email, password); return null; }
    if (mode === 'reset') { await requestPasswordReset(email); return { text: 'If this address has an account, you will receive an email with a link to choose a new password.' }; }
    if (await signUp(email, password) === 'signed-in') return null;
    setPassword('');
    return { text: 'Check your inbox and open the confirmation link. If you already have an account with this address, sign in or reset your password instead.', resend: true };
  });
  const address = /^\S+@\S+\.\S+$/.test(email.trim());
  const valid = address && (mode === 'reset' || (mode === 'signin' ? password.length > 0 : password.length >= MIN_PASSWORD));
  const label = mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link';

  return (
    <div className="space-y-4" data-testid="auth-form">
      {mode === 'reset' ? (
        <div>
          <h3 className="text-[15px] font-semibold">Reset your password</h3>
          <p className="mt-1 text-[13px] ink-2">We send a link to your email address. It opens this page, where you choose a new password.</p>
        </div>
      ) : (
        <div className="field grid grid-cols-2 rounded-full p-1 text-[13px]" role="group" aria-label="Sign in or create an account">
          {(['signin', 'signup'] as const).map((m) => (
            <button key={m} type="button" onClick={() => change(m)} aria-pressed={mode === m}
              className={cx('h-9 rounded-full font-medium transition-colors', mode === m ? 'bg-[var(--glass-strong)] shadow-sm' : 'ink-2')}>
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
      )}
      <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); if (valid) void submit(); }}>
        <Field label="Email" icon={<Mail size={15} />} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {mode !== 'reset' && (
          <Field label="Password" icon={<KeyRound size={15} />} type="password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required
            hint={mode === 'signup' ? `At least ${MIN_PASSWORD} characters.` : undefined} />
        )}
        <Button data-testid="auth-submit" type="submit" variant="primary" size="lg" className="w-full" disabled={!valid || busy}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : mode === 'signup' ? <UserPlus size={16} /> : mode === 'reset' ? <Mail size={16} /> : <LogIn size={16} />}
          {label}
        </Button>
      </form>
      {msg && (
        <Message ok={msg.ok}>
          {msg.text}
          {msg.resend && <button type="button" disabled={busy || !address} className="mt-1 block font-medium underline underline-offset-2" onClick={() => run(async () => { await resendConfirmation(email); return { text: 'We have sent the confirmation email again.' }; })}>Send the email again</button>}
        </Message>
      )}
      <div className="flex flex-wrap justify-between gap-2 text-[12.5px] ink-2">
        {mode === 'reset'
          ? <button type="button" className="underline underline-offset-2" onClick={() => change('signin')}>Back to sign in</button>
          : <button type="button" className="underline underline-offset-2" onClick={() => change('reset')}>Forgot your password?</button>}
        {mode === 'signin' && <button type="button" disabled={!address || busy} className="underline underline-offset-2 disabled:opacity-50" title={address ? undefined : 'Enter your email address first'}
          onClick={() => run(async () => { await sendSignInLink(email); return { text: 'Check your inbox: the link signs you in without a password.' }; })}>Email me a sign-in link</button>}
      </div>
    </div>
  );
}
