'use client';
import { useEffect } from 'react';
import { useEditor } from '@/store/editor';
import { generateGeometry } from '@/services/geometryClient';

/**
 * Regenerates geometry in the worker whenever the design changes (debounced). Results are tagged with the
 * design revision they were built from; the store ignores results older than the geometry it already shows,
 * and `geometryRevision < designRevision` tells consumers (exports, 2D drawing) that the geometry is stale.
 */
export function useGeometry(delay = 60) {
  const design = useEditor((s) => s.design);
  const setGeometry = useEditor((s) => s.setGeometry);
  useEffect(() => {
    let cancelled = false;
    const revision = useEditor.getState().designRevision;
    setGeometry(null, 'working');
    const t = setTimeout(() => {
      generateGeometry(design)
        .then((r) => {
          if (!cancelled && r) setGeometry(r, 'idle', null, revision);
        })
        .catch((e: Error) => !cancelled && setGeometry(null, 'error', e.message));
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [design, delay, setGeometry]);
}
