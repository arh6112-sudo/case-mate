'use client';
import { useEffect } from 'react';
import { useEditor } from '@/store/editor';
import { loadRelease } from '@/store/release';
import { startSync } from '@/store/sync';

/** Continues with the last open design and keeps it stored from then on (store/sync.ts). */
export function useAutosave() {
  useEffect(() => {
    let live = true;
    // the authorized release state decides whether a stored design opens for editing or read-only, so wait for it
    void loadRelease().then(() => {
      if (!live) return;
      startSync();
      useEditor.getState().recheckRelease();
    });
    return () => { live = false; };
  }, []);
}
