'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileUp, LayoutGrid, List, Loader2, Plus, Search } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Button, Segmented } from '@/components/glass-ui';
import { ask } from '@/components/glass-ui/ask';
import { DesignCard } from '@/components/projects/DesignCard';
import { TransferBanner } from '@/components/projects/TransferBanner';
import { accountItems, applyFilters, deleteItem, duplicateItem, localItems, NO_FILTERS, openItem, renameItem, type Filters, type LibraryItem, type SortKey } from '@/components/projects/library';
import { parseProject } from '@/engine/export/project';
import { useAuth } from '@/store/auth';
import { newDesign, openUnsaved, useSync } from '@/store/sync';
import { confirmReplace } from '@/components/projects/confirmReplace';

const VIEW_KEY = 'casestudio.libraryView';

export default function MyDesignsPage() {
  const router = useRouter();
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const notice = useSync((s) => s.notice);
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (localStorage.getItem(VIEW_KEY) === 'list') setView('list'); }, []);
  const chooseView = (v: 'grid' | 'list') => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };

  const refresh = useCallback(async () => {
    const local = await localItems(status !== 'user');
    if (status !== 'user') { setItems(local); return; }
    try { setItems([...await accountItems(), ...local]); } catch (e) {
      setError(`${(e as Error).message} Designs in this browser are still listed.`);
      setItems((old) => old ?? local);
    }
  }, [status]);
  useEffect(() => { if (status === 'loading') return; setItems(null); setError(null); void refresh(); }, [status, userId, refresh]);

  const act = async (i: LibraryItem, fn: () => Promise<void>, reload = true) => {
    if (busy) return;
    setBusy(i.id); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(null); if (reload) await refresh(); }
  };
  const on = {
    open: (i: LibraryItem) => act(i, async () => { await openItem(i); router.push('/studio'); }, false),
    rename: async (i: LibraryItem) => {
      const n = await ask({ title: 'Rename', confirm: 'Rename', input: { label: 'Name', value: i.name } });
      if (n !== null) await act(i, () => renameItem(i, n));
    },
    duplicate: (i: LibraryItem) => act(i, () => duplicateItem(i)),
    remove: async (i: LibraryItem) => {
      const yes = await ask({ title: `Delete “${i.name}”?`, body: `It is removed from ${i.place === 'account' ? 'your account, on all your devices' : 'this browser'}. This cannot be undone.`, confirm: 'Delete', danger: true });
      if (yes !== null) await act(i, () => deleteItem(i));
    },
  };
  const create = async () => { if (!(await confirmReplace())) return; newDesign(); router.push('/studio'); };

  const shown = useMemo(() => (items ? applyFilters(items, filters) : []), [items, filters]);
  const options = (key: 'brand' | 'phone' | 'material') => [...new Set((items ?? []).filter((i) => key !== 'phone' || !filters.brand || i.brand === filters.brand).map((i) => i[key]))].filter(Boolean).sort();
  const filtered = !!(filters.search || filters.brand || filters.phone || filters.material);
  const select = (key: 'brand' | 'phone' | 'material', label: string, all: string) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value, ...(key === 'brand' ? { phone: '' } : {}) })} className="field h-10 max-w-[44vw] rounded-xl px-3 text-[13.5px] outline-none">
      <option value="">{all}</option>{options(key).map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  return (
    <PageShell title="My Designs" subtitle={status === 'user' ? 'Saved in your account and available on all your devices.' : 'Saved in this browser.'}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => fileRef.current?.click()}><FileUp size={15} />Open project file</Button>
          <Button variant="primary" onClick={create}><Plus size={15} />New design</Button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden data-testid="project-file" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const r = f.size > 12_000_000 ? { ok: false as const, error: 'This file is too large to be a CASEVO project.' } : parseProject(await f.text());
            if (!r.ok) { setError(r.error); return; }
            openUnsaved(r.design);
            router.push('/studio');
          }} />
        </div>
      }>
      {status === 'user' && <TransferBanner key={userId} onDone={() => void refresh()} />}
      {status === 'guest' && (
        <p className="glass mb-6 rounded-[20px] px-5 py-3.5 text-[13.5px] ink-2" data-testid="guest-hint">Without an account your designs exist only in this browser. <Link href="/account" className="font-medium text-[var(--ink)] underline underline-offset-2">Sign in or create an account</Link> to open them on every device.</p>
      )}
      {notice && <p role="status" className="glass mb-4 rounded-2xl p-3 text-[13px]">{notice}</p>}
      {error && <p role="alert" className="mb-4 whitespace-pre-wrap rounded-2xl bg-[var(--color-bad)]/10 p-3 text-[13px] text-[var(--color-bad)]">{error}</p>}
      {items === null ? (
        <div role="status" className="flex items-center gap-2 ink-2"><Loader2 size={16} className="animate-spin" />Loading your designs</div>
      ) : items.length === 0 ? (
        <div data-testid="library-empty" className="glass flex flex-col items-center gap-4 rounded-[28px] p-14 text-center">
          <h2 className="text-[19px] font-semibold">No designs yet</h2>
          <p className="max-w-sm text-[14.5px] ink-2">Pick your phone and change something: your design is saved here by itself.</p>
          <Button variant="primary" onClick={create}><Plus size={15} />Start a design</Button>
        </div>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <label className="field flex h-10 min-w-[200px] flex-1 items-center gap-2 rounded-xl px-3">
              <Search size={15} aria-hidden className="ink-3" />
              <input type="search" aria-label="Search designs" placeholder="Search" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
            </label>
            {select('brand', 'Manufacturer', 'All manufacturers')}{select('phone', 'Phone', 'All phones')}{select('material', 'Material', 'All materials')}
            <select aria-label="Sort by" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value as SortKey })} className="field h-10 rounded-xl px-3 text-[13.5px] outline-none">
              <option value="edited">Last edited</option><option value="created">Newest first</option><option value="name">Name</option>
            </select>
            <div className="w-24"><Segmented label="Layout" hideLabel value={view} onChange={chooseView} options={[{ value: 'grid', label: <LayoutGrid size={15} aria-label="Grid" className="mx-auto" />, title: 'Grid' }, { value: 'list', label: <List size={15} aria-label="List" className="mx-auto" />, title: 'List' }]} /></div>
          </div>
          {shown.length === 0 ? (
            <div className="glass rounded-[24px] p-10 text-center text-[14px] ink-2">No design matches.{filtered && <> <button type="button" className="underline underline-offset-2" onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>Show all designs</button></>}</div>
          ) : (
            <ul data-testid="library" className={view === 'grid' ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4' : 'space-y-2'}>
              {shown.map((i) => <DesignCard key={`${i.place}:${i.id}`} item={i} view={view} busy={busy === i.id} on={on} />)}
            </ul>
          )}
          <p className="mt-4 text-[12.5px] ink-3" role="status">{shown.length === items.length ? `${items.length} ${items.length === 1 ? 'design' : 'designs'}` : `${shown.length} of ${items.length} designs`}</p>
        </>
      )}
    </PageShell>
  );
}
