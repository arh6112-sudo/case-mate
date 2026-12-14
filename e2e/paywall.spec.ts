/**
 * Export quota and purchase flow after the launch, with Supabase (release state, auth, database functions, Edge Functions)
 * and Stripe Checkout replaced by network mocks. Needs a build with accounts on and WITHOUT NEXT_PUBLIC_RELEASE_STAGE:
 *
 *   NEXT_PUBLIC_PAYWALL=on NEXT_PUBLIC_SUPABASE_URL=https://paywall-test.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon \
 *     node node_modules/next/dist/bin/next build
 *   E2E_PAYWALL=1 node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local -g paywall
 *
 * Proves: sign-in wall → plans → Stripe Checkout → confirmation → the export is reserved and completed on the server.
 * Cannot prove: real Stripe payments and webhooks (docs/PAYMENTS.md), or the database rules (tests/sql.test.ts).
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

interface Mock { release: Record<string, unknown>; auth: string; status: Record<string, unknown>; checkout: Record<string, unknown>[]; rpc: { fn: string; body: Record<string, unknown> }[] }
const LAUNCH = { stage: 1, fundingReached: [1], approvedFeatures: ['commerce.subscriptions'], disabledFeatures: [], approvedDevices: ['apple-iphone-17-pro'], deviceGroups: {}, checkoutEnabled: true, exportAccess: 'metered', campaignUrl: null };
const NONE = { plan: 'none', included: 0, used: 0, credits: 0, periodEnd: '2027-01-01T00:00:00Z' };
const mock = (p: Partial<Mock> = {}): Mock => ({ release: LAUNCH, auth: 'no-access', status: NONE, checkout: [], rpc: [], ...p });

async function mockBackend(page: Page, m: Mock) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  await page.route(`${SB}/**`, async (r) => {
    const req = r.request();
    const url = req.url();
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors, body: 'ok' });
    if (url.includes('/auth/v1/token')) return json(r, session);
    if (url.includes('/auth/v1/user')) return json(r, user);
    if (url.includes('/rest/v1/release_state')) return json(r, [{ revision: 1, config: m.release }]);
    if (url.includes('/rest/v1/entitlements')) return json(r, []);
    const fn = /\/rest\/v1\/rpc\/(\w+)/.exec(url)?.[1];
    if (fn) {
      m.rpc.push({ fn, body: req.postDataJSON() ?? {} });
      return json(r, fn === 'authorize_export' ? { status: m.auth } : fn === 'export_status' ? m.status : fn !== 'is_release_admin');
    }
    if (url.includes('/functions/v1/create-checkout')) { m.checkout.push(req.postDataJSON()); return json(r, { url: 'https://checkout.stripe.com/c/pay/cs_test_mock' }); }
    return json(r, { error: `unmocked ${url}` }, 404);
  });
  await page.route('https://checkout.stripe.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Stripe Checkout (mock)</title><h1 id="stripe">Stripe Checkout (mock)</h1>' }));
}

const shot = async (page: Page, name: string) => { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };

async function openLaunched(page: Page, fresh = true) {
  await openStudio(page, { fresh, advanced: false });
  if (fresh) await store(page, `(s) => s.update((d) => ({ ...d, phoneId: 'apple-iphone-17-pro' }))`);
  await waitGeometry(page);
  await openCategory(page, 'Export');
}

async function signIn(page: Page) {
  // typed key by key, like a person: the inputs must keep focus between keystrokes (they used to lose it)
  await page.getByLabel('Email').click();
  await page.keyboard.type('buyer@example.com');
  await page.keyboard.press('Tab');
  await page.keyboard.type('correct horse');
  await expect(page.getByLabel('Email')).toHaveValue('buyer@example.com');
  await expect(page.getByLabel('Password')).toHaveValue('correct horse');
  await page.getByTestId('paywall-auth-submit').click();
}

test.describe('paywall', () => {
  test.skip(!process.env.E2E_PAYWALL, 'needs a build with accounts on (see file header)');

  test('paywall: sign-in wall → plans → Stripe checkout → confirmation → export works', async ({ page }) => {
    const m = mock();
    await mockBackend(page, m);
    await openLaunched(page);
    const id = await store<string>(page, `(s) => s.design.id`);
    let downloads = 0;
    page.on('download', () => downloads++);

    // 1. first click: sign-in wall, no download
    await page.getByTestId('export-stl').click();
    await expect(page.getByTestId('paywall-auth')).toBeVisible();
    await shot(page, 'auth-wall');

    // 2. sign in → the server says no → plans, at the plan's prices
    await signIn(page);
    await expect(page.getByTestId('paywall-plans')).toBeVisible();
    for (const [plan, price] of [['single', '€1.99'], ['standard', '€4.99'], ['pro', '€9.99'], ['ultimate', '€14.99']] as const) await expect(page.getByTestId(`plan-${plan}`)).toContainText(price);
    await shot(page, 'plans-wall');
    expect(m.rpc.find((x) => x.fn === 'authorize_export')?.body).toMatchObject({ p_design_id: id, p_phone_id: 'apple-iphone-17-pro', p_format: 'stl' });
    expect(downloads).toBe(0);

    // 3. nothing can be bought before the immediate-delivery consent; then subscribe → Stripe
    await expect(page.getByTestId('plan-pro').getByRole('button', { name: 'Subscribe' })).toBeDisabled();
    await page.getByTestId('checkout-consent').getByRole('checkbox').check();
    await page.getByTestId('plan-pro').getByRole('button', { name: 'Subscribe' }).click();
    await expect(page.locator('#stripe')).toBeVisible();
    expect(m.checkout).toEqual([{ product: 'pro', returnPath: '/studio', consent: 'draft-2026-12-14' }]);

    // 4. back from Stripe, the webhook has written the subscription
    m.status = { ...NONE, plan: 'pro', included: 40 };
    m.auth = 'ok';
    await page.goto('/studio?debug&checkout=success');
    await expect(page.getByTestId('paywall-confirm')).toContainText('You can export now', { timeout: 60_000 });
    expect(new URL(page.url()).searchParams.get('checkout')).toBeNull();
    await page.getByRole('button', { name: 'Continue' }).click();
    await waitGeometry(page);
    await openCategory(page, 'Export');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('export-stl').click()]);
    expect(dl.suggestedFilename()).toMatch(/\.stl$/);
    // the export was counted once, under the id it was reserved with
    await expect.poll(() => m.rpc.filter((x) => x.fn === 'complete_export').length).toBe(1);
    expect(m.rpc.find((x) => x.fn === 'complete_export')!.body.p_request_id).toBe(m.rpc.filter((x) => x.fn === 'authorize_export').at(-1)!.body.p_request_id);
  });

  test('paywall: nothing is sold while checkout is off', async ({ page }) => {
    const m = mock({ release: { ...LAUNCH, checkoutEnabled: false } });
    await mockBackend(page, m);
    await openLaunched(page);
    await page.getByTestId('export-3mf').click();
    await signIn(page);
    await expect(page.getByTestId('paywall-plans')).toBeVisible();
    await expect(page.getByTestId('plan-pro').getByRole('button')).toBeDisabled();
    await page.goto('/pricing');
    await expect(page.getByTestId('pricing-status')).toContainText('Upcoming prices');
    expect(m.checkout).toEqual([]);
  });

  test('paywall: free downloads ask nobody to sign in or pay, although payments are configured', async ({ page }) => {
    const { exportAccess: _paid, ...free } = LAUNCH;
    const m = mock({ release: free });
    await mockBackend(page, m);
    await openLaunched(page);
    await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('export-stl').first().click()]);
    await expect(page.getByTestId('paywall-auth')).toHaveCount(0);
    expect(m.rpc.filter((x) => x.fn === 'authorize_export')).toEqual([]);
  });
});
