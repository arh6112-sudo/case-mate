/**
 * Saving. One engine for the whole app keeps the open design stored, so no page has to think about it:
 *   signed in   the project in the account (services/cloudProjects.ts), shortly after every change
 *   guest       a project in this browser (services/projects.ts)
 * and in both cases a draft in the browser after every change, so a reload or a lost connection costs nothing.
 *
 * Rules: one save at a time and always of the newest design; a save names the revision it started from, so it can never
 * replace newer work from another device (status 'conflict': the user decides); "saved" is only shown after the store
 * confirmed it; opening another design first puts unsaved work away. Read-only designs (releaseReview) are never saved.
 */
import { create } from 'zustand';
import { newDesignId, type Design } from '@/types/design';
import { isCustomId, withPhone } from '@/data/registry';
import { createDefaultDesign } from '@/data/defaults';
import { clearDraft, heldKey, localStore, markTransferred, readDraft, transferred, writeDraft, type CloudLink } from '@/services/projects';
import { CloudError, createProject, deleteProject, getProject, headProject, saveThumbnail, transferId, updateProject } from '@/services/cloudProjects';
import { forgetAccountVersions, snapshot } from '@/services/history';
import { endSession } from '@/services/auth';
import { captureThumbnail } from '@/engine/rendering/thumbnail';
import { startAuth, useAuth } from './auth';
import { useEditor } from './editor';
import { can } from './release';

/**
 * idle: nothing to save yet · offline: kept in the browser, saved to the account later · signin: the session ended, the
 * user has to sign in again · conflict: changed elsewhere, the user has to decide
 */
export type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'signin' | 'conflict' | 'error' | 'readonly';

export interface Conflict { kind: 'changed' | 'deleted'; updatedAt: string | null }

interface SyncStore {
  status: SyncStatus;
  /** where the open design is stored */
  place: 'browser' | 'account';
  /** why saving failed */
  message: string | null;
  conflict: Conflict | null;
  /** short information to show once, e.g. that a newer version was loaded */
  notice: string | null;
  link: CloudLink | null;
}
export const useSync = create<SyncStore>(() => ({ status: 'idle', place: 'browser', message: null, conflict: null, notice: null, link: null }));
const set = useSync.setState;
const editor = () => useEditor.getState();
export const cloudLink = () => useSync.getState().link;

const DELAY = 1500, MAX_WAIT = 10_000, DRAFT_DELAY = 400, RETRY = [5_000, 15_000, 60_000];

let running = false;
/** the design as it was last stored in its project; the same object = nothing to save */
let stored: Design | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let draftTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let thumbTimer: ReturnType<typeof setTimeout> | null = null;
let firstChange = 0;
let failures = 0;
let thumbAt = 0;
let saving: Promise<void> | null = null;
/** set by the functions that open a project, read when the editor reports the new design */
let opening: { link: CloudLink | null; stored: boolean } | null = null;
/** newest revision of each project this page has saved */
const revisions = new Map<string, number>();

/** Written for a moment when somebody signs out, so that other tabs close the account's design as well. */
const SIGNED_OUT = 'casestudio.signedOut';

const unsaved = () => { const s = editor(); return !s.releaseReview && s.design !== stored; };
export const hasUnsavedWork = () => running && unsaved();
/** The open design is stored exactly as it is (no copy is needed to keep it). */
export const isStored = () => running && editor().design === stored && (!!cloudLink()?.created || !!editor().projectId);

function draft(): boolean {
  if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
  const s = editor();
  if (!running || s.releaseReview) return true; // what is only looked at must not replace the stored draft
  return writeDraft({ design: s.design, projectId: s.projectId, cloud: cloudLink(), dirty: unsaved() });
}

const stop = (t: ReturnType<typeof setTimeout> | null) => { if (t) clearTimeout(t); return null; };

function schedule() {
  const now = Date.now();
  if (!firstChange) firstChange = now;
  stop(timer);
  timer = setTimeout(() => void save(), Math.max(0, Math.min(DELAY, firstChange + MAX_WAIT - now)));
}

const settled = (status: SyncStatus, message: string | null = null) => set({ status, message, ...(status === 'conflict' ? {} : { conflict: null }) });

// ---------------------------------------------------------------- saving
/** One save of the newest design; changes made meanwhile are saved a little later. */
function save(force = false): Promise<void> {
  timer = stop(timer);
  if (!force && useSync.getState().status === 'conflict') return Promise.resolve(); // the user has to decide first
  return (saving ??= (async () => {
    firstChange = 0;
    try { if (await step(force) && unsaved()) schedule(); } finally { saving = null; }
  })());
}

/** Saves until nothing is left to save, or until saving is not possible. true = everything is stored. */
export async function flush(): Promise<boolean> {
  if (saving) await saving;
  for (let i = 0; i < 4 && unsaved() && useSync.getState().status !== 'conflict'; i++) {
    await save();
    if (['offline', 'signin', 'error'].includes(useSync.getState().status)) break;
  }
  return !unsaved();
}

/** true = stored */
async function step(force: boolean): Promise<boolean> {
  await startAuth();
  const s = editor();
  if (s.releaseReview || (!force && !unsaved())) return true;
  const { status: auth, user } = useAuth.getState();
  const link = cloudLink();
  const { design, loadId } = s;
  /** another design was opened while waiting: the answer belongs to the old one */
  const moved = () => editor().loadId !== loadId;
  const done = (projectId: string) => {
    failures = 0;
    stored = design;
    useEditor.setState({ projectId, savedAt: Date.now(), ...(editor().design === design ? { dirty: false } : {}) });
    draft();
    if (can('projects.history')) snapshot(projectId, design, { auto: true });
    pictureSoon();
    settled(unsaved() ? 'saving' : 'saved');
  };

  if (auth !== 'user' || !user) {
    if (link) { draft(); settled('signin'); return false; }
    set({ status: 'saving', message: null });
    try {
      const id = await localStore.save(design, s.projectId);
      if (moved()) return true;
      set({ place: 'browser' });
      done(id);
      return true;
    } catch {
      settled('error', 'The storage of this browser is full or switched off. Download the project file to keep your work.');
      return false;
    }
  }

  if (link && link.owner !== user.id) { hold(); return true; }
  if (useSync.getState().status !== 'offline') set({ status: 'saving', message: null });
  let next: CloudLink = link ?? { id: crypto.randomUUID(), owner: user.id, revision: 0, created: false };
  if (!link) { set({ link: next }); draft(); } // remembered before sending, so a repeated request cannot create two
  try {
    if (next.created) next = { ...next, revision: (await updateProject(next.id, design, next.revision)).revision };
    else {
      // a browser project becomes a project in the account; its original stays
      const origin = s.projectId && s.projectId !== next.id ? s.projectId : null;
      const made = await createProject(next.id, design, origin && !transferred()[origin] ? origin : null);
      if (made.id !== next.id) {
        // this browser project is in the account already, from an earlier transfer: that copy stays as it is
        const id = crypto.randomUUID();
        next = { ...next, id, created: true, revision: (await createProject(id, design)).revision };
      } else {
        // a repeated request may have found an older version of itself
        next = { ...next, created: true, revision: link ? (await updateProject(next.id, design, made.revision)).revision : made.revision };
      }
      if (origin) markTransferred(origin, next.id);
    }
    revisions.set(next.id, next.revision);
  } catch (e) {
    if (moved()) return true; // opened() puts the old design away
    draft();
    failed(e);
    return false;
  }
  if (moved()) return true;
  set({ link: next, place: 'account' });
  done(next.id);
  return true;
}

function failed(e: unknown) {
  const kind = e instanceof CloudError ? e.kind : 'failed';
  if (kind === 'conflict' || kind === 'gone') {
    set({ status: 'conflict', message: null, conflict: { kind: kind === 'gone' ? 'deleted' : 'changed', updatedAt: null } });
    const id = cloudLink()?.id;
    if (id && kind === 'conflict') void headProject(id).then((h) => { if (h && useSync.getState().conflict) set({ conflict: { kind: 'changed', updatedAt: h.updatedAt } }); }, () => { /* the date is only information */ });
    return;
  }
  if (kind === 'signed-out') { settled('signin'); return; }
  settled(kind === 'offline' ? 'offline' : 'error', e instanceof CloudError ? e.message : 'Your design could not be saved.');
  if (kind === 'limit' || kind === 'too-large' || kind === 'unavailable') return; // trying again does not help
  stop(retryTimer);
  retryTimer = setTimeout(() => void save(), RETRY[Math.min(failures++, RETRY.length - 1)]);
}

/** Stores the last changes of a design that is no longer open: in its project, or else as a copy in this browser. */
async function putAway(design: Design, link: CloudLink | null, projectId: string | null) {
  try {
    if (saving) await saving; // it may be saving exactly this
    const user = useAuth.getState().user;
    if (link && user?.id === link.owner) {
      const revision = revisions.get(link.id) ?? (link.created ? link.revision : null);
      if (revision === null) await createProject(link.id, design);
      else await updateProject(link.id, design, revision);
      return;
    }
    if (!link && user) {
      const made = await createProject(crypto.randomUUID(), design, projectId && !transferred()[projectId] ? projectId : null);
      if (projectId) markTransferred(projectId, made.id);
      return;
    }
    if (!link) { await localStore.save(design, projectId); return; }
  } catch { /* below */ }
  try {
    await localStore.save({ ...design, id: newDesignId(), name: `${design.name} (not synchronized)` }, null);
    set({ notice: `The last changes to “${design.name}” did not reach your account. A copy is stored in this browser, under My Designs.` });
  } catch { set({ notice: `The last changes to “${design.name}” could not be saved.` }); }
}

// ---------------------------------------------------------------- preview pictures
function pictureSoon() {
  stop(thumbTimer);
  thumbTimer = setTimeout(() => void picture(), Date.now() - thumbAt > 30_000 ? 1_500 : 15_000);
}
const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });
/** Never disturbs saving: without a picture the library shows a placeholder. */
async function picture() {
  const s = editor(), link = cloudLink();
  if (!s.projectId || s.design !== stored) return;
  if (s.geometryRevision < s.designRevision || s.geometryStatus === 'working') { thumbTimer = setTimeout(() => void picture(), 2_000); return; }
  const { loadId, projectId } = s;
  const blob = await captureThumbnail();
  if (!blob || editor().loadId !== loadId) return;
  thumbAt = Date.now();
  try {
    if (link?.created && useAuth.getState().user?.id === link.owner) await saveThumbnail(link.id, blob);
    else if (!link) await localStore.setThumbnail(projectId, await dataUrl(blob));
  } catch { /* next time */ }
}

// ---------------------------------------------------------------- opening designs
/** Puts a design into the editor together with where it is stored. */
function show(design: Design, projectId: string | null, link: CloudLink | null, isSaved: boolean) {
  const whole = withPhone(design);
  if (whole.phoneId !== design.phoneId) {
    // the measurements of its custom phone are lost: work goes on in a COPY, so the stored original is never overwritten
    if (!projectId && !link) void localStore.save(design, null).catch(() => {}); // it was only a draft: keep it as a project
    design = { ...whole, id: newDesignId(), name: `${design.name} (repaired)`.slice(0, 120) };
    // stored with the first change, like a template: looking at a damaged design again and again does not pile up copies
    projectId = null; link = null; isSaved = true;
    set({ notice: 'This design had lost the measurements of its custom phone. A repaired copy for a listed phone is open and is saved with your first change. The original stays unchanged under My Designs.' });
  }
  opening = { link, stored: isSaved };
  editor().load(design, projectId);
}

/** The editor has loaded another design (through show(), or any other editor().load()). */
function opened(before: ReturnType<typeof editor>) {
  if (!before.releaseReview && before.design !== stored) void putAway(before.design, cloudLink(), before.projectId);
  const how = opening ?? { link: null, stored: true };
  opening = null;
  timer = stop(timer); retryTimer = stop(retryTimer); thumbTimer = stop(thumbTimer);
  firstChange = 0; failures = 0; thumbAt = 0;
  const s = editor();
  stored = how.stored ? s.design : null;
  set({ link: how.link, conflict: null, message: null, place: how.link ? 'account' : 'browser', status: s.releaseReview ? 'readonly' : !how.stored ? 'saving' : s.projectId ? 'saved' : 'idle' });
  draft();
  if (unsaved()) schedule();
}

/** Starts the engine and continues with what was open last. Called by every page that shows or opens a design. */
export function startSync(): void {
  if (running || typeof window === 'undefined') return;
  running = true;
  stored = editor().design;
  useEditor.subscribe((s, p) => {
    if (s.loadId !== p.loadId) { opened(p); return; }
    if (s.releaseReview !== p.releaseReview) {
      if (s.releaseReview) settled('readonly');
      else { settled(unsaved() ? 'saving' : s.projectId ? 'saved' : 'idle'); if (unsaved()) schedule(); }
    }
    if (s.design === p.design || !unsaved()) return;
    if (['idle', 'saved'].includes(useSync.getState().status)) set({ status: 'saving' });
    draftTimer ??= setTimeout(draft, DRAFT_DELAY);
    schedule();
  });
  useAuth.subscribe((s, p) => { if (s.status !== p.status || s.user?.id !== p.user?.id) void reconcile(); });
  window.addEventListener('online', () => { void reconcile(); });
  window.addEventListener('offline', () => { if (cloudLink() && unsaved()) settled('offline'); });
  window.addEventListener('focus', () => { void reconcile(); });
  window.addEventListener('storage', (e) => {
    if (e.key !== SIGNED_OUT || !e.newValue || cloudLink()?.owner !== e.newValue || unsaved()) return;
    stored = editor().design;
    show(createDefaultDesign(), null, null, true);
  });
  window.addEventListener('pagehide', draft);
  window.addEventListener('beforeunload', (e) => {
    const kept = draft();
    // guests' work is in the browser already; work for the account is only complete once the server has it
    if (unsaved() && (!kept || useAuth.getState().status === 'user')) e.preventDefault();
  });

  const d = readDraft();
  if (d) {
    show(d.design, d.projectId, d.cloud, !d.dirty);
    if (d.dirty) useEditor.setState({ dirty: true });
  }
  void startAuth().then(() => reconcile());
}

let checking: Promise<void> | null = null;
let checkedAt = 0;
/** Brings the open design and the account together: after the start, sign-in, reconnecting and returning to the tab. */
function reconcile(): Promise<void> {
  return (checking ??= match().finally(() => { checking = null; }));
}
async function match(): Promise<void> {
  const { user, status: auth } = useAuth.getState();
  const { link, status } = useSync.getState();
  if (auth === 'loading') return;
  if (user && link && link.owner !== user.id) hold();
  else if (editor().releaseReview) return;
  if (user && !cloudLink() && !unsaved()) {
    const held = readDraft(heldKey(user.id));
    if (held) {
      clearDraft(heldKey(user.id));
      show(held.design, held.projectId, held.cloud, !held.dirty);
      if (held.dirty) { useEditor.setState({ dirty: true }); await flush(); }
      set({ notice: 'Your unfinished work from last time is open again.' });
      return;
    }
  }
  const now = cloudLink();
  if (!now) { if (unsaved()) await save(); return; }
  if (!user) { settled('signin'); return; }
  if (status === 'conflict') return;
  if (unsaved()) { await save(); return; }
  if (!now.created || Date.now() - checkedAt < 10_000) { if (status === 'signin') settled('saved'); return; }
  checkedAt = Date.now();
  const { loadId } = editor();
  try {
    const head = await headProject(now.id);
    if (editor().loadId !== loadId || unsaved()) return;
    if (!head) { failed(new CloudError('gone')); return; }
    if (head.revision > now.revision && head.revision > (revisions.get(now.id) ?? 0)) {
      await openCloud(now.id);
      set({ notice: 'This project was changed on another device. The newest version is open.' });
    } else settled('saved');
  } catch (e) { if (e instanceof CloudError && e.kind === 'offline') settled('offline'); }
}

/** Somebody else signed in: the open design belongs to another account and is kept for that account only. */
function hold() {
  const link = cloudLink();
  const s = editor();
  if (link && unsaved()) writeDraft({ design: s.design, projectId: s.projectId, cloud: link, dirty: true }, heldKey(link.owner));
  stored = s.design; // nothing more to put away
  show(createDefaultDesign(), null, null, true);
}

// ---------------------------------------------------------------- what the interface calls
/** Opens a project of the account in its newest version. */
export async function openCloud(id: string): Promise<void> {
  startSync();
  if (cloudLink()?.id === id && unsaved() && !(await flush())) return; // it is open, with changes that still have to be saved
  const p = await getProject(id);
  const owner = useAuth.getState().user?.id;
  if (!owner) throw new CloudError('signed-out');
  revisions.set(id, p.revision);
  show(p.design, id, { id, owner, revision: p.revision, created: true }, true);
}

export async function openLocal(id: string): Promise<void> {
  startSync();
  if (!cloudLink() && editor().projectId === id) { await flush(); return; }
  const d = await localStore.get(id);
  if (!d) throw new CloudError('unreadable');
  show(d, id, null, true);
}

/** Opens a design that is not a project yet (template, new design, imported file). It is stored with the first change. */
export function openUnsaved(design: Design) {
  startSync();
  show(design, null, null, true);
}

/**
 * Before the open design is replaced: stores its last changes. false = they could not be stored where they belong (offline, full
 * storage, signed out, changed elsewhere); the interface then asks before it goes on.
 */
export async function readyToReplace(): Promise<boolean> {
  startSync();
  if (!unsaved()) return useSync.getState().status !== 'conflict';
  return useSync.getState().status !== 'conflict' && flush();
}

/** An empty design with the same material and printer, and the same phone when it is a listed one. */
const freshLike = (d: Design) => createDefaultDesign({ ...(d.phone || isCustomId(d.phoneId) ? {} : { phoneId: d.phoneId }), materialId: d.materialId, printerId: d.printerId });

export function newDesign() {
  startSync();
  openUnsaved(freshLike(editor().design));
}

/** The Save button: stores the design even if nothing was changed, and refreshes its picture. */
export async function saveNow(): Promise<boolean> {
  startSync();
  if (editor().releaseReview || useSync.getState().status === 'conflict') return false;
  await flush();
  const { link, status } = useSync.getState();
  // an unchanged template, or a browser project of somebody who has signed in since
  if (status !== 'error' && status !== 'offline' && (!editor().projectId || (!link && useAuth.getState().status === 'user'))) await save(true);
  thumbAt = 0; pictureSoon();
  return useSync.getState().status === 'saved';
}

/** Stores the design under a new name as a separate project and continues with that one. */
export async function saveAs(name: string): Promise<boolean> {
  startSync();
  if (editor().releaseReview) return false;
  if (useSync.getState().status === 'conflict') stored = editor().design; // these changes move into the copy
  else await flush(); // the original keeps its latest changes
  show({ ...editor().design, id: newDesignId(), name: name.trim().slice(0, 120) || 'Untitled case' }, null, null, false);
  useEditor.setState({ dirty: true });
  return flush();
}

export function rename(name: string) { editor().update((d) => ({ ...d, name: name.trim().slice(0, 120) || 'Untitled case' })); }

/** Deletes the open project (after the interface asked) and starts a new design. */
export async function deleteOpen(): Promise<void> {
  timer = stop(timer);
  if (saving) await saving;
  const link = cloudLink();
  const { projectId, design } = editor();
  if (link?.created) await deleteProject(link.id);
  else if (!link && projectId) await localStore.remove(projectId);
  stored = editor().design; // nothing to put away: it was deleted on purpose
  show(freshLike(design), null, null, true);
}

/** Is this project open in the editor? Then the library changes it through the functions above. */
export const isOpen = (id: string) => running && (cloudLink() ? cloudLink()!.id === id : editor().projectId === id);

/** 'copy': my version becomes a new project · 'theirs': open the newest version, drop mine · 'mine': replace the newest version */
export async function resolveConflict(choice: 'copy' | 'theirs' | 'mine'): Promise<void> {
  const { link, conflict } = useSync.getState();
  if (!link || !conflict) return;
  if (conflict.kind === 'deleted') {
    if (choice === 'theirs') { stored = editor().design; show(createDefaultDesign(), null, null, true); } else await saveAs(editor().design.name);
    return;
  }
  if (choice === 'copy') { await saveAs(`${editor().design.name} (my version)`); return; }
  if (choice === 'theirs') {
    const p = await getProject(link.id);
    stored = editor().design;
    revisions.set(link.id, p.revision);
    show(p.design, link.id, { ...link, revision: p.revision }, true);
    return;
  }
  const head = await headProject(link.id);
  if (!head) { failed(new CloudError('gone')); return; }
  set({ link: { ...link, revision: head.revision }, conflict: null, status: 'saving' });
  await save(true);
}

/** Copies browser projects into the account. Safe to repeat; the originals stay in the browser. */
export async function transferLocal(ids: string[], onProgress?: (done: number) => void): Promise<{ copied: number; failed: string[] }> {
  const out = { copied: 0, failed: [] as string[] };
  const index = await localStore.list();
  for (const id of ids) {
    const meta = index.find((m) => m.id === id);
    try {
      const design = await localStore.get(id);
      if (!design) throw new CloudError('unreadable');
      const owner = useAuth.getState().user?.id;
      if (!owner) throw new CloudError('signed-out');
      const made = await createProject(await transferId(owner, id), design, id);
      markTransferred(id, made.id);
      out.copied++;
      if (meta?.thumbnail?.startsWith('data:image/')) await fetch(meta.thumbnail).then((r) => r.blob()).then((b) => saveThumbnail(made.id, b)).catch(() => { /* drawn again when opened */ });
    } catch (e) {
      if (e instanceof CloudError && ['offline', 'signed-out', 'unavailable', 'limit'].includes(e.kind)) throw e;
      out.failed.push(meta?.name ?? id);
    }
    onProgress?.(out.copied);
  }
  return out;
}

/** Is everything in the account? If not, the interface asks before signing out. */
export async function readyToSignOut(): Promise<boolean> {
  startSync(); // also on pages that do not show the design: the stored draft may hold unsaved work
  if (!cloudLink()) return true;
  return Promise.race([flush(), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))]);
}

/** Signs out on this device and closes the account's design, so the next person at this computer does not see it. */
export async function signOut(): Promise<void> {
  startSync();
  const link = cloudLink();
  if (link) {
    if (unsaved()) await putAway(editor().design, { ...link, owner: '' }, null); // a copy in this browser
    stored = editor().design;
    show(createDefaultDesign(), null, null, true);
    try { localStorage.setItem(SIGNED_OUT, link.owner); localStorage.removeItem(SIGNED_OUT); } catch { /* other tabs ask to sign in again */ }
  }
  forgetAccountVersions();
  await endSession();
}

/** The account no longer exists: close its design and store nothing of it. Called before the session ends. */
export function accountDeleted(): void {
  startSync();
  forgetAccountVersions();
  if (!cloudLink()) return;
  stored = editor().design;
  show(createDefaultDesign(), null, null, true);
}

/** Removes everything CASEVO keeps in this browser. The page has to be reloaded afterwards. */
export async function eraseBrowser(): Promise<void> {
  if (cloudLink() && !(await readyToSignOut())) throw new CloudError('offline');
  running = false; // nothing is written back while the page closes
  timer = stop(timer); draftTimer = stop(draftTimer); retryTimer = stop(retryTimer); thumbTimer = stop(thumbTimer);
  stored = editor().design;
  Object.keys(localStorage).filter((k) => k.startsWith('casestudio.')).forEach((k) => localStorage.removeItem(k));
}
