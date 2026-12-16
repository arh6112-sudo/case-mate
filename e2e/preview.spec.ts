/**
 * Public preview in a real browser. Needs a normal production build (no NEXT_PUBLIC_RELEASE_STAGE):
 *   node node_modules/next/dist/bin/next build
 *   E2E_RELEASE=preview node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local preview.spec
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clickDimension, monitor, openCategory, store, waitGeometry } from './helpers';

test.skip(process.env.E2E_RELEASE !== 'preview', 'needs E2E_RELEASE=preview and a build without a release override');

const SHOTS = join(__dirname, '..', 'docs', 'release', 'screenshots', 'after');
const shot = async (page: Page, name: string) => { mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(700); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };
const rail = (page: Page) => page.locator('nav[aria-label="Customisation categories"]').first();

async function studio(page: Page, storage: Record<string, string> = {}, query = '') {
  await page.goto('/');
  await page.evaluate((s) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('casestudio.onboarded', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  await page.goto(`/studio?debug${query}`);
  await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
  await waitGeometry(page);
}
const design = (page: Page) => store<Record<string, any>>(page, '(s) => s.design'); // eslint-disable-line @typescript-eslint/no-explicit-any

test('preview: the studio shows launch tools only, and they work', async ({ page }) => {
  const d = monitor(page);
  await studio(page);
  await expect(page.getByTestId('preview-badge').filter({ visible: true })).toBeVisible();
  await expect(rail(page).getByRole('button')).toHaveText(['Phone', 'Style', 'Colours', 'Patterns', 'Material', 'Checks', 'Export', 'Soon']);
  for (const t of ['workspace-view-2d', 'workspace-view-split']) await expect(page.getByTestId(t)).toBeVisible(); // owner decision 2026-12-14
  for (const n of ['Engineering', 'Version history', 'Measure (click two points)']) await expect(page.getByRole('button', { name: n })).toHaveCount(0);
  await page.waitForTimeout(4000); // the first frame of the software renderer
  await shot(page, 'studio-light');

  await openCategory(page, 'Style');
  const panel = page.locator('[data-panel="category"]');
  await expect(panel.getByText('Magnetic')).toHaveCount(0);
  await expect(panel.getByText('Wall thickness')).toHaveCount(0);
  await panel.getByRole('button', { name: /Rugged/ }).click();
  await waitGeometry(page);
  await shot(page, 'style');
  await panel.getByTestId('locked-group').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Goal 2 · $7,000');
  await shot(page, 'coming-soon');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await openCategory(page, 'Patterns');
  await expect(panel.getByRole('radiogroup', { name: 'Back pattern' }).getByRole('radio')).toHaveCount(7);
  await panel.getByRole('radio', { name: /Voronoi/ }).click();
  await waitGeometry(page);
  expect((await design(page)).params).toMatchObject({ pattern: 'voronoi', patternMode: 'inlay' });
  await shot(page, 'patterns');
  await page.getByRole('button', { name: /^Undo/ }).click();
  expect((await design(page)).params.pattern).toBe('none');

  await openCategory(page, 'Phone');
  await expect(page.getByTestId('phones-upcoming')).toContainText('more phones');
  await openCategory(page, 'Material');
  await shot(page, 'material');
  await openCategory(page, 'Checks');
  await expect(page.getByTestId('simple-checks')).toBeVisible();
  await openCategory(page, 'Soon');
  await expect(page.getByTestId('upcoming-panel')).toContainText('$40,000');
  await shot(page, 'upcoming');
  await page.locator('canvas').first().hover();
  await page.mouse.wheel(0, 400);
  expect(d.pageErrors).toEqual([]);
  expect(d.consoleErrors).toEqual([]);
});

test('preview: the 2D viewer is public; corrections are edited in it, locked and impossible values are not', async ({ page }) => {
  const d = monitor(page);
  await studio(page);
  await page.getByTestId('workspace-view-2d').click();
  await expect(page.getByTestId('drawing-workspace')).toBeVisible();
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 30_000 });
  await expect(page.getByTestId('drawing-dimensions-button')).toBeVisible();
  await shot(page, 'drawing-2d');
  // owner decision: ordinary corrections are typed into the drawing, without an account or a payment
  const settled = () => expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 30_000 });
  const power = page.locator('g[data-testid^="dim-btn:"][data-testid*="power"][data-testid$=":length"]').first();
  const id = (await power.getAttribute('data-testid'))!.slice('dim-'.length, -':length'.length);
  const type = async (value: string) => {
    await clickDimension(power);
    await page.getByTestId('dim-input').fill(value);
    await page.getByTestId('dim-input').press('Enter');
  };
  const start = Number(await power.getAttribute('data-value'));
  await type(String(start + 1));
  await expect.poll(async () => (await design(page)).openings?.[id]?.length).toBeGreaterThan(0);
  await settled();
  await expect(power).toHaveAttribute('data-value', String(+(start + 1).toFixed(2)));
  await shot(page, 'drawing-2d-edited');
  // outside the range: refused in place with the reason, nothing changes
  const before = JSON.stringify(await design(page));
  await type('90');
  await expect(page.getByTestId('dim-error')).toBeVisible();
  await page.getByTestId('dim-input').press('Escape');
  // a size that belongs to a later goal is locked in the drawing as everywhere else, and says so
  await expect(page.getByTestId('dim-walls:side').first()).toHaveAttribute('data-role', 'reference');
  await clickDimension(page.getByTestId('dim-walls:side').first());
  await expect(page.getByTestId('dim-readonly')).toContainText('goal 2');
  await expect(page.getByTestId('dim-input')).toHaveCount(0);
  await shot(page, 'drawing-2d-locked');
  await expect(page.getByTestId('paywall-auth')).toHaveCount(0);
  await expect(page.getByTestId('drawing-export-button')).toBeVisible(); // downloads: e2e/exports.spec.ts
  expect(JSON.stringify(await design(page))).toBe(before);
  await page.getByTestId('workspace-view-split').click();
  await expect(page.getByTestId('drawing-workspace')).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible();
  await shot(page, 'drawing-split');
  expect(d.pageErrors).toEqual([]);
});

test('preview: the export center offers every released format for free; other locked pages stay locked', async ({ page }) => {
  await studio(page, {}, '&stage=10&release=internal');
  await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
  for (const f of ['stl', '3mf', 'obj', 'glb', 'png', 'project', 'drawing-pdf', 'drawing-svg', 'drawing-dxf', 'drawing-png']) await expect(page.getByTestId(`export-${f}`).first(), f).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.goto('/export');
  await expect(page.getByTestId('package-card')).toContainText('Complete case package');
  await expect(page.getByTestId('package-files')).toContainText('Complete_Print_Plate.3mf');
  await expect(page.getByTestId('package-download')).toBeEnabled({ timeout: 120_000 });
  await expect(page.locator('main')).not.toContainText(/€|credit|subscription|Subscribe/i);
  await shot(page, 'export-center');
  await page.goto('/phones/new'); // the custom phone generator is open and lives in the studio
  await expect(page).toHaveURL(/\/studio/);
  await expect(page.getByTestId('custom-phone-panel').first()).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByTestId('admin-denied')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('preview: scripts, storage and shortcuts cannot unlock a feature', async ({ page }) => {
  await studio(page, { 'casestudio.workspace': 'advanced', 'casestudio.release': '{"stage":10,"internal":true}', 'casestudio.customPhones': '[]' });
  const before = JSON.stringify(await design(page));
  await store(page, `(s) => s.update((d) => ({ ...d, params: { ...d.params, edgeShape: 'flat' } }))`);
  await expect(page.getByRole('dialog')).toContainText('Edge forms');
  await page.keyboard.press('Escape');
  await store(page, `(s) => { s.setWorkspace('advanced'); s.setCategory('engineering'); }`);
  await page.keyboard.press('Escape');
  expect(JSON.stringify(await design(page))).toBe(before);
  expect(await store(page, '(s) => [s.workspace, s.workspaceView, s.category]')).toEqual(['basic', '3d', 'phone']);
});

test('preview: a project with locked features opens read-only and stays intact', async ({ page }) => {
  await studio(page);
  const d = await design(page);
  const old = JSON.stringify({ design: { ...d, name: 'Old project', params: { ...d.params, edgeShape: 'flat' } }, projectId: null });
  await studio(page, { 'casestudio.autosave': old });
  await expect(page.getByTestId('release-review')).toContainText('edge form');
  await shot(page, 'read-only-project');
  await page.getByRole('button', { name: 'View only' }).click();
  await expect(page.getByRole('button', { name: /Save project/ })).toBeDisabled();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => localStorage.getItem('casestudio.autosave'))).toBe(old);
  await page.getByTestId('readonly-banner').click();
  await page.getByRole('button', { name: 'Edit a copy' }).click();
  await waitGeometry(page);
  expect((await design(page)).params.edgeShape).not.toBe('flat');
  const stored = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('casestudio.project.')).map(([, v]) => JSON.parse(v)));
  expect(stored.find((p) => p.name === 'Old project')?.params.edgeShape).toBe('flat');
});

test('preview: designs autosave and survive a reload', async ({ page }) => {
  await studio(page);
  await store(page, `(s) => s.update((d) => ({ ...d, name: 'Keep me' }))`);
  await page.waitForTimeout(1500);
  await page.reload();
  await waitGeometry(page);
  expect((await design(page)).name).toBe('Keep me');
});

test('preview: public pages, light, dark and mobile', async ({ page }) => {
  const d = monitor(page);
  const pages = ['/', '/roadmap', '/pricing', '/legal/terms', '/help', '/phones', '/templates', '/projects', '/account'];
  for (const theme of ['light', 'dark']) {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const p of pages) {
        await page.goto('/');
        await page.evaluate((t) => localStorage.setItem('casestudio.theme', t), theme);
        await page.goto(p);
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${p} overflows at ${w}px`).toBeLessThanOrEqual(1);
        await expect(page.locator('body')).not.toContainText('CaseStudio');
        mkdirSync(SHOTS, { recursive: true });
        // pictures load and sections appear while scrolling
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(SHOTS, `page-${p === '/' ? 'home' : p.slice(1).replace('/', '-')}-${theme}-${w}.png`), fullPage: p !== '/phones' });
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await studio(page);
  await expect(page.getByTestId('preview-badge').filter({ visible: true })).toBeVisible();
  await shot(page, 'studio-mobile');
  // no hydration error may appear (React #418 was fixed in app/layout.tsx, see docs/release/LAUNCH-READINESS.md)
  expect(d.pageErrors).toEqual([]);
});

test('preview: separate parts can be viewed, exploded, coloured and downloaded', async ({ page }) => {
  const d = monitor(page);
  await studio(page);
  await page.getByRole('button', { name: 'Separate parts' }).first().click();
  const panel = page.getByRole('dialog', { name: 'Separate parts' });
  await panel.locator('label:has-text("Print as separate parts") [role=switch]').click();
  await waitGeometry(page);
  const parts = () => store<{ id: string; color: string }[]>(page, '(s) => s.geometry.assembly.components.map((c) => ({ id: c.id, color: c.color }))');
  const before = await parts();
  expect(before.map((c) => c.id)).toEqual(expect.arrayContaining(['main-body', 'main-contour']));
  await panel.getByRole('radio', { name: 'Exploded' }).click();
  await panel.getByRole('button', { name: /Main camera contour/ }).first().click();
  await panel.getByRole('button', { name: 'Colour #3a6df0' }).click();
  await waitGeometry(page);
  const after = await parts();
  for (const c of after) expect(c.color.toLowerCase()).toBe(c.id === 'main-contour' ? '#3a6df0' : before.find((b) => b.id === c.id)!.color.toLowerCase());
  await expect(panel.getByText('Protection height')).toHaveCount(0); // part dimensions: goal 2
  await expect(panel.getByRole('button', { name: /ZIP/ }).first()).toBeEnabled();
  await shot(page, 'parts-exploded');
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, 'parts-mobile');
  await page.setViewportSize({ width: 1440, height: 900 });
  // a script cannot set a part dimension either
  await store(page, "(s) => s.update((d) => ({ ...d, assembly: { ...d.assembly, components: { ...d.assembly.components, 'main-contour': { height: 4 } } } }))");
  expect((await design(page)).assembly.components['main-contour'].height).toBeUndefined();
  await page.keyboard.press('Escape');
  await page.goto('/export');
  await expect(page.getByTestId('package-parts').locator('li')).toHaveCount(before.length);
  await expect(page.getByTestId('package-download')).toBeEnabled({ timeout: 120_000 });
  await page.getByTestId('package-files').locator('summary').click();
  await shot(page, 'export-package');
  expect(d.pageErrors).toEqual([]);
});

test('preview: the pricing page says that everything is free during development', async ({ page }) => {
  await page.goto('/pricing');
  await expect(page.getByTestId('pricing-free')).toContainText('Everything is free right now');
  await expect(page.getByTestId('pricing-status')).toContainText('Purchases are not open yet');
});

test('preview: the build contains no release override', () => {
  const html = readFileSync(join(__dirname, '..', 'out', 'studio.html'), 'utf8');
  expect(html).not.toContain('CaseStudio');
});
