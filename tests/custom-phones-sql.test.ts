/** Migration 007 in a real Postgres: private phone profiles, limits, account deletion, rollback. */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStub, migration, type Stub } from '../e2e/supabase-stub.mjs';
import { blankPhone } from '@/store/customPhone';

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
let s: Stub;
const claims = (uid: string | null) => (uid ? { sub: uid, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] } : null);
const run = async <T = Record<string, unknown>>(uid: string | null, sql: string, args: unknown[] = []): Promise<T[]> => s.as(claims(uid), async (tx) => (await tx.query<T>(sql, args)).rows);
const add = (uid: string, owner: string, p: Record<string, unknown> = { ...blankPhone() }, name = 'Phone') =>
  run<{ id: string }>(uid, `insert into public.custom_phones (user_id, phone_key, name, profile) values ($1, $2, $3, $4) returning id`, [owner, p.id, name, p]);

beforeAll(async () => {
  s = await createStub();
  await s.db.exec(migration('007_custom_phones.sql')); // can be applied twice
  await s.db.query(`insert into auth.users (id, email) values ($1, 'a@test'), ($2, 'b@test')`, [A, B]);
});
afterAll(() => s.close());

describe('my phones', () => {
  it('nobody reads, changes, deletes or adds phones of somebody else; visitors reach nothing', async () => {
    const [{ id }] = await add(A, A);
    expect(await run(B, `select * from public.custom_phones`)).toEqual([]);
    expect(await run(B, `update public.custom_phones set name = 'stolen' where id = $1 returning id`, [id])).toEqual([]);
    expect(await run(B, `delete from public.custom_phones where id = $1 returning id`, [id])).toEqual([]);
    await expect(add(B, A)).rejects.toThrow(/row-level security/);
    await expect(run(null, `select * from public.custom_phones`)).rejects.toThrow(/permission denied/);
    await run(A, `update public.custom_phones set user_id = $2 where id = $1`, [id, B]).catch(() => {});
    expect((await s.db.query<{ user_id: string; name: string }>(`select user_id, name from public.custom_phones where id = $1`, [id])).rows[0]).toEqual({ user_id: A, name: 'Phone' });
  });
  it('the same phone is replaced, not added again; two people may hold the same phone', async () => {
    const p = blankPhone();
    await add(A, A, { ...p });
    await expect(add(A, A, { ...p })).rejects.toThrow(/custom_phones_one_per_key/);
    await run(A, `insert into public.custom_phones (user_id, phone_key, name, profile) values ($1, $2, 'New name', $3) on conflict (user_id, phone_key) do update set name = excluded.name`, [A, p.id, p]);
    expect(await run(A, `select name from public.custom_phones where phone_key = $1`, [p.id])).toEqual([{ name: 'New name' }]);
    expect(await add(B, B, { ...p })).toHaveLength(1);
  });
  it('refuses profiles that are no phone, call themselves verified, or are too large', async () => {
    const p = blankPhone();
    for (const bad of [{ ...p, body: undefined }, { ...p, verification: 'print-tested' }, { ...p, sourceNote: 'x'.repeat(120_000) }]) await expect(add(A, A, JSON.parse(JSON.stringify(bad)))).rejects.toThrow(/custom_phones_values/);
  });
  it('at most 100 phones per account', async () => {
    const n = Number((await run<{ n: string }>(B, `select count(*) n from public.custom_phones`))[0].n);
    for (let i = n; i < 100; i++) await add(B, B, { ...blankPhone(), id: `custom-phone-n${i}` });
    await expect(add(B, B)).rejects.toThrow(/Phone limit reached/);
    expect(await run(B, `update public.custom_phones set name = 'still editable' where phone_key = 'custom-phone-n99' returning name`)).toHaveLength(1);
  });
  it('deleting the account deletes its phones, and only its own', async () => {
    await run(A, `select public.delete_own_account()`);
    const left = (await s.db.query<{ user_id: string }>(`select distinct user_id from public.custom_phones`)).rows;
    expect(left).toEqual([{ user_id: B }]);
  });
  it('the rollback closes the table and keeps the data; 007 can be applied again', async () => {
    const sql = readFileSync('supabase/rollback/007_custom_phones_rollback.sql', 'utf8');
    await s.db.exec(sql); await s.db.exec(sql);
    await expect(run(B, `select * from public.custom_phones`)).rejects.toThrow(/permission denied/);
    expect((await s.db.query<{ n: number }>(`select count(*)::int n from public.custom_phones`)).rows[0].n).toBe(100);
    await s.db.exec(migration('007_custom_phones.sql'));
    expect(await run(B, `select id from public.custom_phones`)).toHaveLength(100);
    await expect(add(B, B)).rejects.toThrow(/Phone limit reached/);
  });
});
