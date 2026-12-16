/**
 * A local stand-in for Supabase, for tests only. The database is a real Postgres (PGlite) with the real migrations, and
 * every request runs as the role and user of its token, so the row-level security of the product is what is tested.
 * Auth, REST and Storage are small imitations of the parts the website uses.
 *
 *   node e2e/supabase-stub.mjs [port]            all migrations
 *   STUB_MIGRATIONS=001,002,003 node e2e/supabase-stub.mjs
 *
 * For tests: GET /__emails (what would have been sent), POST /__sql (as the database owner), POST /__config.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'migrations');
export const migrationFiles = () => readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
export const migration = (f) => readFileSync(join(MIGRATIONS, f), 'utf8');

/** What Supabase provides before the first migration. */
export const PLATFORM = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text, email_confirmed_at timestamptz, new_email text, created_at timestamptz not null default now());
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create schema storage; grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, mime text, created_at timestamptz default now(), unique (bucket_id, name));
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant execute on all functions in schema auth, storage to anon, authenticated, service_role;
  alter table storage.objects enable row level security; alter table storage.buckets enable row level security;
  grant select, insert, update, delete on storage.objects to anon, authenticated; grant all on storage.objects, storage.buckets to service_role;
`;

const SECRET = 'local-test-only';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (claims) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`; return `${h}.${createHmac('sha256', SECRET).update(h).digest('base64url')}`; };
function verify(token) {
  const [h, p, s] = String(token ?? '').split('.');
  if (!s || createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null;
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  return claims.exp * 1000 > Date.now() ? claims : null;
}
const ident = (s) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error(`bad name ${s}`), { code: 'PGRST100' }); return `"${s}"`; };

export async function createStub({ migrations = migrationFiles() } = {}) {
  const db = new PGlite();
  await db.exec(PLATFORM);
  for (const f of migrations) await db.exec(migration(f));
  const emails = [], links = new Map(), refresh = new Map(), files = new Map();
  /** delay: ms per REST request · emailsLeft: further emails before the rate limit */
  const config = { delay: 0, emailsLeft: Infinity };

  // ------------------------------------------------------------ database access with the rights of the caller
  const as = (claims, fn) => db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims ?? {})]);
    await tx.exec(`set local role ${claims ? 'authenticated' : 'anon'}`);
    return fn(tx);
  });

  // ------------------------------------------------------------ auth
  const toUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at, ...(u.new_email ? { new_email: u.new_email } : {}), app_metadata: { provider: 'email' }, user_metadata: {}, identities: [], created_at: u.created_at });
  const users = async (where, v) => (await db.query(`select * from auth.users where ${where} = $1`, [v])).rows[0];
  function session(u, method = 'password') {
    const now = Math.floor(Date.now() / 1000);
    const refresh_token = randomUUID();
    const sid = randomUUID();
    refresh.set(refresh_token, { user: u.id, sid });
    return { access_token: sign({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, session_id: sid, amr: [{ method, timestamp: now }] }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token, user: toUser(u) };
  }
  const fail = (status, code, msg) => ({ status, json: { code: status, error_code: code, msg } });
  function mail(to, type, user, redirect, extra = {}) {
    if (config.emailsLeft <= 0) return fail(429, 'over_email_send_rate_limit', 'email rate limit exceeded');
    config.emailsLeft--;
    const token = randomUUID();
    links.set(token, { type, user, redirect, ...extra });
    emails.push({ to, type, path: `/auth/v1/verify?token=${token}&type=${type}&redirect_to=${encodeURIComponent(redirect ?? '')}` });
    return null;
  }

  async function auth(path, method, url, body, claims, token) {
    const redirect = url.searchParams.get('redirect_to');
    const email = String(body?.email ?? '').toLowerCase();
    if (path === 'signup') {
      if ((body.password ?? '').length < 6) return fail(422, 'weak_password', 'Password should be at least 6 characters.');
      const old = await users('email', email);
      if (old?.email_confirmed_at) return { status: 200, json: { ...toUser(old), id: randomUUID(), email } }; // Supabase does not reveal that the address is taken
      const u = old ?? (await db.query(`insert into auth.users (email, password) values ($1, $2) returning *`, [email, body.password])).rows[0];
      return mail(email, 'signup', u.id, redirect) ?? { status: 200, json: toUser(u) };
    }
    if (path === 'token') {
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const r = refresh.get(body.refresh_token);
        const u = r && await users('id', r.user);
        if (!u) return fail(400, 'refresh_token_not_found', 'Invalid Refresh Token');
        refresh.delete(body.refresh_token);
        return { status: 200, json: session(u) };
      }
      const u = await users('email', email);
      if (!u || u.password !== body.password) return fail(400, 'invalid_credentials', 'Invalid login credentials');
      if (!u.email_confirmed_at) return fail(400, 'email_not_confirmed', 'Email not confirmed');
      return { status: 200, json: session(u) };
    }
    if (path === 'recover' || path === 'otp' || path === 'resend') {
      const u = await users('email', email);
      if (!u) return { status: 200, json: {} };
      return mail(email, path === 'recover' ? 'recovery' : path === 'otp' ? 'magiclink' : 'signup', u.id, redirect) ?? { status: 200, json: {} };
    }
    if (path === 'verify') {
      const l = links.get(url.searchParams.get('token'));
      const back = redirect || l?.redirect || '/';
      if (!l) return { status: 303, location: `${back}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired` };
      links.delete(url.searchParams.get('token'));
      if (l.type === 'email_change') await db.query(`update auth.users set email = $2, new_email = null where id = $1`, [l.user, l.newEmail]);
      const u = (await db.query(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1 returning *`, [l.user])).rows[0];
      const s = session(u, 'otp');
      return { status: 303, location: `${back}#access_token=${s.access_token}&expires_in=3600&expires_at=${s.expires_at}&refresh_token=${s.refresh_token}&token_type=bearer&type=${l.type}` };
    }
    const me = claims && await users('id', claims.sub);
    if (!me) return fail(token ? 403 : 401, 'session_not_found', 'Session not found');
    if (path === 'logout') {
      const scope = url.searchParams.get('scope') ?? 'global';
      for (const [k, v] of refresh) if (v.user === me.id && (scope === 'global' || (scope === 'local') === (v.sid === claims.session_id))) refresh.delete(k);
      return { status: 204 };
    }
    if (path === 'user' && method === 'GET') return { status: 200, json: toUser(me) };
    if (path === 'user' && method === 'PUT') {
      if (body.password) {
        if (body.password === me.password) return fail(422, 'same_password', 'New password should be different from the old password.');
        await db.query(`update auth.users set password = $2 where id = $1`, [me.id, body.password]);
      }
      if (email) {
        const limited = mail(email, 'email_change', me.id, redirect, { newEmail: email });
        if (limited) return limited;
        await db.query(`update auth.users set new_email = $2 where id = $1`, [me.id, email]);
      }
      return { status: 200, json: toUser(await users('id', me.id)) };
    }
    return fail(404, 'not_found', path);
  }

  // ------------------------------------------------------------ REST (the PostgREST subset that the website uses)
  const column = (c) => {
    if (c.trim() === '*') return '*';
    const m = /^(?:([A-Za-z_]+):)?([a-z_]+)(?:->>([A-Za-z_]+))?$/.exec(c.trim());
    if (!m) throw Object.assign(new Error(`bad column ${c}`), { code: 'PGRST100' });
    return m[3] ? `${ident(m[2])} ->> '${m[3]}' as "${m[1] ?? m[3]}"` : `${ident(m[2])}${m[1] ? ` as "${m[1]}"` : ''}`;
  };
  const pgError = (e, claims) => {
    const status = { 23505: 409, 23503: 409, 42501: claims ? 403 : 401, '42P01': 404, 42883: 404 }[e.code] ?? 400;
    const code = { '42P01': 'PGRST205', 42883: 'PGRST202' }[e.code] ?? e.code ?? 'XX000';
    return { status, json: { code, message: e.message, details: e.detail ?? null, hint: e.hint ?? null } };
  };
  async function rest(path, method, url, body, claims, headers) {
    const prefer = headers.prefer ?? '';
    const args = [];
    const p = (v) => { args.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v); return `$${args.length}`; };
    try {
      if (path.startsWith('rpc/')) {
        const named = Object.entries(body ?? {}).map(([k, v]) => `${ident(k)} => ${p(v)}`).join(', ');
        const rows = await as(claims, async (tx) => (await tx.query(`select public.${ident(path.slice(4))}(${named}) r`, args)).rows);
        return { status: 200, json: rows[0]?.r === '' ? null : rows[0]?.r ?? null };
      }
      const table = `public.${ident(path)}`;
      const q = url.searchParams;
      const where = [...q].filter(([k]) => !['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k)).map(([k, v]) => {
        const [, op, value] = /^(eq|gt|gte|lt|lte|is)\.(.*)$/s.exec(v) ?? [];
        if (op === 'is') return `${ident(k)} is null`;
        return `${ident(k)} ${{ eq: '=', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op]} ${p(value)}`;
      });
      const cond = where.length ? ` where ${where.join(' and ')}` : '';
      const cols = q.get('select') ? q.get('select').split(',').map(column).join(', ') : '*';
      const returning = prefer.includes('return=representation') ? ` returning ${cols}` : '';
      let sql;
      if (method === 'GET' || method === 'HEAD') {
        const order = q.get('order') ? ` order by ${q.get('order').split(',').map((o) => { const [c, dir] = o.split('.'); return `${ident(c)} ${dir === 'desc' ? 'desc' : 'asc'}`; }).join(', ')}` : '';
        sql = `select ${cols} from ${table}${cond}${order}${q.get('limit') ? ` limit ${Number(q.get('limit'))}` : ''}`;
        if (method === 'HEAD') sql = `select count(*)::int n from ${table}${cond}`;
      } else if (method === 'POST') {
        const keys = Object.keys(body);
        sql = `insert into ${table} (${keys.map(ident).join(', ')}) values (${keys.map((k) => p(body[k])).join(', ')})`;
        if (prefer.includes('resolution=merge-duplicates')) sql += ` on conflict (${q.get('on_conflict') ? q.get('on_conflict').split(',').map(ident).join(', ') : path === 'profiles' ? 'user_id' : 'id'}) do update set ${keys.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`;
        sql += returning;
      } else if (method === 'PATCH') sql = `update ${table} set ${Object.keys(body).map((k) => `${ident(k)} = ${p(body[k])}`).join(', ')}${cond}${returning}`;
      else if (method === 'DELETE') sql = `delete from ${table}${cond}${returning}`;
      const rows = await as(claims, async (tx) => (await tx.query(sql, args)).rows);
      if (method === 'HEAD') return { status: 200, headers: { 'content-range': `*/${rows[0].n}` } };
      if (!returning && method !== 'GET') return { status: method === 'POST' ? 201 : 204 };
      if ((headers.accept ?? '').includes('vnd.pgrst.object')) return rows.length === 1 ? { status: method === 'POST' ? 201 : 200, json: rows[0] } : { status: 406, json: { code: 'PGRST116', message: 'not a single row', details: `The result contains ${rows.length} rows`, hint: null } };
      return { status: method === 'POST' ? 201 : 200, json: rows, headers: { 'content-range': `0-${rows.length}/*` } };
    } catch (e) { return pgError(e, claims); }
  }

  // ------------------------------------------------------------ storage (private files, decided by the policies in storage.objects)
  async function storage(path, method, url, raw, claims, headers) {
    const body = () => { try { return JSON.parse(raw.toString() || '{}'); } catch { return {}; } };
    const denied = { status: 400, json: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } };
    const visible = async (bucket, name) => (await as(claims, (tx) => tx.query(`select name, mime from storage.objects where bucket_id = $1 and name = $2`, [bucket, name]))).rows[0];
    const m = /^object\/(?:(list|sign|authenticated|public)\/)?([^/]+)(?:\/(.+))?$/.exec(path);
    if (!m) return { status: 404, json: { message: path } };
    const [, action, bucket, rest_] = m;
    const name = rest_ && decodeURIComponent(rest_);
    const info = (await db.query(`select * from storage.buckets where id = $1`, [bucket])).rows[0];
    if (!info) return { status: 400, json: { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' } };
    if (action === 'public') return { status: 400, json: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
    if (action === 'list') {
      const { prefix = '' } = body();
      const base = prefix ? `${prefix.replace(/\/$/, '')}/` : '';
      const { rows } = await as(claims, (tx) => tx.query(`select name from storage.objects where bucket_id = $1 and name like $2`, [bucket, `${base}%`]));
      return { status: 200, json: [...new Set(rows.map((r) => r.name.slice(base.length).split('/')[0]))].map((n) => ({ name: n, id: null })) };
    }
    if (action === 'sign' && method === 'POST') {
      const out = [];
      for (const f of body().paths) out.push(await visible(bucket, f) ? { path: f, error: null, signedURL: `/object/sign/${bucket}/${f}?token=${sign({ f: `${bucket}/${f}`, exp: Math.floor(Date.now() / 1000) + body().expiresIn })}` } : { path: f, error: 'Either the object does not exist or you do not have access to it', signedURL: null });
      return { status: 200, json: out };
    }
    const send = (f) => (files.get(f) ? { status: 200, bytes: files.get(f).bytes, headers: { 'content-type': files.get(f).mime } } : { status: 400, json: { statusCode: '404', message: 'Object not found' } });
    if (action === 'sign') return verify(url.searchParams.get('token'))?.f === `${bucket}/${name}` ? send(`${bucket}/${name}`) : { status: 400, json: { message: 'InvalidJWT' } };
    if (method === 'GET') return await visible(bucket, name) ? send(`${bucket}/${name}`) : { status: 400, json: { statusCode: '404', message: 'Object not found' } };
    if (method === 'DELETE') {
      const gone = [];
      for (const f of body().prefixes ?? []) gone.push(...(await as(claims, (tx) => tx.query(`delete from storage.objects where bucket_id = $1 and name = $2 returning name`, [bucket, f]))).rows);
      for (const g of gone) files.delete(`${bucket}/${g.name}`);
      return { status: 200, json: gone };
    }
    // upload: a form with the file, or the bytes themselves
    let bytes = raw, mime = headers['content-type'] ?? '';
    if (mime.startsWith('multipart/form-data')) {
      const form = await new Response(raw, { headers: { 'content-type': mime } }).formData();
      const file = [...form.values()].find((v) => typeof v !== 'string');
      bytes = Buffer.from(await file.arrayBuffer()); mime = file.type;
    }
    if (bytes.length > info.file_size_limit) return { status: 400, json: { statusCode: '413', message: 'The object exceeded the maximum allowed size' } };
    if (!info.allowed_mime_types.includes(mime)) return { status: 400, json: { statusCode: '415', message: `mime type ${mime} is not supported` } };
    try {
      await as(claims, (tx) => tx.query(`insert into storage.objects (bucket_id, name, mime) values ($1, $2, $3)${headers['x-upsert'] === 'true' ? ' on conflict (bucket_id, name) do update set mime = excluded.mime' : ''}`, [bucket, name, mime]));
    } catch (e) { return e.code === '42501' ? denied : { status: 400, json: { statusCode: '409', message: e.message } }; }
    files.set(`${bucket}/${name}`, { bytes, mime });
    return { status: 200, json: { Key: `${bucket}/${name}`, Id: randomUUID() } };
  }

  // ------------------------------------------------------------ HTTP
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  async function handle(req) {
    const url = new URL(req.url, 'http://stub');
    const raw = req.body;
    const json = () => { try { return JSON.parse(raw.toString() || 'null'); } catch { return null; } };
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const claims = verify(bearer);
    const [, service, , path] = /^\/([a-z_]+)(\/v1\/(.*))?$/.exec(url.pathname) ?? [];
    if (service === '__emails') return { status: 200, json: emails };
    if (service === '__config') { Object.assign(config, json()); return { status: 200, json: {} }; }
    if (service === '__sql') return { status: 200, json: (await db.query(json().sql, json().args ?? [])).rows };
    if (service === 'auth') return auth(path, req.method, url, json(), claims, bearer);
    if (service === 'storage') return storage(path, req.method, url, raw, claims, req.headers);
    if (service === 'rest') {
      if (config.delay) await new Promise((r) => setTimeout(r, config.delay));
      // a token that is not valid (any more) is refused, as PostgREST does; the public key means: a visitor
      if (bearer && !claims && bearer.split('.').length === 3) return { status: 401, json: { code: 'PGRST301', message: 'JWT expired', details: null, hint: null } };
      return rest(path, req.method, url, json(), claims, req.headers);
    }
    return { status: 404, json: { message: url.pathname } };
  }
  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') { res.writeHead(200, CORS); res.end(); return; }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let r;
    try { r = await handle({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) }); } catch (e) { r = { status: 500, json: { message: String(e?.stack ?? e) } }; }
    res.writeHead(r.status, { ...CORS, ...(r.json !== undefined ? { 'content-type': 'application/json' } : {}), ...r.headers, ...(r.location ? { location: r.location } : {}) });
    res.end(r.bytes ?? (r.json !== undefined ? JSON.stringify(r.json) : undefined));
  });
  return {
    db, as, emails, files, config, refresh,
    listen: (port = 0) => new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server.address().port))),
    close: () => new Promise((ok) => { server.closeAllConnections(); server.close(() => ok()); }).then(() => db.close()),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const only = process.env.STUB_MIGRATIONS?.split(',');
  const stub = await createStub({ migrations: migrationFiles().filter((f) => !only || only.some((x) => f.startsWith(x))) });
  console.log(`Supabase stand-in on http://127.0.0.1:${await stub.listen(Number(process.argv[2] ?? 4399))}`);
}
