/**
 * Public preview in a real browser. Needs a normal production build (no NEXT_PUBLIC_RELEASE_STAGE):
 *   node node_modules/next/dist/bin/next build
 *   E2E_RELEASE=preview node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local preview.spec
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { monitor, openCategory, store, waitGeometry } from './helpers';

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

test('preview: the 2D viewer is public; dimensions of unreleased parameters are reference values', async ({ page }) => {
  const d = monitor(page);
  await studio(page);
  await page.getByTestId('workspace-view-2d').click();
  await expect(page.getByTestId('drawing-workspace')).toBeVisible();
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 30_000 });
  await expect(page.getByTestId('drawing-dimensions-button')).toBeVisible();
  await shot(page, 'drawing-2d');
  // the side wall is a goal-2 parameter: clicking its dimension explains instead of opening an input
  const wall = page.getByTestId('dim-walls:side').first().locator('[data-dim-label] text');
  await wall.click();
  await expect(page.getByTestId('dim-input')).toHaveCount(0);
  await expect(page.getByTestId('dim-readonly')).toContainText('goal 2');
  const before = (await design(page)).params.wall;
  // drawing files are not released
  await expect(page.getByTestId('drawing-export-button')).toHaveCount(0);
  expect((await design(page)).params.wall).toBe(before);
  await page.getByTestId('workspace-view-split').click();
  await expect(page.getByTestId('drawing-workspace')).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible();
  await shot(page, 'drawing-split');
  expect(d.pageErrors).toEqual([]);
});

test('preview: nothing can be exported', async ({ page }) => {
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await studio(page, {}, '&stage=10&release=internal');
  await page.getByRole('banner').getByRole('button', { name: 'Export' }).click();
  await expect(page.getByTestId('export-locked')).toBeVisible();
  for (const f of ['stl', '3mf', 'obj', 'glb', 'png', 'project']) await expect(page.getByTestId(`export-${f}`)).toHaveCount(0);
  await shot(page, 'export-locked');
  await expect(page.getByTestId('package-card')).toContainText('Complete case package');
  await expect(page.getByTestId('package-download')).toBeDisabled();
  await page.goto('/export');
  // the export center shows what the package will contain; the download stays locked
  await expect(page.getByTestId('package-card')).toBeVisible();
  await expect(page.getByTestId('package-files')).toContainText('Complete_Print_Plate.3mf');
  await expect(page.getByTestId('package-download')).toBeDisabled();
  await page.getByTestId('package-download').click({ force: true });
  await shot(page, 'export-center');
  await page.goto('/phones/new');
  await expect(page.getByTestId('locked-page')).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByTestId('admin-denied')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  expect(downloads).toBe(0);
});

test('preview: scripts, storage and shortcuts cannot unlock a feature', async ({ page }) => {
  await studio(page, { 'casestudio.workspace': 'advanced', 'casestudio.release': '{"stage":10,"internal":true}', 'casestudio.customPhones': '[]' });
  const before = JSON.stringify(await design(page));
  await store(page, `(s) => s.update((d) => ({ ...d, params: { ...d.params, wall: 3.2 } }))`);
  await expect(page.getByRole('dialog')).toContainText('Wall and back thickness');
  await page.keyboard.press('Escape');
  await store(page, `(s) => { s.setWorkspace('advanced'); s.setCategory('engineering'); }`);
  await page.keyboard.press('Escape');
  expect(JSON.stringify(await design(page))).toBe(before);
  expect(await store(page, '(s) => [s.workspace, s.workspaceView, s.category]')).toEqual(['basic', '3d', 'phone']);
});

test('preview: a project with locked features opens read-only and stays intact', async ({ page }) => {
  await studio(page);
  const d = await design(page);
  const old = JSON.stringify({ design: { ...d, name: 'Old project', params: { ...d.params, wall: 3 } }, projectId: null });
  await studio(page, { 'casestudio.autosave': old });
  await expect(page.getByTestId('release-review')).toContainText('wall');
  await shot(page, 'read-only-project');
  await page.getByRole('button', { name: 'View only' }).click();
  await expect(page.getByRole('button', { name: /Save project/ })).toBeDisabled();
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => localStorage.getItem('casestudio.autosave'))).toBe(old);
  await page.getByTestId('readonly-banner').click();
  await page.getByRole('button', { name: 'Edit a copy' }).click();
  await waitGeometry(page);
  expect((await design(page)).params.wall).not.toBe(3);
  const stored = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('casestudio.project.')).map(([, v]) => JSON.parse(v)));
  expect(stored.find((p) => p.name === 'Old project')?.params.wall).toBe(3);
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

test('preview: separate parts can be viewed, exploded and coloured, but not downloaded', async ({ page }) => {
  let downloads = 0;
  page.on('download', () => { downloads++; });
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
  await expect(panel.getByText('They come with the official launch')).toBeVisible();
  await expect(panel.getByRole('button', { name: /ZIP|3MF|STL/ })).toHaveCount(0);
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
  await expect(page.getByTestId('package-download')).toBeDisabled();
  await page.getByTestId('package-files').locator('summary').click();
  await shot(page, 'export-package-locked');
  expect(downloads).toBe(0);
  expect(d.pageErrors).toEqual([]);
});

test('preview: the build contains no release override', () => {
  const html = readFileSync(join(__dirname, '..', 'out', 'studio.html'), 'utf8');
  expect(html).not.toContain('CaseStudio');
});
