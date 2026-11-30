'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { FileUp, Plus, Trash2, Cloud, HardDrive, Loader2 } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Button, IconButton, spring } from '@/components/glass-ui';
import { getProjectStore, type ProjectMeta, type ProjectStore } from '@/services/projects';
import { findMaterial, findPhone } from '@/data/registry';
import { createDefaultDesign } from '@/data/defaults';
import { parseProject } from '@/engine/export/project';
import { openInStudio, currentDesign } from '@/store/openInStudio';

export default function ProjectsPage() {
  const router = useRouter();
  const [store, setStore] = useState<ProjectStore | null>(null);
  const [items, setItems] = useState<ProjectMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = async (s: ProjectStore) => {
    try { setItems(await s.list()); } catch (e) { setError((e as Error).message); setItems([]); }
  };
  useEffect(() => { getProjectStore().then((s) => { setStore(s); refresh(s); }); }, []);

  const open = async (id: string) => {
    if (!store) return;
    const d = await store.get(id);
    if (!d) { setError('This project could not be read. It may have been created by an incompatible version.'); return; }
    openInStudio(d, id);
    router.push('/studio');
  };
  const create = () => {
    const { design } = currentDesign();
    openInStudio(createDefaultDesign({ phoneId: design.phoneId, materialId: design.materialId, printerId: design.printerId }));
    router.push('/studio');
  };

  return (
    <PageShell title="My projects" subtitle={store?.kind === 'cloud' ? 'Saved to your account.' : 'Saved in this browser. Sign in under Account to sync projects to the cloud.'}
      actions={
        <div className="flex gap-2">
          <Button onClick={() => fileRef.current?.click()}><FileUp size={15} />Import file</Button>
          <Button variant="primary" onClick={create}><Plus size={15} />New project</Button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const r = parseProject(await f.text());
            e.target.value = '';
            if (!r.ok) { setError(r.error); return; }
            openInStudio(r.design);
            router.push('/studio');
          }} />
        </div>
      }>
      {error && <p className="mb-4 whitespace-pre-wrap rounded-2xl bg-[var(--color-bad)]/10 p-3 text-[13px] text-[var(--color-bad)]">{error}</p>}
      {items === null ? (
        <div className="flex items-center gap-2 ink-2"><Loader2 size={16} className="animate-spin" />Loading projects</div>
      ) : items.length === 0 ? (
        <div className="glass flex flex-col items-center gap-4 rounded-[28px] p-14 text-center">
          <p className="text-[15px] ink-2">No saved projects yet. Designs autosave while you work; press Save in the studio to keep a project here.</p>
          <Button variant="primary" onClick={create}><Plus size={15} />Start a design</Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: i * 0.03 }} className="glass group relative overflow-hidden rounded-[24px]">
              <button onClick={() => open(p.id)} className="block w-full text-left">
                <div className="grid aspect-[4/3] place-items-center bg-[var(--field)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.thumbnail ? <img src={p.thumbnail} alt="" className="h-full w-full object-cover" /> : <span className="text-[12px] ink-3">No preview</span>}
                </div>
                <div className="p-4">
                  <div className="truncate text-[14.5px] font-semibold">{p.name}</div>
                  <div className="mt-0.5 truncate text-[12px] ink-3">{p.phoneId ? findPhone(p.phoneId).model : ''} · {p.materialId ? findMaterial(p.materialId).name : ''}</div>
                  <div className="mt-2 flex items-center gap-1 text-[11px] ink-3">{store?.kind === 'cloud' ? <Cloud size={11} /> : <HardDrive size={11} />}{new Date(p.updatedAt).toLocaleString()}</div>
                </div>
              </button>
              <IconButton label={`Delete ${p.name}`} className="glass absolute right-2 top-2 opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"
                onClick={async () => { if (store && confirm(`Delete "${p.name}"? This cannot be undone.`)) { await store.remove(p.id); refresh(store); } }}>
                <Trash2 size={15} />
              </IconButton>
            </motion.div>
          ))}
        </div>
      )}
    </PageShell>
  );
}
