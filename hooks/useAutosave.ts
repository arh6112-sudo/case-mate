'use client';
import { useEffect, useRef, useState } from 'react';
import { useEditor } from '@/store/editor';
import { readAutosave, readAutosaveProjectId, writeAutosave } from '@/services/projects';
import { snapshot } from '@/services/history';
import { loadRelease } from '@/store/release';

/** Restores the last session on mount and autosaves the working design locally (debounced). */
export function useAutosave() {
  const design = useEditor((s) => s.design);
  const projectId = useEditor((s) => s.projectId);
  const load = useEditor((s) => s.load);
  const [restored, setRestored] = useState(false);
  const [lastAutosave, setLastAutosave] = useState<number | null>(null);
  const first = useRef(true);

  useEffect(() => {
    let live = true;
    // the authorized release state decides whether a stored design opens for editing or read-only, so wait for it
    void loadRelease().then(() => {
      if (!live) return;
      if (sessionStorage.getItem('casestudio.open')) {
        sessionStorage.removeItem('casestudio.open');
      } else {
        const d = readAutosave();
        if (d) load(d, readAutosaveProjectId());
      }
      useEditor.getState().recheckRelease();
      setRestored(true);
    });
    return () => { live = false; };
  }, [load]);

  useEffect(() => {
    if (!restored) return;
    if (first.current) { first.current = false; return; }
    if (useEditor.getState().releaseReview) return; // read-only: the stored original must not be replaced
    const t = setTimeout(() => {
      if (writeAutosave(design, projectId)) setLastAutosave(Date.now());
      snapshot(projectId ?? 'draft', design, { auto: true }); // rate-limited: at most one automatic snapshot every 3 minutes
    }, 800);
    return () => clearTimeout(t);
  }, [design, projectId, restored]);

  return { restored, lastAutosave };
}
