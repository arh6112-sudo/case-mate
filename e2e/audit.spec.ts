/**
 * Baseline AUDIT (QA phase 1): drive the real studio (local build or the live site) with real Chrome + WebGL,
 * actually create and modify cases on representative phones, export STL / 3MF and validate the downloaded files
 * independently. Records findings to docs/audit/browser-audit-<project>.json and BEFORE screenshots to
 * docs/audit/screenshots/before/<project>/. Assertions here are deliberately soft (expect.soft): the audit must
 * finish and record everything even when defects exist.
 */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtinPhones } from '../data/phones';
import { cameraHoles, stlToMesh } from '../tests/qa-lib';
import { validateFile, downloadBytes, monitor, openCategory, openStudio, patchDesign, store, waitGeometry, type Diagnostics } from './helpers';

const PHONES: { id: string; why: string }[] = [
  { id: 'samsung-galaxy-s25-ultra', why: 'separate rings + periscope ring, flash and laser AF outside' },
  { id: 'samsung-galaxy-s26-ultra', why: 'pill island + outside periscope, flash, laser AF' },
  { id: 'samsung-galaxy-s23-fe', why: 'ring column closer than lens diameter + clearance' },
  { id: 'google-pixel-9-pro', why: 'visor bar, three lenses, flash + sensor' },
  { id: 'google-pixel-8', why: 'full-width camera bar' },
  { id: 'xiaomi-15-ultra', why: 'large circular module, 2×2 lenses' },
  { id: 'xiaomi-15', why: 'square island' },
  { id: 'oneplus-13', why: 'circular module (OnePlus)' },
  { id: 'apple-iphone-16-pro', why: 'triangular lens layout on a square island (reference)' },
];
// Motorola / Sony representatives (first profile of each brand present in the database)
for (const brand of ['Motorola', 'Sony']) {
  const p = builtinPhones.find((x) => x.brand === brand);
  if (p) PHONES.push({ id: p.id, why: `${brand} representative` });
}

const SHAPES = ['match', 'rectangle', 'square', 'circle', 'pill', 'triangle', 'hexagon'] as const;
const SHAPE_LABEL: Record<string, string> = { match: 'Fit', rectangle: 'Rectangle', square: 'Square', circle: 'Circle', pill: 'Pill', triangle: 'Triangle', hexagon: 'Hexagon' };

interface Snapshot { geometryStatus: string; error: string | null; fails: string[]; reviews: string[]; camera?: string; cameraShape?: string; warnings: string[]; volume?: number }
const snap = (page: Page) => store<Snapshot>(page, `(s) => ({
  geometryStatus: s.geometryStatus, error: s.geometryError,
  fails: (s.geometry?.checks || []).filter((c) => c.status === 'fail').map((c) => c.id + ': ' + c.detail),
  reviews: (s.geometry?.checks || []).filter((c) => c.status === 'review').map((c) => c.id),
  camera: (s.geometry?.checks || []).find((c) => c.id === 'camera')?.status,
  cameraShape: (s.geometry?.checks || []).find((c) => c.id === 'camera-shape')?.status,
  warnings: s.geometry?.warnings || [], volume: s.geometry?.stats?.volume })`);

async function shot(page: Page, project: string, name: string) {
  const dir = join(__dirname, '..', 'docs', 'audit', 'screenshots', 'before', project);
  mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(1300); // camera preset animation + render
  await page.screenshot({ path: join(dir, `${name}.jpg`), type: 'jpeg', quality: 68 });
}

async function choosePhone(page: Page, id: string) {
  const p = builtinPhones.find((x) => x.id === id)!;
  await openCategory(page, 'Phone');
  await page.getByLabel('Search phone models').fill(p.model);
  await page.waitForTimeout(250);
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await page.locator('[data-panel="category"]').getByRole('button', { name: new RegExp(`^${esc(p.brand)} ${esc(p.model)} \\d`) }).first().click();
  await waitGeometry(page);
  expect.soft(await store<string>(page, `(s) => s.design.phoneId`), `phone selected via UI: ${id}`).toBe(id);
}

const findings: Record<string, unknown>[] = [];
const diag: Record<string, Diagnostics> = {};

test.describe('audit', () => {
  test.afterAll(async ({}, info) => {
    const dir = join(__dirname, '..', 'docs', 'audit');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `browser-audit-${info.project.name}.json`), JSON.stringify({ generated: new Date().toISOString(), findings, diagnostics: diag }, null, 1));
  });

  test('representative phones: camera modes, shapes, clearance, material', async ({ page }, info) => {
    const d = monitor(page);
    diag['phones'] = d;
    await openStudio(page);
    const webgl = await page.evaluate(() => { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); });
    findings.push({ kind: 'env', webgl, url: page.url() });
    for (const ph of PHONES) {
      const row: Record<string, unknown> = { phone: ph.id, why: ph.why };
      await choosePhone(page, ph.id);
      await store(page, `(s) => s.presetCamera('back')`);
      row.single = await snap(page);
      await shot(page, info.project.name, `${ph.id}-single`);
      // separate lenses through the real UI control. Phones whose lens rings sit closer together than two clearances
      // plus a printable wall cannot have separate holes: the option is disabled with the engine's reason, and the
      // audit checks that instead of forcing a design the engine rejects.
      await openCategory(page, 'Camera');
      const sepBtn = page.getByRole('radio', { name: 'Separate lenses' }).first();
      if (await sepBtn.isDisabled()) {
        row.separateUnavailable = await sepBtn.getAttribute('title');
        expect.soft(row.separateUnavailable, `${ph.id}: disabled separate mode explains why`).toMatch(/Separate lenses: .{10,}/);
      } else {
        await sepBtn.click();
        await waitGeometry(page);
        row.separate = await snap(page);
        expect.soft((row.separate as Snapshot).fails, `${ph.id}: separate lenses offered and valid`).toEqual([]);
        await store(page, `(s) => s.presetCamera('back')`);
        await shot(page, info.project.name, `${ph.id}-separate`);
        // enlarge: max clearance + thick lens protector (bypasses the UI guard on purpose: records what the engine reports)
        await patchDesign(page, { params: { cameraClearance: 3 }, fit: { cameraProtector: 1.0 } });
        row.separateEnlarged = await snap(page);
        await shot(page, info.project.name, `${ph.id}-separate-enlarged`);
      }
      await patchDesign(page, { params: { cameraClearance: 0.6, cameraOpening: 'single' }, fit: { cameraProtector: 0 } });
      // every global shape via the real shape buttons
      const shapes: Record<string, Snapshot> = {};
      const unavailable: Record<string, string | null> = {};
      for (const sh of SHAPES) {
        const btn = page.getByTestId(`camera-shape-${sh}`);
        if (await btn.isDisabled()) {
          // a shape that would collide with other openings / run off the back is offered disabled, with the reason
          unavailable[sh] = await btn.getAttribute('title');
          expect.soft(unavailable[sh], `${ph.id} ${sh}: disabled shape explains why`).toMatch(new RegExp(`^${SHAPE_LABEL[sh]}: .{10,}`));
          continue;
        }
        await btn.click();
        await waitGeometry(page);
        shapes[sh] = await snap(page);
        expect.soft(shapes[sh].fails, `${ph.id} ${sh}: an offered shape generates without failures`).toEqual([]);
        if (sh === 'triangle' || sh === 'circle') { await store(page, `(s) => s.presetCamera('back')`); await shot(page, info.project.name, `${ph.id}-shape-${sh}`); }
      }
      row.shapes = shapes;
      row.shapesUnavailable = unavailable;
      await page.getByRole('radio', { name: 'Fit', exact: true }).click();
      await waitGeometry(page);
      // rigid material: construction changes, camera must not move
      const volTPU = (await snap(page)).volume;
      await patchDesign(page, { materialId: 'pla' });
      row.pla = await snap(page);
      row.plaVolumeDelta = ((row.pla as Snapshot).volume ?? 0) - (volTPU ?? 0);
      await patchDesign(page, { materialId: 'tpu-95a' });
      findings.push(row);
    }
    expect.soft(d.pageErrors, 'uncaught page errors').toEqual([]);
  });

  test('exports: downloaded STL / 3MF validate and camera holes are inspected', async ({ page }, info) => {
    const d = monitor(page);
    diag['exports'] = d;
    await openStudio(page);
    for (const [id, mode] of [['apple-iphone-16-pro', 'single'], ['google-pixel-9-pro', 'separate'], ['samsung-galaxy-s23-fe', 'separate'], ['samsung-galaxy-s26-ultra', 'single']] as const) {
      await patchDesign(page, { phoneId: id, params: { cameraOpening: mode } });
      await openCategory(page, 'Export');
      const row: Record<string, unknown> = { kind: 'export', phone: id, mode, checks: await snap(page) };
      if ((row.checks as Snapshot).fails.some((f) => f.startsWith('camera-conflicts'))) {
        // this phone cannot have separate lens holes (the camera panel disables the mode): a design forced into it must
        // not be exportable. Record that, then export the buildable one-opening design instead.
        const stl = page.locator('[data-panel="category"]').getByRole('button', { name: /^STL/ }).first();
        row.blockedExport = await stl.isDisabled();
        expect.soft(row.blockedExport, `${id} ${mode}: a conflicting design cannot be exported`).toBe(true);
        await patchDesign(page, { params: { cameraOpening: 'single' } });
        row.mode = 'single';
        row.checks = await snap(page);
      }
      expect.soft((row.checks as Snapshot).fails, `${id}: exported design has no failing checks`).toEqual([]);
      for (const fmt of ['STL', '3MF'] as const) {
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.locator('[data-panel="category"]').getByRole('button', { name: new RegExp(`^${fmt}`) }).first().click()]);
        const bytes = await downloadBytes(dl);
        const rep = validateFile((await dl.path())!);
        row[fmt] = { file: dl.suggestedFilename(), bytes: bytes.byteLength, ok: rep.ok, error: rep.error, objects: (rep.objects ?? []).map((o) => ({ name: o.name, problems: o.problems, volume: o.volume, size: o.bbox.size })) };
        expect.soft(rep.ok, `${id} ${fmt} validates`).toBe(true);
        if (fmt === 'STL') {
          const holes = cameraHoles(stlToMesh(bytes), builtinPhones.find((p) => p.id === id)!);
          row.cameraHoles = { holes: holes.holes, shared: holes.shared, covered: holes.covered, obstructed: holes.obstructed, minWall: holes.minWall, minWallPair: holes.minWallPair };
        }
      }
      findings.push(row);
    }
    void info;
  });

  test('flows: text layer, undo / redo, autosave reload, mobile layout, dark mode', async ({ page }, info) => {
    const d = monitor(page);
    diag['flows'] = d;
    await openStudio(page);
    const row: Record<string, unknown> = { kind: 'flows' };
    await patchDesign(page, { phoneId: 'google-pixel-9-pro', params: { wall: 1.8 } });
    await store(page, `(s) => s.update((d) => ({ ...d, params: { ...d.params, wall: 2.4 } }))`);
    await waitGeometry(page);
    const w1 = await store<number>(page, `(s) => s.design.params.wall`);
    await page.locator('body').click({ position: { x: 5, y: 450 } }).catch(() => {});
    await page.keyboard.press('Control+z');
    await waitGeometry(page);
    const w0 = await store<number>(page, `(s) => s.design.params.wall`);
    await page.keyboard.press('Control+Shift+z');
    await waitGeometry(page);
    const w2 = await store<number>(page, `(s) => s.design.params.wall`);
    row.undoRedo = { after: w1, undo: w0, redo: w2 };
    expect.soft([w1, w0, w2]).toEqual([2.4, 1.8, 2.4]);
    // text layer through the UI
    await openCategory(page, 'Text');
    await page.locator('[data-panel="category"]').getByRole('button', { name: /add text/i }).first().click().catch(() => { row.textButton = 'not found'; });
    await waitGeometry(page);
    row.text = await snap(page);
    row.layers = await store<number>(page, `(s) => s.design.layers.length`);
    // autosave + reload restores the design
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
    await waitGeometry(page);
    row.reload = await store(page, `(s) => ({ phone: s.design.phoneId, wall: s.design.params.wall, layers: s.design.layers.length })`);
    expect.soft(row.reload).toMatchObject({ phone: 'google-pixel-9-pro', wall: 2.4 });
    // dark mode + mobile
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(600);
    await shot(page, info.project.name, 'studio-dark');
    await page.setViewportSize({ width: 520, height: 900 });
    await page.waitForTimeout(900);
    await shot(page, info.project.name, 'studio-mobile-520');
    await page.setViewportSize({ width: 900, height: 1180 });
    await page.waitForTimeout(900);
    await shot(page, info.project.name, 'studio-tablet-900');
    findings.push(row);
  });
});
