/**
 * Projects in this browser (localStorage): all projects of people without an account, and the draft of the open design for
 * everybody. Projects in an account: services/cloudProjects.ts. What is saved where, and when: store/sync.ts.
 */
import { designSchema, type Design } from '@/types/design';

export interface ProjectMeta {
  id: string;
  /** missing in projects saved before 2026-12-14 */
  createdAt?: string;
  name: string;
  updatedAt: string;
  phoneId: string;
  materialId: string;
  thumbnail?: string;
}

export interface ProjectStore {
  list(): Promise<ProjectMeta[]>;
  get(id: string): Promise<Design | null>;
  save(design: Design, id?: string | null, thumbnail?: string): Promise<string>;
  remove(id: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  setThumbnail(id: string, thumbnail: string): Promise<void>;
}

const INDEX = 'casestudio.projects';
const KEY = (id: string) => `casestudio.project.${id}`;
export const AUTOSAVE_KEY = 'casestudio.autosave';

function readIndex(): ProjectMeta[] {
  try {
    return JSON.parse(localStorage.getItem(INDEX) ?? '[]');
  } catch {
    return [];
  }
}

export const localStore: ProjectStore = {
  async list() {
    return readIndex().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async get(id) {
    try {
      const raw = localStorage.getItem(KEY(id));
      if (!raw) return null;
      const r = designSchema.safeParse(JSON.parse(raw));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  },
  async save(design, id, thumbnail) {
    const pid = id ?? `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    localStorage.setItem(KEY(pid), JSON.stringify(design));
    const index = readIndex().filter((p) => p.id !== pid);
    const prev = readIndex().find((p) => p.id === pid);
    const now = new Date().toISOString();
    const meta: ProjectMeta = { id: pid, name: design.name, createdAt: prev ? prev.createdAt : now, updatedAt: now, phoneId: design.phoneId, materialId: design.materialId, thumbnail };
    localStorage.setItem(INDEX, JSON.stringify([{ ...meta, thumbnail: thumbnail ?? prev?.thumbnail }, ...index]));
    return pid;
  },
  async remove(id) {
    localStorage.removeItem(KEY(id));
    localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((p) => p.id !== id)));
  },
  async rename(id, name) {
    // the stored document is changed as it is, so nothing this version does not know is lost
    const raw = localStorage.getItem(KEY(id));
    if (!raw) throw new Error('This project no longer exists in this browser.');
    localStorage.setItem(KEY(id), JSON.stringify({ ...JSON.parse(raw), name }));
    localStorage.setItem(INDEX, JSON.stringify(readIndex().map((p) => (p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p))));
  },
  async setThumbnail(id, thumbnail) {
    localStorage.setItem(INDEX, JSON.stringify(readIndex().map((p) => (p.id === id ? { ...p, thumbnail } : p))));
  },
};

// ---------------------------------------------------------------- browser projects that were copied to an account
const TRANSFERRED = 'casestudio.transferred';
/** browser project id → project in the account. The browser originals stay until the user deletes them. */
export function transferred(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(TRANSFERRED) ?? '{}'); } catch { return {}; }
}
export function markTransferred(localId: string, cloudId: string) {
  try { localStorage.setItem(TRANSFERRED, JSON.stringify({ ...transferred(), [localId]: cloudId })); } catch { /* the database refuses a second copy anyway */ }
}

// ---------------------------------------------------------------- the open design
/** The project in the account that the open design belongs to. `created`: the server has confirmed that it exists. */
export interface CloudLink { id: string; owner: string; revision: number; created: boolean }
/** What was open, so that a reload, a crash or a lost connection costs nothing. `dirty`: not yet stored as a project. */
export interface Draft { design: Design; projectId: string | null; cloud: CloudLink | null; dirty: boolean; at: number }

export function readDraft(key = AUTOSAVE_KEY): Draft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    const r = designSchema.safeParse(d.design);
    if (!r.success) return null;
    const cloud = d.cloud && typeof d.cloud.id === 'string' && typeof d.cloud.owner === 'string' && typeof d.cloud.revision === 'number' ? { ...d.cloud, created: d.cloud.created === true } : null;
    // drafts written before 2026-12-14 do not say which version of an account project they are: they become a project of their own
    const projectId = typeof d.projectId === 'string' && (cloud || d.projectId.startsWith('p_')) ? d.projectId : null;
    return { design: r.data, projectId, cloud, dirty: d.dirty ?? true, at: d.at ?? 0 };
  } catch {
    return null;
  }
}

export function writeDraft(d: Omit<Draft, 'at'>, key = AUTOSAVE_KEY): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ ...d, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}
export function clearDraft(key = AUTOSAVE_KEY) { try { localStorage.removeItem(key); } catch { /* ignore */ } }
/** Unsaved work of an account whose session ended, kept until that account signs in here again. */
export const heldKey = (owner: string) => `casestudio.held.${owner}`;
