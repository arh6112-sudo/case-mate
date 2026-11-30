'use client';
import { useEffect } from 'react';
import { useEditor } from '@/store/editor';
import { generateGeometry } from '@/services/geometryClient';

/** Regenerates geometry in the worker whenever the design changes (debounced). */
export function useGeometry(delay = 60) {
  const design = useEditor((s) => s.design);
  const setGeometry = useEditor((s) => s.setGeometry);
  useEffect(() => {
    let cancelled = false;
    setGeometry(null, 'working');
    const t = setTimeout(() => {
      generateGeometry(design)
        .then((r) => {
          if (!cancelled && r) setGeometry(r, 'idle');
        })
        .catch((e: Error) => !cancelled && setGeometry(null, 'error', e.message));
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [design, delay, setGeometry]);
}
