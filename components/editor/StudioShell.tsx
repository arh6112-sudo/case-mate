'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronsLeft, ChevronsRight, PanelRightOpen, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { BASIC_CATEGORIES, CATEGORY_FEATURE, readWorkspace, useEditor, type WorkspaceView } from '@/store/editor';
import { useRelease } from '@/store/release';
import { isAvailable } from '@/engine/release/eligibility';
import { PreviewBadge, ReleaseReview } from '@/components/release';
import { HistoryDialog } from './HistoryDialog';
import { Onboarding } from './Onboarding';
import { useGeometry } from '@/hooks/useGeometry';
import { useAutosave } from '@/hooks/useAutosave';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { saveNow, useSync } from '@/store/sync';
import { ConflictDialog } from '@/components/projects/ConflictDialog';
import { IconButton, cx, spring } from '@/components/glass-ui';
import { TopBar } from '@/components/navigation/TopBar';
import { ViewToolbar } from '@/components/toolbar/ViewToolbar';
import { StatusBar } from '@/components/toolbar/StatusBar';
import { CATEGORIES, CATEGORY_TITLE, CategoryPanel } from '@/components/panels/CategoryPanels';
import { PropertiesPanel } from '@/components/panels/PropertiesPanel';
import { Viewport } from './Viewport';
import { ViewerNotice } from './ViewerNotice';
import { ComponentsPanel } from '@/components/panels/ComponentsPanel';
import { useViewer } from '@/store/viewer';
import { load } from '@/services/load';

// the 2D drawing workspace is only loaded when it is first shown
const DrawingWorkspace = dynamic(() => load(() => import('@/components/drawing/DrawingWorkspace')).then((m) => m.DrawingWorkspace), { ssr: false });

const RAIL_W = 72;
const RIGHT_W = 310;

function useIsDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setDesktop(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return desktop;
}

function useStored(key: string, initial: boolean) {
  const [v, setV] = useState(initial);
  useEffect(() => { try { const s = localStorage.getItem(key); if (s !== null) setV(s === '1'); } catch { /* ignore */ } }, [key]);
  const set = useCallback((next: boolean) => { setV(next); try { localStorage.setItem(key, next ? '1' : '0'); } catch { /* ignore */ } }, [key]);
  return [v, set] as const;
}

/** Without a 3D preview the 2D editor opens by itself; once the preview works again, the view from before comes back. */
function useViewerFallback() {
  const status = useViewer((s) => s.status);
  const back = useRef<WorkspaceView | null>(null);
  useEffect(() => {
    const { workspaceView, setWorkspaceView } = useEditor.getState();
    if (status === 'unavailable' && workspaceView !== '2d') { back.current = workspaceView; setWorkspaceView('2d'); }
    if (status === 'ready' && back.current) { if (workspaceView === '2d') setWorkspaceView(back.current); back.current = null; }
  }, [status]);
  return useCallback(() => { back.current ??= '3d'; useViewer.getState().retry(); }, []);
}

/**
 * The stage: one 3D viewport (never remounted, so camera and scene state survive switching) and, in 2D / split
 * view, the drawing workspace. In 3D view the canvas stays full-bleed behind the glass panels; in 2D / split the
 * stage is the free area between the panels. Both viewers read the same store (design, geometry, selection).
 */
function Stage({ insets, desktop, overlay }: { insets: { top: number; left: number; right: number; bottom: number }; desktop: boolean; overlay?: React.ReactNode }) {
  const mode = useEditor((s) => s.workspaceView);
  const ratio = useEditor((s) => s.splitRatio);
  const setRatio = useEditor((s) => s.setSplitRatio);
  const setView = useEditor((s) => s.setWorkspaceView);
  const retry = useViewerFallback();
  const viewer = useViewer();
  const no3D = viewer.status === 'unavailable';
  const notice = mode === '2d' && viewer.noticeOpen && (no3D || viewer.retrying);
  const GAP = 8;
  const { top, left, right, bottom } = insets;
  const horizontal = desktop; // side by side on desktop, stacked on narrow screens
  const span = horizontal ? `(100vw - ${left + right + GAP}px)` : `(100dvh - ${top + bottom + GAP}px)`;
  const box = 'absolute overflow-hidden rounded-[var(--radius-glass)]';
  const drawingStyle: React.CSSProperties = mode === '2d'
    ? { top, left, right, bottom }
    : horizontal ? { top, bottom, left, width: `calc(${span} * ${ratio})` } : { left, right, top, height: `calc(${span} * ${ratio})` };
  const viewStyle: React.CSSProperties = mode === '3d'
    ? { inset: 0 }
    : mode === '2d' ? { inset: 0, visibility: 'hidden', pointerEvents: 'none' }
      : horizontal ? { top, bottom, right, left: `calc(${left}px + ${span} * ${ratio} + ${GAP}px)` } : { left, right, bottom, top: `calc(${top}px + ${span} * ${ratio} + ${GAP}px)` };

  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const r = horizontal ? (ev.clientX - left) / (window.innerWidth - left - right - GAP) : (ev.clientY - top) / (window.innerHeight - top - bottom - GAP);
      setRatio(r);
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  return (
    <>
      <div className={cx(mode === '3d' ? 'absolute' : cx(box, 'glass'))} style={viewStyle} aria-hidden={mode === '2d'}>
        <Viewport parts paused={mode === '2d'} onOpen2D={() => setView('2d')} />
        {/* 3D view controls: centred between the side panels (3D view) or inside the 3D pane (split view) */}
        {overlay && mode !== '2d' && !no3D && (
          <div className="pointer-events-none absolute z-20 flex justify-center"
            style={mode === 'split' ? { left: 8, right: 8, bottom: 10 } : desktop ? { left: insets.left, right: insets.right, bottom: insets.bottom + 6 } : { left: 12, right: 12, bottom: insets.bottom - 18 }}>
            <div className="pointer-events-auto max-w-full">{overlay}</div>
          </div>
        )}
      </div>
      {mode !== '3d' && (
        <div className="absolute flex flex-col gap-2" style={drawingStyle}>
          {notice && <ViewerNotice onRetry={retry} onClose={() => viewer.setNoticeOpen(false)} className="glass-strong scroll-thin max-h-[45%] shrink-0 overflow-y-auto rounded-[var(--radius-glass)]" />}
          <div className="glass-strong relative min-h-0 flex-1 overflow-hidden rounded-[var(--radius-glass)]">
            <DrawingWorkspace />
            {/* the parts are otherwise edited on top of the 3D view */}
            {mode === '2d' && no3D && <ComponentsPanel flat />}
          </div>
        </div>
      )}
      {mode === 'split' && (
        <div role="separator" aria-orientation={horizontal ? 'vertical' : 'horizontal'} aria-label="Resize split view" aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(ratio * 100)}
          tabIndex={0} data-testid="split-divider" onPointerDown={startDrag}
          onKeyDown={(e) => {
            const dec = horizontal ? 'ArrowLeft' : 'ArrowUp', inc = horizontal ? 'ArrowRight' : 'ArrowDown';
            if (e.key === dec) { e.preventDefault(); setRatio(ratio - 0.05); }
            if (e.key === inc) { e.preventDefault(); setRatio(ratio + 0.05); }
          }}
          className={cx('group absolute z-[5] flex items-center justify-center outline-none', horizontal ? 'cursor-col-resize' : 'cursor-row-resize')}
          style={horizontal ? { top, bottom, width: GAP + 8, left: `calc(${left}px + ${span} * ${ratio} - 4px)` } : { left, right, height: GAP + 8, top: `calc(${top}px + ${span} * ${ratio} - 4px)` }}>
          <span className={cx('rounded-full bg-[var(--ink-3)]/40 transition-colors group-hover:bg-[var(--color-accent)] group-focus-visible:bg-[var(--color-accent)]', horizontal ? 'h-12 w-1' : 'h-1 w-12')} />
        </div>
      )}
    </>
  );
}

function Rail({ vertical }: { vertical?: boolean }) {
  const category = useEditor((s) => s.category);
  const setCategory = useEditor((s) => s.setCategory);
  const workspace = useEditor((s) => s.workspace);
  const release = useRelease((s) => s.state);
  const items = CATEGORIES.filter((c) => (!CATEGORY_FEATURE[c.id] || isAvailable(CATEGORY_FEATURE[c.id]!, release)) && (workspace === 'advanced' || BASIC_CATEGORIES.includes(c.id)));
  return (
    <nav aria-label="Customisation categories" className={cx('flex gap-0.5', vertical ? 'scroll-thin max-h-full flex-col overflow-y-auto overflow-x-hidden' : 'scroll-thin overflow-x-auto')}>
      {items.map(({ id, label, icon: Icon, group }, i) => {
        const active = category === id;
        const divider = i > 0 && items[i - 1].group !== group;
        return (
          <div key={id} className={cx('flex shrink-0', vertical ? 'flex-col' : 'items-center')}>
            {divider && <span aria-hidden className={cx('shrink-0 bg-[var(--field-hover)]', vertical ? 'mx-auto my-0.5 h-px w-7' : 'mx-1 h-7 w-px')} />}
            <button onClick={() => setCategory(id)} aria-current={active} title={label}
              className={cx('relative flex shrink-0 flex-col items-center gap-0.5 rounded-2xl px-1.5 py-1 text-[10px] font-medium leading-tight transition-colors', vertical ? 'w-[58px]' : 'w-[60px]', active ? 'text-[var(--ink)]' : 'ink-3 hover:text-[var(--ink-2)]')}>
              {active && <motion.span layoutId={vertical ? 'rail-v' : 'rail-h'} transition={spring} className="absolute inset-0 -z-10 rounded-2xl bg-[var(--field-hover)]" />}
              <Icon size={17} strokeWidth={1.6} />
              {label}
            </button>
          </div>
        );
      })}
    </nav>
  );
}

export function StudioShell() {
  useGeometry();
  useAutosave();
  const category = useEditor((s) => s.category);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const [focus, setFocus] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const notice = useSync((s) => s.notice);
  const [sheet, setSheet] = useState(false);
  const [history, setHistory] = useState(false);
  const [panelWidth, setPanelWidth] = useState(310);
  const [leftCollapsed, setLeftCollapsed] = useStored('casestudio.leftCollapsed', false);
  const [rightCollapsed, setRightCollapsed] = useStored('casestudio.rightCollapsed', false);
  const desktop = useIsDesktop();
  const workspaceView = useEditor((s) => s.workspaceView);
  const no3D = useViewer((s) => s.status === 'unavailable');
  const setWorkspace = useEditor((s) => s.setWorkspace);
  useEffect(() => { setWorkspace(readWorkspace()); }, [setWorkspace]);
  useEffect(() => {
    try { const w = Number(localStorage.getItem('casestudio.panelWidth')); if (w >= 280 && w <= 520) setPanelWidth(w); } catch { /* ignore */ }
  }, []);
  const startResize = (e: React.PointerEvent) => {
    const x0 = e.clientX, w0 = panelWidth;
    const move = (ev: PointerEvent) => setPanelWidth(Math.min(520, Math.max(280, w0 + ev.clientX - x0)));
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      setPanelWidth((w) => { try { localStorage.setItem('casestudio.panelWidth', String(w)); } catch { /* ignore */ } return w; });
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  useEffect(() => { if (notice) { setToast(notice); useSync.setState({ notice: null }); } }, [notice]);
  // Debug handle for automated UI tests (scripts/ui-check.mjs): only with ?debug in the URL.
  useEffect(() => {
    if (['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('debug')) (window as unknown as { __casestudio: unknown }).__casestudio = useEditor;
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), Math.max(2600, toast.length * 60)); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setFocus(false); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const save = useCallback(async () => {
    if (useEditor.getState().releaseReview) { setToast('View only: edit a copy to save changes.'); return; }
    if (await saveNow()) setToast(useSync.getState().place === 'account' ? 'Saved to your account' : 'Saved in this browser');
    else setToast(useSync.getState().message ?? 'Not saved yet. Your changes are kept in this browser.');
  }, []);

  const toggleFocus = useCallback(() => {
    setFocus((f) => {
      const next = !f;
      try {
        if (next && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
        if (!next && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      } catch { /* fullscreen not available */ }
      return next;
    });
  }, []);
  useKeyboardShortcuts(save, toggleFocus);

  // Mobile: open the sheet when a category is picked or something is selected in 3D.
  useEffect(() => { if (selection) setSheet(true); }, [selection]);
  const label = CATEGORY_TITLE[category] ?? CATEGORIES.find((c) => c.id === category)?.label;
  const insets = focus
    ? { top: 12, left: 12, right: 12, bottom: 12 }
    : desktop
      ? { top: 76, bottom: 64, left: 12 + RAIL_W + 8 + (leftCollapsed ? 0 : panelWidth + 8), right: 12 + (rightCollapsed ? 0 : RIGHT_W + 8) }
      : { top: 76, bottom: 150, left: 12, right: 12 };
  const panelMotion = { initial: { opacity: 0, x: -14 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -14 }, transition: spring };

  return (
    <div className="fixed inset-0 overflow-hidden">
      <Stage insets={insets} desktop={desktop} overlay={<ViewToolbar fullscreen={focus} onFullscreen={toggleFocus} />} />

      {/* top */}
      <AnimatePresence>
        {!focus && (
          <motion.div key="top" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} transition={spring} className="absolute inset-x-3 top-3 z-20">
            <TopBar onSave={save} onToast={setToast} onHistory={() => setHistory(true)} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* desktop sidebars */}
      <AnimatePresence>
        {!focus && (
          <motion.aside key="left" {...panelMotion} className="absolute bottom-[64px] left-3 top-[76px] z-10 hidden gap-2 lg:flex">
            <div className="glass flex max-h-full rounded-[var(--radius-glass)] p-1.5" onClickCapture={() => leftCollapsed && setLeftCollapsed(false)}><Rail vertical /></div>
            {!leftCollapsed && <div className="glass relative flex flex-col overflow-hidden rounded-[var(--radius-glass)]" style={{ width: panelWidth }}>
              <div role="separator" aria-orientation="vertical" aria-label="Resize panel" tabIndex={0} onPointerDown={startResize}
                onKeyDown={(e) => { if (e.key === 'ArrowRight') setPanelWidth((w) => Math.min(520, w + 20)); if (e.key === 'ArrowLeft') setPanelWidth((w) => Math.max(280, w - 20)); }}
                className="absolute inset-y-6 right-0 z-10 w-1.5 cursor-col-resize rounded-full hover:bg-[var(--color-accent)]/40 focus-visible:bg-[var(--color-accent)]/40" />
              <div className="flex items-center justify-between pl-5 pr-2 pt-3">
                <h2 className="pb-1 pt-1 text-[17px] font-semibold tracking-tight">{label}</h2>
                <IconButton label="Collapse panel" onClick={() => setLeftCollapsed(true)}><ChevronsLeft size={16} /></IconButton>
              </div>
              <div data-panel="category" className="scroll-thin flex-1 overflow-y-auto px-5 pb-5 pt-1"><CategoryPanel category={category} /></div>
            </div>}
          </motion.aside>
        )}
        {!focus && rightCollapsed && (
          <motion.div key="right-collapsed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute right-3 top-[76px] z-10 hidden lg:block">
            <div className="glass rounded-full p-1"><IconButton label="Show properties panel" onClick={() => setRightCollapsed(false)}><PanelRightOpen size={16} /></IconButton></div>
          </motion.div>
        )}
        {!focus && !rightCollapsed && (
          <motion.aside key="right" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 14 }} transition={spring}
            className="glass absolute bottom-[64px] right-3 top-[76px] z-10 hidden w-[310px] flex-col overflow-hidden rounded-[var(--radius-glass)] lg:flex">
            <div className="flex items-center justify-between pl-5 pr-2 pt-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">Properties</h2>
              <IconButton label="Collapse properties panel" onClick={() => setRightCollapsed(true)}><ChevronsRight size={16} /></IconButton>
            </div>
            <div data-panel="properties" className="scroll-thin flex-1 overflow-y-auto px-5 pb-5 pt-1"><PropertiesPanel /></div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* floating toolbar + status bar */}
      {/* pure 2D in focus mode: keep a way out of focus mode */}
      {(workspaceView === '2d' || no3D) && focus && (
        <div className="absolute bottom-3 right-3 z-20"><div className="glass rounded-full p-1"><IconButton label="Exit focus mode (F)" onClick={toggleFocus}><X size={16} /></IconButton></div></div>
      )}
      {!focus && <div className="absolute bottom-3 left-1/2 z-20 hidden -translate-x-1/2 lg:block" style={{ width: 'min(860px, calc(100vw - 720px))', minWidth: 380 }}><StatusBar /></div>}

      {/* mobile / tablet: rail + bottom sheet */}
      {!focus && (
        <div className="absolute inset-x-3 bottom-3 z-30 space-y-2 lg:hidden">
          <AnimatePresence>
            {sheet && (
              <motion.div key="sheet" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={spring}
                className="glass-strong flex max-h-[52dvh] flex-col overflow-hidden rounded-[var(--radius-glass)]">
                <div className="flex items-center justify-between px-4 pt-3">
                  <h2 className="text-[15px] font-semibold">{selection ? 'Properties' : label}</h2>
                  <IconButton label="Close panel" onClick={() => { setSheet(false); select(null); }}><X size={16} /></IconButton>
                </div>
                <div className="scroll-thin overflow-y-auto px-4 pb-4 pt-1">{selection ? <PropertiesPanel /> : <CategoryPanel category={category} />}</div>
              </motion.div>
            )}
          </AnimatePresence>
          <StatusBar />
          <div className="glass rounded-[var(--radius-glass)] p-1" onClick={() => { select(null); setSheet(true); }}><Rail /></div>
        </div>
      )}

      {history && <HistoryDialog onClose={() => setHistory(false)} onToast={setToast} />}
      {!focus && <div className="pointer-events-none absolute inset-x-0 top-[74px] z-10 flex justify-center sm:hidden"><PreviewBadge /></div>}
      <ReleaseReview />
      <ConflictDialog />
      {!focus && <Onboarding />}
      <AnimatePresence>
        {toast && (
          <motion.div key="toast" role="status" initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={spring}
            className="glass-strong absolute left-1/2 top-20 z-40 w-max max-w-[min(520px,calc(100vw-32px))] -translate-x-1/2 rounded-[20px] px-4 py-2 text-center text-[13px] font-medium">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
