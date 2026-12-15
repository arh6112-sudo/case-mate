/**
 * Projects in the user's account (supabase/migrations/001 and 006). Access is decided by row-level security in the
 * database, not here. A save names the revision it started from, so an old version can never replace a newer one.
 *
 * Until migration 006 is applied the table has no revisions and no private files. Saving works the same there: the time
 * of the last change (in ms) takes the place of the revision, and the picture is stored in the row.
 */
import { DESIGN_VERSION, designSchema, newDesignId, type Design } from '@/types/design';
import { getSupabase } from './supabase';
import { missing } from './auth';

export type CloudProblem = 'signed-out' | 'offline' | 'unavailable' | 'conflict' | 'gone' | 'newer-version' | 'unreadable' | 'limit' | 'too-large' | 'failed';
const TEXT: Record<CloudProblem, string> = {
  'signed-out': 'Your session has ended. Sign in again to save to your account.',
  offline: 'No connection to your account.',
  unavailable: 'Saving to your account is not set up on this site yet. Your design stays in this browser.',
  conflict: 'This project was changed on another device.',
  gone: 'This project no longer exists in your account.',
  'newer-version': 'This project was made with a newer version of CASEVO. Reload the page and try again.',
  unreadable: 'This project could not be read.',
  limit: 'Your account is full (500 projects). Delete projects you no longer need.',
  'too-large': 'This design is too large for your account. Remove or shrink pictures and try again.',
  failed: 'Your account could not be reached. Please try again.',
};
export class CloudError extends Error { constructor(public kind: CloudProblem) { super(TEXT[kind]); this.name = 'CloudError'; } }

interface PgError { message: string; code?: string; hint?: string | null }
function problem(e: PgError, status?: number): CloudError {
  if (missing(e)) return new CloudError('unavailable');
  if (status === 401 || e.code === 'PGRST301' || e.code === 'PGRST303' || e.code === '42501') return new CloudError('signed-out');
  if (status === 0 || /failed to fetch|networkerror|load failed|fetch failed|timeout/i.test(e.message)) return new CloudError('offline');
  if (e.hint === 'project-limit') return new CloudError('limit');
  if (status === 413 || (e.code === '23514' && /design_shape/.test(e.message))) return new CloudError('too-large');
  return new CloudError('failed');
}

function sb() {
  const c = getSupabase();
  if (!c) throw new CloudError('unavailable');
  return c;
}

let modern: Promise<boolean> | null = null;
/** Has migration 006 been applied? Asked once per page. */
function hasRevisions(): Promise<boolean> {
  return (modern ??= (async () => {
    const { error, status } = await sb().from('projects').select('revision').limit(1);
    if (!error) return true;
    if (error.code === '42703' || error.code === 'PGRST204') return false;
    throw problem(error, status);
  })().catch((e) => { modern = null; throw e; }));
}
/** No real revision is this large: it is the time of a save made before migration 006. */
const isTime = (revision: number) => revision > 1e11;
const ms = (updatedAt: string) => Date.parse(updatedAt);
const iso = (t: number) => new Date(t).toISOString();

const BUCKET = 'project-assets';
const NAME_MAX = 120;
/** The name column mirrors the name inside the design. */
export const rowName = (design: Pick<Design, 'name'>) => design.name.trim().slice(0, NAME_MAX) || 'Untitled case';

/** Same content, whatever the order of the keys (the database stores JSON in its own order). */
export function sameDesign(a: unknown, b: unknown): boolean {
  const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

export interface CloudMeta { id: string; name: string; revision: number; createdAt: string; updatedAt: string; phoneId: string; materialId: string; style: string | null; originId: string | null; thumbnail: string | null }
export interface CloudProject { id: string; revision: number; updatedAt: string; design: Design }
export interface SaveResult { revision: number; updatedAt: string }

/** Every project of the signed-in user, newest change first, with short-lived links to the private preview pictures. */
export async function listProjects(limit = 500): Promise<CloudMeta[]> {
  const c = sb();
  if (!(await hasRevisions())) {
    const { data, error, status } = await c.from('projects').select('id,name,created_at,updated_at,thumbnail,phoneId:design->>phoneId,materialId:design->>materialId,style:design->>style').order('updated_at', { ascending: false }).limit(limit);
    if (error) throw problem(error, status);
    return (data as unknown as Record<string, string | null>[]).map((r) => ({
      id: r.id!, name: r.name!, revision: ms(r.updated_at!), createdAt: r.created_at!, updatedAt: r.updated_at!, phoneId: r.phoneId ?? '', materialId: r.materialId ?? '', style: r.style, originId: null,
      thumbnail: r.thumbnail?.startsWith('data:image/') ? r.thumbnail : null,
    }));
  }
  const { data, error, status } = await c.from('projects').select('id,name,revision,created_at,updated_at,phone_id,material_id,style,origin_id,thumbnail_path,thumbnail').order('updated_at', { ascending: false }).limit(limit);
  if (error) throw problem(error, status);
  const paths = data.map((r) => r.thumbnail_path as string | null).filter((p): p is string => !!p);
  const links = new Map<string, string>();
  if (paths.length) {
    const signed = await c.storage.from(BUCKET).createSignedUrls(paths, 3600);
    for (const s of signed.data ?? []) if (s.path && s.signedUrl) links.set(s.path, s.signedUrl);
  }
  return data.map((r) => ({
    id: r.id, name: r.name, revision: r.revision, createdAt: r.created_at, updatedAt: r.updated_at, phoneId: r.phone_id ?? '', materialId: r.material_id ?? '', style: r.style, originId: r.origin_id,
    thumbnail: (r.thumbnail_path && links.get(r.thumbnail_path)) || (typeof r.thumbnail === 'string' && r.thumbnail.startsWith('data:image/') ? r.thumbnail : null),
  }));
}

export async function countProjects(): Promise<number> {
  const { count, error, status } = await sb().from('projects').select('id', { count: 'exact', head: true });
  if (error) throw problem(error, status);
  return count ?? 0;
}

async function row(id: string): Promise<{ design: unknown; revision: number; updatedAt: string; thumbnailPath: string | null; thumbnail?: string | null } | null> {
  if (!(await hasRevisions())) {
    const { data, error, status } = await sb().from('projects').select('design,updated_at,thumbnail').eq('id', id).maybeSingle();
    if (error) throw problem(error, status);
    return data ? { design: data.design, revision: ms(data.updated_at), updatedAt: data.updated_at, thumbnailPath: null, thumbnail: data.thumbnail } : null;
  }
  const { data, error, status } = await sb().from('projects').select('design,revision,updated_at,thumbnail_path').eq('id', id).maybeSingle();
  if (error) throw problem(error, status);
  return data ? { design: data.design, revision: data.revision, updatedAt: data.updated_at, thumbnailPath: data.thumbnail_path } : null;
}

/** The current revision, without the design; null = deleted (or never this user's). */
export async function headProject(id: string): Promise<SaveResult | null> {
  if (!(await hasRevisions())) {
    const { data, error, status } = await sb().from('projects').select('updated_at').eq('id', id).maybeSingle();
    if (error) throw problem(error, status);
    return data ? { revision: ms(data.updated_at), updatedAt: data.updated_at } : null;
  }
  const { data, error, status } = await sb().from('projects').select('revision,updated_at').eq('id', id).maybeSingle();
  if (error) throw problem(error, status);
  return data ? { revision: data.revision, updatedAt: data.updated_at } : null;
}

export async function getProject(id: string): Promise<CloudProject> {
  const r = await row(id);
  if (!r) throw new CloudError('gone');
  // a design from a newer app must not be opened and saved back with parts of it missing
  if (Number((r.design as { version?: unknown })?.version) > DESIGN_VERSION) throw new CloudError('newer-version');
  const parsed = designSchema.safeParse(r.design);
  if (!parsed.success) throw new CloudError('unreadable');
  return { id, revision: r.revision, updatedAt: r.updatedAt, design: parsed.data };
}

/**
 * Creates the project under an id chosen by the browser, so repeating the request after a lost answer finds the first one
 * instead of making a second. `originId`: the browser project it comes from; one browser project becomes at most one copy.
 */
export async function createProject(id: string, design: Design, originId: string | null = null): Promise<SaveResult & { id: string }> {
  const { data: session } = await sb().auth.getSession();
  const user_id = session.session?.user.id;
  if (!user_id) throw new CloudError('signed-out');
  if (!(await hasRevisions())) {
    const { data, error, status } = await sb().from('projects').insert({ id, user_id, name: rowName(design), design, updated_at: iso(Date.now()) }).select('id,updated_at').single();
    if (!error) return { id: data.id, revision: ms(data.updated_at), updatedAt: data.updated_at };
    const own = error.code === '23505' ? await headProject(id) : null;
    if (own) return { id, ...own };
    throw problem(error, status);
  }
  const { data, error, status } = await sb().from('projects').insert({ id, user_id, name: rowName(design), design, ...(originId ? { origin_id: originId } : {}) }).select('id,revision,updated_at').single();
  if (!error) return { id: data.id, revision: data.revision, updatedAt: data.updated_at };
  if (error.code !== '23505') throw problem(error, status);
  if (originId) {
    const { data: earlier } = await sb().from('projects').select('id,revision,updated_at').eq('origin_id', originId).maybeSingle();
    if (earlier) return { id: earlier.id, revision: earlier.revision, updatedAt: earlier.updated_at };
  }
  const own = await headProject(id);
  if (!own) throw new CloudError('failed');
  return { id, ...own };
}

/** Saves if the project is still at `base`; otherwise throws 'conflict' (or 'gone') and changes nothing. */
export async function updateProject(id: string, design: Design, base: number): Promise<SaveResult> {
  if (!(await hasRevisions())) {
    const { data, error, status } = await sb().from('projects').update({ name: rowName(design), design, updated_at: iso(Math.max(Date.now(), base + 1)) })
      .eq('id', id).gte('updated_at', iso(base)).lt('updated_at', iso(base + 1)).select('updated_at');
    if (error) throw problem(error, status);
    if (data.length) return { revision: ms(data[0].updated_at), updatedAt: data[0].updated_at };
  } else {
    if (isTime(base)) { // opened before migration 006 was applied
      const at = await headProject(id);
      base = at && ms(at.updatedAt) === base ? at.revision : 0;
    }
    const { data, error, status } = await sb().from('projects').update({ name: rowName(design), design }).eq('id', id).eq('revision', base).select('revision,updated_at');
    if (error) throw problem(error, status);
    if (data.length) return { revision: data[0].revision, updatedAt: data[0].updated_at };
  }
  const now = await row(id);
  if (!now) throw new CloudError('gone');
  // our own save, whose answer got lost
  if (sameDesign(now.design, design)) return { revision: now.revision, updatedAt: now.updatedAt };
  throw new CloudError('conflict');
}

/** Works on the stored document, so a project this version cannot fully read keeps everything it has. */
export async function renameProject(id: string, name: string): Promise<SaveResult> {
  const r = await row(id);
  if (!r) throw new CloudError('gone');
  return updateProject(id, { ...(r.design as Design), name: name.trim().slice(0, NAME_MAX) || 'Untitled case' }, r.revision);
}

export async function duplicateProject(id: string, name: string): Promise<string> {
  const r = await row(id);
  if (!r) throw new CloudError('gone');
  const copy = await createProject(crypto.randomUUID(), { ...(r.design as Design), id: newDesignId(), name });
  if (r.thumbnail) await sb().from('projects').update({ thumbnail: r.thumbnail }).eq('id', copy.id);
  else if (r.thumbnailPath) {
    const { data } = await sb().storage.from(BUCKET).download(r.thumbnailPath);
    if (data) await saveThumbnail(copy.id, data).catch(() => { /* drawn again when the project is opened */ });
  }
  return copy.id;
}

export async function deleteProject(id: string): Promise<void> {
  const { data: session } = await sb().auth.getSession();
  const uid = session.session?.user.id;
  if (!uid) throw new CloudError('signed-out');
  // the picture first: a project without a picture is harmless, a picture without its project would stay behind
  if (await hasRevisions()) {
    const { data: files } = await sb().storage.from(BUCKET).list(`${uid}/${id}`, { limit: 100 });
    if (files?.length) await sb().storage.from(BUCKET).remove(files.map((f) => `${uid}/${id}/${f.name}`));
  }
  const { error, status } = await sb().from('projects').delete().eq('id', id);
  if (error) throw problem(error, status);
}

/**
 * The id under which a browser project is copied into this account: always the same, so repeating a copy finds the first
 * one, also when its answer was lost.
 */
export async function transferId(userId: string, originId: string): Promise<string> {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}/${originId}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });

/** Stores the preview picture in the private bucket (before migration 006: in the project's own row). */
export async function saveThumbnail(id: string, picture: Blob): Promise<void> {
  const { data: session } = await sb().auth.getSession();
  const uid = session.session?.user.id;
  if (!uid) throw new CloudError('signed-out');
  if (!(await hasRevisions())) {
    const thumbnail = await dataUrl(picture);
    const { error, status } = thumbnail.length < 400_000 ? await sb().from('projects').update({ thumbnail }).eq('id', id) : { error: null, status: 200 };
    if (error) throw problem(error, status);
    return;
  }
  const path = `${uid}/${id}/thumb.webp`;
  const up = await sb().storage.from(BUCKET).upload(path, picture, { upsert: true, contentType: picture.type || 'image/webp', cacheControl: '60' });
  if (up.error) throw new CloudError('failed');
  const { error, status } = await sb().from('projects').update({ thumbnail_path: path }).eq('id', id).is('thumbnail_path', null);
  if (error) throw problem(error, status);
}
