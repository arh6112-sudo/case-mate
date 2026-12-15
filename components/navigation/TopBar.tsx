'use client';
import Link from 'next/link';
import { CircleUserRound, Redo2, Undo2, Save, Download, History, HelpCircle, Box, DraftingCompass, Columns2 } from 'lucide-react';
import { useEditor, type WorkspaceView } from '@/store/editor';
import { useAuth } from '@/store/auth';
import { useFeature } from '@/store/release';
import { PreviewBadge } from '@/components/release';
import { ProjectMenu, SaveStatus } from '@/components/projects/ProjectMenu';
import { cx } from '@/components/glass-ui';

const VIEWS: { id: WorkspaceView; label: string; title: string; icon: typeof Box }[] = [
  { id: '3d', label: '3D', title: '3D view: the printable model', icon: Box },
  { id: '2d', label: '2D', title: '2D drawing: engineering views and editable dimensions', icon: DraftingCompass },
  { id: 'split', label: 'Split', title: 'Split view: drawing and 3D model side by side', icon: Columns2 },
];

/** On a phone the project menu has this entry instead. */
function AccountLink() {
  const status = useAuth((s) => s.status);
  if (status !== 'guest' && status !== 'user') return null;
  const label = status === 'user' ? 'My account' : 'Sign in or sign up';
  return (
    <Link href="/account" aria-label={label} title={label} data-testid="studio-account" className="hidden h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] ink-2 hover:bg-[var(--field)] hover:text-[var(--ink)] sm:inline-flex">
      <CircleUserRound size={17} strokeWidth={1.7} />{status === 'guest' && <span className="hidden whitespace-nowrap lg:inline">Sign in</span>}
    </Link>
  );
}

/** 3D / 2D / Split selector. Every viewer shows the same design, geometry and selection. */
export function WorkspaceViewSelector({ className }: { className?: string }) {
  const view = useEditor((s) => s.workspaceView);
  const setView = useEditor((s) => s.setWorkspaceView);
  return (
    <div role="radiogroup" aria-label="Viewer" className={cx('field flex rounded-full p-0.5 text-[11.5px] font-medium', className)}>
      {VIEWS.map(({ id, label, title, icon: Icon }) => (
        <button key={id} role="radio" aria-checked={view === id} data-testid={`workspace-view-${id}`} onClick={() => setView(id)} title={title} aria-label={title}
          className={cx('flex items-center gap-1 rounded-full px-2 py-1', view === id ? 'bg-[var(--glass-strong)] text-[var(--ink)] shadow-sm' : 'ink-3 hover:text-[var(--ink-2)]')}>
          <Icon size={13} strokeWidth={1.8} aria-hidden />
          <span className="hidden xl:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}
import { Button, IconButton } from '@/components/glass-ui';
import { Logo, ThemeSwitch } from './SiteNav';

export function TopBar({ onSave, onToast, onHistory }: { onSave: () => void; onToast: (text: string) => void; onHistory: () => void }) {
  const workspace = useEditor((s) => s.workspace);
  const setWorkspace = useEditor((s) => s.setWorkspace);
  const name = useEditor((s) => s.design.name);
  const update = useEditor((s) => s.update);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const setCategory = useEditor((s) => s.setCategory);
  const ic = { size: 17, strokeWidth: 1.7 };
  const drawing = useFeature('engineering.drawing-2d');
  const engineering = useFeature('engineering.advanced-mode');
  const versions = useFeature('projects.history');
  const readOnly = useEditor((s) => !!s.releaseReview);

  return (
    <header className="glass flex h-14 items-center gap-1 sm:gap-2 rounded-[20px] pl-2 pr-2 sm:pl-3">
      <Logo compact />
      <input
        aria-label="Project name"
        value={name}
        maxLength={120}
        readOnly={readOnly}
        onChange={(e) => update((d) => ({ ...d, name: e.target.value }), 'name')}
        className="ml-1 min-w-[4.5rem] flex-1 truncate rounded-lg bg-transparent px-2 py-1 text-[14px] font-medium outline-none hover:bg-[var(--field)] focus:bg-[var(--field)] sm:max-w-56"
      />
      <ProjectMenu onSave={onSave} onToast={onToast} />
      <SaveStatus onRetry={onSave} />
      <PreviewBadge className="max-xl:hidden" />
      <div className="ml-auto flex items-center gap-0.5">
        {drawing && <WorkspaceViewSelector className="mr-1" />}
        {engineering && <div role="radiogroup" aria-label="Workspace mode" className="field mr-1 hidden rounded-full p-0.5 text-[11.5px] font-medium md:flex">
          {(['basic', 'advanced'] as const).map((w) => (
            <button key={w} role="radio" aria-checked={workspace === w} onClick={() => setWorkspace(w)} title={w === 'basic' ? 'Basic: recommended settings' : 'Advanced Engineering: all mechanical and manufacturing controls'}
              className={workspace === w ? 'rounded-full bg-[var(--glass-strong)] px-2.5 py-1 text-[var(--ink)] shadow-sm' : 'rounded-full px-2.5 py-1 ink-3 hover:text-[var(--ink-2)]'}>
              {w === 'basic' ? 'Basic' : 'Engineering'}
            </button>
          ))}
        </div>}
        {versions && <IconButton label="Version history" onClick={onHistory}><History {...ic} /></IconButton>}
        <Link href="/help" aria-label="Help" title="Help" className="hidden h-9 w-9 items-center justify-center rounded-full ink-2 hover:bg-[var(--field)] sm:inline-flex"><HelpCircle size={17} strokeWidth={1.7} /></Link>
        <AccountLink />
        <IconButton label="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo}><Undo2 {...ic} /></IconButton>
        <span className="max-sm:hidden"><IconButton label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}><Redo2 {...ic} /></IconButton></span>
        <span className="max-sm:hidden"><ThemeSwitch /></span>
        <Button size="sm" onClick={onSave} disabled={readOnly} aria-label="Save project (Ctrl+S)" className="max-sm:hidden"><Save size={14} /><span className="hidden lg:inline">Save</span></Button>
        <Button size="sm" variant="primary" onClick={() => setCategory('export')}><Download size={14} /><span className="hidden sm:inline">Export</span></Button>
      </div>
    </header>
  );
}
