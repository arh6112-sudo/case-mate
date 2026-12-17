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

test('custom phone: camera parts and openings are dragged and resized in the 2D drawing', async ({ page }) => {
  const d = monitor(page);
  await openStudio(page);
  await page.getByTestId('create-custom-phone').click();
  await waitGeometry(page);
  await page.getByTestId('workspace-view-2d').click();
  const ws = page.getByTestId('drawing-workspace');
  const settled = () => expect(ws).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  await settled();
  const drag = async (id: string, dx: number, dy: number) => {
    const b = (await page.getByTestId(id).first().boundingBox())!;
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await expect(page.getByTestId('handle-text')).toBeVisible();
    await page.mouse.up();
  };
  const before = (await design(page)).phone;
  await drag('handle-lens-0', 6, 0);
  await expect.poll(async () => (await design(page)).phone.camera.lenses[0].u).toBeGreaterThan(before.camera.lenses[0].u);
  await settled();
  expect((await design(page)).phone.camera.lenses[0].v).toBeCloseTo(before.camera.lenses[0].v, 0);
  await drag('resize-lens-0', -3, -3);
  await expect.poll(async () => (await design(page)).phone.camera.lenses[0].d).toBeLessThan(before.camera.lenses[0].d);
  await settled();
  await shot(page, 'drag');
  // one drag is one step of undo and redo
  const now = (await design(page)).phone.camera.lenses[0].d;
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await design(page)).phone.camera.lenses[0].d).toBe(before.camera.lenses[0].d);
  await page.keyboard.press('Control+y');
  await expect.poll(async () => (await design(page)).phone.camera.lenses[0].d).toBe(now);
  await settled();
  // off the island: goes back, and says why
  const kept = JSON.stringify((await design(page)).phone);
  await drag('handle-lens-1', 90, 60);
  await expect(page.getByText('Not changed.', { exact: false }).first()).toBeVisible();
  expect(JSON.stringify((await design(page)).phone)).toBe(kept);
  // the keyboard works too
  await page.getByTestId('handle-port-0').first().focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(async () => (await design(page)).phone.bottom[0].x).toBe(1);
  await settled();
  expect(d.pageErrors).toEqual([]);
});

test('custom phone: dragging works with a finger, survives a reload and is in the exported file', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await ctx.newPage();
  const errs: string[] = []; page.on('pageerror', (e) => errs.push(e.message));
  await openStudio(page);
  await page.locator('nav[aria-label="Customisation categories"]').filter({ visible: true }).getByRole('button', { name: 'Phone', exact: true }).click(); // opens the sheet
  await page.getByTestId('create-custom-phone').filter({ visible: true }).first().click();
  await waitGeometry(page);
  await page.getByRole('button', { name: 'Close panel' }).filter({ visible: true }).first().click();
  await page.evaluate(() => (window as any).__casestudio.getState().setWorkspaceView('2d'));
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  // the USB opening: 2 mm to the right, measured on the screen
  const h = page.getByTestId('handle-port-0').first(), b = (await h.boundingBox())!;
  const width = (await design(page)).phone.bottom[0].width, pxPerMm = b.width / width;
  const cdp = await ctx.newCDPSession(page);
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', px = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y }] });
  await touch('touchStart', x);
  for (let i = 1; i <= 6; i++) await touch('touchMove', x + (2 * pxPerMm * i) / 6);
  await touch('touchEnd');
  await expect.poll(async () => (await design(page)).phone.bottom[0].x).toBeCloseTo(2, 0);
  const at = (await design(page)).phone.bottom[0].x;
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
  await expect.poll(async () => (await design(page)).phone?.bottom[0].x, { timeout: 30_000 }).toBe(at);
  await waitGeometry(page);
  // the hole in the printed solid sits where the finger left it
  const hole = await page.evaluate(() => { const f = (window as any).__casestudio.getState().geometry.features.find((q: { id: string }) => q.id === 'port:usb'); return (f.min[0] + f.max[0]) / 2; });
  expect(hole).toBeCloseTo(at, 3);
  expect(errs).toEqual([]);
  await ctx.close();
});

test('custom phone: a second island, an oval one, a turned one; dragged, saved, separate parts and files', async ({ page }) => {
  const d = monitor(page);
  await openStudio(page);
  await page.getByTestId('create-custom-phone').click();
  await page.getByTestId('add-island').click();
  await expect.poll(async () => (await design(page)).phone.extraIslands?.length).toBe(1);
  await page.getByTestId('island-2-shape').selectOption({ label: 'Ellipse' });
  await set(page, 'island-2-height', '16');
  await set(page, 'island-2-turn', '25');
  await set(page, 'island-turn', '-8');
  await page.getByTestId('part-0-shape').selectOption({ label: 'Ellipse' });
  await set(page, 'part-0-h', '9');
  await waitGeometry(page);
  let s = await design(page);
  expect(s.phone.extraIslands[0]).toMatchObject({ shape: 'ellipse', height: 16, rotation: 25 });
  expect(s.phone.camera.rotation).toBe(-8);
  expect(s.phone.camera.lenses[0]).toMatchObject({ shape: 'ellipse', h: 9 });
  await expect(page.getByText('Geometry valid').first()).toBeVisible();
  await shot(page, 'islands-3d');
  // onto the first island: refused, nothing changes
  const kept = JSON.stringify(s.phone);
  await set(page, 'island-2-x', '22');
  await expect(page.getByTestId('custom-phone-panel').getByRole('alert').first()).toContainText(/overlap|apart/);
  expect(JSON.stringify((await design(page)).phone)).toBe(kept);
  await page.getByTestId('island-2-x').press('Escape');
  await page.getByTestId('workspace-view-2d').click();
  const ws = page.getByTestId('drawing-workspace');
  await expect(ws).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  const h = (await page.getByTestId('handle-island-2').first().boundingBox())!;
  await page.mouse.move(h.x + h.width * 0.15 + 2, h.y + h.height / 2); // beside its lens
  await page.mouse.down(); await page.mouse.move(h.x + h.width * 0.15 + 2, h.y + h.height / 2 + 8, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => (await design(page)).phone.extraIslands[0].v).toBeLessThan(s.phone.extraIslands[0].v);
  const now = (await design(page)).phone.extraIslands[0];
  expect(now.lenses[0].v - now.v).toBeCloseTo(s.phone.extraIslands[0].lenses[0].v - s.phone.extraIslands[0].v, 1); // the lens came along
  await expect(ws).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  await shot(page, 'islands-2d');
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
  await expect.poll(async () => (await design(page)).phone?.extraIslands?.[0], { timeout: 30_000 }).toEqual(now);
  await page.evaluate(() => (window as any).__casestudio.getState().update((x: any) => ({ ...x, assembly: { enabled: true, components: {} } })));
  await waitGeometry(page);
  s = await page.evaluate(() => (window as any).__casestudio.getState().geometry.assembly.components.map((c: any) => c.id));
  expect(s).toEqual(expect.arrayContaining(['main-contour', 'contour-module-2']));
  await page.getByRole('button', { name: 'Export', exact: true }).first().click();
  const b = page.getByTestId('package-download').filter({ visible: true }).first();
  await expect(b).toBeEnabled({ timeout: 120_000 });
  const [f] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), b.click()]);
  expect((await downloadBytes(f)).length).toBeGreaterThan(50_000);
  expect(d.pageErrors).toEqual([]);
});
