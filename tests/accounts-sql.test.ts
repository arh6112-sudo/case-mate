/** Migration 006 in a real Postgres: what one account can do with another account's data, limits, history, deletion. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStub, migration, migrationFiles, type Stub } from '../e2e/supabase-stub.mjs';
import { createDefaultDesign } from '@/data/defaults';

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const PA = '10000000-0000-4000-8000-000000000001', PB = '10000000-0000-4000-8000-000000000002';
const design = (over = {}) => ({ ...createDefaultDesign(), name: 'Case', ...over });
let s: Stub;
const now = () => Math.floor(Date.now() / 1000);
const claims = (uid: string | null, at = now()) => (uid ? { sub: uid, amr: [{ method: 'password', timestamp: at }] } : null);
const run = async <T = Record<string, unknown>>(uid: string | null, sql: string, args: unknown[] = [], at?: number): Promise<T[]> => s.as(claims(uid, at), async (tx) => (await tx.query<T>(sql, args)).rows);
const insert = (uid: string, id: string, over: Record<string, unknown> = {}) => { const row: Record<string, unknown> = { id, user_id: uid, name: 'Case', design: design(), ...over }; const k = Object.keys(row); return run(uid, `insert into public.projects (${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')}) returning *`, k.map((x) => row[x])); };

beforeAll(async () => {
  s = await createStub();
  await s.db.exec(migration('006_accounts.sql')); // can be applied twice
  await s.db.query(`insert into auth.users (id, email) values ($1, 'a@test'), ($2, 'b@test')`, [A, B]);
  await insert(A, PA); await insert(B, PB);
});
afterAll(() => s.close());

describe('isolation between accounts', () => {
  it('nobody reads, changes or deletes the projects of somebody else, also with the right id', async () => {
    expect((await run(A, `select id from public.projects`)).map((r) => r.id)).toEqual([PA]);
    expect(await run(A, `select * from public.projects where id = $1`, [PB])).toEqual([]);
    expect(await run(A, `update public.projects set name = 'stolen' where id = $1 returning id`, [PB])).toEqual([]);
    expect(await run(A, `delete from public.projects where id = $1 returning id`, [PB])).toEqual([]);
    await expect(insert(A, '10000000-0000-4000-8000-0000000000aa', { user_id: B })).rejects.toThrow(/row-level security/);
    expect((await run(B, `select name from public.projects`))[0].name).toBe('Case');
  });
  it('a project cannot be given to somebody else', async () => {
    await run(A, `update public.projects set user_id = $2 where id = $1`, [PA, B]).catch(() => {});
    expect((await s.db.query<{ user_id: string }>(`select user_id from public.projects where id = $1`, [PA])).rows[0].user_id).toBe(A);
  });
  it('visitors without an account reach nothing', async () => {
    for (const t of ['projects', 'profiles', 'export_history']) await expect(run(null, `select * from public.${t}`), t).rejects.toThrow(/permission denied/);
    await expect(run(null, `select public.delete_own_account()`)).rejects.toThrow(/permission denied/);
  });
  it('profiles and export history are private, and history cannot point at a foreign project', async () => {
    await run(A, `insert into public.profiles (user_id, display_name) values ($1, 'Ada')`, [A]);
    await expect(run(B, `insert into public.profiles (user_id, display_name) values ($1, 'x')`, [A])).rejects.toThrow(/row-level security|duplicate/);
    expect(await run(B, `select * from public.profiles`)).toEqual([]);
    const add = (uid: string, owner: string, project: string | null) => run(uid, `insert into public.export_history (user_id, project_id, project_name, phone_id, format, revision, status) values ($1, $2, 'Case', 'apple-iphone-16', 'stl', 1, 'completed') returning id`, [owner, project]);
    expect(await add(A, A, PA)).toHaveLength(1);
    await expect(add(A, B, null)).rejects.toThrow(/row-level security/);
    await expect(add(A, A, PB)).rejects.toThrow(/row-level security/);
    expect(await run(B, `select * from public.export_history`)).toEqual([]);
    await expect(run(A, `update public.export_history set format = 'x'`)).rejects.toThrow(/permission denied/);
  });
  it('picture files: only in the own folder and for own projects', async () => {
    const put = (uid: string, name: string) => run(uid, `insert into storage.objects (bucket_id, name, mime) values ('project-assets', $1, 'image/webp') returning name`, [name]);
    expect(await put(A, `${A}/${PA}/thumb.webp`)).toHaveLength(1);
    await expect(put(A, `${B}/${PB}/thumb.webp`)).rejects.toThrow(/row-level security/);
    await expect(put(A, `${A}/${PB}/thumb.webp`)).rejects.toThrow(/row-level security/);
    await expect(put(A, `thumb.webp`)).rejects.toThrow(/row-level security/);
    expect(await run(B, `select name from storage.objects`)).toEqual([]);
    expect(await run(null, `select name from storage.objects`)).toEqual([]);
    expect(await run(B, `delete from storage.objects where name like $1 returning name`, [`${A}%`])).toEqual([]);
    await expect(run(B, `update storage.objects set name = $1 where name like $2 returning name`, [`${B}/x`, `${A}%`])).resolves.toEqual([]);
    expect((await s.db.query<{ public: boolean }>(`select public from storage.buckets where id = 'project-assets'`)).rows[0].public).toBe(false);
  });
  it('the picture path in a project must point into the own folder', async () => {
    await expect(run(A, `update public.projects set thumbnail_path = $2 where id = $1`, [PA, `${B}/${PB}/thumb.webp`])).rejects.toThrow(/thumbnail_own/);
    await run(A, `update public.projects set thumbnail_path = $2 where id = $1`, [PA, `${A}/${PA}/thumb.webp`]);
  });
});

describe('revisions', () => {
  it('only real changes count; the client cannot set revision or times', async () => {
    const [r] = await run<{ revision: number; updated_at: string }>(A, `select revision, updated_at from public.projects where id = $1`, [PA]);
    expect(r.revision).toBe(1); // a picture is not a new version
    const [u] = await run<{ revision: number; updated_at: string; created_at: string }>(A, `update public.projects set name = 'New', revision = 99, updated_at = '2001-01-01', created_at = '2001-01-01' where id = $1 and revision = 1 returning *`, [PA]);
    expect(u.revision).toBe(2);
    expect(new Date(u.updated_at).getFullYear()).toBeGreaterThan(2020); expect(new Date(u.created_at).getFullYear()).toBeGreaterThan(2020);
  });
  it('a save that starts from an old revision changes nothing', async () => {
    expect(await run(A, `update public.projects set name = 'Old device' where id = $1 and revision = 1 returning id`, [PA])).toEqual([]);
    expect((await run(A, `select name from public.projects where id = $1`, [PA]))[0].name).toBe('New');
  });
  it('phone, material and version are read from the design', async () => {
    const d = design({ phoneId: 'google-pixel-9', materialId: 'pla' });
    expect((await run(A, `update public.projects set design = $2 where id = $1 returning phone_id, material_id, schema_version`, [PA, d]))[0]).toEqual({ phone_id: 'google-pixel-9', material_id: 'pla', schema_version: d.version });
    await expect(run(A, `update public.projects set phone_id = 'x' where id = $1`, [PA])).rejects.toThrow(/DEFAULT/);
  });
});

describe('limits and validation', () => {
  it('refuses documents that are no design, empty names and oversized content', async () => {
    const id = () => crypto.randomUUID();
    for (const bad of [[], 'text', {}, { phoneId: 1, version: 3 }, { phoneId: 'x' }]) await expect(insert(A, id(), { design: JSON.stringify(bad) }), JSON.stringify(bad)).rejects.toThrow(/design_shape/);
    await expect(insert(A, id(), { name: '' })).rejects.toThrow(/name_length/);
    await expect(insert(A, id(), { design: design({ blob: 'x'.repeat(6_100_000) }) })).rejects.toThrow(/design_shape/);
    await expect(insert(A, id(), { thumbnail: 'x'.repeat(400_001) })).rejects.toThrow(/thumbnail_size/);
  });
  it('one browser project becomes one project per account', async () => {
    await insert(A, crypto.randomUUID(), { origin_id: 'p_1' });
    await expect(insert(A, crypto.randomUUID(), { origin_id: 'p_1' })).rejects.toThrow(/duplicate/);
    await insert(B, crypto.randomUUID(), { origin_id: 'p_1' });
  });
  it('at most 500 projects', async () => {
    const C = '00000000-0000-4000-8000-00000000000c';
    await s.db.query(`insert into auth.users (id, email) values ($1, 'c@test')`, [C]);
    await s.db.query(`insert into public.projects (user_id, name, design) select $1, 'n', $2::jsonb from generate_series(1, 500)`, [C, JSON.stringify({ phoneId: 'x', version: 3 })]);
    await expect(insert(C, crypto.randomUUID())).rejects.toMatchObject({ hint: 'project-limit' });
  });
  it('keeps the newest 200 downloads', async () => {
    for (let i = 0; i < 205; i++) await run(B, `insert into public.export_history (user_id, project_name, phone_id, format, status) values ($1, $2, 'x', 'stl', 'completed')`, [B, `n${i}`]);
    const rows = await run<{ project_name: string }>(B, `select project_name from public.export_history`);
    expect(rows).toHaveLength(200); expect(rows.some((r) => r.project_name === 'n0')).toBe(false);
    expect((await run(A, `select * from public.export_history`))).toHaveLength(1);
  });
});

describe('deleting an account', () => {
  it('needs a recent sign-in, no stored files, and deletes only the own data', async () => {
    const del = (at?: number) => run(A, `select public.delete_own_account()`, [], at);
    await expect(del(now() - 3600)).rejects.toMatchObject({ hint: 'reauthenticate' });
    await expect(s.as({ sub: A }, (tx) => tx.query(`select public.delete_own_account()`))).rejects.toMatchObject({ hint: 'reauthenticate' });
    await expect(del()).rejects.toMatchObject({ hint: 'files-left' });
    await run(A, `delete from storage.objects where name like $1`, [`${A}%`]);
    await del();
    for (const t of ['projects', 'profiles', 'export_history']) expect((await s.db.query(`select 1 from public.${t} where user_id = $1`, [A])).rows, t).toEqual([]);
    expect((await run(B, `select id from public.projects`)).length).toBe(2);
    await expect(run(B, `delete from auth.users`)).rejects.toThrow(/permission denied/);
  });
  it('an active subscription has to be ended first', async () => {
    await s.db.query(`insert into public.entitlements (user_id, kind, plan, status, current_period_end, stripe_subscription_id) values ($1, 'subscription', 'pro', 'active', now() + interval '1 day', 'sub_1')`, [B]);
    await expect(run(B, `select public.delete_own_account()`)).rejects.toMatchObject({ hint: 'active-subscription' });
  });
});

describe('applying 006 to the existing database', () => {
  it('works with only 001 to 003 and keeps every old project, even one that today would be refused', async () => {
    const old = await createStub({ migrations: migrationFiles().filter((f) => f < '004') });
    await old.db.query(`insert into auth.users (id, email) values ($1, 'a@test')`, [A]);
    await old.db.query(`insert into public.projects (id, user_id, name, design) values ($1, $2, 'Old', $3), ($4, $2, '', '{}')`, [PA, A, JSON.stringify(design()), PB]);
    await old.db.exec(migration('006_accounts.sql'));
    const { rows } = await old.db.query<{ name: string; revision: number; phone_id: string | null }>(`select name, revision, phone_id from public.projects order by name desc`);
    expect(rows).toEqual([{ name: 'Old', revision: 1, phone_id: createDefaultDesign().phoneId }, { name: '', revision: 1, phone_id: null }]);
    // the website that is live today still saves
    await old.as(claims(A), (tx) => tx.query(`update public.projects set name = 'Saved by the old site', design = $2, thumbnail = 'data:image/webp;base64,xx', updated_at = now() where id = $1`, [PA, JSON.stringify(design())]));
    await old.close();
  });
});
