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
    if (/\.(stl|3mf)$/.test(path)) { expect(validateFile(path).ok, path).toBe(true); expect(f.suggestedFilename()).toContain('workshop-phone'); }
  }
  await shot(page, 'export');

  // back to a listed phone: nothing of the custom case dimensions stays behind
  await page.getByRole('button', { name: 'Phone', exact: true }).first().click();
  await page.getByRole('radio', { name: 'Listed phones' }).filter({ visible: true }).click();
  await expect(page.getByTestId('my-phones')).toContainText('Workshop phone');
  await page.getByText('Apple iPhone 16 Pro', { exact: true }).click();
  await expect.poll(async () => (await design(page)).phoneId).toBe('apple-iphone-16-pro');
  s = await design(page);
  expect([s.phone, s.shell]).toEqual([undefined, undefined]);
  expect(d.pageErrors).toEqual([]);
});

test('custom phone: a photo measures nothing before it is calibrated, then gives an estimate that can be taken over', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('create-custom-phone').click();
  await page.getByTestId('open-photos').click();
  // a drawn "photo": 1000 px wide, the phone is 740 px (74 mm) wide
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 1700; const g = c.getContext('2d')!;
    g.fillStyle = '#ddd'; g.fillRect(0, 0, 1000, 1700); g.fillStyle = '#222'; g.fillRect(130, 75, 740, 1550); g.fillStyle = '#777'; g.fillRect(170, 115, 360, 300);
    const b = new Uint8Array(await (await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), 'image/png'))).arrayBuffer());
    return Array.from(b);
  });
  await page.getByTestId('photo-file').setInputFiles({ name: 'rear.png', mimeType: 'image/png', buffer: Buffer.from(png) });
  const box = page.getByTestId('photo-canvas');
  await expect(box).toBeVisible();
  await expect(page.getByRole('radio', { name: '2. Measure' })).toBeDisabled();
  const at = async (x: number, y: number) => {
    const p = await box.evaluate((e, [px, py]) => { const q = new DOMPoint(px, py).matrixTransform((e as unknown as SVGSVGElement).getScreenCTM()!); return [q.x, q.y]; }, [x, y]);
    await page.mouse.click(p[0], p[1]);
  };
  await at(130, 800); await at(870, 800);
  await page.getByTestId('photo-known').fill('74');
  await page.getByTestId('photo-calibrate').click();
  await at(170, 265); await at(530, 265);
  await expect(page.getByTestId('photo-result')).toContainText(/About 3[56]\.\d mm/);
  const before = (await design(page)).phone.camera.width;
  expect(before).toBe(32); // measuring alone changes nothing
  await page.getByTestId('photo-target').selectOption({ label: 'Camera island width' });
  await page.getByTestId('photo-apply').click();
  await expect(page.getByTestId('photo-message')).toContainText('Check it with callipers');
  expect((await design(page)).phone.camera.width).toBeGreaterThan(35);
  await shot(page, 'photos');
});

test('fit tests: small pieces of a custom phone case can be downloaded', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('create-custom-phone').click();
  await page.getByTestId('open-fit-tests').click();
  const panel = page.locator('[data-panel="category"]').first();
  for (const what of ['corner', 'width', 'lip', 'camera', 'buttons', 'port']) {
    await panel.getByRole('combobox', { name: 'What to test' }).selectOption(what);
    const b = panel.getByRole('button', { name: /^STL/ });
    const [f] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), b.click()]);
    mkdirSync(OUT, { recursive: true });
    const path = join(OUT, f.suggestedFilename());
    writeFileSync(path, await downloadBytes(f));
    expect(validateFile(path).ok, what).toBe(true);
  }
  await shot(page, 'fit-tests');
});

test('custom phone: the listed phones are always one click away, and a new design starts with one', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('create-custom-phone').click();
  await page.getByTestId('custom-model').fill('Never saved');
  await waitGeometry(page);
  // a new design: a listed phone, not half a custom one
  await page.getByTestId('project-menu').click();
  await page.getByRole('menuitem', { name: 'New design' }).click();
  await expect.poll(async () => (await design(page)).phoneId).toBe('apple-iphone-15');
  expect((await design(page)).phone).toBeUndefined();
  await expect(page.getByRole('button', { name: /Apple iPhone 16 Pro / }).first()).toBeVisible();
  // custom phone, then straight to a listed one: what was entered is kept
  await page.getByRole('radio', { name: 'My own phone' }).click();
  await page.getByTestId('custom-model').fill('Keep me');
  await page.getByRole('radio', { name: 'Listed phones' }).click();
  await shot(page, 'switch');
  await page.getByText('Apple iPhone 16 Pro', { exact: true }).click();
  await expect.poll(async () => (await design(page)).phoneId).toBe('apple-iphone-16-pro');
  await expect(page.getByTestId('my-phones')).toContainText('Keep me');
  await page.getByTestId('my-phones').getByText('Keep me').click();
  await expect(page.getByTestId('custom-model')).toHaveValue('Keep me');
});

test('custom phone: a design without its measurements opens with a listed phone instead of wrong sizes', async ({ page }) => {
  await openStudio(page);
  const d = await design(page);
  await page.goto('/icon.svg'); // away from the studio first: leaving it writes the draft
  await page.evaluate((x) => localStorage.setItem('casestudio.autosave', x), JSON.stringify({ design: { ...d, phoneId: 'custom-phone-lost', name: 'Broken' }, projectId: null }));
  await page.goto('/studio?debug');
  await waitGeometry(page);
  expect((await design(page)).phoneId).toBe('apple-iphone-15');
  expect((await design(page)).name).toBe('Broken (repaired)');
  // editing the copy never touches the original
  await page.evaluate(() => (window as any).__casestudio.getState().update((x: any) => ({ ...x, params: { ...x.params, wall: 2.2 } })));
  await page.waitForTimeout(2500);
  const kept = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('casestudio.project.')).map(([, v]) => JSON.parse(v)));
  expect(kept.map((p) => [p.name, p.phoneId]).sort()).toEqual([['Broken (repaired)', 'apple-iphone-15'], ['Broken', 'custom-phone-lost']]);
});

test('custom phone: switching back and forth many times keeps every measurement and leaves nothing behind', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('create-custom-phone').click();
  await set(page, 'phone-width', '69.4'); await set(page, 'phone-height', '151.2'); await set(page, 'case-wall', '2.3');
  await page.getByTestId('custom-model').fill('Back and forth');
  await waitGeometry(page);
  const phone = JSON.stringify((await design(page)).phone);
  for (const listed of ['Apple iPhone 16 Pro', 'Apple iPhone 14', 'Apple iPhone Air']) {
    await page.getByRole('radio', { name: 'Listed phones' }).click();
    await page.getByText(listed, { exact: true }).click();
    await expect.poll(async () => (await design(page)).phone).toBeUndefined();
    const d = await design(page);
    expect([d.shell, d.fit.clearanceX]).toEqual([undefined, 0]);
    await waitGeometry(page);
    await page.getByTestId('my-phones').getByText('Back and forth').click();
    await expect.poll(async () => JSON.stringify((await design(page)).phone)).toBe(phone);
  }
  await expect(page.getByTestId('my-phone')).toHaveCount(0); // the panel of the phone is open
  await page.getByRole('radio', { name: 'Listed phones' }).click();
  await expect(page.getByTestId('my-phone')).toHaveCount(1); // kept once, not once per switch
});
