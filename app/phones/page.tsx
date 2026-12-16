'use client';
/** Phone library: every profile with its verification level, plus entry to the custom phone editor. */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, Plus, Copy } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Button, Segmented, VerificationBadge } from '@/components/glass-ui';
import { builtinPhones } from '@/data/phones';
import { getPhones } from '@/data/registry';
import { modifyAndOpen } from '@/store/openInStudio';
import type { PhoneProfile } from '@/types/profiles';
import { useFeature, useRelease } from '@/store/release';
import { deviceStage, isDeviceAvailable } from '@/engine/release/eligibility';
import { ComingSoonBadge } from '@/components/release';
import { formatUSD, STAGES } from '@/data/release/stages';

export default function PhonesPage() {
  const router = useRouter();
  const [all, setPhones] = useState<PhoneProfile[]>(builtinPhones);
  const release = useRelease((s) => s.state);
  const customPhones = useFeature('devices.custom');
  // scheduled phones are announced; unscheduled and custom profiles are not shown publicly
  const phones = useMemo(() => all.filter((p) => isDeviceAvailable(p.id, release) || (!p.custom && deviceStage(p.id, release) !== null)).sort((a, b) => (deviceStage(a.id, release) ?? 99) - (deviceStage(b.id, release) ?? 99)), [all, release]);
  const open = phones.filter((p) => isDeviceAvailable(p.id, release));
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<'all' | 'custom' | 'demonstration' | 'verified'>('all');
  useEffect(() => setPhones(getPhones()), []);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = useMemo(() => phones.filter((p) =>
    words.every((w) => `${p.brand} ${p.model} ${p.year} ${p.variant ?? ''}`.toLowerCase().includes(w)) &&
    (level === 'all' || (level === 'custom' ? p.custom : level === 'verified' ? p.verification !== 'demonstration' : p.verification === 'demonstration'))), [phones, words, level]);
  const counts = { verified: phones.filter((p) => p.verification !== 'demonstration').length, custom: phones.filter((p) => p.custom).length };
  return (
    <PageShell title="Phone library" subtitle={`${open.length} phones to design for now${phones.length > open.length ? `, ${phones.length - open.length} more planned` : ''}. Verified profiles come from measured dimensions; the others use published sizes with estimated camera, button and port positions.`}
      actions={customPhones ? <Link href="/phones/new"><Button variant="primary"><Plus size={14} />Custom phone</Button></Link> : undefined}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="field flex w-full max-w-sm items-center gap-2 rounded-xl px-3">
          <Search size={14} className="ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search models" aria-label="Search phones" className="h-9 flex-1 bg-transparent text-[13px] outline-none" />
        </div>
        <div className="w-full max-w-md"><Segmented value={level} onChange={setLevel} options={[{ value: 'all', label: 'All' }, { value: 'verified', label: 'Verified' }, { value: 'demonstration', label: 'Estimated' }, ...(customPhones ? [{ value: 'custom' as const, label: 'Custom' }] : [])]} /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => (
          <div key={p.id} className="glass flex flex-col gap-2 rounded-[20px] p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[14.5px] font-semibold">{p.brand} {p.model}</div>
                <div className="text-[12px] tabular-nums ink-3">{p.body.width} × {p.body.height} × {p.body.thickness} mm · {p.year}{p.uncertainty ? ` · ±${p.uncertainty} mm` : ''}</div>
              </div>
              <VerificationBadge level={p.verification} short />
            </div>
            <div className="mt-auto flex gap-2">
              {!isDeviceAvailable(p.id, release) ? <ComingSoonBadge>Coming soon · {formatUSD(STAGES[deviceStage(p.id, release)!].fundingTarget ?? 0)}</ComingSoonBadge> : <Button size="sm" variant="primary" onClick={() => { modifyAndOpen((d) => ({ ...d, phoneId: p.id, ...(p.custom ? { phone: p } : {}) })); router.push('/studio'); }}>Design</Button>}
              {customPhones && isDeviceAvailable(p.id, release) && <Link href={`/phones/new?from=${encodeURIComponent(p.id)}`}><Button size="sm"><Copy size={13} />{p.custom ? 'Edit' : 'Duplicate'}</Button></Link>}
            </div>
          </div>
        ))}
        {!list.length && <p className="text-[13px] ink-3">No phones match.</p>}
      </div>
    </PageShell>
  );
}
