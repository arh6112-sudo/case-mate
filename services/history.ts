/**
 * Persistent version history (not just undo/redo): automatic snapshots on save/autosave and named
 * versions, stored per project in this browser. Snapshots keep the full design document, so a version
 * can be restored or duplicated even after the app is upgraded (designs are migrated on parse).
 */
import { designSchema, type Design } from '@/types/design';

export interface Version {
  id: string;
  at: string;
  name: string | null;
  auto: boolean;
  phoneId: string;
  materialId: string;
  style: string;
  layers: number;
  design: unknown;
}

const KEY = (projectId: string) => `casestudio.history.${projectId}`;
const MAX_AUTO = 30;
const MIN_AUTO_GAP_MS = 3 * 60 * 1000;

export function listVersions(projectId: string): Version[] {
  try {
    return JSON.parse(localStorage.getItem(KEY(projectId)) ?? '[]');
  } catch {
    return [];
  }
}

function write(projectId: string, list: Version[]) {
  try {
    localStorage.setItem(KEY(projectId), JSON.stringify(list));
    return true;
  } catch {
    // storage full: drop the oldest automatic snapshots and retry once
    const trimmed = list.filter((v, i) => !v.auto || i < 10);
    try { localStorage.setItem(KEY(projectId), JSON.stringify(trimmed)); return true; } catch { return false; }
  }
}

export function snapshot(projectId: string, design: Design, opts: { name?: string; auto?: boolean } = {}): Version | null {
  const list = listVersions(projectId);
  const auto = opts.auto ?? !opts.name;
  if (auto && list[0]?.auto && Date.now() - Date.parse(list[0].at) < MIN_AUTO_GAP_MS) return null;
  if (auto && list[0] && JSON.stringify(list[0].design) === JSON.stringify(design)) return null;
  const v: Version = {
    id: `v_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    at: new Date().toISOString(),
    name: opts.name?.trim() || null,
    auto,
    phoneId: design.phoneId,
    materialId: design.materialId,
    style: design.style,
    layers: design.layers.length,
    design,
  };
  let next = [v, ...list];
  const autos = next.filter((x) => x.auto);
  if (autos.length > MAX_AUTO) {
    const drop = new Set(autos.slice(MAX_AUTO).map((x) => x.id));
    next = next.filter((x) => !drop.has(x.id));
  }
  return write(projectId, next) ? v : null;
}

export function restoreVersion(v: Version): Design | null {
  const r = designSchema.safeParse(v.design);
  return r.success ? r.data : null;
}

/** Versions of projects that belong to an account (their ids are UUIDs) leave this browser when the account signs out. */
export function forgetAccountVersions() {
  for (const k of Object.keys(localStorage)) if (/^casestudio\.history\.[0-9a-f]{8}-[0-9a-f]{4}-/.test(k)) localStorage.removeItem(k);
}

export function deleteVersion(projectId: string, id: string) {
  write(projectId, listVersions(projectId).filter((v) => v.id !== id));
}

export function renameVersion(projectId: string, id: string, name: string) {
  write(projectId, listVersions(projectId).map((v) => (v.id === id ? { ...v, name: name.trim() || null, auto: false } : v)));
}

/** Differences in key metadata between two versions (for the compare view). */
export function compareVersions(a: Version, b: Version): string[] {
  const out: string[] = [];
  const da = designSchema.safeParse(a.design), db = designSchema.safeParse(b.design);
  if (!da.success || !db.success) return ['One of the versions could not be read.'];
  const x = da.data, y = db.data;
  if (x.phoneId !== y.phoneId) out.push(`Phone: ${x.phoneId} → ${y.phoneId}`);
  if (x.materialId !== y.materialId) out.push(`Material: ${x.materialId} → ${y.materialId}`);
  if (x.style !== y.style) out.push(`Style: ${x.style} → ${y.style}`);
  if (x.printerId !== y.printerId) out.push(`Printer: ${x.printerId ?? 'none'} → ${y.printerId ?? 'none'}`);
  for (const k of Object.keys(x.params) as (keyof typeof x.params)[]) if (x.params[k] !== y.params[k]) out.push(`${k}: ${x.params[k]} → ${y.params[k]}`);
  for (const k of Object.keys(x.fit) as (keyof typeof x.fit)[]) if (x.fit[k] !== y.fit[k]) out.push(`fit.${k}: ${x.fit[k]} → ${y.fit[k]}`);
  if (JSON.stringify(x.construction) !== JSON.stringify(y.construction)) out.push('Construction settings changed');
  if (JSON.stringify(x.appearance) !== JSON.stringify(y.appearance)) out.push('Colours / finish changed');
  if (x.layers.length !== y.layers.length) out.push(`Layers: ${x.layers.length} → ${y.layers.length}`);
  else if (JSON.stringify(x.layers) !== JSON.stringify(y.layers)) out.push('Layer content changed');
  return out.length ? out : ['No differences'];
}
