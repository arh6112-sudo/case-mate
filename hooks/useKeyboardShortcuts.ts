'use client';
import { useEffect } from 'react';
import { useEditor } from '@/store/editor';

/**
 * Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z / Ctrl+Y redo · Ctrl/Cmd+S save · Delete removes the selected layer
 * · Ctrl/Cmd+D duplicates it · Esc clears the selection · 1–4 camera presets · F fullscreen.
 */
export function useKeyboardShortcuts(onSave: () => void, onFullscreen: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      const s = useEditor.getState();
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); onSave(); return; }
      if (typing) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); s.redo(); return; }
      const sel = s.selection;
      if (sel?.kind === 'layer') {
        const layer = s.design.layers.find((l) => l.id === sel.id);
        if ((e.key === 'Delete' || e.key === 'Backspace') && layer && !layer.locked) { e.preventDefault(); s.removeLayer(sel.id); return; }
        if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); s.duplicateLayer(sel.id); return; }
        if (layer && !layer.locked && e.key.startsWith('Arrow')) {
          e.preventDefault();
          const step = e.shiftKey ? 5 : 0.5;
          const [u, v] = layer.position;
          const pos: [number, number] = e.key === 'ArrowLeft' ? [u - step, v] : e.key === 'ArrowRight' ? [u + step, v] : e.key === 'ArrowUp' ? [u, v + step] : [u, v - step];
          s.updateLayer(sel.id, { position: pos }, 'nudge');
          return;
        }
      }
      // selected camera opening (individual mode): arrows move the OPENING (never the hardware), guarded like any edit
      if (sel?.kind === 'feature' && sel.id.startsWith('cam:') && !sel.id.startsWith('cam:combined-') && s.design.camera?.adjust === 'individual' && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const cid = sel.id.slice(4);
        const step = e.shiftKey ? 0.5 : 0.05;
        const [u, v] = (s.design.camera.openings[cid]?.offset ?? [0, 0]) as [number, number];
        const next: [number, number] = e.key === 'ArrowLeft' ? [u - step, v] : e.key === 'ArrowRight' ? [u + step, v] : e.key === 'ArrowUp' ? [u, v + step] : [u, v - step];
        s.setValue(`camera.openings.${cid}.offset`, next.map((x) => Math.round(x * 1000) / 1000), `camera:${cid}:offset-key`);
        return;
      }
      if (e.key === 'Escape') s.select(null);
      if (e.key === '1') s.presetCamera('back');
      if (e.key === '2') s.presetCamera('front');
      if (e.key === '3') s.presetCamera('side');
      if (e.key === '4') s.presetCamera('three-quarter');
      if (e.key.toLowerCase() === 'f') onFullscreen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSave, onFullscreen]);
}
