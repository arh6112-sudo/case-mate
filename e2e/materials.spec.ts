/** Material per separate part on the public build (E2E_RELEASE=preview): choose, see the consequences, reload, download. */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { downloadBytes, monitor, openCategory, openStudio, waitGeometry } from './helpers';

test.skip(process.env.E2E_RELEASE !== 'preview', 'needs E2E_RELEASE=preview and a build without a release override');
const SHOTS = join(__dirname, '..', 'docs', 'release', 'screenshots', 'materials');
const design = (page: Page) => page.evaluate(() => (window as unknown as { __casestudio: { getState(): { design: Record<string, any> } } }).__casestudio.getState().design);

for (const kind of ['listed', 'custom'] as const) test(`materials: a ${kind} phone gets its own material per part, also after a reload and in the ZIP`, async ({ page }) => {
  const d = monitor(page);
  await openStudio(page);
  if (kind === 'custom') { await page.getByTestId('create-custom-phone').click(); await waitGeometry(page); }
  await openCategory(page, 'Material');
  const panel = page.locator('[data-panel="category"]').first();
  await panel.getByTestId('construction-separate').click();
  await waitGeometry(page);
  const ring = panel.getByTestId('material-main-contour');
  await expect(ring).toBeVisible();
  await ring.getByRole('button').first().click();
  await ring.getByRole('button', { name: 'Colour #3a6df0' }).click();
  await ring.getByRole('combobox', { name: 'Material' }).selectOption({ label: 'PETG' });
  await waitGeometry(page);
  await expect(ring).toContainText('Calculated');
  expect((await design(page)).assembly.components['main-contour']).toMatchObject({ materialId: 'petg', color: '#3a6df0' }); // the colour stays
  await expect(panel.getByTestId('print-jobs')).toContainText('2 print jobs');
  // a soft ring in a hard case is possible, but not without a warning
  await panel.getByTestId('material-main-body').getByRole('combobox').selectOption({ label: 'PLA' });
  await ring.getByRole('combobox', { name: 'Material' }).selectOption({ label: 'TPU 95A' });
  await waitGeometry(page);
  await expect(ring).toContainText('Experimental');
  mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(500);
  await ring.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(SHOTS, `${kind}.png`) });
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
  await expect.poll(async () => (await design(page)).assembly?.components?.['main-contour']?.materialId, { timeout: 30_000 }).toBe('tpu-95a');
  expect((await design(page)).materialId).toBe('pla');
  await waitGeometry(page);
  await openCategory(page, 'Export');
  const b = page.getByTestId('package-download').filter({ visible: true }).first();
  await expect(b).toBeEnabled({ timeout: 120_000 });
  const [f] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), b.click()]);
  const zip = unzipSync(await downloadBytes(f));
  const out = join(__dirname, '..', 'test-results', 'materials', kind); mkdirSync(out, { recursive: true });
  for (const [n, x] of Object.entries(zip)) { mkdirSync(dirname(join(out, n)), { recursive: true }); writeFileSync(join(out, n), x); }
  const m = JSON.parse(strFromU8(zip['manifest.json']));
  expect(m.components.map((c: { id: string; material: string }) => [c.id, c.material])).toEqual(expect.arrayContaining([['main-body', 'pla'], ['main-contour', 'tpu-95a']]));
  expect(Object.keys(zip)).toEqual(expect.arrayContaining(['Printable_Parts_STL/01_Main_Case_Body_PLA.stl', 'Printable_Parts_STL/02_Main_Camera_Contour_TPU95A.stl', 'Print_Plates/Print_Plate_PLA.3mf', 'Print_Plates/Print_Plate_TPU95A.3mf']));
  await openCategory(page, 'Material');
  // one piece and back: the chosen materials are still there
  await panel.getByTestId('construction-one-piece').click();
  await expect.poll(async () => (await design(page)).assembly.enabled).toBe(false);
  await panel.getByTestId('construction-separate').click();
  await waitGeometry(page);
  expect((await design(page)).assembly.components['main-contour'].materialId).toBe('tpu-95a');
  expect(d.pageErrors).toEqual([]);
});
