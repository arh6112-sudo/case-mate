/**
 * A script that does not arrive (bad connection, website updated meanwhile) must not take the page down.
 * Runs on any build: node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local loading.spec
 */
import { expect, test, type Page } from '@playwright/test';

/** Scripts the page asks for later, not those of its HTML. */
async function dropLazyScripts(page: Page, path: string, times: number) {
  await page.goto('/icon.svg');
  await page.evaluate(() => localStorage.setItem('casestudio.onboarded', '1'));
  const html = await (await page.request.get(path)).text();
  const inPage = new Set([...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]));
  const seen = new Map<string, number>();
  await page.route(/\/_next\/static\/chunks\/.*\.js/, (r) => {
    const p = new URL(r.request().url()).pathname;
    const n = seen.get(p) ?? 0;
    if (inPage.has(p) || n >= times) return r.continue();
    seen.set(p, n + 1);
    return r.abort('failed');
  });
  return seen;
}

for (const path of ['/', '/studio']) {
  test(`loading ${path}: scripts that fail once are fetched again`, async ({ page }) => {
    const seen = await dropLazyScripts(page, path, 1);
    await page.goto(path);
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 60_000 });
    expect(seen.size).toBeGreaterThan(0);
    await expect(page.getByTestId('error-page')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('Application error');
  });
  test(`loading ${path}: scripts that never arrive: one automatic reload, then an explanation`, async ({ page }) => {
    await dropLazyScripts(page, path, Infinity);
    let loads = 0;
    page.on('load', () => loads++);
    await page.goto(path);
    await expect(page.getByTestId('error-page')).toContainText('Part of the page did not load', { timeout: 60_000 });
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await page.waitForTimeout(3000);
    expect(loads).toBeLessThanOrEqual(2);
  });
}
