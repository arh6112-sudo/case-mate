'use client';
/** Hand a design to the studio from another page. Unsaved work that was open is put away first (store/sync.ts). */
import type { Design } from '@/types/design';
import { useEditor } from './editor';
import { openUnsaved, startSync } from './sync';

/** The design the user is currently working on. */
export function currentDesign(): { design: Design; projectId: string | null } {
  startSync();
  const { design, projectId } = useEditor.getState();
  return { design, projectId };
}

/** Opens a design as a new, not yet stored one. */
export function openInStudio(design: Design) { openUnsaved(design); }

/** Apply a change to the working design (e.g. pick a printer from the library). It can be undone in the studio. */
export function modifyAndOpen(fn: (d: Design) => Design) {
  startSync();
  useEditor.getState().update(fn);
}
