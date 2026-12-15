/**
 * The save engine, the account services and the real supabase-js client against the local stand-in
 * (e2e/supabase-stub.mjs: real Postgres, real migrations, real row-level security). Every test runs twice: with migration
 * 006, and with only the tables that exist on the live site today (001 to 003).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createStub, migrationFiles, type Stub } from '../e2e/supabase-stub.mjs';
import { createDefaultDesign } from '@/data/defaults';

const pass = 'correct horse';
const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
async function until(check: () => unknown, what: string, ms = 12_000) {
  const end = Date.now() + ms;
  while (!(await check())) { if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(25); }
}

/** A browser: storage that survives a reload, window events, and a connection that can be cut. */
class Browser {
  storage = new Map<string, string>();
  online = true;
  listeners = new Map<string, Set<(e: unknown) => void>>();
  install() {
    const { storage, listeners } = this;
    vi.stubGlobal('localStorage', new Proxy({
      getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, String(v)); }, removeItem: (k: string) => { storage.delete(k); }, clear: () => storage.clear(),
    }, { ownKeys: () => [...storage.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} }); // supabase-js keeps the session only in a browser
    vi.stubGlobal('window', { location: { href: 'http://localhost/studio' }, addEventListener: (t: string, f: (e: unknown) => void) => { listeners.set(t, (listeners.get(t) ?? new Set()).add(f)); }, removeEventListener: () => {} });
    vi.stubGlobal('location', { origin: 'http://localhost', pathname: '/studio', search: '', hash: '', href: 'http://localhost/studio' });
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', (...a: Parameters<typeof fetch>) => (this.online ? real(...a) : Promise.reject(new TypeError('Failed to fetch'))));
  }
  fire(type: string) { for (const f of this.listeners.get(type) ?? []) f({ preventDefault() {} }); }
}

describe.each([['with migration 006', migrationFiles()], ['with only 001 to 003', migrationFiles().filter((f) => f < '004')]] as const)('accounts and saving, %s', (label, migrations) => {
  const full = label.includes('006');
  let stub: Stub, url: string, browser: Browser;
  type App = Awaited<ReturnType<typeof load>>;
  let app: App;
  const realFetch = globalThis.fetch;

  /** Loads the website's modules afresh, like opening or reloading the page. */
  async function load() {
    browser.listeners.clear();
    vi.unstubAllGlobals(); browser.install();
    vi.resetModules();
    const [sync, auth, editor, cloud, projects, who, history] = await Promise.all([import('@/store/sync'), import('@/services/auth'), import('@/store/editor'), import('@/services/cloudProjects'), import('@/services/projects'), import('@/store/auth'), import('@/services/exportHistory')]);
    sync.startSync();
    await who.startAuth();
    const st = () => editor.useEditor.getState();
    return { sync, auth, cloud, projects, history, st, who, state: () => sync.useSync.getState(), edit: (name: string) => st().update((d) => ({ ...d, name })), saved: () => until(() => sync.useSync.getState().status === 'saved' && !sync.hasUnsavedWork(), `saved (${JSON.stringify({ ...sync.useSync.getState() })})`) };
  }
  const sql = async <T = Record<string, unknown>>(q: string, args: unknown[] = []) => (await stub.db.query<T>(q, args)).rows;
  const rows = () => sql<{ id: string; name: string; user_id: string; design: { name: string; params: { wall: number } } }>(`select * from public.projects order by created_at`);
  async function account(email: string) { await sql(`insert into auth.users (email, password, email_confirmed_at) values ($1, $2, now())`, [email, pass]); }
  /** another device of the same person, or another person: a plain client without the website's code */
  async function other(email: string): Promise<SupabaseClient> {
    const c = createClient(url, 'anon', { auth: { persistSession: false } });
    const { error } = await c.auth.signInWithPassword({ email, password: pass });
    if (error) throw error;
    return c;
  }
  const otherDeviceSaves = async (c: SupabaseClient, id: string, name: string) => {
    const { data } = await c.from('projects').select('design').eq('id', id).single();
    const { error } = await c.from('projects').update({ name, design: { ...data!.design, name }, ...(full ? {} : { updated_at: new Date(Date.now() + 5).toISOString() }) }).eq('id', id);
    if (error) throw error;
  };

  beforeAll(async () => { stub = await createStub({ migrations: [...migrations] }); url = `http://127.0.0.1:${await stub.listen()}`; });
  afterAll(() => stub.close());
  beforeEach(async () => {
    await sql(`delete from auth.users`);
    stub.emails.length = 0; stub.refresh.clear(); stub.config.emailsLeft = Infinity; stub.config.delay = 0;
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    browser = new Browser();
    await account('a@test.dev'); await account('b@test.dev');
    app = await load();
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); globalThis.fetch = realFetch; });

  it('guest: changes are stored in the browser by themselves and survive a reload', async () => {
    app.edit('Guest case');
    expect(app.state().status).toBe('saving'); // not "saved" before it is
    await app.saved();
    expect(app.state().place).toBe('browser');
    expect((await app.projects.localStore.list()).map((p) => p.name)).toEqual(['Guest case']);
    app = await load();
    expect(app.st().design.name).toBe('Guest case');
    expect(await rows()).toEqual([]);
  });

  it('signed in: one project, saved automatically, changes after a reload go to the same project', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('One'); await app.saved();
    expect(app.state()).toMatchObject({ place: 'account', status: 'saved' });
    expect(await rows()).toMatchObject([{ name: 'One', design: { name: 'One' } }]);
    app.st().setValue('params.wall' as never, 2.4);
    await app.saved();
    expect((await rows())[0].design.params.wall).toBe(2.4);
    app = await load();
    expect(app.st().design).toMatchObject({ name: 'One', params: { wall: 2.4 } });
    app.edit('Two'); await app.saved();
    expect(await rows()).toMatchObject([{ name: 'Two' }]);
    const [item] = await app.cloud.listProjects();
    expect(item).toMatchObject({ name: 'Two', phoneId: app.st().design.phoneId, materialId: app.st().design.materialId });
    expect(await app.cloud.countProjects()).toBe(1);
  });

  it('"saved" never appears before the server has confirmed', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('One'); await app.saved();
    stub.config.delay = 400;
    const seen: string[] = [];
    const stop = app.sync.useSync.subscribe((s) => { seen.push(s.status); });
    app.edit('Slow');
    const save = app.sync.flush();
    await sleep(200);
    expect(app.state().status).toBe('saving'); expect((await rows())[0].name).toBe('One');
    await save; stop();
    expect((await rows())[0].name).toBe('Slow'); expect(seen.at(-1)).toBe('saved');
  });

  it('a change made while a save is running is saved afterwards', async () => {
    await app.auth.signIn('a@test.dev', pass);
    stub.config.delay = 200;
    app.edit('First'); const p = app.sync.flush(); await sleep(100); app.edit('Second'); await p;
    await app.saved();
    expect((await rows()).map((r) => r.name)).toEqual(['Second']);
  });

  it('offline: kept in the browser, also over a reload, and saved when the connection is back', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('One'); await app.saved();
    browser.online = false;
    app.edit('Offline work');
    await until(() => app.state().status === 'offline', 'offline');
    expect((await rows())[0].name).toBe('One');
    app = await load();
    expect(app.st().design.name).toBe('Offline work');
    browser.online = true; browser.fire('online');
    await app.saved();
    expect((await rows()).map((r) => r.name)).toEqual(['Offline work']);
  });

  it('an answer that got lost does not create a second project', async () => {
    await app.auth.signIn('a@test.dev', pass);
    const { fetch } = globalThis;
    let lose = true;
    vi.stubGlobal('fetch', async (...a: Parameters<typeof globalThis.fetch>) => { const r = await fetch(...a); if (lose && (a[1]?.method === 'POST') && String(a[0]).includes('/projects')) { lose = false; throw new TypeError('Failed to fetch'); } return r; });
    app.edit('Once');
    await until(() => app.state().status === 'offline', 'offline');
    browser.fire('online');
    await app.saved();
    expect(await rows()).toHaveLength(1);
  });

  it('changed on another device: nothing is overwritten, the user decides', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Mine'); await app.saved();
    const id = (await rows())[0].id;
    const device = await other('a@test.dev');
    await otherDeviceSaves(device, id, 'Theirs');
    app.edit('Mine again');
    await until(() => app.state().status === 'conflict', 'conflict');
    expect((await rows())[0].name).toBe('Theirs');
    app.edit('Still mine'); await sleep(1800);
    expect((await rows())[0].name).toBe('Theirs'); // no automatic save while the question is open
    await app.sync.resolveConflict('copy'); await app.saved();
    expect((await rows()).map((r) => r.name)).toEqual(['Theirs', 'Still mine (my version)']);

    // the two other answers
    const copy = (await rows())[1].id;
    await otherDeviceSaves(device, copy, 'Theirs 2'); app.edit('Mine 2');
    await until(() => app.state().status === 'conflict', 'conflict 2');
    await app.sync.resolveConflict('theirs');
    expect(app.st().design.name).toBe('Theirs 2'); expect(app.state().status).toBe('saved');
    await otherDeviceSaves(device, copy, 'Theirs 3'); app.edit('Mine 3');
    await until(() => app.state().status === 'conflict', 'conflict 3');
    await app.sync.resolveConflict('mine'); await app.saved();
    expect((await rows())[1].name).toBe('Mine 3');
  });

  it('returning to a tab without own changes loads the newest version', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Desk'); await app.saved();
    const device = await other('a@test.dev');
    app = await load();
    await until(() => app.state().status === 'saved', 'checked');
    const now = vi.spyOn(Date, 'now'); const t = Date.now(); now.mockImplementation(() => t + 60_000);
    await otherDeviceSaves(device, (await rows())[0].id, 'Phone');
    browser.fire('focus');
    await until(() => app.st().design.name === 'Phone', 'newest version');
    now.mockRestore();
  });

  it('deleted on another device: the work is not lost', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Gone'); await app.saved();
    await (await other('a@test.dev')).from('projects').delete().eq('name', 'Gone');
    app.edit('Gone, edited');
    await until(() => app.state().status === 'conflict', 'conflict');
    expect(app.state().conflict?.kind).toBe('deleted');
    await app.sync.resolveConflict('copy'); await app.saved();
    expect((await rows()).map((r) => r.name)).toEqual(['Gone, edited']);
  });

  it('browser projects are copied once, whatever is repeated; the originals stay', async () => {
    app.edit('Local 1'); await app.saved();
    app.sync.newDesign(); app.edit('Local 2'); await app.saved();
    app.sync.newDesign();
    const ids = (await app.projects.localStore.list()).map((p) => p.id);
    expect(ids).toHaveLength(2);
    await app.auth.signIn('a@test.dev', pass);
    expect(await rows()).toEqual([]); // nothing happens without asking
    expect(await app.sync.transferLocal(ids)).toEqual({ copied: 2, failed: [] });
    browser.storage.delete('casestudio.transferred'); // as if the first answer had been lost
    await app.sync.transferLocal(ids);
    expect((await rows()).map((r) => r.name).sort()).toEqual(['Local 1', 'Local 2']);
    expect(await app.projects.localStore.list()).toHaveLength(2);
  });

  it('save as, rename, duplicate, open and delete', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Original'); await app.saved();
    const first = (await rows())[0].id;
    expect(await app.sync.saveAs('Variant')).toBe(true);
    app.edit('Variant 2'); await app.saved();
    expect((await rows()).map((r) => r.name)).toEqual(['Original', 'Variant 2']);
    await app.cloud.renameProject(first, 'Renamed');
    expect((await rows()).find((r) => r.id === first)).toMatchObject({ name: 'Renamed', design: { name: 'Renamed' } });
    const copy = await app.cloud.duplicateProject(first, 'Renamed copy');
    await app.sync.openCloud(copy);
    expect(app.st().design.name).toBe('Renamed copy');
    await app.sync.deleteOpen();
    expect((await rows()).map((r) => r.name).sort()).toEqual(['Renamed', 'Variant 2']);
    await app.cloud.deleteProject(first);
    expect(await rows()).toHaveLength(1);
    await expect(app.sync.openCloud(first)).rejects.toMatchObject({ kind: 'gone' });
  });

  it('opening another design first stores the unsaved one', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Keep'); await app.saved();
    app.edit('Keep, last second');
    app.sync.newDesign();
    await until(async () => (await rows())[0].name === 'Keep, last second', 'put away');
  });

  it('two accounts: neither sees, opens, changes or deletes the other one’s designs', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Secret of A'); await app.saved();
    const id = (await rows())[0].id;
    await app.sync.signOut();
    await app.auth.signIn('b@test.dev', pass);
    expect(await app.cloud.listProjects()).toEqual([]);
    await expect(app.cloud.getProject(id)).rejects.toMatchObject({ kind: 'gone' });
    await expect(app.cloud.updateProject(id, createDefaultDesign(), (await rows()).length)).rejects.toMatchObject({ kind: 'gone' });
    await app.cloud.deleteProject(id);
    const raw = await other('b@test.dev');
    expect((await raw.from('projects').select('*')).data).toEqual([]);
    expect((await raw.from('projects').update({ name: 'x' }).eq('id', id).select('id')).data).toEqual([]);
    const a = (await rows())[0].user_id;
    expect((await raw.from('projects').insert({ user_id: a, name: 'planted', design: createDefaultDesign() })).error).not.toBeNull();
    expect((await createClient(url, 'anon', { auth: { persistSession: false } }).from('projects').select('*')).error).not.toBeNull();
    expect((await rows()).map((r) => r.name)).toEqual(['Secret of A']);
  });

  it('signing out closes the design, and the next person at this computer does not see it', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Secret of A'); await app.saved();
    await app.sync.signOut();
    expect(app.st().design.name).not.toBe('Secret of A');
    expect(await app.projects.localStore.list()).toEqual([]);
    expect([...browser.storage.values()].some((v) => v.includes('Secret of A'))).toBe(false);
  });

  it('the session ends while working: the work waits for its owner', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('A works'); await app.saved();
    browser.online = false; app.edit('A, not saved'); await until(() => app.state().status === 'offline', 'offline');
    browser.online = true;
    await app.auth.endSession();
    await until(() => app.state().status === 'signin', 'asks to sign in again');
    await app.auth.signIn('b@test.dev', pass);
    await until(() => app.st().design.name !== 'A, not saved', 'closed for B');
    expect((await rows()).map((r) => r.name)).toEqual(['A works']);
    await app.auth.endSession();
    await app.auth.signIn('a@test.dev', pass);
    await until(async () => (await rows())[0].name === 'A, not saved', 'saved for A');
  });

  it('account messages: wrong password, unconfirmed address, taken address, mail limit', async () => {
    await expect(app.auth.signIn('a@test.dev', 'wrong password')).rejects.toThrow('The email address or the password is not correct.');
    await expect(app.auth.signIn('nobody@test.dev', pass)).rejects.toThrow('The email address or the password is not correct.');
    expect(await app.auth.signUp('new@test.dev', pass)).toBe('confirm');
    await expect(app.auth.signIn('new@test.dev', pass)).rejects.toMatchObject({ code: 'email_not_confirmed' });
    expect(await app.auth.signUp('a@test.dev', pass)).toBe('confirm'); // does not reveal that the account exists
    stub.config.emailsLeft = 0;
    await expect(app.auth.signUp('late@test.dev', pass)).rejects.toMatchObject({ code: 'over_email_send_rate_limit', message: expect.stringContaining('Too many emails') });
    browser.online = false;
    await expect(app.auth.signIn('a@test.dev', pass)).rejects.toMatchObject({ code: 'offline' });
  });

  it('a new password needs the old one and ends the sessions on other devices', async () => {
    await app.auth.signIn('a@test.dev', pass);
    await expect(app.auth.changePassword('another password', 'wrong password', 'a@test.dev')).rejects.toThrow(/not correct/);
    const before = stub.refresh.size;
    await other('a@test.dev');
    expect(stub.refresh.size).toBe(before + 1);
    await app.auth.changePassword('another password', pass, 'a@test.dev');
    expect(stub.refresh.size).toBe(1);
    await expect(other('a@test.dev')).rejects.toThrow(/Invalid login/);
  });

  it('downloads are listed for the account, and deleting the account removes everything', async () => {
    await app.auth.signIn('a@test.dev', pass);
    app.edit('Case'); await app.saved();
    const id = (await rows())[0].id;
    await app.history.recordExport({ design: app.st().design, projectId: id, revision: 1, format: 'stl', status: 'completed' });
    await app.history.recordExport({ design: app.st().design, projectId: id, revision: 1, format: '3mf', status: 'failed', error: 'The disk is full.' });
    const list = await app.history.fetchExportHistory();
    const picture = new Blob([new Uint8Array(200)], { type: 'image/webp' });
    if (full) {
      expect(list?.map((x) => [x.format, x.status, x.error])).toEqual([['3mf', 'failed', 'The disk is full.'], ['stl', 'completed', null]]);
      await app.cloud.saveThumbnail(id, picture);
      const link = (await app.cloud.listProjects())[0].thumbnail!;
      expect((await fetch(link)).status).toBe(200);
      expect((await fetch(`${url}/storage/v1/object/public/project-assets/${[...stub.files.keys()][0].split('/').slice(1).join('/')}`)).status).not.toBe(200);
      const dup = await app.cloud.duplicateProject(id, 'Copy'); expect(stub.files.size).toBe(2);
      await app.cloud.deleteProject(dup); expect(stub.files.size).toBe(1);
      const user = app.who.useAuth.getState().user!;
      expect(await app.auth.saveDisplayName(user.id, '  Ada ')).toBe('Ada'); expect(await app.auth.fetchDisplayName(user.id)).toBe('Ada');
      await expect(app.auth.deleteAccount(user, 'wrong password', () => {})).rejects.toThrow(/not correct/);
      await app.auth.deleteAccount(user, pass, app.sync.accountDeleted);
      expect(stub.files.size).toBe(0); expect(await rows()).toEqual([]); expect(await sql(`select 1 from auth.users where email = 'a@test.dev'`)).toEqual([]);
      expect(app.st().design.name).not.toBe('Case');
    } else {
      expect(list).toBeNull(); // the account page hides what is not set up
      const Reader = class { result = ''; onload = () => {}; readAsDataURL(b: Blob) { void b.arrayBuffer().then((x) => { this.result = `data:${b.type};base64,${Buffer.from(x).toString('base64')}`; this.onload(); }); } };
      vi.stubGlobal('FileReader', Reader);
      await app.cloud.saveThumbnail(id, picture);
      expect((await app.cloud.listProjects())[0].thumbnail).toMatch(/^data:image\/webp/);
      app.edit('After the picture'); await app.saved(); // a picture is no change on another device
      await expect(app.auth.deleteAccount(app.who.useAuth.getState().user!, pass, () => {})).rejects.toThrow(/not set up/);
      expect(await rows()).toHaveLength(1);
    }
  });
});

it('applying migration 006 while a design is open does not disturb saving', async () => {
  const { migration } = await import('../e2e/supabase-stub.mjs');
  const stub = await createStub({ migrations: migrationFiles().filter((f) => f < '004') });
  const url = `http://127.0.0.1:${await stub.listen()}`;
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  await stub.db.query(`insert into auth.users (email, password, email_confirmed_at) values ('a@test.dev', $1, now())`, [pass]);
  const browser = new Browser(); browser.install();
  const start = async () => { vi.resetModules(); const sync = await import('@/store/sync'), auth = await import('@/services/auth'), ed = await import('@/store/editor'); sync.startSync(); return { sync, auth, edit: (name: string) => ed.useEditor.getState().update((d) => ({ ...d, name })) }; };
  let app = await start();
  await app.auth.signIn('a@test.dev', pass);
  app.edit('Before'); expect(await app.sync.flush()).toBe(true);
  await stub.db.exec(migration('006_accounts.sql'));
  app = await start(); await (await import('@/store/auth')).startAuth();
  app.edit('After'); expect(await app.sync.flush()).toBe(true);
  app.edit('After 2'); expect(await app.sync.flush()).toBe(true);
  expect((await stub.db.query(`select name, revision from public.projects`)).rows).toEqual([{ name: 'After 2', revision: 3 }]);
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); await stub.close();
});
