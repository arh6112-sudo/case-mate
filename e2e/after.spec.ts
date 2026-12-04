/**
 * AFTER screenshots + representative manufacturing / drawing samples (QA phase 2, integrated build).
 *   node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local e2e/after.spec.ts
 * Screenshots: docs/audit/screenshots/after/*.jpg. Samples + validator JSON: docs/audit/samples/.
 */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { builtinPhones } from '../data/phones';
import { cameraHoles, stlToMesh } from '../tests/qa-lib';
import { openCategory, openStudio, openings, patchDesign, store, validateFile, waitGeometry } from './helpers';

const SHOTS = join(__dirname, '..', 'docs', 'audit', 'screenshots', 'after');
const SAMPLES = join(__dirname, '..', 'docs', 'audit', 'samples');
async function shot(page: Page, name: string, wait = 1300) {
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: join(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 62 });
}
async function fresh2D(page: Page) {
  await waitGeometry(page);
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="drawing-workspace"]');
    const s = (window as unknown as { __casestudio: { getState(): { geometryRevision: number } } }).__casestudio.getState();
    return !el || Number(el.getAttribute('data-geometry-revision')) === s.geometryRevision;
  }, null, { timeout: 90_000 });
}
const conflicts = (page: Page) => store<{ kind: string; severity: string; message: string }[]>(page, `(s) => (s.geometry?.camera?.conflicts || []).map((c) => ({ kind: c.kind, severity: c.severity, message: c.message }))`);

test('after: camera layouts, camera editing, materials', async ({ page }) => {
  await openStudio(page);
  const log: Record<string, unknown> = {};
  for (const id of ['google-pixel-9-pro', 'samsung-galaxy-s23-fe', 'samsung-galaxy-s26-ultra']) {
    await patchDesign(page, { phoneId: id, params: { cameraOpening: 'separate' } });
    await openCategory(page, 'Camera');
    await store(page, `(s) => s.presetCamera('back')`);
    log[id] = { conflicts: await conflicts(page), openings: (await openings(page)).map((o) => o.id), fails: await store(page, `(s) => s.geometry.checks.filter((c) => c.status === 'fail').map((c) => c.id)`) };
    await shot(page, `${id}-separate`);
  }
  // camera properties: individual mode, one opening selected, enlarged region view
  await patchDesign(page, { phoneId: 'samsung-galaxy-s25-ultra', params: { cameraOpening: 'separate' } });
  await openCategory(page, 'Camera');
  await page.getByTestId('camera-adjust-individual').click();
  await waitGeometry(page);
  await page.getByTestId('camera-opening-cam:lens-1').click();
  await store(page, `(s) => s.presetCamera('camera-detail')`);
  await shot(page, 'camera-properties-individual');
  // collision warning: oversize one opening through the real field
  const f = page.locator('[data-testid="camera-field-diameter"] input:visible').first();
  await f.fill('40');
  await f.press('Enter');
  await expect(page.getByTestId('camera-conflict').first()).toBeVisible();
  await shot(page, 'camera-collision-warning', 400);
  // materials
  await page.keyboard.press('Escape');
  for (const m of ['tpu-95a', 'pla']) {
    await patchDesign(page, { materialId: m, params: { cameraOpening: 'single' } });
    await store(page, `(s) => s.presetCamera('three-quarter')`);
    await shot(page, `material-${m}`);
  }
  mkdirSync(SAMPLES, { recursive: true });
  writeFileSync(join(SAMPLES, 'after-camera-state.json'), JSON.stringify(log, null, 1));
});

test('after: 2D drawing views, dimensions, split, section, detail, export menu + samples', async ({ page }) => {
  await openStudio(page);
  await patchDesign(page, { phoneId: 'oneplus-13', params: { cameraOpening: 'separate' } });
  // the edited Android design: lens-1 opening +0.3 mm through the validated store path
  const before = (await openings(page)).find((o) => o.id === 'cam:lens-1')!;
  const r = await store<{ ok: boolean; error?: string }>(page, `(s, d) => { s.setValue('camera.adjust', 'individual'); return s.setValue('camera.openings.lens-1.diameter', d); }`, +((before.diameter ?? before.width) + 0.3).toFixed(2));
  expect(r.ok, r.error).toBe(true);
  await waitGeometry(page);
  await page.getByTestId('workspace-view-2d').click();
  await fresh2D(page);
  for (const v of ['front', 'back', 'left', 'right', 'top', 'bottom']) {
    await page.getByTestId('drawing-views-button').click();
    await page.getByTestId(`drawing-view-${v}`).click();
    await fresh2D(page);
    await shot(page, `drawing-${v}`, 700);
  }
  await page.getByTestId('drawing-views-button').click();
  await page.getByTestId('drawing-view-all').click();
  await fresh2D(page);
  await shot(page, 'drawing-all-views', 700);
  // editable dimension input
  await page.getByTestId('drawing-views-button').click();
  await page.getByTestId('drawing-view-back').click();
  await fresh2D(page);
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  await page.getByTestId('dim-cam:lens-1:diameter').first().locator('[data-dim-label] text').click();
  await expect(page.getByTestId('dim-input')).toBeVisible();
  await shot(page, 'drawing-dimension-edit', 400);
  await page.getByTestId('dim-input').press('Escape');
  for (const [mode, name] of [['section', 'drawing-section'], ['detail', 'drawing-camera-detail']] as const) {
    await page.getByTestId('drawing-views-button').click();
    await page.getByTestId(`drawing-view-${mode}`).click();
    if (mode === 'detail') { await page.getByTestId('drawing-views-button').click(); await page.getByTestId('drawing-detail-camera').click().catch(() => {}); await page.keyboard.press('Escape'); }
    await fresh2D(page);
    await shot(page, name, 700);
  }
  await page.getByTestId('drawing-views-button').click();
  await page.getByTestId('drawing-view-all').click();
  await page.getByTestId('drawing-export-button').click();
  await shot(page, 'drawing-export-menu', 400);
  const sample: Record<string, unknown> = { design: 'OnePlus 13, TPU 95A, separate openings, lens-1 opening +0.3 mm (individual)' };
  for (const fmt of ['pdf', 'svg', 'dxf']) {
    if (!(await page.getByTestId(`drawing-export-${fmt}`).isVisible())) await page.getByTestId('drawing-export-button').click();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId(`drawing-export-${fmt}`).click()]);
    const b = readFileSync((await dl.path())!);
    writeFileSync(join(SAMPLES, `oneplus-13-edited.${fmt}`), b);
    sample[fmt] = { bytes: b.byteLength, head: b.subarray(0, 8).toString('latin1') };
  }
  await page.keyboard.press('Escape');
  await page.getByTestId('workspace-view-split').click();
  await fresh2D(page);
  await shot(page, 'split-view');
  // manufacturing files of the same edited design
  await page.getByTestId('workspace-view-3d').click();
  await openCategory(page, 'Export');
  await shot(page, 'export-panel', 500);
  for (const fmt of ['stl', '3mf']) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.locator(`[data-panel="category"] [data-testid="export-${fmt}"]`).click()]);
    const p = (await dl.path())!;
    const bytes = readFileSync(p);
    writeFileSync(join(SAMPLES, `oneplus-13-edited.${fmt}`), bytes);
    const v = validateFile(p);
    writeFileSync(join(SAMPLES, `oneplus-13-edited.${fmt}.validator.json`), JSON.stringify(v, null, 1));
    sample[fmt] = { bytes: bytes.byteLength, ok: v.ok };
    expect(v.ok, `${fmt} validates`).toBe(true);
    if (fmt === 'stl') {
      const holes = cameraHoles(stlToMesh(new Uint8Array(bytes)), builtinPhones.find((x) => x.id === 'oneplus-13')!, { mode: 'separate' });
      const h = holes.holeSummary.find((x) => x.members.includes('lens-1'));
      const d = (before.diameter ?? before.width) + 0.3;
      sample.lens1Hole = { measuredArea: h?.area, expectedArea: +(Math.PI * (d / 2) ** 2).toFixed(2), shared: holes.shared, minWall: holes.minWall, minWallPair: holes.minWallPair };
    }
  }
  writeFileSync(join(SAMPLES, 'samples.json'), JSON.stringify(sample, null, 1));
});
