'use client';
import Link from 'next/link';
import { ChevronLeft, Redo2, Undo2, Save, Download, Check, Loader2, Cloud, HardDrive } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { Button, IconButton } from '@/components/glass-ui';
import { Logo, ThemeSwitch } from './SiteNav';

export function TopBar({ onSave, saving, storeKind, lastAutosave }: { onSave: () => void; saving: boolean; storeKind: 'local' | 'cloud'; lastAutosave: number | null }) {
  const name = useEditor((s) => s.design.name);
  const update = useEditor((s) => s.update);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const dirty = useEditor((s) => s.dirty);
  const savedAt = useEditor((s) => s.savedAt);
  const setCategory = useEditor((s) => s.setCategory);
  const ic = { size: 17, strokeWidth: 1.7 };
  const state = dirty ? (lastAutosave ? 'Autosaved draft' : 'Unsaved') : savedAt ? 'Saved' : 'Draft';

  return (
    <header className="glass flex h-14 items-center gap-2 rounded-[20px] pl-2 pr-2 sm:pl-3">
      <Link href="/projects" aria-label="All projects" className="hidden h-9 w-9 items-center justify-center rounded-full ink-2 hover:bg-[var(--field)] sm:inline-flex"><ChevronLeft size={18} /></Link>
      <Logo compact />
      <input
        aria-label="Project name"
        value={name}
        onChange={(e) => update((d) => ({ ...d, name: e.target.value }), 'name')}
        className="ml-1 w-28 min-w-0 truncate rounded-lg bg-transparent px-2 py-1 text-[14px] font-medium outline-none hover:bg-[var(--field)] focus:bg-[var(--field)] sm:w-56"
      />
      <span className="hidden items-center gap-1 text-[11.5px] ink-3 md:flex" title={storeKind === 'cloud' ? 'Projects are saved to your account' : 'Projects are saved in this browser'}>
        {storeKind === 'cloud' ? <Cloud size={12} /> : <HardDrive size={12} />}
        {state}
      </span>
      <div className="ml-auto flex items-center gap-0.5">
        <IconButton label="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo}><Undo2 {...ic} /></IconButton>
        <IconButton label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}><Redo2 {...ic} /></IconButton>
        <ThemeSwitch />
        <Button size="sm" onClick={onSave} disabled={saving} aria-label="Save project (Ctrl+S)">
          {saving ? <Loader2 size={14} className="animate-spin" /> : dirty ? <Save size={14} /> : <Check size={14} />}
          <span className="hidden sm:inline">Save</span>
        </Button>
        <Button size="sm" variant="primary" onClick={() => setCategory('export')}><Download size={14} /><span className="hidden sm:inline">Export</span></Button>
      </div>
    </header>
  );
}
