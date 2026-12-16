/**
 * Release stages set by the (mocked) server: launch exports, later goals, fail-closed behaviour and the admin dashboard.
 *   NEXT_PUBLIC_PAYWALL=on NEXT_PUBLIC_SUPABASE_URL=https://paywall-test.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon \
 *     node node_modules/next/dist/bin/next build
 *   E2E_RELEASE=server node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local launch.spec
 * The database rules themselves are tested in tests/sql.test.ts.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { join } from 'node:path';
import { downloadBytes, openCategory, store, validateFile, waitGeometry } from './helpers';

test.skip(process.env.E2E_RELEASE !== 'server', 'needs E2E_RELEASE=server and a build with the mock Supabase URL');

const SB = 'https://paywall-test.supabase.co';
const SHOTS = join(__dirname, '..', 'docs', 'release', 'screenshots', 'after');
const shot = async (page: Page, name: string) => { mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(600); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'owner@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-05T00:00:00Z' };
const expiry = Math.floor(Date.now() / 1000) + 3600;
const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp: expiry })}.sig`, token_type: 'bearer', expires_in: 3600, expires_at: expiry, refresh_token: 'r', user };

interface Mock { stage: number; config?: Record<string, unknown>; stateStatus?: number; admin?: boolean; authorize?: string; calls: { fn: string; body: Record<string, unknown> }[] }
const mock = (m: Partial<Mock>): Mock => ({ stage: 0, calls: [], ...m });
const config = (m: Mock) => ({ stage: m.stage, fundingReached: [], approvedFeatures: [], disabledFeatures: [], approvedDevices: [], deviceGroups: {}, checkoutEnabled: false, exportAccess: 'metered', campaignUrl: null, ...m.config });

async function start(page: Page, m: Mock, path: string, signedIn = false) {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
  await page.route(`${SB}/**`, async (r) => {
    const url = r.request().url();
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers, body: 'ok' });
    if (url.includes('/rest/v1/release_state')) return json(r, m.stateStatus ? { message: 'down' } : [{ revision: 7, config: config(m) }], m.stateStatus ?? 200);
    if (url.includes('/rest/v1/release_audit')) return json(r, [{ revision: 7, at: '2026-12-10T10:00:00Z', actor_email: user.email, reason: 'Open launch', config: config(m), rolled_back_to: null }, { revision: 6, at: '2026-12-09T10:00:00Z', actor_email: user.email, reason: 'Preview', config: { ...config(m), stage: 0 }, rolled_back_to: null }]);
    const rpc = url.match(/\/rpc\/(\w+)/)?.[1];
    if (rpc) {
      m.calls.push({ fn: rpc, body: r.request().postDataJSON() ?? {} });
      if (rpc === 'is_release_admin') return json(r, !!m.admin);
      if (rpc === 'authorize_export') return json(r, { status: m.authorize ?? 'ok' });
      if (rpc === 'export_status') return json(r, { plan: 'standard', included: 20, used: 3, credits: 0, periodEnd: '2027-01-01T00:00:00Z' });
      if (rpc === 'complete_export' || rpc === 'cancel_export') return json(r, true);
      return json(r, 8);
    }
    if (url.includes('/auth/v1/user')) return json(r, user);
    if (url.includes('/auth/v1/token')) return json(r, session);
    return json(r, []);
  });
  await page.goto('/icon.svg');
  await page.evaluate((s) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('casestudio.onboarded', '1'); if (s) localStorage.setItem('sb-paywall-test-auth-token', s); }, signedIn ? JSON.stringify(session) : null);
  await page.goto(path);
  if (path.startsWith('/studio')) {
    await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
    await page.waitForTimeout(800);
    await waitGeometry(page);
  }
}
const labels = (page: Page) => page.locator('nav[aria-label="Customisation categories"]').first().getByRole('button').allInnerTexts();

for (const [name, m] of [['unreachable', mock({ stage: 1, stateStatus: 500 })], ['invalid', mock({ stage: 99 })], ['preview', mock({ stage: 0 })]] as const) {
  test(`server state ${name}: the app stays in the public preview`, async ({ page }) => {
    await start(page, m, '/studio?debug', true);
    await expect(page.getByTestId('preview-badge').filter({ visible: true })).toBeVisible();
    await openCategory(page, 'Export');
    // in the preview nothing asks the server for permission
    await expect(page.getByTestId('export-stl').first()).toBeEnabled();
    if (name !== 'preview') { // the server's answer was not usable: the built-in state applies, with free downloads
      await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.getByTestId('export-stl').first().click()]);
      expect(m.calls.filter((c) => c.fn === 'authorize_export')).toEqual([]);
    }
  });
}

test('paid downloads: every export is counted once the file exists', async ({ page }) => {
  const m = mock({ stage: 1 });
  await start(page, m, '/studio?debug', true);
  await expect(page.getByTestId('preview-badge')).toHaveCount(0);
  await openCategory(page, 'Export');
  await shot(page, 'launch-export');
  for (const f of ['stl', '3mf']) {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.getByTestId(`export-${f}`).first().click()]);
    expect(d.suggestedFilename()).toContain(`.${f}`);
    expect((await downloadBytes(d)).length).toBeGreaterThan(5000);
  }
  await expect.poll(() => m.calls.filter((c) => c.fn === 'complete_export').length).toBe(2);
  const asked = m.calls.filter((c) => c.fn === 'authorize_export').map((c) => c.body);
  expect(asked.map((b) => b.p_format)).toEqual(['stl', '3mf']);
  expect(asked[0].p_request_id).not.toBe(asked[1].p_request_id);
});

test('launch: a multi-part case leaves as one ZIP and counts once', async ({ page }) => {
  const m = mock({ stage: 1, config: { approvedFeatures: ['multipart.export'] } });
  await start(page, m, '/studio?debug', true);
  await store(page, "(s) => s.update((d) => ({ ...d, assembly: { enabled: true, components: { 'main-contour': { color: '#ff3300' } } } }))");
  await waitGeometry(page);
  const ids = await store<string[]>(page, '(s) => s.geometry.assembly.components.filter((c) => c.exportable).map((c) => c.id)');
  expect(ids.length).toBeGreaterThan(1);
  await openCategory(page, 'Export');
  for (const f of ['stl', '3mf']) await expect(page.getByTestId(`export-${f}`)).toHaveCount(0); // the package replaces them
  await shot(page, 'launch-package');
  const announced = await page.getByTestId('package-files').first().locator('li .font-mono').allTextContents();
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.getByTestId('package-download').first().dblclick()]);
  expect(d.suggestedFilename()).toMatch(/^CASEVO_.*\.zip$/);
  const files = unzipSync(await downloadBytes(d));
  expect(Object.keys(files).sort()).toEqual([...announced].sort());
  expect(Object.keys(files).filter((f) => f.endsWith('.stl'))).toHaveLength(ids.length);
  const dir = join(__dirname, '..', 'test-results', 'package');
  mkdirSync(dir, { recursive: true });
  for (const f of Object.keys(files).filter((k) => /\.(stl|3mf)$/.test(k))) {
    const p = join(dir, f.replace(/\//g, '__'));
    writeFileSync(p, files[f]);
    const r = validateFile(p);
    expect(r.ok, `${f}: ${r.objects?.flatMap((o) => o.problems).join(', ')}`).toBe(true);
  }
  await expect.poll(() => m.calls.filter((c) => c.fn === 'complete_export').length).toBe(1);
  const asked = m.calls.filter((c) => c.fn === 'authorize_export').map((c) => c.body);
  expect(asked).toHaveLength(1); // a double click asks once
  expect(asked[0]).toMatchObject({ p_format: 'package', p_parts: ids.length });
});

test('launch: a ZIP that cannot be saved gives its reservation back', async ({ page }) => {
  const m = mock({ stage: 1, config: { approvedFeatures: ['multipart.export'] } });
  await start(page, m, '/studio?debug', true);
  await openCategory(page, 'Export');
  await page.evaluate(() => { URL.createObjectURL = () => { throw new Error('disk full'); }; });
  await page.getByTestId('package-download').first().click();
  await expect.poll(() => m.calls.filter((c) => c.fn === 'cancel_export').length, { timeout: 120_000 }).toBe(1);
  expect(m.calls.some((c) => c.fn === 'complete_export')).toBe(false);
});

test('launch: no permit, no file', async ({ page }) => {
  let downloads = 0;
  page.on('download', () => { downloads++; });
  for (const authorize of ['quota-exhausted', 'no-access', 'not-released', 'policy-unconfirmed']) {
    await page.unrouteAll();
    const m = mock({ stage: 1, authorize });
    await start(page, m, '/studio?debug', true);
    await openCategory(page, 'Export');
    await page.getByTestId('export-stl').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(m.calls.some((c) => c.fn === 'complete_export')).toBe(false);
  }
  expect(downloads).toBe(0);
});

test('launch: a failed export gives its reservation back', async ({ page }) => {
  const m = mock({ stage: 1 });
  await start(page, m, '/studio?debug', true);
  await openCategory(page, 'Export');
  await page.evaluate(() => { URL.createObjectURL = () => { throw new Error('disk full'); }; });
  await page.getByTestId('export-stl').first().click();
  await expect.poll(() => m.calls.filter((c) => c.fn === 'cancel_export').length, { timeout: 120_000 }).toBe(1);
  expect(m.calls.some((c) => c.fn === 'complete_export')).toBe(false);
});

test('launch: phones with estimated dimensions cannot be exported until approved', async ({ page }) => {
  await start(page, mock({ stage: 1 }), '/studio?debug', true);
  await store(page, `(s) => s.update((d) => ({ ...d, phoneId: 'samsung-galaxy-s25-ultra' }))`);
  await waitGeometry(page);
  await openCategory(page, 'Export');
  await expect(page.getByTestId('export-device-locked').first()).toBeVisible();
  await expect(page.getByTestId('export-stl').first()).toBeDisabled();
});

test('goal 2 and 3: shell controls and inlay personalization open after approval, engraving does not', async ({ page }) => {
  const approvedFeatures = ['shell.thickness', 'shell.edges', 'personalization.text', 'personalization.images', 'personalization.layers'];
  await start(page, mock({ stage: 3, config: { approvedFeatures } }), '/studio?debug', true);
  expect(await labels(page)).toEqual(expect.arrayContaining(['Text', 'Images']));
  expect(await labels(page)).not.toContain('Shapes');
  await openCategory(page, 'Style');
  const panel = page.locator('[data-panel="category"]');
  await expect(panel.getByLabel('Wall thickness', { exact: true })).toBeVisible();
  await expect(panel.getByText('Camera protection shapes')).toBeVisible(); // not approved: still locked
  await openCategory(page, 'Text');
  await panel.getByRole('button', { name: 'Add text' }).click();
  await waitGeometry(page);
  expect(await store(page, '(s) => s.design.layers.map((l) => l.mode)')).toEqual(['inlay']);
  await expect(page.getByRole('radio', { name: 'Emboss' })).toHaveCount(0);
});

test('admin: refused without the role', async ({ page }) => {
  await start(page, mock({ stage: 1, admin: false }), '/admin', true);
  await expect(page.getByTestId('admin-denied')).toContainText('Sign in with an administrator');
  await expect(page.getByTestId('release-dashboard')).toHaveCount(0);
});

test('admin: changes need a reason, use the current revision and can be rolled back', async ({ page }) => {
  const m = mock({ stage: 1, admin: true });
  await start(page, m, '/admin', true);
  await expect(page.getByTestId('release-dashboard')).toBeVisible();
  await shot(page, 'admin-release');
  await page.getByLabel('Highest goal open to the public').selectOption('2');
  const saveButton = page.getByRole('button', { name: 'Save', exact: true });
  await expect(saveButton).toBeDisabled();
  await page.getByLabel('Reason for the change').fill('Goal 2 is ready');
  await saveButton.click();
  await expect.poll(() => m.calls.find((c) => c.fn === 'update_release_state')?.body).toMatchObject({ p_expected_revision: 7, p_reason: 'Goal 2 is ready', p_config: { stage: 2 } });
  await page.getByRole('radio', { name: 'Features' }).click();
  await shot(page, 'admin-features');
  await page.getByRole('radio', { name: 'History' }).click();
  await page.getByLabel('Reason for the change').fill('Undo');
  await page.getByRole('button', { name: 'Roll back' }).click();
  await expect.poll(() => m.calls.find((c) => c.fn === 'rollback_release_state')?.body).toMatchObject({ p_revision: 6, p_expected_revision: 7 });
});
