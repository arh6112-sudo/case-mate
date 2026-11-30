'use client';
import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useEditor } from '@/store/editor';
import { useGeometry } from '@/hooks/useGeometry';
import { useAutosave } from '@/hooks/useAutosave';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { getProjectStore, localStore } from '@/services/projects';
import { renderPNG, hasRenderBridge } from '@/engine/rendering/bridge';
import { IconButton, cx, spring } from '@/components/glass-ui';
import { TopBar } from '@/components/navigation/TopBar';
import { ViewToolbar } from '@/components/toolbar/ViewToolbar';
import { StatusBar } from '@/components/toolbar/StatusBar';
import { CATEGORIES, CategoryPanel } from '@/components/panels/CategoryPanels';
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
  return (
    <nav aria-label="Customisation categories" className={cx('flex gap-0.5', vertical ? 'flex-col' : 'scroll-thin overflow-x-auto')}>
      {CATEGORIES.map(({ id, label, icon: Icon }) => {
        const active = category === id;
        return (
          <button key={id} onClick={() => setCategory(id)} aria-current={active}
            className={cx('relative flex shrink-0 flex-col items-center gap-0.5 rounded-2xl px-2 py-2 text-[10px] font-medium transition-colors', vertical ? 'w-[60px]' : 'w-[62px]', active ? 'text-[var(--ink)]' : 'ink-3 hover:text-[var(--ink-2)]')}>
            {active && <motion.span layoutId={vertical ? 'rail-v' : 'rail-h'} transition={spring} className="absolute inset-0 -z-10 rounded-2xl bg-[var(--field-hover)]" />}
            <Icon size={19} strokeWidth={1.6} />
            {label}
          </button>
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
  const label = CATEGORIES.find((c) => c.id === category)?.label;
  const panelMotion = { initial: { opacity: 0, x: -14 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -14 }, transition: spring };

  return (
    <div className="fixed inset-0 overflow-hidden">
      <Viewport />

      {/* top */}
      <AnimatePresence>
        {!focus && (
          <motion.div key="top" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} transition={spring} className="absolute inset-x-3 top-3 z-20">
            <TopBar onSave={save} saving={saving} storeKind={storeKind} lastAutosave={lastAutosave} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* desktop sidebars */}
      <AnimatePresence>
        {!focus && (
          <motion.aside key="left" {...panelMotion} className="absolute bottom-[64px] left-3 top-[76px] z-10 hidden gap-2 lg:flex">
            <div className="glass rounded-[var(--radius-glass)] p-1.5"><Rail vertical /></div>
            <div className="glass flex w-[310px] flex-col overflow-hidden rounded-[var(--radius-glass)]">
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
      {!focus && <div className="absolute bottom-3 left-1/2 z-20 hidden w-[min(860px,calc(100vw-700px))] min-w-[420px] -translate-x-1/2 lg:block"><StatusBar /></div>}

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
