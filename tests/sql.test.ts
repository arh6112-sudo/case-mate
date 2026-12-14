/** Runs the Supabase migrations in an in-process Postgres (PGlite) with stand-ins for Supabase's auth schema and roles. */
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const ADMIN = '00000000-0000-4000-8000-00000000000a', USER = '00000000-0000-4000-8000-00000000000b';
const CONFIG = { stage: 1, fundingReached: [], approvedFeatures: [], disabledFeatures: [] as string[], approvedDevices: [], deviceGroups: {}, checkoutEnabled: false, campaignUrl: null };
let db: PGlite;

/** Run as a signed-in user (or anon), the way PostgREST does. */
async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(uid ? { sub: uid, email: `${uid.slice(-1)}@test` } : {})]);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    return (await tx.query<T>(sql, params)).rows;
  });
}
const n = (() => { let i = 0; return () => `10000000-0000-4000-8000-${String(++i).padStart(12, '0')}`; })();
type Auth = { status: string; source?: string; units?: number };
const authorizeParts = async (fmt: string, parts: number, id = n(), design = 'd1') =>
  (await as<{ r: Auth }>(USER, `select public.authorize_export($1,$2,'apple-iphone-15',$3,$4) r`, [id, design, fmt, parts]))[0].r;
const authorize = async (id = n(), fmt = 'stl', design = 'd1', uid: string | null = USER) =>
  (await as<{ r: Auth }>(uid, `select public.authorize_export($1,$2,'apple-iphone-15',$3) r`, [id, design, fmt]))[0].r;
const complete = async (id: string, uid = USER) => (await as<{ r: boolean }>(uid, `select public.complete_export($1) r`, [id]))[0].r;
const cancel = async (id: string) => (await as<{ r: boolean }>(USER, `select public.cancel_export($1) r`, [id]))[0].r;
const status = async () => (await as<{ r: { plan: string; included: number | null; used: number; credits: number } }>(USER, `select public.export_status() r`))[0].r;
const subscribe = (plan: string) => db.query(`insert into public.entitlements (user_id, kind, plan, status, current_period_start, current_period_end, stripe_subscription_id) values ($1,'subscription',$2,'active', now() - interval '3 days', now() + interval '27 days', $3)`, [USER, plan, n()]);
const credits = (q: number, session = n()) => db.query(`insert into public.export_credits (user_id, source, quantity, stripe_session_id) values ($1,'single',$2,$3) on conflict (stripe_session_id) do nothing`, [USER, q, session]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
    create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users values ('${ADMIN}'), ('${USER}');`);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  // 004 and 005 can be run again without harm
  for (const f of files.filter((x) => x >= '004')) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  await db.query(`insert into public.release_admins (user_id) values ($1)`, [ADMIN]);
});

describe('release state (004)', () => {
  it('starts as the public preview and is readable by everyone', async () => {
    const [r] = await as<{ revision: number; config: { stage: number } }>(null, `select revision, config from public.release_state`);
    expect(r).toMatchObject({ revision: 0, config: { stage: 0, checkoutEnabled: false } });
  });
  it('cannot be changed by visitors or ordinary users, by any route', async () => {
    for (const uid of [null, USER]) {
      await expect(as(uid, `select public.update_release_state($1,0,'try it')`, [CONFIG])).rejects.toThrow(/Not authorized|permission denied/);
      await expect(as(uid, `select public.rollback_release_state(0,0,'try it')`)).rejects.toThrow(/Not authorized|permission denied/);
      await expect(as(uid, `update public.release_state set config = '{}'`)).rejects.toThrow(/permission denied/);
      await expect(as(uid, `insert into public.release_admins values ('${USER}')`)).rejects.toThrow(/permission denied/);
      await expect(as(uid, `select public.release_apply('{}',0,'try it',null)`)).rejects.toThrow(/permission denied/);
    }
    expect((await as(USER, `select * from public.release_audit`)).length).toBe(0);
  });
  it('an administrator can; stale, unexplained and malformed changes are rejected', async () => {
    const up = (cfg: unknown, rev: number, reason: string) => as(ADMIN, `select public.update_release_state($1,$2,$3) r`, [cfg, rev, reason]);
    await expect(up({ ...CONFIG, stage: 11 }, 0, 'bad stage')).rejects.toThrow(/Invalid/);
    await expect(up({ stage: 1 }, 0, 'incomplete')).rejects.toThrow(/Invalid/);
    await expect(up(CONFIG, 0, '')).rejects.toThrow(/reason/);
    expect((await up(CONFIG, 0, 'Launch'))[0]).toEqual({ r: 1 });
    await expect(up(CONFIG, 0, 'stale')).rejects.toThrow(/changed by someone else/);
  });
  it('keeps an append-only audit trail and rolls back through it', async () => {
    const log = await as<{ revision: number; reason: string; actor_email: string | null }>(ADMIN, `select revision, reason, actor_email from public.release_audit order by revision`);
    expect(log).toMatchObject([{ revision: 0 }, { revision: 1, reason: 'Launch', actor_email: 'a@test' }]);
    await expect(db.query(`update public.release_audit set reason = 'x'`)).rejects.toThrow(/cannot be changed/);
    await expect(db.query(`delete from public.release_audit`)).rejects.toThrow(/cannot be changed/);
    await as(ADMIN, `select public.rollback_release_state(0,1,'Back to preview')`);
    const [s] = await as<{ revision: number; config: { stage: number } }>(null, `select revision, config from public.release_state`);
    expect(s).toMatchObject({ revision: 2, config: { stage: 0 } });
  });
});

describe('exports and quotas (005)', () => {
  const release = (cfg: object) => db.query(`update public.release_state set config = $1 where id = 1`, [cfg]);
  beforeEach(async () => {
    await db.exec(`delete from public.export_ledger; delete from public.export_credits; delete from public.entitlements; delete from public.reward_entitlements;
      update public.commercial_policy set confirmed = true, export_unit = 'per-file', package_unit = 'per-package', part_unit = 'charged', unlimited_daily_cap = null, rewards_enabled = false;`);
    await release(CONFIG);
  });

  it('fails closed: preview, unconfirmed policy, disabled feature, signed out, other formats', async () => {
    await subscribe('ultimate');
    await release({ ...CONFIG, stage: 0 });
    expect((await authorize()).status).toBe('not-released');
    await release({ ...CONFIG, disabledFeatures: ['export.stl'] });
    expect((await authorize()).status).toBe('not-released');
    expect((await authorize(n(), '3mf')).status).toBe('ok');
    await release(CONFIG);
    expect((await authorize(n(), 'obj')).status).toBe('not-released');
    await db.exec(`update public.commercial_policy set confirmed = false`);
    expect((await authorize()).status).toBe('policy-unconfirmed');
    await expect(authorize(n(), 'stl', 'd1', null)).rejects.toThrow(/permission denied/);
    await expect(db.exec(`update public.commercial_policy set confirmed = true, export_unit = null`)).rejects.toThrow(/confirmed_policy_is_complete/);
  });

  it('no plan: no export; one purchased credit: exactly one', async () => {
    expect((await authorize()).status).toBe('no-access');
    await credits(1, 'cs_1');
    await credits(1, 'cs_1'); // the webhook event delivered twice
    const id = n();
    expect(await authorize(id)).toMatchObject({ status: 'ok', source: 'credit' });
    await complete(id);
    expect((await authorize()).status).toBe('no-access');
  });

  it('a retry is not charged twice, and a finished request cannot be reused', async () => {
    await subscribe('standard');
    const id = n();
    for (let i = 0; i < 3; i++) expect((await authorize(id)).status).toBe('ok');
    expect((await status()).used).toBe(1);
    expect((await authorize(id, '3mf')).status).toBe('finished');
    expect(await complete(id)).toBe(true);
    expect(await complete(id)).toBe(false);
    expect((await authorize(id)).status).toBe('finished');
    expect(await cancel(id)).toBe(false); // no refund after the fact
    expect((await status()).used).toBe(1);
  });

  it('failed and abandoned exports do not count', async () => {
    await subscribe('standard');
    const a = n(), b = n();
    await authorize(a); await cancel(a);
    await authorize(b); await db.exec(`update public.export_ledger set expires_at = now() - interval '1 minute' where request_id = '${b}'`);
    expect((await status()).used).toBe(0);
  });

  it.each([['standard', 20], ['pro', 40]])('%s: %i exports per month, then credits, then no more', async (plan, quota) => {
    await subscribe(plan);
    await credits(1);
    const src: (string | undefined)[] = [];
    for (let i = 0; i < quota + 1; i++) { const id = n(); src.push((await authorize(id)).source); await complete(id); }
    expect(src.filter((s) => s === 'included').length).toBe(quota);
    expect(src.at(-1)).toBe('credit');
    expect((await authorize()).status).toBe('quota-exhausted');
    // the next billing period starts fresh
    await db.exec(`update public.entitlements set current_period_start = now() + interval '1 second', current_period_end = now() + interval '30 days'`);
    expect((await status()).used).toBe(0);
  });

  it('the last export cannot be spent twice', async () => {
    await credits(1);
    const r = await Promise.all([authorize(), authorize(), authorize()]);
    expect(r.filter((x) => x.status === 'ok').length).toBe(1);
  });

  it('ultimate is unlimited, with an optional abuse limit', async () => {
    await subscribe('ultimate');
    for (let i = 0; i < 60; i++) expect((await authorize()).source).toBe('unlimited');
    await db.exec(`update public.commercial_policy set unlimited_daily_cap = 60`);
    expect((await authorize()).status).toBe('rate-limited');
  });

  it('expired or cancelled subscriptions give nothing; earlier purchases stay valid', async () => {
    await subscribe('pro');
    await db.exec(`update public.entitlements set status = 'canceled'`);
    expect((await authorize()).status).toBe('no-access');
    await db.query(`insert into public.entitlements (user_id, kind, status, design_id, phone_id) values ($1,'design','active','mine','apple-iphone-15')`, [USER]);
    expect(await authorize(n(), 'stl', 'mine')).toMatchObject({ status: 'ok', source: 'design' });
    expect((await authorize(n(), 'stl', 'other')).status).toBe('no-access');
    await subscribe('monthly');
    expect((await authorize(n(), 'stl', 'other')).source).toBe('unlimited');
  });

  it('what counts as one export follows the policy', async () => {
    await subscribe('standard');
    const pair = async () => { for (const f of ['stl', '3mf']) { const id = n(); await authorize(id, f); await complete(id); } return (await status()).used; };
    expect(await pair()).toBe(2);
    await db.exec(`delete from public.export_ledger; update public.commercial_policy set export_unit = 'per-design'`);
    expect(await pair()).toBe(1);
  });

  it('the multipart package needs goal 1 plus approval of multipart.view and multipart.export', async () => {
    await subscribe('ultimate');
    expect((await authorizeParts('package', 4)).status).toBe('not-released');
    await release({ ...CONFIG, approvedFeatures: ['multipart.export'] });
    expect((await authorizeParts('package', 4)).status).toBe('not-released');
    await release({ ...CONFIG, stage: 0, approvedFeatures: ['multipart.view', 'multipart.export'] });
    expect((await authorizeParts('package', 4)).status).toBe('not-released');
    await release({ ...CONFIG, approvedFeatures: ['multipart.view', 'multipart.export'], disabledFeatures: ['multipart.view'] });
    expect((await authorizeParts('part', 1)).status).toBe('not-released');
    await release({ ...CONFIG, approvedFeatures: ['multipart.view', 'multipart.export'] });
    expect((await authorizeParts('package', 4)).status).toBe('ok');
    expect((await authorizeParts('package', 0)).status).toBe('invalid');
    expect((await authorizeParts('package', 33)).status).toBe('invalid');
  });

  it('one complete package is one export, however many parts it holds (proposed policy)', async () => {
    await release({ ...CONFIG, approvedFeatures: ['multipart.view', 'multipart.export'] });
    await subscribe('standard');
    const id = n();
    expect(await authorizeParts('package', 4, id)).toMatchObject({ status: 'ok', source: 'included', units: 1 });
    expect((await authorizeParts('package', 4, id)).status).toBe('ok'); // retry of the same request
    await complete(id);
    expect((await status()).used).toBe(1);
    // a failed package build is cancelled and costs nothing
    const bad = n(); await authorizeParts('package', 4, bad); await cancel(bad);
    expect((await status()).used).toBe(1);
  });

  it('per-part counting only when the policy says so, and never split over purchases', async () => {
    await release({ ...CONFIG, approvedFeatures: ['multipart.view', 'multipart.export'] });
    await db.exec(`update public.commercial_policy set package_unit = 'per-part'`);
    await credits(3);
    expect((await authorizeParts('package', 4)).status).toBe('no-access');
    await credits(10);
    const id = n();
    expect(await authorizeParts('package', 4, id)).toMatchObject({ status: 'ok', source: 'credit', units: 4 });
    await complete(id);
    expect((await status()).credits).toBe(9);
  });

  it('replacement parts: charged, or free after the complete package in the same period', async () => {
    await release({ ...CONFIG, approvedFeatures: ['multipart.view', 'multipart.export'] });
    await subscribe('standard');
    const pkg = n(); await authorizeParts('package', 4, pkg); await complete(pkg);
    const p1 = n(); expect((await authorizeParts('part', 1, p1)).source).toBe('included'); await complete(p1);
    expect((await status()).used).toBe(2);
    await db.exec(`update public.commercial_policy set part_unit = 'free-after-package'`);
    const p2 = n(); expect((await authorizeParts('part', 1, p2)).source).toBe('repeat'); await complete(p2);
    expect((await authorizeParts('part', 1, n(), 'other-design')).source).toBe('included');
    expect((await status()).used).toBe(3);
  });

  it('repeat downloads and STL vs 3MF follow export_unit', async () => {
    await subscribe('standard');
    const run = async (fmts: string[]) => { for (const f of fmts) { const id = n(); await authorize(id, f); await complete(id); } return (await status()).used; };
    await db.exec(`update public.commercial_policy set export_unit = 'per-design-format'`);
    expect(await run(['stl', 'stl', '3mf', '3mf'])).toBe(2);
    await db.exec(`delete from public.export_ledger; update public.commercial_policy set export_unit = 'per-file'`);
    expect(await run(['stl', 'stl'])).toBe(2);
  });

  it('rewards count only when reviewed by an administrator and switched on', async () => {
    const [{ id }] = (await db.query<{ id: string }>(`insert into public.reward_entitlements (user_id, contribution_eur, exports_per_month) values ($1,79,30) returning id`, [USER])).rows;
    const review = (uid: string) => as(uid, `select public.review_reward($1,'approved',now(),null,'ok')`, [id]);
    await expect(review(USER)).rejects.toThrow(/Not authorized/);
    await review(ADMIN);
    expect((await authorize()).status).toBe('no-access');
    await db.exec(`update public.commercial_policy set rewards_enabled = true`);
    expect((await status())).toMatchObject({ plan: 'reward', included: 30 });
  });

  it('users cannot write any commercial table or touch another user’s export', async () => {
    for (const sql of [
      `insert into public.export_credits (user_id, source, quantity) values ('${USER}','admin',99)`,
      `insert into public.entitlements (user_id, kind, plan, status, stripe_subscription_id) values ('${USER}','subscription','ultimate','active','x')`,
      `delete from public.export_ledger`, `update public.commercial_policy set confirmed = true`,
      `insert into public.reward_entitlements (user_id, contribution_eur, exports_per_month) values ('${USER}',189,50)`,
      `select * from public.export_position('${ADMIN}')`,
    ]) await expect(as(USER, sql), sql).rejects.toThrow(/permission denied/);
    await subscribe('standard');
    const id = n();
    await authorize(id);
    expect(await complete(id, ADMIN)).toBe(false);
    expect((await as(ADMIN, `select * from public.export_ledger`)).length).toBe(0);
  });
});
