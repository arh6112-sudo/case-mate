/** Custom phone generator as a guest uses it, on the public build (E2E_RELEASE=preview): create, measure, refuse, 2D, save, export. */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clickDimension, downloadBytes, monitor, openStudio, validateFile, waitGeometry } from './helpers';

test.skip(process.env.E2E_RELEASE !== 'preview', 'needs E2E_RELEASE=preview and a build without a release override');
const OUT = join(__dirname, '..', 'test-results', 'custom-phone');
const SHOTS = join(__dirname, '..', 'docs', 'release', 'screenshots', 'custom-phone');
const shot = async (page: Page, name: string) => { mkdirSync(SHOTS, { recursive: true }); await page.waitForTimeout(600); await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };
const design = (page: Page) => page.evaluate(() => (window as unknown as { __casestudio: { getState(): { design: Record<string, any> } } }).__casestudio.getState().design);
const set = async (page: Page, id: string, value: string) => { const f = page.getByTestId(id); await f.fill(value); await f.press('Enter'); };

test('custom phone: create, edit, refuse impossible values, undo, save, reload and export', async ({ page }) => {
  const d = monitor(page);
  await openStudio(page);
  await page.getByTestId('create-custom-phone').click();
  const panel = page.getByTestId('custom-phone-panel');
  await expect(panel).toBeVisible();
  await waitGeometry(page);
  await page.getByTestId('custom-model').fill('Workshop phone');
  await set(page, 'phone-width', '70');
  await set(page, 'phone-height', '148.5');
  await set(page, 'phone-thickness', '9');
  await waitGeometry(page);
  await shot(page, 'simple');
  let s = await design(page);
  expect([s.phone.body.width, s.phone.body.height, s.phone.body.thickness]).toEqual([70, 148.5, 9]);
  expect(s.phone.model).toBe('Workshop phone');

  // impossible: refused in place with the reason, the phone keeps its value
  await set(page, 'phone-width', '20');
  await expect(panel.getByRole('alert')).toContainText('range of phones');
  expect((await design(page)).phone.body.width).toBe(70);
  await page.getByTestId('phone-width').press('Escape');

  await panel.getByRole('radio', { name: 'Advanced' }).click();
  await set(page, 'corner-tl', '6');
  await set(page, 'corner-br', '14');
  await set(page, 'wall-left', '1.8');
  await set(page, 'wall-bottom', '2.4');
  await page.getByTestId('add-port').click();
  await page.getByTestId('add-button').click();
  await waitGeometry(page);
  s = await design(page);
  expect(s.phone.body.corners).toEqual({ tl: 6, tr: 10, bl: 10, br: 14 });
  expect(s.shell.walls).toEqual({ left: 1.8, bottom: 2.4 });
  expect([s.phone.body.width, s.phone.body.height]).toEqual([70, 148.5]); // walls never change the phone
  expect([s.phone.bottom.length, s.phone.buttons.length]).toEqual([4, 3]);
  await shot(page, 'advanced');

  await page.getByTestId('open-guide').click();
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Next' }).click();
  await shot(page, 'guide');
  await page.getByRole('button', { name: 'Done' }).click();

  // the 2D drawing shows the same case
  await page.getByTestId('workspace-view-2d').click();
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  await shot(page, 'drawing');
  // a measurement of the phone typed into the drawing changes the same number as the panel
  const width = page.getByTestId('dim-phone:width').first();
  await clickDimension(width);
  await page.getByTestId('dim-input').fill('71');
  await page.getByTestId('dim-input').press('Enter');
  await expect.poll(async () => (await design(page)).phone.body.width).toBe(71);
  await expect(page.getByTestId('phone-width')).toHaveValue('71');
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  await page.getByTestId('workspace-view-3d').click();

  await page.getByTestId('keep-phone').click();
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
  await expect.poll(async () => (await design(page)).phone?.model, { timeout: 30_000 }).toBe('Workshop phone');
  await waitGeometry(page);

  await page.getByRole('button', { name: 'Export', exact: true }).first().click();
  for (const id of ['export-stl', 'export-3mf', 'package-download', 'export-project']) {
    const b = page.getByTestId(id).filter({ visible: true }).first();
    await expect(b).toBeEnabled({ timeout: 120_000 });
    const [f] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), b.click()]);
    mkdirSync(OUT, { recursive: true });
    const path = join(OUT, f.suggestedFilename());
    writeFileSync(path, await downloadBytes(f));
    if (/\.(stl|3mf)$/.test(path)) expect(validateFile(path).ok, path).toBe(true);
  }
  await shot(page, 'export');

  // back to a listed phone: nothing of the custom case dimensions stays behind
  await page.getByRole('button', { name: 'Phone', exact: true }).first().click();
  await page.getByTestId('leave-custom').click();
  await expect(page.getByTestId('my-phones')).toContainText('Workshop phone');
  await page.getByText('Apple iPhone 16 Pro', { exact: true }).click();
  await expect.poll(async () => (await design(page)).phoneId).toBe('apple-iphone-16-pro');
  s = await design(page);
  expect([s.phone, s.shell]).toEqual([undefined, undefined]);
  expect(d.pageErrors).toEqual([]);
});
