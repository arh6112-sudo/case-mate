/**
 * Export paywall flow in the browser, with Supabase (auth, entitlements, Edge Functions) and Stripe Checkout
 * replaced by network mocks. Requires a build with the paywall on:
 *
 *   NEXT_PUBLIC_PAYWALL=on NEXT_PUBLIC_SUPABASE_URL=https://paywall-test.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon \
 *     node node_modules/next/dist/bin/next build
 *   E2E_PAYWALL=1 node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local -g paywall
 *
 * What it proves: the walls appear on the first click of a paid format, sign-in leads to the plans, a plan starts
 * Stripe Checkout with the right design / phone, the return page confirms the purchase, and the export then works.
 * What it cannot prove: the real Stripe payment and webhook (see docs/PAYMENTS.md for the manual test).
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openCategory, openStudio, store, waitGeometry } from './helpers';

const SB = 'https://paywall-test.supabase.co';
const SHOTS = join(__dirname, '..', 'docs', 'audit', 'screenshots', 'paywall');
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'buyer@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-12-05T00:00:00Z' };
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp })}.sig`;
const session = { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user };

interface Mock { rows: object[]; checkoutBodies: Record<string, unknown>[] }

async function mockBackend(page: Page, m: Mock) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  await page.route(`${SB}/**`, async (r) => {
    const req = r.request();
    const url = req.url();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors, body: 'ok' });
    if (url.includes('/auth/v1/token')) return json(r, session);
    if (url.includes('/auth/v1/user')) return json(r, user);
    if (url.includes('/auth/v1/logout')) return r.fulfill({ status: 204, headers: cors, body: '' });
    if (url.includes('/rest/v1/entitlements')) return json(r, m.rows);
    if (url.includes('/functions/v1/create-checkout')) { m.checkoutBodies.push(req.postDataJSON()); return json(r, { url: 'https://checkout.stripe.com/c/pay/cs_test_mock' }); }
    return json(r, { error: `unmocked ${url}` }, 404);
  });
  await page.route('https://checkout.stripe.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Stripe Checkout (mock)</title><h1 id="stripe">Stripe Checkout (mock)</h1>' }));
}

const shot = async (page: Page, name: string) => { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };
const exportButton = (page: Page, name: RegExp) => page.locator('[data-panel="category"]').getByRole('button', { name });

test.describe('paywall', () => {
  test.skip(!process.env.E2E_PAYWALL, 'needs a build with NEXT_PUBLIC_PAYWALL=on (see file header)');

  test('paywall: sign-in wall → plans → Stripe checkout → confirmation → export works', async ({ page }) => {
    const m: Mock = { rows: [], checkoutBodies: [] };
    await mockBackend(page, m);
    await openStudio(page);
    await store(page, `(s) => s.update((d) => ({ ...d, phoneId: 'samsung-galaxy-s26-ultra', name: 'Purple grip' }))`);
    await waitGeometry(page);
    const design = await store<{ id: string; phoneId: string }>(page, `(s) => ({ id: s.design.id, phoneId: s.design.phoneId })`);
    expect(design.id).toBeTruthy();

    // 1. first click on a paid format: sign-in wall, no download
    await openCategory(page, 'Export');
    let downloads = 0;
    page.on('download', () => downloads++);
    await exportButton(page, /^STL/).click();
    await expect(page.getByTestId('paywall-auth')).toBeVisible();
    await shot(page, 'auth-wall');
    // the project file stays free
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('paywall-auth')).toBeHidden();
    const [proj] = await Promise.all([page.waitForEvent('download'), exportButton(page, /^Project file/).click()]);
    expect(proj.suggestedFilename()).toMatch(/\.casestudio\.json$/);

    // 2. sign in → plans wall with the three prices
    await exportButton(page, /^STL/).click();
    await page.getByLabel('Email').fill('buyer@example.com');
    await page.getByLabel('Password').fill('correct horse');
    await page.getByTestId('paywall-auth-submit').click();
    await expect(page.getByTestId('paywall-plans')).toBeVisible();
    for (const [plan, price] of [['design', /1[.,]50/], ['monthly', /10/], ['yearly', /100/]] as const) await expect(page.getByTestId(`plan-${plan}`)).toContainText(price);
    await expect(page.getByTestId('plan-design')).toContainText('Galaxy S26 Ultra');
    await shot(page, 'plans-wall');
    expect(downloads).toBe(1); // only the project file

    // 3. "Buy this design" → create-checkout with this design and phone → Stripe
    await page.getByTestId('plan-design').getByRole('button', { name: /Buy this design/ }).click();
    await expect(page.locator('#stripe')).toBeVisible();
    expect(m.checkoutBodies[0]).toMatchObject({ plan: 'design', designId: design.id, phoneId: design.phoneId, designName: 'Purple grip', returnPath: '/studio' });

    // 4. back from Stripe: the webhook has written the purchase → confirmation, then the export works
    m.rows = [{ kind: 'design', design_id: design.id, phone_id: design.phoneId, plan: null, status: 'active', current_period_end: null, cancel_at_period_end: false }];
    await page.goto('/studio?debug&checkout=success&session_id=cs_test_mock');
    await expect(page.getByTestId('paywall-confirm')).toContainText('Your export is unlocked', { timeout: 60_000 });
    await shot(page, 'payment-complete');
    expect(new URL(page.url()).searchParams.get('checkout')).toBeNull();
    await page.getByRole('button', { name: 'Continue' }).click();
    await waitGeometry(page);
    expect(await store<string>(page, `(s) => s.design.id`)).toBe(design.id);
    await openCategory(page, 'Export');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), exportButton(page, /^STL/).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.stl$/);
    await expect(page.getByTestId('paywall-plans')).toBeHidden();

    // 5. the purchase is tied to the phone model: another phone needs a new purchase
    await store(page, `(s) => s.update((d) => ({ ...d, phoneId: 'samsung-galaxy-s25-ultra' }))`);
    await waitGeometry(page);
    await exportButton(page, /^3MF/).click();
    await expect(page.getByTestId('paywall-plans')).toBeVisible();
  });

  test('paywall: drawing exports and subscriptions', async ({ page }) => {
    const m: Mock = { rows: [], checkoutBodies: [] };
    await mockBackend(page, m);
    await openStudio(page);
    await page.getByTestId('workspace-view-2d').click();
    await expect(page.getByTestId('drawing-workspace')).toBeVisible();
    if (!(await page.getByTestId('drawing-export-pdf').isVisible())) await page.getByTestId('drawing-export-button').click();
    await page.getByTestId('drawing-export-pdf').click();
    await expect(page.getByTestId('paywall-auth')).toBeVisible();
    await page.getByLabel('Email').fill('buyer@example.com');
    await page.getByLabel('Password').fill('correct horse');
    await page.getByTestId('paywall-auth-submit').click();
    await expect(page.getByTestId('paywall-plans')).toBeVisible();
    await page.emulateMedia({ colorScheme: 'dark' });
    await store(page, `() => document.documentElement.setAttribute('data-theme', 'dark')`).catch(() => {});
    await shot(page, 'plans-wall-2d');
    await page.getByTestId('plan-yearly').getByRole('button', { name: /Subscribe/ }).click();
    await expect(page.locator('#stripe')).toBeVisible();
    expect(m.checkoutBodies[0]).toMatchObject({ plan: 'yearly' });

    // an active subscription: no wall at all, the drawing downloads directly
    m.rows = [{ kind: 'subscription', design_id: null, phone_id: null, plan: 'yearly', status: 'active', current_period_end: new Date(Date.now() + 86400e3 * 300).toISOString(), cancel_at_period_end: false }];
    await openStudio(page, { fresh: false });
    await page.getByTestId('workspace-view-2d').click();
    if (!(await page.getByTestId('drawing-export-pdf').isVisible())) await page.getByTestId('drawing-export-button').click();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('drawing-export-pdf').click()]);
    expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  });
});
