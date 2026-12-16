'use client';
/** The signed-in account page: overview with recent designs and downloads, then the account settings. */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Download, KeyRound, Loader2, LogOut, Mail, Sparkles, Trash2, User } from 'lucide-react';
import { Button } from '@/components/glass-ui';
import { ask } from '@/components/glass-ui/ask';
import { TransferBanner } from '@/components/projects/TransferBanner';
import { accountItems, openItem, type LibraryItem } from '@/components/projects/library';
import { exportLabel } from '@/data/exports';
import { findPhone } from '@/data/registry';
import { changeEmail, changePassword, deleteAccount, fetchDisplayName, MIN_PASSWORD, requestPasswordReset, saveDisplayName, type AccountUser } from '@/services/auth';
import { countProjects } from '@/services/cloudProjects';
import { clearExportHistory, fetchExportHistory, type ExportRecord } from '@/services/exportHistory';
import { accountDeleted, readyToSignOut, signOut } from '@/store/sync';
import { Field, Message } from './AuthForm';

const date = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function Panel({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return <section className="glass min-w-0 space-y-4 rounded-[24px] p-6"><div className="flex items-center justify-between gap-3"><h2 className="text-[17px] font-semibold">{title}</h2>{aside}</div>{children}</section>;
}

/** busy state and message of one settings form */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try { const text = await fn(); if (text) setMsg({ ok: true, text }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  return { busy, run, note: msg && <Message ok={msg.ok}>{msg.text}</Message> };
}

export function Dashboard({ user }: { user: AccountUser }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState<string | null>(null);
  const [recent, setRecent] = useState<LibraryItem[] | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [history, setHistory] = useState<ExportRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  /** false: migration 006 is not applied, so there is no profile, no list of downloads and no account deletion yet */
  const [complete, setComplete] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    const [items, n, h, d] = await Promise.allSettled([accountItems(4), countProjects(), fetchExportHistory(8), fetchDisplayName(user.id)]);
    setRecent(items.status === 'fulfilled' ? items.value : []);
    if (items.status === 'rejected') setError((items.reason as Error).message);
    if (n.status === 'fulfilled') setCount(n.value);
    setHistory(h.status === 'fulfilled' ? h.value ?? [] : []);
    setComplete(!(h.status === 'fulfilled' && h.value === null));
    setHistoryError(h.status === 'rejected' ? (h.reason as Error).message : null);
    if (d.status === 'fulfilled') { setSavedName(d.value); setName((typed) => typed || (d.value ?? '')); }
  }, [user.id]);
  useEffect(() => { void load(); }, [load]);

  const profile = useAction(), mail = useAction(), pass = useAction(), leave = useAction(), remove = useAction();
  const [email, setEmail] = useState('');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');

  const doSignOut = () => leave.run(async () => {
    if (!(await readyToSignOut())) {
      const ok = await ask({ title: 'Sign out with unsaved changes?', body: 'The last changes to the open design could not be saved to your account. If you sign out now, a copy of the design stays in this browser, where other people using it can open it.', confirm: 'Sign out' });
      if (ok === null) return null;
    }
    await signOut();
    return null;
  });
  const doDelete = () => remove.run(async () => {
    const password = await ask({
      title: 'Delete your account?', confirm: 'Delete my account', danger: true,
      body: `Your account${count ? `, the ${count === 1 ? 'design' : `${count} designs`} in it` : ''}, the pictures and your list of downloads are deleted for good. Designs stored only in this browser stay. Enter your password to confirm.`,
      input: { label: 'Password', type: 'password', autoComplete: 'current-password', maxLength: 200 },
    });
    if (password === null) return null;
    await deleteAccount(user, password, accountDeleted);
    router.replace('/');
    return null;
  });

  return (
    <div className="space-y-4" data-testid="dashboard">
      <TransferBanner onDone={() => void load()} />
      <section className="glass flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-6 sm:p-7">
        <div className="min-w-0">
          <h2 className="truncate text-[24px] font-semibold tracking-tight" data-testid="greeting">{savedName ? `Hello, ${savedName}` : 'Welcome'}</h2>
          <p className="mt-1 truncate text-[13.5px] ink-2" data-testid="account-email">{user.email}</p>
          <p className="mt-0.5 text-[12.5px] ink-3"><span data-testid="design-count">{count === null ? '' : `${count} ${count === 1 ? 'design' : 'designs'} · `}</span>Member since {new Date(user.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/studio"><Button variant="primary" size="lg"><Sparkles size={16} />Continue designing</Button></Link>
          <Link href="/projects"><Button size="lg">My Designs</Button></Link>
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Recent designs" aside={<Link href="/projects" className="flex items-center gap-1 text-[13px] ink-2 hover:text-[var(--ink)]">All designs<ArrowRight size={14} /></Link>}>
          {recent === null ? <p className="flex items-center gap-2 text-[13px] ink-2"><Loader2 size={15} className="animate-spin" />Loading</p>
            : !recent.length && !error ? <p className="text-[13.5px] ink-2">No designs in your account yet. The first change in the studio creates one.</p>
              : (
                <ul className="-mx-2 space-y-0.5">
                  {recent.map((i) => (
                    <li key={i.id}>
                      <button type="button" onClick={() => openItem(i).then(() => router.push('/studio'), (e: Error) => setError(e.message))} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-[var(--field)]">
                        <span className="h-11 w-[58px] shrink-0 overflow-hidden rounded-lg bg-[var(--field)]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {i.thumbnail && <img src={i.thumbnail} alt="" className="h-full w-full object-cover" />}
                        </span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-medium">{i.name}</span><span className="block truncate text-[12px] ink-3">{i.phone} · edited {date(i.updatedAt)}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          {error && <Message ok={false}>{error}</Message>}
        </Panel>

        {complete && <Panel title="Recent downloads" aside={!!history?.length && (
          <button type="button" className="text-[13px] ink-2 hover:text-[var(--ink)]" onClick={async () => {
            if (await ask({ title: 'Clear the list of downloads?', body: 'Only the list is removed. Your designs and files are not affected.', confirm: 'Clear' }) === null) return;
            try { await clearExportHistory(user.id); setHistory([]); } catch (e) { setHistoryError((e as Error).message); }
          }}>Clear</button>
        )}>
          {history === null ? <p className="text-[13px] ink-2">Loading</p> : !history.length ? <p className="text-[13.5px] ink-2">{historyError ?? 'Files you download while signed in are listed here.'}</p> : (
            <ul className="space-y-2.5" data-testid="export-history">
              {history.map((h) => (
                <li key={h.id} className="flex items-start gap-3 text-[13px]">
                  <Download size={14} aria-hidden className="mt-0.5 shrink-0 ink-3" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{h.project_name} · {exportLabel(h.format)}</span>
                    <span className="block truncate text-[12px] ink-3">{h.phone_id.startsWith('custom') ? 'Custom phone' : findPhone(h.phone_id).model}{h.revision ? ` · version ${h.revision}` : ''} · {date(h.created_at)}</span>
                  </span>
                  <span title={h.error ?? undefined} className={h.status === 'failed' ? 'shrink-0 text-[12px] text-[var(--color-bad)]' : 'shrink-0 text-[12px] ink-3'}>{h.status === 'failed' ? 'Failed' : 'Done'}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>}

        {complete && <Panel title="Profile">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void profile.run(async () => { const n = await saveDisplayName(user.id, name); setSavedName(n); setName(n ?? ''); return 'Saved.'; }); }}>
            <Field label="Name" icon={<User size={15} />} autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} hint="Only you see it." />
            <Button type="submit" disabled={profile.busy || name.trim() === (savedName ?? '')}>Save name</Button>
            {profile.note}
          </form>
        </Panel>}

        <Panel title="Email address">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void mail.run(async () => { await changeEmail(email); setEmail(''); return 'We have sent a confirmation link to your old and your new address. Your address changes after you open both.'; }); }}>
            <p className="break-words text-[13px] ink-2">{user.email}{user.newEmail && <> · waiting for confirmation: <b className="text-[var(--ink)]">{user.newEmail}</b></>}</p>
            <Field label="New email address" icon={<Mail size={15} />} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" disabled={mail.busy || !/^\S+@\S+\.\S+$/.test(email.trim())}>Change email</Button>
            {mail.note}
          </form>
        </Panel>

        <Panel title="Password">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void pass.run(async () => { await changePassword(next, current, user.email); setCurrent(''); setNext(''); return 'Your password is changed. You were signed out on your other devices.'; }); }}>
            <input type="email" autoComplete="username" value={user.email ?? ''} readOnly hidden />
            <Field label="Current password" icon={<KeyRound size={15} />} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            <Field label="New password" icon={<KeyRound size={15} />} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} hint={`At least ${MIN_PASSWORD} characters.`} />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={pass.busy || !current || next.length < MIN_PASSWORD}>Change password</Button>
              <button type="button" className="text-[12.5px] underline underline-offset-2 ink-2" onClick={() => pass.run(async () => { await requestPasswordReset(user.email!); return 'Check your inbox: the link lets you choose a new password.'; })}>I do not know my password</button>
            </div>
            {pass.note}
          </form>
        </Panel>

        <Panel title="Privacy and account">
          <p className="text-[13px] leading-relaxed ink-2">Your designs are private: other users cannot open them. What is stored and where is described under <Link href="/legal/privacy" className="underline underline-offset-2">Privacy</Link>.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={doSignOut} disabled={leave.busy} data-testid="sign-out">{leave.busy ? <Loader2 size={15} className="animate-spin" /> : <LogOut size={15} />}Sign out</Button>
            {complete && <Button onClick={doDelete} disabled={remove.busy} className="!text-[var(--color-bad)]">{remove.busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}Delete account</Button>}
          </div>
          {!complete && <p className="text-[12.5px] ink-3">Deleting your account here is not available yet.</p>}
          {leave.note}{remove.note}
        </Panel>
      </div>
    </div>
  );
}
