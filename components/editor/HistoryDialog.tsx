'use client';
/** Persistent version history: named versions, automatic snapshots, restore, duplicate, compare. */
import { useEffect, useRef, useState } from 'react';
import { X, RotateCcw, Copy, Trash2, GitCompare, Bookmark } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { newDesignId } from '@/types/design';
import { compareVersions, deleteVersion, listVersions, restoreVersion, snapshot, type Version } from '@/services/history';
import { localStore } from '@/services/projects';
import { Button, IconButton, cx } from '@/components/glass-ui';

const DRAFT = 'draft';

export function HistoryDialog({ onClose, onToast }: { onClose: () => void; onToast: (t: string) => void }) {
  const projectId = useEditor((s) => s.projectId) ?? DRAFT;
  const design = useEditor((s) => s.design);
  const load = useEditor((s) => s.load);
  const update = useEditor((s) => s.update);
  const [versions, setVersions] = useState<Version[]>([]);
  const [name, setName] = useState('');
  const [compare, setCompare] = useState<{ a: Version; diff: string[] } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { setVersions(listVersions(projectId)); }, [projectId]);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const saveNamed = () => {
    const v = snapshot(projectId, design, { name: name || `Version ${versions.length + 1}`, auto: false });
    if (v) { setVersions(listVersions(projectId)); setName(''); onToast('Version saved'); } else onToast('Could not save the version (browser storage full?)');
  };
  const restore = (v: Version) => {
    const d = restoreVersion(v);
    if (!d) { onToast('This version could not be read'); return; }
    // keep the current state as a snapshot first, then restore as an undoable edit
    snapshot(projectId, design, { auto: true });
    update(() => d);
    onToast(`Restored ${v.name ?? new Date(v.at).toLocaleString()}`);
    onClose();
  };
  const duplicate = async (v: Version) => {
    const d = restoreVersion(v);
    if (!d) return;
    const copy = { ...d, id: newDesignId(), name: `${d.name} (from ${v.name ?? 'snapshot'})` };
    const id = await localStore.save(copy, null);
    load(copy, id);
    onToast('Opened a copy of that version as a new project');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="history-title" onClick={(e) => e.stopPropagation()}
        className="glass-strong flex max-h-[80dvh] w-full max-w-lg flex-col overflow-hidden rounded-[var(--radius-glass)] outline-none">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 id="history-title" className="text-[16px] font-semibold">Version history</h2>
          <IconButton label="Close" onClick={onClose}><X size={16} /></IconButton>
        </div>
        <p className="px-5 text-[11.5px] ink-3">{projectId === DRAFT ? 'Unsaved draft: versions are kept for the draft until you save the project.' : 'Stored in this browser with the project. Snapshots are taken automatically when you save.'}</p>
        <div className="flex gap-2 px-5 pt-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name this version" aria-label="Version name" maxLength={80}
            onKeyDown={(e) => e.key === 'Enter' && saveNamed()} className="field h-9 flex-1 rounded-xl px-3 text-[13px] outline-none" />
          <Button size="sm" variant="primary" onClick={saveNamed}><Bookmark size={14} />Save version</Button>
        </div>
        <ul className="scroll-thin mt-3 flex-1 space-y-1.5 overflow-y-auto px-5 pb-5">
          {!versions.length && <li className="text-[12.5px] ink-3">No versions yet.</li>}
          {versions.map((v) => (
            <li key={v.id} className="field rounded-xl px-3 py-2">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className={cx('truncate text-[13px]', v.name ? 'font-medium' : 'ink-2')}>{v.name ?? 'Automatic snapshot'}</div>
                  <div className="text-[11px] ink-3">{new Date(v.at).toLocaleString()} · {v.phoneId} · {v.materialId} · {v.style} · {v.layers} layers</div>
                </div>
                <IconButton label="Compare with current" className="h-7 w-7" onClick={() => setCompare(compare?.a.id === v.id ? null : { a: v, diff: compareVersions(v, { ...v, design }) })}><GitCompare size={14} /></IconButton>
                <IconButton label="Restore" className="h-7 w-7" onClick={() => restore(v)}><RotateCcw size={14} /></IconButton>
                <IconButton label="Duplicate as new project" className="h-7 w-7" onClick={() => duplicate(v)}><Copy size={14} /></IconButton>
                <IconButton label="Delete version" className="h-7 w-7" onClick={() => { deleteVersion(projectId, v.id); setVersions(listVersions(projectId)); }}><Trash2 size={14} /></IconButton>
              </div>
              {compare?.a.id === v.id && (
                <ul className="mt-2 space-y-0.5 border-t border-[var(--field-hover)] pt-2 text-[11.5px] ink-2">
                  {compare.diff.slice(0, 20).map((d, i) => <li key={i}>{d}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
