'use client';
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { BASIC_CATEGORIES, readWorkspace, useEditor } from '@/store/editor';
import { snapshot } from '@/services/history';
import { HistoryDialog } from './HistoryDialog';
import { Onboarding } from './Onboarding';
import { useGeometry } from '@/hooks/useGeometry';
import { useAutosave } from '@/hooks/useAutosave';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { getProjectStore, localStore } from '@/services/projects';
import { renderPNG, hasRenderBridge } from '@/engine/rendering/bridge';
import { IconButton, cx, spring } from '@/components/glass-ui';
import { TopBar } from '@/components/navigation/TopBar';
import { ViewToolbar } from '@/components/toolbar/ViewToolbar';
import { StatusBar } from '@/components/toolbar/StatusBar';
import { CATEGORIES, CATEGORY_TITLE, CategoryPanel } from '@/components/panels/CategoryPanels';
import { PropertiesPanel } from '@/components/panels/PropertiesPanel';
import { Viewport } from './Viewport';

async function makeThumbnail(): Promise<string | undefined> {
  if (!hasRenderBridge()) return undefined;
  try {
    const blob = await renderPNG(1);
    const bmp = await createImageBitmap(blob);
    const w = 320;
    const h = Math.round((bmp.height / bmp.width) * w);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
    return c.toDataURL('image/webp', 0.82);
  } catch {
    return undefined;
  }
}

function Rail({ vertical }: { vertical?: boolean }) {
  const category = useEditor((s) => s.category);
  const setCategory = useEditor((s) => s.setCategory);
  const workspace = useEditor((s) => s.workspace);
  const items = CATEGORIES.filter((c) => workspace === 'advanced' || BASIC_CATEGORIES.includes(c.id));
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
  const { lastAutosave } = useAutosave();
  const category = useEditor((s) => s.category);
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const markSaved = useEditor((s) => s.markSaved);
  const [focus, setFocus] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [storeKind, setStoreKind] = useState<'local' | 'cloud'>('local');
  const [sheet, setSheet] = useState(false);
  const [history, setHistory] = useState(false);
  const [panelWidth, setPanelWidth] = useState(310);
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

  useEffect(() => { getProjectStore().then((s) => setStoreKind(s.kind)).catch(() => setStoreKind('local')); }, []);
  // Debug handle for automated UI tests (scripts/ui-check.mjs): only with ?debug in the URL.
  useEffect(() => {
    if (new URLSearchParams(location.search).has('debug')) (window as unknown as { __casestudio: unknown }).__casestudio = useEditor;
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setFocus(false); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      const { design, projectId } = useEditor.getState();
      const thumb = await makeThumbnail();
      let store = await getProjectStore();
      let id: string;
      try { id = await store.save(design, projectId, thumb); } catch (e) {
        store = localStore;
        id = await store.save(design, null, thumb);
        setToast(`Cloud save failed (${(e as Error).message}); saved in this browser.`);
      }
      markSaved(id);
      snapshot(id, design, { auto: true });
      setToast((t) => t ?? (store.kind === 'cloud' ? 'Saved to your account' : 'Saved in this browser'));
    } catch (e) {
      setToast(`Save failed: ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  }, [markSaved]);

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
  const panelMotion = { initial: { opacity: 0, x: -14 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -14 }, transition: spring };

  return (
    <div className="fixed inset-0 overflow-hidden">
      <Viewport />

      {/* top */}
      <AnimatePresence>
        {!focus && (
          <motion.div key="top" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} transition={spring} className="absolute inset-x-3 top-3 z-20">
            <TopBar onSave={save} saving={saving} storeKind={storeKind} lastAutosave={lastAutosave} onHistory={() => setHistory(true)} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* desktop sidebars */}
      <AnimatePresence>
        {!focus && (
          <motion.aside key="left" {...panelMotion} className="absolute bottom-[64px] left-3 top-[76px] z-10 hidden gap-2 lg:flex">
            <div className="glass flex max-h-full rounded-[var(--radius-glass)] p-1.5"><Rail vertical /></div>
            <div className="glass relative flex flex-col overflow-hidden rounded-[var(--radius-glass)]" style={{ width: panelWidth }}>
              <div role="separator" aria-orientation="vertical" aria-label="Resize panel" tabIndex={0} onPointerDown={startResize}
                onKeyDown={(e) => { if (e.key === 'ArrowRight') setPanelWidth((w) => Math.min(520, w + 20)); if (e.key === 'ArrowLeft') setPanelWidth((w) => Math.max(280, w - 20)); }}
                className="absolute inset-y-6 right-0 z-10 w-1.5 cursor-col-resize rounded-full hover:bg-[var(--color-accent)]/40 focus-visible:bg-[var(--color-accent)]/40" />
              <h2 className="px-5 pb-2 pt-4 text-[17px] font-semibold tracking-tight">{label}</h2>
              <div data-panel="category" className="scroll-thin flex-1 overflow-y-auto px-5 pb-5 pt-1"><CategoryPanel category={category} /></div>
            </div>
          </motion.aside>
        )}
        {!focus && (
          <motion.aside key="right" initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 14 }} transition={spring}
            className="glass absolute bottom-[64px] right-3 top-[76px] z-10 hidden w-[310px] flex-col overflow-hidden rounded-[var(--radius-glass)] lg:flex">
            <h2 className="px-5 pb-2 pt-4 text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">Properties</h2>
            <div data-panel="properties" className="scroll-thin flex-1 overflow-y-auto px-5 pb-5 pt-1"><PropertiesPanel /></div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* floating toolbar + status bar */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col items-center gap-2 lg:bottom-3">
        <ViewToolbar fullscreen={focus} onFullscreen={toggleFocus} className="pointer-events-auto mb-[118px] lg:mb-0 lg:-translate-y-14" />
      </div>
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
      {!focus && <Onboarding />}
      <AnimatePresence>
        {toast && (
          <motion.div key="toast" role="status" initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={spring}
            className="glass-strong absolute left-1/2 top-20 z-40 -translate-x-1/2 rounded-full px-4 py-2 text-[13px] font-medium">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
