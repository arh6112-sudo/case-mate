/**
 * Every download of the public preview in a real browser, from the production build: no account, no payment, no request
 * to another server. The files are opened and checked independently of the product code.
 *   node node_modules/next/dist/bin/next build
 *   E2E_RELEASE=preview node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local exports.spec
 * The files stay in test-results/exports/ for inspection in a slicer or CAD program.
 */
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { downloadBytes, monitor, openCategory, openStudio, store, validateFile, waitGeometry } from './helpers';

test.skip(process.env.E2E_RELEASE !== 'preview', 'needs E2E_RELEASE=preview and a build without a release override');

const OUT = join(__dirname, '..', 'test-results', 'exports');
const SHOTS = join(__dirname, '..', 'docs', 'release', 'screenshots', 'after');

/** Clicks a download and returns the file. Fails when a sign-in or payment window opens. */
async function get(page: Page, testId: string, folder: string) {
  const button = page.getByTestId(testId).filter({ visible: true }).first();
  await expect(button).toBeEnabled({ timeout: 120_000 });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), button.click()]);
  const bytes = await downloadBytes(d);
  const name = d.suggestedFilename();
  expect(name, 'safe file name').toMatch(/^[\w.\-() ]+$/);
  mkdirSync(join(OUT, folder), { recursive: true });
  const path = join(OUT, folder, name);
  writeFileSync(path, bytes);
  for (const t of ['paywall-auth', 'paywall-plans', 'paywall-unavailable']) await expect(page.getByTestId(t)).toHaveCount(0);
  await expect(page.getByTestId('export-error')).toHaveCount(0);
  return { name, bytes, path, text: () => strFromU8(bytes) };
}
function solid(path: string) {
  const r = validateFile(path);
  expect(r.ok, `${path}: ${r.error ?? r.objects?.flatMap((o) => o.problems).join(', ')}`).toBe(true);
  return r;
}
/** Vertices and faces of an OBJ; every face index must exist and every material must be defined. */
function checkOBJ(obj: string, mtl: string) {
  const lines = obj.split('\n');
  const v = lines.filter((l) => l.startsWith('v ')).length;
  const faces = lines.filter((l) => l.startsWith('f '));
  expect(v).toBeGreaterThan(100); expect(faces.length).toBeGreaterThan(100);
  let max = 0;
  for (const f of faces) for (const i of f.slice(2).trim().split(/\s+/)) max = Math.max(max, parseInt(i, 10));
  expect(max).toBeLessThanOrEqual(v);
  const defined = new Set([...mtl.matchAll(/^newmtl (.+)$/gm)].map((m) => m[1].trim()));
  for (const m of obj.matchAll(/^usemtl (.+)$/gm)) expect(defined.has(m[1].trim()), m[1]).toBe(true);
}
function checkGLB(b: Uint8Array) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  expect(strFromU8(b.slice(0, 4))).toBe('glTF'); expect(dv.getUint32(4, true)).toBe(2); expect(dv.getUint32(8, true)).toBe(b.length);
  const len = dv.getUint32(12, true);
  const json = JSON.parse(strFromU8(b.slice(20, 20 + len)));
  expect(json.asset.version).toBe('2.0'); expect(json.meshes.length).toBeGreaterThan(0);
  const bin = dv.getUint32(20 + len, true);
  for (const v of json.bufferViews) expect((v.byteOffset ?? 0) + v.byteLength).toBeLessThanOrEqual(bin);
  return json as { nodes: { name?: string }[]; materials: { pbrMetallicRoughness: object }[] };
}
const pngSize = (b: Uint8Array) => {
  expect([...b.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(strFromU8(b.slice(-8, -4))).toBe('IEND');
  const dv = new DataView(b.buffer, b.byteOffset); return [dv.getUint32(16), dv.getUint32(20)];
};

test('exports: one-piece case, every format, without an account', async ({ page }) => {
  const diag = monitor(page);
  const outside: string[] = [];
  page.on('request', (r) => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  await openStudio(page, { advanced: false });
  await store(page, `(s) => s.update((d) => ({ ...d, name: 'Öffnung / Test: <case>', phoneId: 'apple-iphone-16-pro', params: { ...d.params, pattern: 'hex' } }))`);
  await waitGeometry(page);
  await openCategory(page, 'Export');
  await expect(page.getByTestId('export-panel').filter({ visible: true }).first()).toBeVisible();
  await page.screenshot({ path: join(SHOTS, 'export-panel.png') });

  const stl = await get(page, 'export-stl', 'one-piece');
  expect(stl.name).toMatch(/\.stl$/);
  expect(solid(stl.path).objects).toHaveLength(1);
  const box = solid(stl.path).objects[0].bbox.size;
  const mf = await get(page, 'export-3mf', 'one-piece');
  expect(solid(mf.path).objects.length).toBeGreaterThan(1); // one object per colour
  const obj = unzipSync((await get(page, 'export-obj', 'one-piece')).bytes);
  const objName = Object.keys(obj).find((n) => n.endsWith('.obj'))!;
  checkOBJ(strFromU8(obj[objName]), strFromU8(obj[objName.replace('.obj', '.mtl')]));
  checkGLB((await get(page, 'export-glb', 'one-piece')).bytes);
  expect(pngSize((await get(page, 'export-png', 'one-piece')).bytes)[0]).toBeGreaterThan(800);

  const pdf = await get(page, 'export-drawing-pdf', 'one-piece');
  expect(strFromU8(pdf.bytes.slice(0, 5))).toBe('%PDF-'); expect(strFromU8(pdf.bytes.slice(-8))).toContain('%%EOF');
  const svg = await get(page, 'export-drawing-svg', 'one-piece');
  expect(await page.evaluate((x) => { const d = new DOMParser().parseFromString(x, 'image/svg+xml'); return [d.documentElement.nodeName, d.querySelector('parsererror') === null]; }, svg.text())).toEqual(['svg', true]);
  const dxf = (await get(page, 'export-drawing-dxf', 'one-piece')).text();
  expect(dxf).toContain('ENTITIES'); expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  expect(pngSize((await get(page, 'export-drawing-png', 'one-piece')).bytes)[0]).toBeGreaterThan(1000);

  const zip = await get(page, 'package-download', 'one-piece');
  const files = unzipSync(zip.bytes);
  expect(Object.keys(files).every((n) => !n.includes('..') && !n.startsWith('/'))).toBe(true);
  expect(Object.keys(files)).toEqual(expect.arrayContaining([expect.stringMatching(/^One_Piece_Case_\w+\.3mf$/), 'Component_Information.txt', 'Assembly_Guide.pdf']));

  // the project file restores the same design in a fresh browser
  const project = await get(page, 'export-project', 'one-piece');
  const saved = await store<Record<string, unknown>>(page, '(s) => s.design');
  await openStudio(page, { advanced: false });
  await openCategory(page, 'Export');
  await page.getByTestId('project-file').first().setInputFiles(project.path);
  await waitGeometry(page);
  const { id: _a, ...a } = saved, { id: _b, ...b } = await store<Record<string, unknown>>(page, '(s) => s.design');
  expect(b).toEqual(a);

  expect(box[2]).toBeGreaterThan(8); expect(Math.max(...box)).toBeGreaterThan(148); // iPhone 16 Pro: 149.6 mm tall
  expect(outside).toEqual([]);
  expect(diag.pageErrors).toEqual([]);
});

test('exports: separate parts as ZIP, 3MF, STL per part, OBJ and GLB', async ({ page }) => {
  const diag = monitor(page);
  await openStudio(page, { advanced: false });
  await store(page, "(s) => s.update((d) => ({ ...d, phoneId: 'apple-iphone-16-pro', assembly: { enabled: true, components: { 'main-contour': { color: '#ff3300' } } } }))");
  await waitGeometry(page);
  await openCategory(page, 'Export');
  const parts = await store<{ id: string; name: string }[]>(page, '(s) => s.geometry.assembly.components.filter((c) => c.exportable).map((c) => ({ id: c.id, name: c.name }))');
  expect(parts.length).toBeGreaterThan(1);
  await expect(page.getByTestId('export-stl')).toHaveCount(0); // a single STL would fuse the parts

  const announced = await page.getByTestId('package-files').filter({ visible: true }).first().locator('li .font-mono').allTextContents();
  const zip = await get(page, 'package-download', 'multipart');
  const files = unzipSync(zip.bytes);
  expect(Object.keys(files).sort()).toEqual([...announced].sort());
  expect(Object.keys(files).filter((n) => n.endsWith('.stl'))).toHaveLength(parts.length);
  for (const n of Object.keys(files).filter((x) => /\.(stl|3mf)$/.test(x))) { const p = join(OUT, 'multipart', n.replace(/\//g, '__')); writeFileSync(p, files[n]); solid(p); }
  expect(strFromU8(files['Component_Information.txt']).toLowerCase()).toContain('#ff3300');

  expect(solid((await get(page, 'export-3mf-assembled', 'multipart')).path).objects.length).toBeGreaterThanOrEqual(parts.length);
  const plates = await get(page, 'export-3mf-separate', 'multipart');
  if (plates.name.endsWith('.3mf')) expect(solid(plates.path).objects.length).toBeGreaterThanOrEqual(parts.length);
  else expect(Object.keys(unzipSync(plates.bytes)).every((n) => n.endsWith('.3mf'))).toBe(true);

  await page.getByTestId('export-parts').filter({ visible: true }).first().locator('summary').click();
  for (const p of parts) for (const k of ['', '3mf-']) expect(solid((await get(page, `export-part-${k}${p.id}`, 'multipart')).path).objects.length).toBeGreaterThan(0);
  const obj = unzipSync((await get(page, 'export-obj', 'multipart')).bytes);
  expect(Object.keys(obj).filter((n) => n.endsWith('.obj'))).toHaveLength(parts.length + 1); // the whole case and every part
  expect(checkGLB((await get(page, 'export-glb', 'multipart')).bytes).nodes.length).toBeGreaterThanOrEqual(parts.length);
  expect(diag.pageErrors).toEqual([]);
});

test('exports: one at a time, a failure is shown with its reason and can be repeated', async ({ page }) => {
  await openStudio(page, { advanced: false });
  await openCategory(page, 'Export');
  let downloads = 0;
  page.on('download', () => { downloads++; });
  await page.evaluate(() => { const w = window as unknown as { keep: typeof URL.createObjectURL }; w.keep = URL.createObjectURL; URL.createObjectURL = () => { throw new Error('The disk is full.'); }; });
  await page.getByTestId('export-stl').filter({ visible: true }).first().click();
  await expect(page.getByTestId('export-error').filter({ visible: true }).first()).toContainText('The disk is full.');
  await expect(page.getByTestId('export-done')).toHaveCount(0); // never reported as a success
  expect(downloads).toBe(0);
  await page.evaluate(() => { URL.createObjectURL = (window as unknown as { keep: typeof URL.createObjectURL }).keep; });
  await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('export-error').filter({ visible: true }).first().getByRole('button', { name: 'Try again' }).click()]);
  await expect(page.getByTestId('export-done').filter({ visible: true }).first()).toContainText('downloaded');
  await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId('export-3mf').filter({ visible: true }).first().dblclick()]);
  await page.waitForTimeout(3000);
  expect(downloads).toBe(2);
});

test('exports: a download started right after an edit contains the edit', async ({ page }) => {
  await openStudio(page, { advanced: false });
  await openCategory(page, 'Export');
  await store(page, "(s) => s.update((d) => ({ ...d, phoneId: 'apple-iphone-16-pro-max' }))");
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.getByTestId('export-stl').filter({ visible: true }).first().click()]);
  const p = join(OUT, 'after-edit.stl');
  mkdirSync(OUT, { recursive: true });
  writeFileSync(p, await downloadBytes(d));
  expect(Math.max(...solid(p).objects[0].bbox.size)).toBeGreaterThan(163); // iPhone 16 Pro Max: 163.0 mm tall
});

for (const [id, height] of [['samsung-galaxy-s25-ultra', 162.8], ['samsung-galaxy-s26-ultra', 163.6]] as const) test(`exports: ${id} downloads STL, 3MF and the package`, async ({ page }) => {
  await openStudio(page, { advanced: false });
  await store(page, `(s) => s.update((d) => ({ ...d, phoneId: '${id}' }))`);
  await waitGeometry(page);
  await openCategory(page, 'Export');
  await expect(page.getByTestId('export-device-locked')).toHaveCount(0);
  mkdirSync(OUT, { recursive: true });
  for (const [t, ext] of [['export-stl', 'stl'], ['export-3mf', '3mf'], ['package-download', 'zip']] as const) {
    const b = page.getByTestId(t).filter({ visible: true }).first();
    await expect(b, t).toBeEnabled({ timeout: 180_000 });
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 240_000 }), b.click()]);
    const p = join(OUT, `${id}.${ext}`);
    writeFileSync(p, await downloadBytes(d));
    if (ext === 'stl') expect(Math.max(...solid(p).objects[0].bbox.size)).toBeGreaterThan(height);
  }
});

test('exports: safety blocks stay: no printing files for phones that are not approved', async ({ page }) => {
  await openStudio(page, { advanced: false });
  await store(page, "(s) => s.update((d) => ({ ...d, phoneId: 'samsung-galaxy-s24-ultra' }))");
  await waitGeometry(page);
  await openCategory(page, 'Export');
  await expect(page.getByTestId('export-device-locked').filter({ visible: true }).first()).toBeVisible();
  for (const t of ['export-stl', 'export-3mf', 'package-download']) await expect(page.getByTestId(t).filter({ visible: true }).first(), t).toBeDisabled();
  for (const t of ['export-glb', 'export-png', 'export-project', 'export-drawing-pdf']) await expect(page.getByTestId(t).filter({ visible: true }).first(), t).toBeEnabled();
});
