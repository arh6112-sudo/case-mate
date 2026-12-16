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
