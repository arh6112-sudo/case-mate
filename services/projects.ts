/**
 * Project persistence. Local mode (default) stores projects in the browser's localStorage.
 * When Supabase is configured AND the user is signed in, projects are stored in the `projects` table
 * (see supabase/migrations). Both implement the same interface.
 */
import { designSchema, type Design } from '@/types/design';
import { getSupabase } from './supabase';

export interface ProjectMeta {
  id: string;
  name: string;
  updatedAt: string;
  phoneId: string;
  materialId: string;
  thumbnail?: string;
}

export interface ProjectStore {
  kind: 'local' | 'cloud';
  list(): Promise<ProjectMeta[]>;
  get(id: string): Promise<Design | null>;
  save(design: Design, id?: string | null, thumbnail?: string): Promise<string>;
  remove(id: string): Promise<void>;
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
  kind: 'local',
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
    const meta: ProjectMeta = { id: pid, name: design.name, updatedAt: new Date().toISOString(), phoneId: design.phoneId, materialId: design.materialId, thumbnail };
    const index = readIndex().filter((p) => p.id !== pid);
    const prev = readIndex().find((p) => p.id === pid);
    localStorage.setItem(INDEX, JSON.stringify([{ ...meta, thumbnail: thumbnail ?? prev?.thumbnail }, ...index]));
    return pid;
  },
  async remove(id) {
    localStorage.removeItem(KEY(id));
    localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((p) => p.id !== id)));
  },
};

function cloudStore(): ProjectStore | null {
  const sb = getSupabase();
  if (!sb) return null;
  return {
    kind: 'cloud',
    async list() {
      const { data, error } = await sb.from('projects').select('id,name,updated_at,design,thumbnail').order('updated_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r) => ({ id: r.id, name: r.name, updatedAt: r.updated_at, phoneId: r.design?.phoneId, materialId: r.design?.materialId, thumbnail: r.thumbnail ?? undefined }));
    },
    async get(id) {
      const { data, error } = await sb.from('projects').select('design').eq('id', id).single();
      if (error) return null;
      const r = designSchema.safeParse(data.design);
      return r.success ? r.data : null;
    },
    async save(design, id, thumbnail) {
      const { data: user } = await sb.auth.getUser();
      if (!user.user) throw new Error('Not signed in');
      const row = { name: design.name, design, thumbnail, user_id: user.user.id, updated_at: new Date().toISOString() };
      const q = id ? sb.from('projects').update(row).eq('id', id).select('id').single() : sb.from('projects').insert(row).select('id').single();
      const { data, error } = await q;
      if (error) throw error;
      return data.id as string;
    },
    async remove(id) {
      const { error } = await sb.from('projects').delete().eq('id', id);
      if (error) throw error;
    },
  };
}

/** Cloud store when configured and signed in; local store otherwise. */
export async function getProjectStore(): Promise<ProjectStore> {
  const sb = getSupabase();
  if (sb) {
    const { data } = await sb.auth.getSession();
    if (data.session) return cloudStore()!;
  }
  return localStore;
}

export function readAutosave(): Design | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const r = designSchema.safeParse(JSON.parse(raw).design);
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export function writeAutosave(design: Design, projectId: string | null) {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ design, projectId, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function readAutosaveProjectId(): string | null {
  try {
    return JSON.parse(localStorage.getItem(AUTOSAVE_KEY) ?? '{}').projectId ?? null;
  } catch {
    return null;
  }
}
