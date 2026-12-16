/**
 * Accounts and cloud projects in a real browser, against the local Supabase stand-in (real Postgres, real migrations, real
 * row-level security; only the mail delivery is imitated). Needs a production build that points to it:
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4399 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon node node_modules/next/dist/bin/next build
 *   E2E_RELEASE=accounts node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local accounts.spec
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { clickDimension, downloadBytes, monitor, openCategory, store, validateFile, waitGeometry } from './helpers';

test.skip(process.env.E2E_RELEASE !== 'accounts', 'needs E2E_RELEASE=accounts and a build with the stand-in URL');

const SB_PORT = process.env.E2E_SUPABASE_PORT ?? '4399';
const SB = `http://127.0.0.1:${SB_PORT}`;
const PASS = 'correct horse battery';
const SHOTS = join(__dirname, '..', 'docs', 'release', 'screenshots', 'accounts');
let server: ChildProcess;
async function startServer(migrations = '') {
  server = spawn(process.execPath, [process.env.E2E_SUPABASE ?? join(__dirname, 'supabase-stub.mjs'), SB_PORT], { env: { ...process.env, ...(migrations ? { STUB_MIGRATIONS: migrations } : {}) }, stdio: 'pipe' });
  await new Promise<void>((ok, no) => { server.stdout!.on('data', (d) => String(d).includes('stand-in') && ok()); server.on('exit', (c) => no(new Error(`stand-in ended: ${c}`))); server.stderr!.on('data', (d) => process.stderr.write(d)); });
}
test.afterEach(() => { server?.removeAllListeners('exit'); server?.kill(); });

const post = (path: string, body: unknown) => fetch(`${SB}/${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
const sql = <T = Record<string, unknown>>(q: string, args: unknown[] = []) => post('__sql', { sql: q, args }) as Promise<T[]>;
const account = (email: string) => sql(`insert into auth.users (email, password, email_confirmed_at) values ($1, $2, now())`, [email, PASS]);
const lastMail = async (type: string) => ((await fetch(`${SB}/__emails`).then((r) => r.json())) as { to: string; type: string; path: string }[]).filter((m) => m.type === type).at(-1)!;
const projects = () => sql<{ id: string; name: string; email: string; wall: string }>(`select p.id, p.name, u.email, p.design -> 'params' ->> 'wall' wall from public.projects p join auth.users u on u.id = p.user_id order by p.created_at`);
const shot = async (page: Page, name: string) => { mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(500); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };

async function prepare(page: Page) {
  await page.goto('/icon.svg');
  await page.evaluate(() => localStorage.setItem('casestudio.onboarded', '1'));
}
async function signIn(page: Page, email: string, password = PASS) {
  await page.goto('/account');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByTestId('auth-submit').click();
}
async function studio(page: Page) {
  await page.goto('/studio?debug');
  await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
  await waitGeometry(page);
}
const status = (page: Page) => page.getByTestId('save-status');
const saved = (page: Page) => expect(status(page)).toHaveAttribute('data-status', 'saved', { timeout: 30_000 });
const rename = (page: Page, name: string) => store(page, `(s, n) => s.update((d) => ({ ...d, name: n }))`, name);
const second = async (page: Page): Promise<{ page: Page; context: BrowserContext }> => { const context = await page.context().browser()!.newContext({ viewport: { width: 1280, height: 800 } }); const p = await context.newPage(); await prepare(p); return { page: p, context }; };

test('accounts: register, confirm by email, sign in, forgotten password, sign out', async ({ page }) => {
  await startServer();
  const d = monitor(page);
  await prepare(page);
  await page.goto('/');
  await page.getByTestId('nav-account').filter({ visible: true }).click();
  await expect(page.getByTestId('auth-form')).toBeVisible();
  for (const other of ['Google', 'Apple', 'GitHub', 'Facebook']) await expect(page.getByRole('button', { name: other })).toHaveCount(0);
  await shot(page, 'sign-in');

  await page.getByTestId('auth-form').getByRole('button', { name: 'Create account' }).first().click();
  await page.getByLabel('Email').pressSequentially('ada@example.com');
  await page.getByLabel('Password').pressSequentially('short');
  await expect(page.getByTestId('auth-submit')).toBeDisabled();
  await page.getByLabel('Password').fill(PASS);
  // the mail limit is explained and nothing typed is lost
  await post('__config', { emailsLeft: 0 });
  await page.getByTestId('auth-submit').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Too many emails' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('ada@example.com');
  await post('__config', { emailsLeft: 100 });
  await page.getByTestId('auth-submit').click();
  await expect(page.getByText('Check your inbox')).toBeVisible();
  await shot(page, 'confirm-email');

  // not confirmed yet
  await signIn(page, 'ada@example.com');
  await expect(page.getByText('Please confirm your email address first')).toBeVisible();
  const link = SB + (await lastMail('signup')).path;
  await page.goto(link);
  await expect(page.getByTestId('dashboard')).toBeVisible();
  expect(page.url()).not.toContain('access_token');
  await expect(page.getByTestId('account-email')).toHaveText('ada@example.com');
  await expect(page.locator('main')).not.toContainText(/credit|subscription|€/i);

  // stays signed in over a reload
  await page.reload();
  await expect(page.getByTestId('dashboard')).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Ada');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByTestId('greeting')).toHaveText('Hello, Ada');
  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('auth-form')).toBeVisible();

  // the link was used
  await page.goto(link);
  await expect(page.getByText('This link has expired or was already used')).toBeVisible();
  expect(page.url()).not.toContain('error');

  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByRole('button', { name: 'Forgot your password?' }).click();
  await page.getByTestId('auth-submit').click();
  await expect(page.getByText('If this address has an account')).toBeVisible();
  await page.goto(SB + (await lastMail('recovery')).path);
  await expect(page.getByTestId('new-password')).toBeVisible();
  await shot(page, 'new-password');
  await page.getByLabel('New password').fill('a completely new one');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByTestId('dashboard')).toBeVisible();
  await page.getByTestId('sign-out').click();
  await signIn(page, 'ada@example.com');
  await expect(page.getByText('The email address or the password is not correct.')).toBeVisible();
  await signIn(page, 'ada@example.com', 'a completely new one');
  await expect(page.getByTestId('greeting')).toHaveText('Hello, Ada');
  expect(d.pageErrors).toEqual([]);
});

test('accounts: a guest’s designs are offered for the account, saved by themselves and open on another device', async ({ page }) => {
  await startServer(); await account('ada@example.com');
  const d = monitor(page);
  await prepare(page); await studio(page);
  await expect(status(page)).toHaveAttribute('data-status', 'idle');
  await rename(page, 'Made as a guest');
  await saved(page); await expect(status(page)).toHaveAttribute('data-place', 'browser');
  await page.goto('/projects');
  await expect(page.getByTestId('guest-hint')).toBeVisible();
  await expect(page.getByTestId('design-card')).toHaveCount(1);

  await signIn(page, 'ada@example.com');
  await expect(page.getByTestId('transfer-banner')).toContainText('1 design is only in this browser');
  expect(await projects()).toEqual([]); // not without being asked
  await shot(page, 'dashboard-transfer');
  await page.getByRole('button', { name: 'Copy to my account' }).click();
  await expect(page.getByTestId('transfer-banner')).toContainText('1 design is now in your account');
  expect((await projects()).map((p) => p.name)).toEqual(['Made as a guest']);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('casestudio.projects')!).length)).toBe(1); // the original stays

  await page.goto('/projects');
  await page.getByTestId('design-card').filter({ hasText: 'Made as a guest' }).getByRole('button').first().click();
  await page.waitForURL(/studio/);
  await studio(page);
  await store(page, `(s) => s.update((d) => ({ ...d, params: { ...d.params, pattern: 'hex' } }))`);
  await expect(status(page)).toHaveAttribute('data-status', 'saving');
  await saved(page);
  await expect(status(page)).toContainText('All changes saved.'); await expect(status(page)).toHaveAttribute('data-place', 'account');
  await shot(page, 'studio-saved');

  const b = await second(page);
  await signIn(b.page, 'ada@example.com');
  await expect(b.page.getByTestId('design-count')).toContainText('1 design');
  await b.page.goto('/projects');
  await b.page.getByTestId('design-card').getByRole('button').first().click();
  await b.page.waitForURL(/studio/);
  await studio(b.page);
  expect(await store(b.page, '(s) => [s.design.name, s.design.params.pattern]')).toEqual(['Made as a guest', 'hex']);
  // both devices change the same design
  await rename(b.page, 'Changed on the second device'); await saved(b.page);
  await page.bringToFront();
  await store(page, `(s) => s.update((d) => ({ ...d, params: { ...d.params, pattern: 'waves' } }))`);
  await expect(page.getByTestId('conflict-dialog')).toBeVisible({ timeout: 30_000 });
  await expect(status(page)).toContainText('Synchronization required.');
  await shot(page, 'conflict');
  expect((await projects()).map((p) => p.name)).toEqual(['Changed on the second device']);
  await page.getByRole('button', { name: 'Keep both: save mine as a new design' }).click();
  await saved(page);
  expect((await projects()).map((p) => p.name)).toEqual(['Changed on the second device', 'Made as a guest (my version)']);
  await b.context.close();
  expect(d.pageErrors).toEqual([]);
});

test('accounts: offline work is kept and saved later; a closed tab loses nothing', async ({ page, context }) => {
  await startServer(); await account('ada@example.com');
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await studio(page); await rename(page, 'Online'); await saved(page);
  await context.setOffline(true);
  await rename(page, 'On the train');
  await expect(status(page)).toContainText('Offline — changes saved locally.', { timeout: 20_000 });
  await shot(page, 'offline');
  expect((await projects())[0].name).toBe('Online');
  await context.setOffline(false);
  await saved(page);
  expect((await projects()).map((p) => p.name)).toEqual(['On the train']);
  // changed and reloaded at once, before the automatic save
  page.on('dialog', (x) => void x.accept());
  await rename(page, 'Last second');
  await page.reload(); await waitGeometry(page);
  await expect.poll(async () => (await projects()).map((p) => p.name), { timeout: 30_000 }).toEqual(['Last second']);
});

test('accounts: My Designs: pictures, search, filters, sorting, rename, duplicate, delete', async ({ page }) => {
  await startServer(); await account('ada@example.com');
  const d = monitor(page);
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await page.goto('/projects');
  await expect(page.getByTestId('library-empty')).toBeVisible();
  await shot(page, 'library-empty');
  await studio(page);
  await rename(page, 'Blue waves'); await saved(page);
  await expect.poll(async () => (await sql(`select 1 from storage.objects`)).length, { timeout: 60_000 }).toBe(1);
  const design = await store<Record<string, unknown>>(page, '(s) => s.design');
  const uid = (await sql<{ id: string }>(`select id from auth.users`))[0].id;
  for (const [name, phoneId, materialId] of [['Samsung rugged', 'samsung-galaxy-s26-ultra', 'pla'], ['Second iPhone', 'apple-iphone-16', 'petg']]) await sql(`insert into public.projects (user_id, name, design) values ($1, $2, $3)`, [uid, name, { ...design, name, phoneId, materialId }]);

  await page.goto('/projects');
  const cards = page.getByTestId('design-card');
  await expect(cards).toHaveCount(3);
  const picture = cards.filter({ hasText: 'Blue waves' }).locator('img');
  await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await shot(page, 'library');
  await page.getByLabel('Search designs').fill('rugged'); await expect(cards).toHaveCount(1);
  await page.getByLabel('Search designs').fill('');
  await page.getByLabel('Manufacturer').selectOption('Samsung'); await expect(cards).toHaveText([/Samsung rugged/]);
  await page.getByLabel('Manufacturer').selectOption('');
  await page.getByLabel('Sort by').selectOption('name'); await expect(cards).toHaveText([/Blue waves/, /Samsung rugged/, /Second iPhone/]);
  await page.getByRole('radio', { name: 'List' }).click(); await expect(cards).toHaveCount(3);
  await shot(page, 'library-list');

  const menu = async (name: string, item: string) => { await page.getByRole('button', { name: `More for ${name}`, exact: true }).click(); await page.getByRole('menuitem', { name: item }).click(); };
  await menu('Second iPhone', 'Rename');
  await page.getByTestId('ask-dialog').getByLabel('Name').fill('My iPhone 16'); await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(cards.filter({ hasText: 'My iPhone 16' })).toHaveCount(1);
  await menu('Blue waves', 'Duplicate'); await expect(cards).toHaveCount(4);
  await menu('Samsung rugged', 'Delete');
  await expect(page.getByTestId('ask-dialog')).toContainText('cannot be undone');
  await page.getByRole('button', { name: 'Cancel' }).click(); await expect(cards).toHaveCount(4);
  await menu('Samsung rugged', 'Delete'); await page.getByTestId('ask-dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(cards).toHaveCount(3);
  expect((await projects()).map((p) => p.name).sort()).toEqual(['Blue waves', 'Blue waves copy', 'My iPhone 16']);
  expect(d.pageErrors).toEqual([]);
});

test('accounts: two people at one computer, and each other’s links', async ({ page }) => {
  await startServer(); await account('ada@example.com'); await account('ben@example.com');
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await studio(page); await rename(page, 'Private to Ada'); await saved(page);
  await page.goto('/account'); await page.getByTestId('sign-out').click(); await expect(page.getByTestId('auth-form')).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Private to Ada');
  await signIn(page, 'ben@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await page.goto('/projects'); await expect(page.getByTestId('library-empty')).toBeVisible();
  await studio(page); expect(await store(page, '(s) => s.design.name')).not.toBe('Private to Ada');
  // with Ben's own token, straight at the interface of the server
  const id = (await projects())[0].id;
  const answer = await page.evaluate(async ([base, pid]) => {
    const token = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))!)!).access_token;
    const h = { authorization: `Bearer ${token}`, 'content-type': 'application/json', prefer: 'return=representation' };
    const u = `${base}/rest/v1/projects?id=eq.${pid}&select=id`;
    return [await (await fetch(u, { headers: h })).json(), await (await fetch(u, { method: 'PATCH', headers: h, body: '{"name":"x"}' })).json(), await (await fetch(u, { method: 'DELETE', headers: h })).json(), (await fetch(u)).status];
  }, [SB, id]);
  expect(answer).toEqual([[], [], [], 401]);
  expect((await projects()).map((p) => [p.name, p.email])).toEqual([['Private to Ada', 'ada@example.com']]);
});

test('accounts: downloads are listed; email, password and deleting the account', async ({ page }) => {
  await startServer(); await account('ada@example.com');
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await studio(page); await rename(page, 'Download me'); await saved(page);
  await openCategory(page, 'Export');
  await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('export-stl').filter({ visible: true }).first().click()]);
  await expect(page.getByTestId('export-done').filter({ visible: true }).first()).toBeVisible();
  await page.goto('/account');
  await expect(page.getByTestId('export-history')).toContainText('Download me · STL');
  await shot(page, 'dashboard');
  await page.screenshot({ path: join(SHOTS, 'dashboard-full.png'), fullPage: true });

  await page.getByLabel('New email address').fill('lovelace@example.com'); await page.getByRole('button', { name: 'Change email' }).click();
  await expect(page.getByText('We have sent a confirmation link')).toBeVisible();
  // the real server wants a confirmation from the old and the new inbox, the stand-in sends one link
  const links = ((await fetch(`${SB}/__emails`).then((r) => r.json())) as { type: string; path: string }[]).filter((m) => m.type === 'email_change');
  for (const [i, l] of links.entries()) {
    await page.goto(SB + l.path);
    if (i < links.length - 1) { await expect(page.getByText('One more step: open the link we sent to your other address')).toBeVisible(); await expect(page.getByTestId('account-email')).toHaveText('ada@example.com'); }
  }
  await expect(page.getByTestId('account-email')).toHaveText('lovelace@example.com');
  await page.getByLabel('Current password').fill('wrong one'); await page.getByLabel('New password').fill('a completely new one');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('The email address or the password is not correct.')).toBeVisible();
  await page.getByLabel('Current password').fill(PASS); await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Your password is changed')).toBeVisible();

  await page.getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByTestId('ask-dialog')).toContainText('deleted for good');
  await page.getByTestId('ask-dialog').getByLabel('Password').fill('a completely new one');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.waitForURL(/\/$/);
  expect(await projects()).toEqual([]); expect(await sql(`select 1 from auth.users`)).toEqual([]); expect(await sql(`select 1 from storage.objects`)).toEqual([]);
});

test('accounts: with the tables of today’s live site (migration 006 not applied) saving and the library work', async ({ page }) => {
  await startServer('001,002,003'); await account('ada@example.com');
  const d = monitor(page);
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recent designs' })).toBeVisible();
  for (const n of ['Recent downloads', 'Profile']) await expect(page.getByRole('heading', { name: n })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete account' })).toHaveCount(0);
  await studio(page); await rename(page, 'Old tables'); await saved(page);
  await store(page, `(s) => s.update((d) => ({ ...d, params: { ...d.params, pattern: 'hex' } }))`); await saved(page);
  await expect.poll(async () => (await sql<{ ok: boolean }>(`select thumbnail is not null ok from public.projects`))[0].ok, { timeout: 60_000 }).toBe(true);
  await page.goto('/projects');
  await expect(page.getByTestId('design-card')).toHaveText([/Old tables/]);
  await expect(page.getByTestId('design-card').locator('img')).toBeVisible();
  expect(d.pageErrors).toEqual([]);
});

test('accounts: small screens, light and dark', async ({ page }) => {
  await startServer(); await account('ada@example.com');
  const d = monitor(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page);
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => localStorage.setItem('casestudio.theme', t), theme);
    await page.goto('/account');
    await expect(page.getByTestId('auth-form').or(page.getByTestId('dashboard'))).toBeVisible();
    if (theme === 'light') { await shot(page, 'mobile-sign-in'); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible(); await studio(page); await rename(page, 'On my phone'); await saved(page); await page.waitForTimeout(4000); }
    for (const p of ['/account', '/projects', '/export']) {
      await page.goto(p); await page.waitForTimeout(800);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${p} ${theme}`).toBeLessThanOrEqual(1);
      await page.screenshot({ path: join(SHOTS, `mobile-${p.slice(1)}-${theme}.png`), fullPage: true });
    }
    await studio(page);
    await expect(status(page)).toBeAttached();
    await page.getByTestId('project-menu').click(); await expect(page.getByRole('menuitem', { name: 'Save as…' })).toBeVisible();
    await shot(page, `mobile-studio-${theme}`);
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const p of ['/account', '/projects']) { await page.goto(p); await page.waitForTimeout(800); await shot(page, `${p.slice(1)}-dark`); }
  expect(d.pageErrors).toEqual([]);
});

test('accounts: signing out in one tab closes the design in the other', async ({ page, context }) => {
  await startServer(); await account('ada@example.com');
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await studio(page); await rename(page, 'Open in two tabs'); await saved(page);
  const tab = await context.newPage();
  await tab.goto('/account'); await tab.getByTestId('sign-out').click(); await expect(tab.getByTestId('auth-form')).toBeVisible();
  await expect.poll(() => store(page, '(s) => s.design.name')).not.toBe('Open in two tabs');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Open in two tabs');
});

test('accounts: a size typed into the 2D drawing is saved, opens on another device and is in its files', async ({ page }) => {
  await startServer(); await account('ada@example.com');
  const d = monitor(page);
  await prepare(page); await signIn(page, 'ada@example.com');
  await expect(page.getByTestId('dashboard')).toBeVisible(); // signed in
  await studio(page);
  const stl = async (p: Page) => {
    await openCategory(p, 'Export');
    const [file] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.getByTestId('export-stl').filter({ visible: true }).first().click()]);
    const path = join(test.info().outputDir, `${Math.random()}.stl`); await file.saveAs(path);
    expect(validateFile(path).ok).toBe(true);
    const close = p.getByRole('button', { name: 'Close panel' }).filter({ visible: true }); // on a phone the sheet covers the drawing
    if (await close.count()) await close.first().click();
    return Buffer.from(await downloadBytes(file));
  };
  const original = await stl(page);

  await page.getByTestId('workspace-view-2d').click();
  const settled = (p: Page) => expect(p.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 30_000 });
  const power = (p: Page) => p.locator('g[data-testid^="dim-btn:"][data-testid*="power"][data-testid$=":length"]').first();
  await settled(page);
  const id = (await power(page).getAttribute('data-testid'))!.slice('dim-'.length, -':length'.length);
  const value = +(Number(await power(page).getAttribute('data-value')) + 1).toFixed(2);
  await clickDimension(power(page));
  await page.getByTestId('dim-input').fill(String(value));
  await page.getByTestId('dim-input').press('Enter');
  await waitGeometry(page); await settled(page);
  await expect(power(page)).toHaveAttribute('data-value', String(value));
  await saved(page); await expect(status(page)).toHaveAttribute('data-place', 'account');
  const opening = await store(page, '(s, id) => s.design.openings[id]', id);
  const rows = await sql<{ o: unknown }>(`select design -> 'openings' -> $1::text o from public.projects`, [id]);
  expect(rows).toHaveLength(1); expect(rows[0].o).toEqual(opening);

  // the other device: same size in the drawing, and the same file byte for byte
  const b = await second(page);
  await signIn(b.page, 'ada@example.com');
  await expect(b.page.getByTestId('design-count')).toContainText('1 design');
  await b.page.goto('/projects');
  await b.page.getByTestId('design-card').getByRole('button').first().click();
  await b.page.waitForURL(/studio/); await studio(b.page);
  await b.page.getByTestId('workspace-view-2d').click(); await settled(b.page);
  await expect(power(b.page)).toHaveAttribute('data-value', String(value));
  const here = await stl(page), there = await stl(b.page);
  expect(here.equals(original)).toBe(false);
  expect(there.equals(here)).toBe(true);
  await b.context.close();
  expect(d.pageErrors).toEqual([]);
});

test('accounts: the way to the sign-in page, from the website, the studio and a phone', async ({ page }) => {
  await startServer();
  const d = monitor(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepare(page);
  await page.goto('/');
  await page.getByTestId('nav-account').filter({ visible: true }).click();
  await expect(page.getByTestId('auth-submit')).toHaveText('Sign in');
  await page.getByTestId('nav-signup').click();
  await expect(page.getByTestId('auth-submit')).toHaveText('Create account');
  await page.getByTestId('nav-account').filter({ visible: true }).click();
  await expect(page.getByTestId('auth-submit')).toHaveText('Sign in');
  for (const width of [390, 640, 768, 900, 1024, 1280]) { // the links used to push "Sign in" out of a narrow window
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByTestId('nav-account').filter({ visible: true })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `page at ${width}`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // from the studio, too: the button in the bar, and the project menu (the only one on a phone)
  await studio(page);
  await page.getByTestId('studio-account').click();
  await expect(page.getByTestId('auth-form')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await studio(page);
  await expect(page.getByTestId('studio-account')).toBeHidden();
  expect(await page.locator('header').first().evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('project-menu').click();
  await page.getByRole('menuitem', { name: 'Sign in or sign up' }).click();
  await expect(page.getByTestId('auth-form')).toBeVisible();
  expect(d.pageErrors).toEqual([]);
});

test('accounts: my phones: saved privately, the same on another device, moved from a guest browser, gone after signing out', async ({ browser }) => {
  await startServer();
  await account('anna@example.com'); await account('ben@example.com');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await prepare(page);
  const list = (p: Page) => p.getByTestId('my-phone').filter({ visible: true });
  // a guest keeps a phone in this browser
  await studio(page);
  await page.getByTestId('create-custom-phone').click();
  await page.getByTestId('custom-model').fill('Guest phone');
  await page.getByTestId('keep-phone').click();
  await expect(page.getByText('in this browser')).toBeVisible();
  // the owner signs in and moves it to the account
  await signIn(page, 'anna@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await studio(page);
  await page.getByRole('radio', { name: 'Listed phones' }).filter({ visible: true }).click();
  await expect(list(page)).toHaveCount(1);
  await page.getByTestId('move-phones').click();
  await expect(list(page).first()).toHaveAttribute('data-place', 'account');
  expect(await page.evaluate(() => localStorage.getItem('casestudio.custom.phones'))).toBe('[]');
  await page.getByRole('button', { name: 'Duplicate Guest phone' }).click();
  await expect(list(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Rename Guest phone', exact: true }).click();
  await page.getByTestId('ask-dialog').getByRole('textbox').fill('Work phone');
  await page.getByTestId('ask-dialog').getByRole('button', { name: 'Rename' }).click();
  await expect(list(page).filter({ hasText: 'Work phone' })).toHaveCount(1);
  expect(await sql(`select count(*)::int n, count(distinct user_id)::int u from public.custom_phones`)).toEqual([{ n: 2, u: 1 }]);
  // another device of the same person
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p2 = await other.newPage();
  await prepare(p2); await signIn(p2, 'anna@example.com'); await expect(p2.getByTestId('dashboard')).toBeVisible(); await studio(p2);
  await expect(list(p2)).toHaveCount(2);
  await list(p2).filter({ hasText: 'Work phone' }).getByRole('button').first().click();
  await expect(p2.getByTestId('custom-phone-panel')).toBeVisible();
  await p2.getByRole('radio', { name: 'Listed phones' }).filter({ visible: true }).click();
  await p2.getByRole('button', { name: 'Delete Guest phone copy' }).click();
  await p2.getByTestId('ask-dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(list(p2)).toHaveCount(1);
  // somebody else sees nothing of it
  const stranger = await browser.newContext();
  const p3 = await stranger.newPage();
  await prepare(p3); await signIn(p3, 'ben@example.com'); await expect(p3.getByTestId('dashboard')).toBeVisible(); await studio(p3);
  await expect(p3.getByTestId('create-custom-phone').filter({ visible: true }).first()).toBeVisible();
  await p3.waitForTimeout(1500);
  await expect(p3.getByTestId('my-phone')).toHaveCount(0);
  // nothing private stays in the browser after signing out
  await page.goto('/account');
  await page.getByTestId('sign-out').click();
  await expect(page.getByTestId('auth-form')).toBeVisible();
  await studio(page);
  await expect(page.getByTestId('my-phone')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('Work phone');
  for (const c of [ctx, other, stranger]) await c.close();
});

test('accounts: a damaged custom-phone project opens as a repaired copy; switching phones keeps the own phone in the account', async ({ page }) => {
  await startServer(); await account('ada@example.com');
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await studio(page); await rename(page, 'Damaged'); await saved(page);
  await sql(`update public.projects set design = jsonb_set(design, '{phoneId}', '"custom-phone-lost"') where name = 'Damaged'`);
  const before = await sql<{ d: string }>(`select design::text d from public.projects where name = 'Damaged'`);
  await page.goto('/projects');
  await page.getByTestId('design-card').filter({ hasText: 'Damaged' }).getByRole('button').first().click();
  await page.waitForURL(/studio/);
  await page.waitForTimeout(3000);
  expect((await projects()).map((p) => p.name)).toEqual(['Damaged']); // looking at it stores nothing
  await page.goto('/studio?debug'); await waitGeometry(page);
  await expect.poll(() => store(page, '(s) => [s.design.name, s.design.phoneId]')).toEqual(['Damaged (repaired)', 'apple-iphone-15']);
  await store(page, "(s) => s.update((d) => ({ ...d, params: { ...d.params, wall: 2.2 } }))"); await saved(page);
  expect(await sql<{ d: string }>(`select design::text d from public.projects where name = 'Damaged'`)).toEqual(before);
  expect((await projects()).map((p) => p.name).sort()).toEqual(['Damaged', 'Damaged (repaired)']);
  // custom phone, then a listed one: the measurements are in the account, not in this browser
  await page.getByTestId('create-custom-phone').filter({ visible: true }).click();
  await page.getByTestId('custom-model').fill('Kept in the account'); await waitGeometry(page);
  await page.getByRole('radio', { name: 'Listed phones' }).filter({ visible: true }).click();
  await page.getByText('Apple iPhone 16 Pro', { exact: true }).click();
  await expect.poll(() => store(page, '(s) => s.design.phoneId')).toBe('apple-iphone-16-pro');
  expect(await sql(`select name from public.custom_phones`)).toEqual([{ name: 'Custom Kept in the account' }]);
  expect(await page.evaluate(() => localStorage.getItem('casestudio.custom.phones'))).toBeNull();
});

test('accounts: the material and colour of every part are saved and open on another device', async ({ page }) => {
  await startServer(); await account('ada@example.com');
  await prepare(page); await signIn(page, 'ada@example.com'); await expect(page.getByTestId('dashboard')).toBeVisible();
  await studio(page); await rename(page, 'Mixed materials');
  await store(page, `(s) => s.update((d) => ({ ...d, materialId: 'tpu-95a', assembly: { enabled: true, components: { 'main-contour': { materialId: 'petg', color: '#3a6df0' } } } }))`);
  await saved(page);
  const { page: p2, context } = await second(page);
  await prepare(p2); await signIn(p2, 'ada@example.com'); await expect(p2.getByTestId('dashboard')).toBeVisible();
  await p2.goto('/projects'); await p2.getByTestId('design-card').filter({ hasText: 'Mixed materials' }).getByRole('button').first().click();
  await p2.waitForURL(/studio/);
  await p2.goto('/studio?debug'); await waitGeometry(p2);
  expect(await store(p2, `(s) => [s.design.materialId, s.design.assembly.components['main-contour']]`)).toEqual(['tpu-95a', { materialId: 'petg', color: '#3a6df0' }]);
  expect(await store(p2, `(s) => s.geometry.assembly.components.find((c) => c.id === 'main-contour').materialId`)).toBe('petg');
  await context.close();
});
