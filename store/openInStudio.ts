'use client';
/**
 * Hand a design to the studio from another page. The studio's autosave restore is skipped once
 * (sessionStorage flag) so the handed-over design is not overwritten by the previous session.
 */
import type { Design } from '@/types/design';
import { useEditor } from './editor';
import { readAutosave, readAutosaveProjectId } from '@/services/projects';

/** The design the user is currently working on (store if already active, otherwise the autosave). */
export function currentDesign(): { design: Design; projectId: string | null } {
  const s = useEditor.getState();
  if (s.dirty || s.past.length || s.projectId) return { design: s.design, projectId: s.projectId };
  const saved = readAutosave();
  return saved ? { design: saved, projectId: readAutosaveProjectId() } : { design: s.design, projectId: s.projectId };
}

export function openInStudio(design: Design, projectId: string | null = null) {
  useEditor.getState().load(design, projectId);
  try { sessionStorage.setItem('casestudio.open', '1'); } catch { /* ignore */ }
}

/** Apply a change to the working design (e.g. pick a printer from the library) and open it. */
export function modifyAndOpen(fn: (d: Design) => Design) {
  const { design, projectId } = currentDesign();
  openInStudio(fn(design), projectId);
}
