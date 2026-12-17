/**
 * The studio with a 3D preview that does not start, stops, or comes back (docs/WEBGL.md).
 *   E2E_RELEASE=preview node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local webgl.spec
 * The fault is simulated in the page, so the same tests run in every browser. The tests named "real" start Chrome with its
 * graphics switched off and need no simulation.
 */
import { chromium, expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { clickDimension, downloadBytes, monitor, openCategory, openStudio, patchDesign, store, validateFile, waitGeometry } from './helpers';

test.skip(process.env.E2E_RELEASE !== 'preview', 'needs E2E_RELEASE=preview and a build without a release override');
const OUT = join(__dirname, '..', 'test-results', 'webgl');
const TITLE = '3D preview unavailable';
const TEXT = 'Your browser could not initialize the 3D preview. You can continue designing and exporting your case using the 2D editor.';

/** ok; none: no WebGL at all; renderer: the check passes, the renderer fails */
type Mode = 'ok' | 'none' | 'renderer';
interface Probe { asked: number; failed: number; live: { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext }[]; unhandled: string[]; frames: number; listeners: Map<HTMLCanvasElement, number> }
type W = { __gl: Probe };

async function arrange(page: Page, mode: Mode) {
  await page.addInitScript((first) => {
    if (sessionStorage.getItem('__gl') === null) sessionStorage.setItem('__gl', first);
    const p: Probe = { asked: 0, failed: 0, live: [], unhandled: [], frames: 0, listeners: new Map() };
    (window as unknown as W).__gl = p;
    const original = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, t: string, a?: unknown) => RenderingContext | null;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, attributes?: unknown) {
      if (!/webgl/.test(type)) return original.call(this, type, attributes);
      const had = p.live.find((x) => x.canvas === this);
      if (!had) p.asked++;
      const m = sessionStorage.getItem('__gl');
      const gl = !had && (m === 'none' || (m === 'renderer' && this.isConnected)) ? null : original.call(this, type, attributes);
      if (!gl) p.failed++;
      else if (!had && this.isConnected) p.live.push({ canvas: this, gl: gl as WebGL2RenderingContext });
      return gl;
    } as typeof HTMLCanvasElement.prototype.getContext;
    const add = HTMLCanvasElement.prototype.addEventListener, remove = HTMLCanvasElement.prototype.removeEventListener;
    HTMLCanvasElement.prototype.addEventListener = function (this: HTMLCanvasElement, ...a: Parameters<typeof add>) { if (a[0] === 'webglcontextlost') p.listeners.set(this, (p.listeners.get(this) ?? 0) + 1); add.apply(this, a); } as typeof add;
    HTMLCanvasElement.prototype.removeEventListener = function (this: HTMLCanvasElement, ...a: Parameters<typeof remove>) { if ((a[0] as string) === 'webglcontextlost') p.listeners.set(this, (p.listeners.get(this) ?? 0) - 1); remove.apply(this, a); } as typeof remove;
    const draw = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...a) { p.frames++; return draw.apply(this, a); };
    addEventListener('unhandledrejection', (e) => p.unhandled.push(String(e.reason)));
  }, mode);
}
const setMode = (page: Page, mode: Mode) => page.evaluate((m) => sessionStorage.setItem('__gl', m), mode);
const glInfo = (page: Page) => page.evaluate(() => {
  const p = (window as unknown as W).__gl;
  return { asked: p.asked, failed: p.failed, unhandled: p.unhandled, frames: p.frames, listeners: [...p.listeners].filter(([c]) => c.isConnected).reduce((n, [, k]) => n + k, 0), live: p.live.filter((x) => x.canvas.isConnected && !x.gl.isContextLost()).length, onPage: p.live.filter((x) => x.canvas.isConnected).length };
});
/** takes the context of the shown canvas away; `back` gives it back after that many milliseconds */
const lose = (page: Page, back?: number) => page.evaluate((ms) => {
  const x = (window as unknown as W).__gl.live.filter((c) => c.canvas.isConnected).at(-1)!;
  const ext = x.gl.getExtension('WEBGL_lose_context')!;
  ext.loseContext();
  if (ms !== undefined) setTimeout(() => ext.restoreContext(), ms);
}, back);
const view = (page: Page) => store<string>(page, '(s) => s.workspaceView');
const design = (page: Page) => store<Record<string, any>>(page, '(s) => s.design');
const notice = (page: Page) => page.getByTestId('viewer-notice').filter({ visible: true });
const ready = (page: Page) => expect.poll(async () => (await glInfo(page)).frames, { timeout: 60_000 }).toBeGreaterThan(0);
/** waits until nothing is drawn any more: the view is on demand */
async function still(page: Page) {
  let before = -1;
  await expect.poll(async () => { const f = (await glInfo(page)).frames, same = f === before; before = f; return same; }, { timeout: 120_000, intervals: [1500] }).toBe(true);
}
/** average colour difference (0..255) of the middle of the 3D canvas against an earlier picture */
const pixels = (page: Page) => page.evaluate(() => {
  const c = (window as unknown as W).__gl.live.filter((x) => x.canvas.isConnected).at(-1)!.canvas;
  const o = document.createElement('canvas'); o.width = 160; o.height = 100;
  const g = o.getContext('2d')!; g.drawImage(c, 0, 0, 160, 100);
  return Array.from(g.getImageData(0, 0, 160, 100).data);
});
const difference = (a: number[], b: number[]) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

async function get(page: Page, id: string, folder: string) {
  const b = page.getByTestId(id).filter({ visible: true }).first();
  await expect(b).toBeEnabled({ timeout: 180_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 240_000 }), b.click()]);
  const bytes = await downloadBytes(d);
  mkdirSync(join(OUT, folder), { recursive: true });
  const path = join(OUT, folder, d.suggestedFilename());
  writeFileSync(path, bytes);
  return { path, bytes };
}
const shot = async (page: Page, name: string) => { mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: join(OUT, `${name}.png`) }); };

/** what must be true of every studio without a 3D preview */
async function expectFallback(page: Page) {
  await expect(notice(page)).toContainText(TITLE);
  await expect(notice(page)).toContainText(TEXT);
  expect(await view(page)).toBe('2d');
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  // two separate statements: the case is valid, the preview is not there
  await expect(page.getByText('Geometry valid').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId('status-no-3d').filter({ visible: true }).first()).toBeVisible();
  expect(await store(page, '(s) => [s.geometryStatus, s.geometry.checks.filter((c) => c.status === "fail").length]')).toEqual(['idle', 0]);
}

test('normal: one canvas draws, rests when nothing moves, and survives view changes', async ({ page }) => {
  const diag = monitor(page);
  await arrange(page, 'ok');
  await openStudio(page);
  await ready(page);
  await expect(page.getByTestId('viewer-notice')).toHaveCount(0);
  await still(page);
  const before = await glInfo(page);
  await page.waitForTimeout(4000);
  expect((await glInfo(page)).frames, 'a still view draws nothing').toBe(before.frames);
  // every change is drawn
  const a = await pixels(page);
  await patchDesign(page, { appearance: { ...(await design(page)).appearance, primary: '#ff0000' } });
  await still(page);
  expect(difference(a, await pixels(page)), 'a new colour is visible').toBeGreaterThan(1);
  const b = await pixels(page);
  await page.keyboard.press('2'); // front view; small screens have no button for it
  await still(page);
  expect(difference(b, await pixels(page)), 'the camera turned').toBeGreaterThan(1);
  for (let i = 0; i < 8; i++) for (const v of ['2d', 'split', '3d']) { await page.getByTestId(`workspace-view-${v}`).click(); await page.waitForTimeout(120); }
  await still(page);
  expect(await glInfo(page)).toMatchObject({ live: 1, onPage: 1, failed: 0, listeners: before.listeners, unhandled: [] });
  expect(diag.pageErrors).toEqual([]);
});

test('no WebGL: the 2D editor opens, everything can be edited, saved and opened again', async ({ page }) => {
  const diag = monitor(page);
  await arrange(page, 'none');
  await openStudio(page, { advanced: false });
  await expectFallback(page);
  await shot(page, 'fallback');
  expect(await glInfo(page)).toMatchObject({ asked: 1, unhandled: [], onPage: 0 });

  // a dimension in the drawing, a material and a colour in the panels
  const small = page.viewportSize()!.width < 1024; // the panels are a sheet that covers the drawing
  const closeSheet = async () => { const x = page.getByRole('button', { name: 'Close panel' }); if (small && await x.isVisible()) await x.click(); };
  await openCategory(page, 'Phone');
  await page.getByTestId('create-custom-phone').filter({ visible: true }).click();
  await closeSheet();
  await waitGeometry(page);
  await expect(page.getByTestId('drawing-workspace')).toHaveAttribute('data-stale', 'false', { timeout: 60_000 });
  if (small) { // labels of the whole sheet are too small for a finger: the list of dimensions
    await page.getByTestId('drawing-dimension-list-button').click();
    await page.getByTestId('dimlist-input-phone:width').fill('71');
    await page.getByTestId('dimlist-input-phone:width').press('Enter');
    await page.getByRole('button', { name: 'Close dimension list' }).click();
  } else {
    await clickDimension(page.getByTestId('dim-phone:width').first());
    await page.getByTestId('dim-input').fill('71');
    await page.getByTestId('dim-input').press('Enter');
  }
  await expect.poll(async () => (await design(page)).phone.body.width).toBe(71);
  await waitGeometry(page);
  const part = page.locator('[data-testid^="handle-"]').first();
  await expect(part).toBeVisible({ timeout: 60_000 });
  // separate parts with their own colour, from the parts panel that normally sits on the 3D view
  await closeSheet();
  await page.getByRole('button', { name: /One-piece case/ }).filter({ visible: true }).first().click();
  const parts = page.getByRole('dialog', { name: 'Parts of the case' });
  await parts.getByTestId('construction-separate').click();
  await waitGeometry(page);
  await expect(parts.getByTestId('parts-no-3d')).toBeVisible();
  await expect(parts.getByRole('radio', { name: 'Exploded' })).toHaveCount(0);
  await parts.getByRole('button', { name: 'Close parts panel' }).click();
  await openCategory(page, 'Material');
  const ring = page.getByTestId('material-main-contour').filter({ visible: true }).first();
  await ring.getByRole('combobox', { name: 'Material' }).selectOption({ label: 'PETG' });
  await waitGeometry(page);

  await closeSheet();
  const saved = await design(page);
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
  await waitGeometry(page);
  await expectFallback(page);
  const again = await design(page);
  expect(again.phone).toEqual(saved.phone);
  expect(again.assembly).toEqual(saved.assembly);
  expect(again.materialId).toBe(saved.materialId);

  // the message can be closed, the status stays and opens it again
  await notice(page).getByRole('button', { name: 'Close this message' }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.getByTestId('status-no-3d').filter({ visible: true }).first().click();
  await expect(notice(page)).toBeVisible();
  // asking for 3D explains instead of showing an empty view
  await page.getByTestId('workspace-view-3d').click();
  await expect(notice(page)).toContainText(TITLE);
  await expect(page.getByRole('toolbar', { name: 'View controls' })).toHaveCount(0);
  await shot(page, 'asked-for-3d');
  await notice(page).getByRole('button', { name: 'Open 2D editor' }).click();
  expect(await view(page)).toBe('2d');
  expect((await glInfo(page)).asked, 'no further attempt without a click on Retry').toBe(1);
  expect(diag.pageErrors).toEqual([]);
});

test('no WebGL: one-piece and separate-part files are the same as with it', async ({ page, browser }) => {
  const files: Record<string, Uint8Array[]> = {};
  for (const mode of ['ok', 'none'] as const) {
    const p = mode === 'ok' ? page : await (await browser.newContext()).newPage();
    await arrange(p, mode);
    await openStudio(p, { advanced: false });
    await openCategory(p, 'Export');
    const png = p.getByTestId('export-png').filter({ visible: true }).first();
    if (mode === 'ok') await expect(png).toBeEnabled();
    else { await expect(png).toBeDisabled(); await expect(png).toContainText('3D preview'); await expect(png).toContainText('All other downloads work'); }
    const stl = await get(p, 'export-stl', mode);
    expect(validateFile(stl.path).ok).toBe(true);
    const threemf = await get(p, 'export-3mf', mode);
    expect(validateFile(threemf.path).ok).toBe(true);
    for (const id of ['export-glb', 'export-obj', 'export-project', 'export-drawing-pdf', 'export-drawing-svg', 'export-drawing-dxf', 'export-drawing-png']) expect((await get(p, id, mode)).bytes.length, id).toBeGreaterThan(500);
    await p.getByTestId('construction-separate').filter({ visible: true }).first().click();
    await waitGeometry(p);
    const zip = unzipSync((await get(p, 'package-download', mode)).bytes);
    const solids = Object.keys(zip).filter((n) => n.endsWith('.stl')).sort();
    expect(solids.length).toBeGreaterThan(1);
    expect(JSON.parse(strFromU8(zip['manifest.json'])).construction).toBe('separate-parts');
    files[mode] = [stl.bytes, ...solids.map((n) => zip[n])];
  }
  expect(files.none.length).toBe(files.ok.length);
  files.none.forEach((f, i) => expect(Buffer.compare(Buffer.from(f), Buffer.from(files.ok[i])), `file ${i}`).toBe(0));
});

test('renderer fails although WebGL answers: same fallback; Retry explains or brings the view back', async ({ page }) => {
  const diag = monitor(page);
  await arrange(page, 'renderer');
  await openStudio(page);
  await expectFallback(page);
  const first = await glInfo(page);
  expect(first).toMatchObject({ unhandled: [], onPage: 0 });
  for (const name of ['a', 'b', 'c']) await patchDesign(page, { name });
  expect((await glInfo(page)).asked, 'no repeated initialization').toBe(first.asked);

  await setMode(page, 'none');
  await page.getByTestId('viewer-retry').filter({ visible: true }).click();
  await expect(page.getByTestId('viewer-retry-failed').filter({ visible: true })).toBeVisible();
  expect(await view(page)).toBe('2d');
  await setMode(page, 'ok');
  const before = await design(page);
  await page.getByTestId('viewer-retry').filter({ visible: true }).click();
  await expect.poll(() => view(page), { timeout: 60_000 }).toBe('3d');
  await ready(page);
  await expect(page.getByTestId('viewer-notice')).toHaveCount(0);
  await expect(page.getByTestId('status-no-3d')).toHaveCount(0);
  expect(await glInfo(page)).toMatchObject({ live: 1, onPage: 1 });
  expect(await design(page)).toEqual(before);
  expect(diag.pageErrors).toEqual([]);
});

test('context lost and restored: says so, keeps the design, draws the same picture in the same canvas', async ({ page }) => {
  const diag = monitor(page);
  await arrange(page, 'ok');
  await openStudio(page);
  await ready(page); await still(page);
  const before = { picture: await pixels(page), design: await design(page), gl: await glInfo(page) };
  await lose(page, 2500);
  await expect(page.getByTestId('viewer-lost')).toBeVisible();
  await expect(page.getByText('Geometry valid').filter({ visible: true }).first()).toBeVisible();
  const during = (await glInfo(page)).frames;
  await page.waitForTimeout(1000);
  expect((await glInfo(page)).frames, 'drawing is suspended').toBe(during);
  // the design can be edited meanwhile
  await store(page, `(s) => s.update((d) => ({ ...d, name: 'edited while lost' }))`);
  await expect(page.getByTestId('viewer-lost')).toHaveCount(0, { timeout: 15_000 });
  await waitGeometry(page);
  await still(page);
  await shot(page, 'restored');
  expect(difference(before.picture, await pixels(page)), 'lights, reflections and shadows are back').toBeLessThan(0.5);
  expect(await glInfo(page)).toMatchObject({ live: 1, onPage: 1, asked: before.gl.asked, listeners: before.gl.listeners, unhandled: [] });
  expect(await design(page)).toEqual({ ...before.design, name: 'edited while lost' });
  expect(await view(page)).toBe('3d');
  expect(diag.pageErrors).toEqual([]);
});

test('context lost for good: a new canvas takes over; if that is refused, the 2D editor does', async ({ page }) => {
  const diag = monitor(page);
  await arrange(page, 'ok');
  await openStudio(page);
  await ready(page); await still(page);
  const before = { picture: await pixels(page), design: await design(page), gl: await glInfo(page) };
  await lose(page);
  await expect(page.getByTestId('viewer-lost')).toBeVisible();
  await expect(page.getByTestId('viewer-lost')).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(async () => (await glInfo(page)).live, { timeout: 30_000 }).toBe(1);
  await still(page);
  expect(difference(before.picture, await pixels(page))).toBeLessThan(0.5);
  expect(await glInfo(page)).toMatchObject({ live: 1, onPage: 1, listeners: before.gl.listeners });

  await setMode(page, 'none');
  await lose(page);
  await expect(notice(page)).toContainText('could not be restored', { timeout: 40_000 });
  await expectFallback(page);
  expect(await design(page)).toEqual(before.design);
  await setMode(page, 'ok');
  await page.getByTestId('viewer-retry').filter({ visible: true }).click();
  await expect.poll(() => view(page), { timeout: 60_000 }).toBe('3d');
  expect(diag.pageErrors).toEqual([]);
});

test('many phones and projects: one context, no growing graphics memory', async ({ page }) => {
  test.setTimeout(12 * 60_000);
  await arrange(page, 'ok');
  await openStudio(page);
  await ready(page);
  const phones = ['apple-iphone-16-pro', 'samsung-galaxy-s25-ultra', 'apple-iphone-15', 'google-pixel-8'];
  for (let i = 0; i < 12; i++) await patchDesign(page, { phoneId: phones[i % 4] });
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => (document.querySelector('a[href="/"], a[href^="/projects"]') as HTMLAnchorElement).click());
    await page.waitForURL((u) => !u.pathname.startsWith('/studio'));
    await page.goBack();
    await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio && location.pathname.startsWith('/studio'));
    await expect.poll(async () => (await glInfo(page)).onPage, { timeout: 30_000 }).toBe(1);
  }
  await ready(page);
  await page.waitForTimeout(1500);
  const all = await page.evaluate(() => (window as unknown as W).__gl.live.filter((x) => !x.gl.isContextLost()).length);
  expect(all, 'contexts of closed pages are released').toBe(1);
  await expect(page.getByTestId('viewer-notice')).toHaveCount(0);
});

test('no WebGL: home page and export page', async ({ page }) => {
  const diag = monitor(page);
  await arrange(page, 'none');
  await page.goto('/');
  await expect(page.getByTestId('hero-flat')).toBeVisible({ timeout: 60_000 });
  await shot(page, 'home');
  await page.goto('/export');
  await expect(notice(page)).toContainText(TITLE);
  await expect(page.getByTestId('export-stl').filter({ visible: true })).toBeEnabled({ timeout: 120_000 });
  await expect(page.getByTestId('export-png').filter({ visible: true })).toBeDisabled();
  await shot(page, 'export-page');
  expect(diag.pageErrors).toEqual([]);
});

test('no WebGL on a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await arrange(page, 'none');
  await openStudio(page, { advanced: false });
  await expectFallback(page);
  await shot(page, 'phone');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const box = (await page.getByTestId('drawing-workspace').boundingBox())!;
  expect(box.height, 'room for the drawing').toBeGreaterThan(250);
});

for (const [name, args] of [['WebGL switched off', ['--disable-3d-apis']], ['graphics acceleration off and no software drawing', ['--disable-gpu', '--disable-software-rasterizer']]] as const) test(`real: Chrome with ${name}`, async ({ browserName, baseURL }) => {
  test.skip(browserName !== 'chromium', 'Chrome only');
  const browser = await chromium.launch({ channel: 'chrome', args: [...args] });
  try {
    const page = await (await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })).newPage();
    const diag = monitor(page);
    await openStudio(page);
    await expectFallback(page);
    await openCategory(page, 'Export');
    expect(validateFile((await get(page, 'export-stl', 'real')).path).ok).toBe(true);
    expect(diag.pageErrors).toEqual([]);
  } finally { await browser.close(); }
});
