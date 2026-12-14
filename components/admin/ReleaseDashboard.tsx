'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { builtinPhones } from '@/data/phones';
import { DEVICE_GROUPS, GROUP_LABEL, type DeviceGroup } from '@/data/release/devices';
import { FEATURES, fundingFor } from '@/data/release/features';
import { formatUSD, STAGES } from '@/data/release/stages';
import { BASELINE, releaseStateSchema, type ReleaseConfig, type ReleaseState } from '@/data/release/state';
import { availability, deviceExportProblem, measuredProfile, deviceGroup, type Availability } from '@/engine/release/eligibility';
import { fetchReleaseHistory, fetchReleaseState, rollbackRelease, updateRelease, type ReleaseAudit } from '@/services/release';
import { useRelease } from '@/store/release';
import { Badge, Button, Segmented, Select, Toggle, VerificationBadge } from '@/components/glass-ui';

const TONE: Record<Availability, 'ok' | 'accent' | 'warn' | 'bad' | 'neutral'> = {
  available: 'ok', 'coming-soon': 'accent', 'awaiting-approval': 'warn', 'needs-plan': 'neutral', disabled: 'bad', unassigned: 'neutral', 'not-implemented': 'neutral',
};
const LABEL: Record<Availability, string> = {
  available: 'Available', 'coming-soon': 'Coming soon', 'awaiting-approval': 'Awaiting approval', 'needs-plan': 'Plan required', disabled: 'Switched off', unassigned: 'Not scheduled', 'not-implemented': 'Not implemented',
};
const toggle = <T,>(list: T[], x: T, on: boolean) => (on ? [...new Set([...list, x])] : list.filter((y) => y !== x));

export function ReleaseDashboard() {
  const publish = useRelease((s) => s.setState);
  const internal = useRelease((s) => s.state.internal);
  const [live, setLive] = useState<ReleaseState | null>(null);
  const [draft, setDraft] = useState<ReleaseState>(BASELINE);
  const [history, setHistory] = useState<ReleaseAudit[]>([]);
  const [tab, setTab] = useState<'release' | 'features' | 'phones' | 'history'>('release');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async () => {
    const s = await fetchReleaseState();
    if (!s) { setMsg({ ok: false, text: 'The release state could not be read from the server.' }); return; }
    setLive(s);
    setDraft(s);
    if (!internal) publish(s);
    try { setHistory(await fetchReleaseHistory()); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }, [publish, internal]);
  useEffect(() => { void refresh(); }, [refresh]);

  const patch = (p: Partial<ReleaseConfig>) => setDraft((d) => ({ ...d, ...p }));
  const changed = useMemo(() => !!live && JSON.stringify(live) !== JSON.stringify(draft), [live, draft]);
  const run = async (fn: () => Promise<void>, text: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setReason(''); await refresh(); setMsg({ ok: true, text }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const save = () => run(async () => {
    const parsed = releaseStateSchema.parse(draft);
    const { revision, ...config } = parsed;
    await updateRelease(config, revision, reason.trim());
  }, 'Saved. Visitors get the new state on their next page load.');

  if (!live) return <p className="text-[13.5px] ink-2" role="status">{msg?.text ?? 'Loading the release state…'}</p>;
  const reasonOk = reason.trim().length >= 3;
  return (
    <div className="space-y-5" data-testid="release-dashboard">
      <div className="max-w-xl"><Segmented value={tab} onChange={setTab} options={[{ value: 'release', label: 'Release' }, { value: 'features', label: 'Features' }, { value: 'phones', label: 'Phones' }, { value: 'history', label: 'History' }]} /></div>

      {tab === 'release' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass space-y-4 rounded-[24px] p-6">
            <h2 className="text-[17px] font-semibold">Authorized release</h2>
            <Select label="Highest goal open to the public" value={String(draft.stage)} onChange={(v) => patch({ stage: Number(v) })}
              options={STAGES.map((s) => ({ value: String(s.id), label: `${s.id} · ${s.title}${s.fundingTarget ? ` (${formatUSD(s.fundingTarget)})` : ''}` }))} />
            <p className="text-[12.5px] ink-2">Opening a goal releases its finished features. Features marked “awaiting approval” also need your approval in the Features tab; features that are not implemented stay closed.</p>
            <Toggle label="Paid checkout" hint="Also needs goal 1 and approval of “Subscriptions and export purchases”. Takes real payments when the payment provider is in live mode." checked={draft.checkoutEnabled} onChange={(checkoutEnabled) => patch({ checkoutEnabled })} />
            <Select label="Downloading files asks for" value={draft.exportAccess} onChange={(v) => patch({ exportAccess: v })}
              options={[{ value: 'open', label: 'Nothing (anyone can download)' }, { value: 'account', label: 'A signed-in account' }, { value: 'metered', label: 'A plan or purchase' }]} />
            {draft.checkoutEnabled && draft.exportAccess !== 'metered' && <p className="text-[12.5px] text-[var(--color-warn)]">Paid checkout is on, but downloads are free. Choose “A plan or purchase” when payments start.</p>}
            {draft.exportAccess === 'metered' && <p className="text-[12.5px] text-[var(--color-warn)]">Nobody can download until payments are set up, your export policy is confirmed and goal 1 is open.</p>}
            <label className="block space-y-1.5 text-[13px] ink-2">Campaign link (https)
              <input value={draft.campaignUrl ?? ''} onChange={(e) => patch({ campaignUrl: e.target.value.trim() || null })} placeholder="https://" className="field h-9 w-full rounded-xl px-3 text-[13px] text-[var(--ink)] outline-none" />
            </label>
          </section>
          <section className="glass space-y-3 rounded-[24px] p-6">
            <h2 className="text-[17px] font-semibold">Funding confirmed</h2>
            <p className="text-[12.5px] ink-2">Changes the status on the roadmap only. It does not release anything.</p>
            {STAGES.filter((s) => s.fundingTarget).map((s) => (
              <Toggle key={s.id} label={`${formatUSD(s.fundingTarget!)} · ${s.title}`} checked={draft.fundingReached.includes(s.id)} onChange={(on) => patch({ fundingReached: toggle(draft.fundingReached, s.id as number, on).sort((a, b) => a - b) })} />
            ))}
          </section>
        </div>
      )}

      {tab === 'features' && (
        <div className="glass overflow-x-auto rounded-[24px] p-4">
          <table className="w-full min-w-[760px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-[0.06em] ink-3"><tr><th className="p-2">Feature</th><th className="p-2">Goal</th><th className="p-2">With these settings</th><th className="p-2">Approved</th><th className="p-2">Switched off</th></tr></thead>
            <tbody>
              {FEATURES.map((f) => {
                const a = availability(f.id, { ...draft, internal: false });
                const funding = fundingFor(f);
                return (
                  <tr key={f.id} className="border-t border-[var(--field-hover)] align-top">
                    <td className="p-2"><div className="font-medium">{f.name}</div><div className="text-[11px] ink-3">{f.id}</div></td>
                    <td className="p-2 tabular-nums ink-2">{f.stage === null ? '—' : `${f.stage}${funding ? ` · ${formatUSD(funding.amount)}` : ''}`}</td>
                    <td className="p-2"><Badge tone={TONE[a]}>{LABEL[a]}</Badge></td>
                    <td className="p-2">{f.readiness === 'needs-approval' ? <input type="checkbox" aria-label={`Approve ${f.name}`} checked={draft.approvedFeatures.includes(f.id)} onChange={(e) => patch({ approvedFeatures: toggle(draft.approvedFeatures, f.id, e.target.checked) })} /> : <span className="ink-3">—</span>}</td>
                    <td className="p-2">{f.readiness !== 'not-implemented' && <input type="checkbox" aria-label={`Switch off ${f.name}`} checked={draft.disabledFeatures.includes(f.id)} onChange={(e) => patch({ disabledFeatures: toggle(draft.disabledFeatures, f.id, e.target.checked) })} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'phones' && (
        <div className="glass overflow-x-auto rounded-[24px] p-4">
          <p className="px-2 pb-3 text-[12.5px] ink-2">Phones with estimated or not yet confirmed dimensions can be designed for, but STL and 3MF stay blocked until you approve them.</p>
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-[0.06em] ink-3"><tr><th className="p-2">Phone</th><th className="p-2">Profile</th><th className="p-2">Release group</th><th className="p-2">Export</th></tr></thead>
            <tbody>
              {builtinPhones.map((p) => (
                <tr key={p.id} className="border-t border-[var(--field-hover)]">
                  <td className="p-2 font-medium">{p.brand} {p.model}</td>
                  <td className="p-2"><VerificationBadge level={p.verification} short /></td>
                  <td className="p-2">
                    <select aria-label={`Release group of ${p.model}`} value={deviceGroup(p.id, draft)} onChange={(e) => patch({ deviceGroups: { ...draft.deviceGroups, [p.id]: e.target.value as DeviceGroup } })} className="field h-8 rounded-lg px-2 text-[12.5px]">
                      {DEVICE_GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}
                    </select>
                  </td>
                  <td className="p-2">{p.verification === 'demonstration'
                    ? <label className="flex items-center gap-2"><input type="checkbox" checked={draft.approvedDevices.includes(p.id)} onChange={(e) => patch({ approvedDevices: toggle(draft.approvedDevices, p.id, e.target.checked) })} />{measuredProfile(p) ? 'Approve (measured from the drawing, not print-tested)' : 'Approve despite estimates'}</label>
                    : <span className="ink-2">{deviceExportProblem(p, draft) ? 'Blocked' : 'Allowed'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'history' && (
        <ul className="space-y-2">
          {history.map((h) => (
            <li key={h.revision} className="glass flex flex-wrap items-center gap-3 rounded-[20px] p-4 text-[13px]">
              <span className="font-semibold tabular-nums">#{h.revision}</span>
              <span className="min-w-0 flex-1"><span className="block">{h.reason}{h.rolled_back_to !== null && ` (rolled back to #${h.rolled_back_to})`}</span><span className="block text-[11.5px] ink-3">{new Date(h.at).toLocaleString()} · {h.actor_email ?? 'system'} · goal {h.config.stage}</span></span>
              {h.revision !== live.revision && <Button size="sm" disabled={busy || !reasonOk} title={reasonOk ? undefined : 'Enter a reason below first'} onClick={() => run(() => rollbackRelease(h.revision, live.revision, reason.trim()), `Rolled back to #${h.revision}.`)}><RotateCcw size={14} />Roll back</Button>}
            </li>
          ))}
          {!history.length && <li className="text-[13px] ink-2">No changes recorded.</li>}
        </ul>
      )}

      <div className="glass-strong sticky bottom-4 flex flex-wrap items-center gap-3 rounded-[24px] p-4">
        <span className="text-[12.5px] ink-2">Revision {live.revision}{changed ? ' · unsaved changes' : ''}</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for the change (required)" aria-label="Reason for the change" maxLength={300} className="field h-9 min-w-[200px] flex-1 rounded-xl px-3 text-[13px] outline-none" />
        <Button variant="ghost" size="sm" disabled={!changed || busy} onClick={() => setDraft(live)}>Discard</Button>
        <Button variant="primary" size="sm" disabled={!changed || busy || !reasonOk} onClick={save}><Save size={14} />Save</Button>
        {msg && <p role="status" className={`w-full text-[12.5px] ${msg.ok ? 'text-[var(--color-ok)]' : 'text-[var(--color-bad)]'}`}>{msg.text}</p>}
      </div>
    </div>
  );
}
