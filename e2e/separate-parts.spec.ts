/**
 * The owner's path of 2026-12-16, with clicks only, so it also runs on the live site (E2E_LIVE=1 ... --project=live):
 * custom or listed phone → export center → choose the construction → material per part → download → open the ZIP.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { downloadBytes, monitor, openCategory, validateFile } from './helpers';

test.skip(!!process.env.E2E_RELEASE && process.env.E2E_RELEASE !== 'preview', 'public build only');
const OUT = join(__dirname, '..', 'test-results', 'separate-parts');
const visible = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true }).first();

async function open(page: Page) {
  await page.goto('/icon.svg');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('casestudio.onboarded', '1'); });
  await page.goto('/studio');
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 90_000 });
}
async function download(page: Page, dir: string) {
  const b = visible(page, 'package-download');
  await expect(b).toBeEnabled({ timeout: 180_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 240_000 }), b.click()]);
  const files = unzipSync(await downloadBytes(d));
  for (const [n, x] of Object.entries(files)) { const p = join(OUT, dir, n); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, x); if (/\.(stl|3mf)$/.test(n)) expect(validateFile(p).ok, n).toBe(true); }
  return { name: d.suggestedFilename(), files, manifest: JSON.parse(strFromU8(files['manifest.json'])) };
}

for (const kind of ['listed', 'custom', 'three'] as const) test(`separate parts: ${kind} phone, one-piece and separate downloads are what they say`, async ({ page }) => {
  const diag = monitor(page);
  await open(page);
  if (kind !== 'listed') await page.getByTestId('create-custom-phone').filter({ visible: true }).first().click();
  await openCategory(page, 'Export');
  if (kind === 'three') { // body, camera contour and flash contour: an own phone with the flash beside the camera, opened as a project file
    const p = visible(page, 'export-project');
    await expect(p).toBeEnabled({ timeout: 120_000 });
    const [d] = await Promise.all([page.waitForEvent('download'), p.click()]);
    const project = JSON.parse(strFromU8(await downloadBytes(d)));
    const design = project.design ?? project;
    design.phone.backFeatures[0].u = 8;
    await page.getByTestId('project-file').first().setInputFiles({ name: 'three.casevo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
    await page.waitForTimeout(1500);
  }
  await expect(visible(page, 'construction-one-piece')).toHaveAttribute('aria-checked', 'true');
  await expect(visible(page, 'package-card')).toContainText('the complete case as one model');
  const one = await download(page, `${kind}-one-piece`);
  expect(one.name).toMatch(/_One_Piece\.zip$/);
  expect(one.manifest.construction).toBe('one-piece');
  expect(Object.keys(one.files).filter((n) => n.endsWith('.stl'))).toHaveLength(1);

  await visible(page, 'construction-separate').click();
  await expect(visible(page, 'package-card')).toContainText(/\d+ parts, each as its own file/, { timeout: 120_000 });
  await openCategory(page, 'Material');
  const ring = visible(page, 'material-main-contour');
  await expect(ring).toBeVisible({ timeout: 120_000 });
  await ring.getByRole('combobox', { name: 'Material' }).selectOption({ label: 'PETG' });
  const others = page.locator('[data-testid^="material-contour-"]').filter({ visible: true });
  const more = await others.count();
  if (kind === 'three') expect(more).toBeGreaterThan(0);
  for (let i = 0; i < more; i++) await others.nth(i).getByRole('combobox', { name: 'Material' }).selectOption({ label: 'PLA' });
  await openCategory(page, 'Export');
  await expect(visible(page, 'package-parts')).toContainText('PETG', { timeout: 120_000 });
  if (more) await expect(visible(page, 'package-parts')).toContainText('PLA', { timeout: 120_000 });
  const announced = await visible(page, 'package-parts').locator('li').count();
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${kind}-export-center.png`) });
  const sep = await download(page, `${kind}-separate`);
  expect(sep.name).toMatch(/_Separate_Parts\.zip$/);
  expect(sep.manifest.construction).toBe('separate-parts');
  expect(sep.manifest.components).toHaveLength(announced);
  expect(announced).toBeGreaterThan(1);
  const stl = Object.keys(sep.files).filter((n) => n.endsWith('.stl'));
  expect(stl).toHaveLength(announced);
  expect(stl.some((n) => /Main_Camera_Contour_PETG\.stl$/.test(n)), stl.join()).toBe(true);
  expect(stl.some((n) => /Main_Case_Body_TPU95A\.stl$/.test(n)), stl.join()).toBe(true);
  expect(stl.filter((n) => /_PLA\.stl$/.test(n))).toHaveLength(more);
  expect(Object.keys(sep.files).filter((n) => n.startsWith('Printable_Parts_3MF/'))).toHaveLength(announced);
  // the view separates the same parts; without separate parts the button only lifts the phone out
  await expect(page.getByRole('button', { name: 'Exploded view' })).toBeVisible();
  await page.getByRole('button', { name: 'Exploded view' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, `${kind}-exploded.png`) });
  await visible(page, 'construction-one-piece').click();
  await expect(page.getByRole('button', { name: 'Lift the phone out' })).toBeVisible();
  expect(diag.pageErrors).toEqual([]);
});

test('construction: summary and preview follow the choice, it survives save and reopen, and an export without parts is blocked', async ({ page }) => {
  const diag = monitor(page);
  await open(page);
  await openCategory(page, 'Export');
  const card = visible(page, 'package-card');
  const pill = page.locator('button[aria-expanded]').filter({ hasText: /^(One-piece case|\S+ parts)$/ }).first();
  const status = async (id: string) => {
    const show = page.getByRole('button', { name: 'Show manufacturing details' });
    if (await show.count()) await show.click();
    return page.getByTestId(id);
  };
  await expect(pill).toHaveText('One-piece case');
  await expect(await status('status-printed-as')).toHaveText('One piece');

  // separate parts: the list, the pill, the summary and the view change without leaving the export window
  await visible(page, 'construction-separate').click();
  await expect(card).toContainText(/\d+ parts, each as its own file/, { timeout: 120_000 });
  const n = await visible(page, 'package-parts').locator('li').count();
  expect(n).toBeGreaterThan(1);
  await expect(pill).toHaveText(`${n} parts`);
  await expect(await status('status-printed-as')).toHaveText(`${n} separate parts`);
  await expect(page.getByRole('button', { name: 'Exploded view' })).toBeVisible();
  await visible(page, 'construction-one-piece').click();
  await expect(visible(page, 'package-parts').locator('li')).toHaveCount(1, { timeout: 120_000 });
  await expect(page.getByTestId('status-printed-as')).toHaveText('One piece');
  await visible(page, 'construction-separate').click();
  await openCategory(page, 'Material');
  await visible(page, 'material-main-contour').getByRole('combobox', { name: 'Material' }).selectOption({ label: 'PETG' });
  await expect(page.getByTestId('status-materials')).toContainText('PETG', { timeout: 120_000 });

  // save, start something else, reopen
  const menu = async (name: string) => { await page.getByTestId('project-menu').click(); await page.getByRole('menuitem', { name }).first().click(); };
  await menu('Save');
  await expect(page.getByText('Saved in this browser').first()).toBeVisible({ timeout: 30_000 });
  await menu('New design');
  await expect(pill).toHaveText('One-piece case', { timeout: 60_000 });
  await menu('Open…');
  await page.getByTestId('design-card').first().getByRole('button').first().click();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 90_000 });
  await expect(pill).toHaveText(`${n} parts`, { timeout: 120_000 });
  await openCategory(page, 'Export');
  await expect(visible(page, 'construction-separate')).toHaveAttribute('aria-checked', 'true');
  await expect(visible(page, 'package-parts')).toContainText('PETG', { timeout: 120_000 });

  // the contour switched back into the body: nothing is left to print separately, so nothing is handed out
  await pill.click();
  const panel = page.getByRole('dialog', { name: 'Parts of the case' });
  await panel.locator('button[aria-expanded]').filter({ hasText: 'Main camera contour' }).click();
  await panel.getByRole('switch', { name: 'Separate part' }).click();
  await expect(visible(page, 'package-validation')).toContainText('No part of this case can be printed separately', { timeout: 120_000 });
  await expect(visible(page, 'package-validation')).toContainText('one-piece case');
  await expect(visible(page, 'package-download')).toBeDisabled();
  for (const f of ['3mf-separate', '3mf-assembled', 'obj']) await expect(visible(page, `export-${f}`), f).toBeDisabled();
  await expect(page.getByTestId('export-blocked').filter({ visible: true }).first()).toContainText('Choose the one-piece case instead');
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, 'blocked.png') });
  await panel.getByTestId('construction-one-piece').click();
  await expect(visible(page, 'package-download')).toBeEnabled({ timeout: 180_000 });
  expect(diag.pageErrors).toEqual([]);
});
