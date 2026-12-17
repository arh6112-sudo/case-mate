/**
 * Camera contours in the real app (fault reported by the owner on 2026-12-15: open rings while the app said "Geometry valid").
 *   node node_modules/next/dist/bin/next build
 *   E2E_RELEASE=preview node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local contour.spec
 * CONTOUR_SHOTS=after also takes a picture of every public phone that had the fault (docs/audit/camera-contours/after). All 41
 * phones before and after, rendered from the exported files: docs/audit/camera-contours/before-after.jpg
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { monitor, openCategory, openStudio, patchDesign, store, waitGeometry } from './helpers';

const SHOTS = process.env.CONTOUR_SHOTS;
/** every phone and material unlocked: NEXT_PUBLIC_RELEASE_STAGE=internal build, E2E_RELEASE=internal, -g glue */
const INTERNAL = process.env.E2E_RELEASE === 'internal';
test.skip(process.env.E2E_RELEASE !== 'preview' && !INTERNAL && !SHOTS, 'needs E2E_RELEASE=preview and a build without a release override');
test.setTimeout(45 * 60_000);

const PUBLIC = ['apple-iphone-17-pro-max', 'apple-iphone-17-pro', 'apple-iphone-17', 'apple-iphone-air', 'apple-iphone-16-pro-max', 'apple-iphone-16-pro',
  'apple-iphone-16', 'apple-iphone-15-pro', 'apple-iphone-15', 'apple-iphone-14', 'samsung-galaxy-s26-ultra', 'samsung-galaxy-s25-ultra'];
/** public phones whose ring was open; the other 31 are locked in the public build and shown as rendered export files */
const AFFECTED = PUBLIC.filter((p) => p.startsWith('apple'));
const PARTS = { enabled: true, components: {} };
const ORANGE = `(s) => s.update((d) => ({ ...d, appearance: { ...d.appearance, accentTargets: { ...d.appearance.accentTargets, camera: true } } }))`;

const contourCheck = (page: Page) => store<{ status: string; detail: string } | null>(page, `(s) => { const c = s.geometry.checks.find((x) => x.id === 'camera-contour'); return c ? { status: c.status, detail: c.detail } : null; }`);

test('public phones: closed camera contour in one piece and as separate parts, also after the project is opened again', async ({ page }) => {
  test.skip(!!SHOTS);
  const d = monitor(page);
  await openStudio(page, { advanced: false });
  for (const phoneId of PUBLIC) for (const assembly of [undefined, PARTS]) {
    await patchDesign(page, { phoneId, assembly });
    const c = await contourCheck(page);
    expect(c?.status, `${phoneId} ${assembly ? 'parts' : 'one piece'}: ${c?.detail}`).toBe('pass');
    await expect(page.getByText('Geometry valid').filter({ visible: true }).first()).toBeVisible();
  }
  // a project saved by the browser is built again from its settings
  await patchDesign(page, { phoneId: 'apple-iphone-15', assembly: PARTS });
  await page.waitForTimeout(2500);
  await openStudio(page, { advanced: false, fresh: false });
  expect(await store<string>(page, '(s) => s.design.phoneId')).toBe('apple-iphone-15');
  expect((await contourCheck(page))?.status).toBe('pass');
  // the 2D drawing is made from the same solids
  await page.getByTestId('workspace-view-2d').click();
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  mkdirSync(join(__dirname, '..', 'test-results', 'contour'), { recursive: true });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(__dirname, '..', 'test-results', 'contour', 'iphone-15-2d.png') });
  expect(d.pageErrors).toEqual([]);
});

test('glue: said in the parts panel and in the export window, only when the case needs it', async ({ page }) => {
  test.skip(!!SHOTS);
  await openStudio(page, { advanced: false });
  const note = page.getByTestId('adhesive-note').filter({ visible: true });
  for (const [phoneId, materialId, needed] of [['apple-iphone-15', 'pla', true], ['apple-iphone-15', 'tpu-95a', false], ['samsung-galaxy-s26-ultra', 'pla', false],
    // known limit, docs/RING-JOINTS.md; neither phone is in the public list yet
    ...(INTERNAL ? [['samsung-galaxy-s26-plus', 'petg', false], ['samsung-galaxy-s26-plus', 'pa', true], ['apple-iphone-12', 'pa', true]] as const : [])] as const) {
    await patchDesign(page, { phoneId, materialId, assembly: PARTS });
    await openCategory(page, 'Material'); // the export window of the round before shows the same notice
    await page.getByRole('button', { name: /^\d+ parts$/ }).first().click();
    await expect(page.getByRole('dialog', { name: 'Parts of the case' })).toBeVisible();
    await expect(note).toHaveCount(needed ? 1 : 0);
    if (needed) { await expect(note).toContainText('You need glue for this case'); mkdirSync(join(__dirname, '..', 'test-results', 'contour'), { recursive: true }); await page.screenshot({ path: join(__dirname, '..', 'test-results', 'contour', 'glue-parts.png') }); }
    await page.getByRole('button', { name: 'Close parts panel' }).click();
    await openCategory(page, 'Export');
    await expect(page.getByTestId('package-card').filter({ visible: true }).first()).toBeVisible();
    await expect(note).toHaveCount(needed ? 1 : 0);
    if (needed) await page.screenshot({ path: join(__dirname, '..', 'test-results', 'contour', 'glue-export.png') });
  }
});

test('pictures of every public phone that had the fault', async ({ page }) => {
  test.skip(!SHOTS);
  const dir = join(__dirname, '..', 'docs', 'audit', 'camera-contours', SHOTS!);
  mkdirSync(dir, { recursive: true });
  await openStudio(page, { advanced: false });
  await store(page, ORANGE);
  for (const phoneId of AFFECTED) {
    await patchDesign(page, { phoneId, assembly: PARTS });
    await store(page, `(s) => s.presetCamera('back')`);
    await waitGeometry(page);
    await page.waitForTimeout(1800);
    const box = (await page.locator('canvas').first().boundingBox())!;
    const w = Math.min(box.width, 460), h = Math.min(box.height, 700);
    await page.screenshot({ path: join(dir, `${phoneId}.jpg`), type: 'jpeg', quality: 80, clip: { x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, width: w, height: h } });
  }
});
