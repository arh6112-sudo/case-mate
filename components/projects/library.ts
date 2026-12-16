/** One list of designs for the library and the dashboard: projects in the account and projects in this browser. */
import { localStore, transferred } from '@/services/projects';
import { deleteProject, duplicateProject, listProjects, renameProject } from '@/services/cloudProjects';
import { findMaterial, findPhone } from '@/data/registry';
import { newDesignId } from '@/types/design';
import { deleteOpen, flush, isOpen, openCloud, openLocal, rename } from '@/store/sync';

export interface LibraryItem { id: string; place: 'account' | 'browser'; name: string; createdAt: string; updatedAt: string; brand: string; phone: string; material: string; thumbnail: string | null }
export type SortKey = 'edited' | 'created' | 'name';
export interface Filters { search: string; brand: string; phone: string; material: string; sort: SortKey }
export const NO_FILTERS: Filters = { search: '', brand: '', phone: '', material: '', sort: 'edited' };

const describe = (phoneId: string, materialId: string) => {
  if (phoneId.startsWith('custom')) return { brand: 'Custom', phone: 'Custom phone', material: materialId ? findMaterial(materialId).name : '' };
  const p = phoneId ? findPhone(phoneId) : null;
  return { brand: p?.brand ?? '', phone: p?.model ?? '', material: materialId ? findMaterial(materialId).name : '' };
};

/** `all`: also those that were copied to an account (people without an account still see them). */
export async function localItems(all: boolean): Promise<LibraryItem[]> {
  const moved = transferred();
  return (await localStore.list()).filter((p) => all || !moved[p.id]).map((p) => ({
    id: p.id, place: 'browser' as const, name: p.name, createdAt: p.createdAt ?? p.updatedAt, updatedAt: p.updatedAt, thumbnail: p.thumbnail ?? null, ...describe(p.phoneId, p.materialId),
  }));
}
export async function accountItems(limit?: number): Promise<LibraryItem[]> {
  return (await listProjects(limit)).map((p) => ({ id: p.id, place: 'account' as const, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt, thumbnail: p.thumbnail, ...describe(p.phoneId, p.materialId) }));
}

export function applyFilters(items: LibraryItem[], f: Filters): LibraryItem[] {
  const words = f.search.toLowerCase().split(/\s+/).filter(Boolean);
  return items
    .filter((i) => (!f.brand || i.brand === f.brand) && (!f.phone || i.phone === f.phone) && (!f.material || i.material === f.material)
      && words.every((w) => `${i.name} ${i.brand} ${i.phone} ${i.material}`.toLowerCase().includes(w)))
    .sort((a, b) => (f.sort === 'name' ? a.name.localeCompare(b.name) : f.sort === 'created' ? Date.parse(b.createdAt) - Date.parse(a.createdAt) : Date.parse(b.updatedAt) - Date.parse(a.updatedAt)));
}

// ---------------------------------------------------------------- actions (a design that is open in the studio is changed there)
export const openItem = (i: LibraryItem) => (i.place === 'account' ? openCloud(i.id) : openLocal(i.id));

export async function renameItem(i: LibraryItem, name: string): Promise<void> {
  if (isOpen(i.id)) { rename(name); if (!(await flush())) throw new Error('The new name could not be saved yet. It is kept in this browser and saved later.'); return; }
  if (i.place === 'account') await renameProject(i.id, name); else await localStore.rename(i.id, name.trim().slice(0, 120));
}

export async function duplicateItem(i: LibraryItem): Promise<void> {
  if (isOpen(i.id)) await flush();
  const name = `${i.name.slice(0, 115)} copy`;
  if (i.place === 'account') { await duplicateProject(i.id, name); return; }
  const d = await localStore.get(i.id);
  if (!d) throw new Error('This design could not be read.');
  await localStore.save({ ...d, id: newDesignId(), name }, null, i.thumbnail ?? undefined);
}

export async function deleteItem(i: LibraryItem): Promise<void> {
  if (isOpen(i.id)) await deleteOpen();
  else if (i.place === 'account') await deleteProject(i.id);
  else await localStore.remove(i.id);
}
