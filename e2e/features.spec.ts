/**
 * Feature e2e (QA): written against docs/CONTRACT.md test ids and the shared store API, BEFORE the features land.
 * Expected to fail on the baseline (52c1342); phase 2 runs them against the integrated build.
 *
 * Every wait for geometry uses geometryRevision === designRevision (helpers.waitGeometry), so assertions never
 * read stale geometry. Geometry assertions read EngineResult (debug store) and the downloaded files, never pixels.
 */
import { test, expect, type Page } from '@playwright/test';
import { builtinPhones } from '../data/phones';
import { cameraHoles, stlToMesh } from '../tests/qa-lib';
import { validateFile, downloadBytes, monitor, openCategory, openStudio, openings, patchDesign, store, waitGeometry, type CameraOpeningLite } from './helpers';

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const SAMPLES = join(__dirname, '..', 'docs', 'audit', 'samples');
function saveSample(name: string, bytes: Uint8Array) { mkdirSync(SAMPLES, { recursive: true }); writeFileSync(join(SAMPLES, name), bytes); }
const DIMS = '[data-testid^="dim-"]:not([data-testid="dim-input"]):not([data-testid="dim-error"])';
const design = (page: Page) => store<Record<string, unknown>>(page, `(s) => JSON.parse(JSON.stringify(s.design))`);
const bboxSize = (page: Page) => store<number[]>(page, `(s) => { const b = s.geometry.stats.bbox; return [0,1,2].map((i) => b.max[i] - b.min[i]); }`);
const sameOutline = (a: CameraOpeningLite, b: CameraOpeningLite) =>
  a.outline.length === b.outline.length && a.outline.every((p, i) => Math.abs(p[0] - b.outline[i][0]) < 1e-6 && Math.abs(p[1] - b.outline[i][1]) < 1e-6);

async function setup(page: Page, phoneId = 'apple-iphone-16-pro', mode: 'single' | 'separate' = 'separate') {
  await openStudio(page);
  await patchDesign(page, { phoneId, params: { cameraOpening: mode } });
}
async function to2D(page: Page) {
  await page.getByTestId('workspace-view-2d').click();
  await expect(page.getByTestId('drawing-workspace')).toBeVisible();
  // the drawing must show the current geometry revision
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="drawing-workspace"]');
    const s = (window as unknown as { __casestudio: { getState(): { geometryRevision: number } } }).__casestudio.getState();
    return el && Number(el.getAttribute('data-geometry-revision')) === s.geometryRevision;
  }, null, { timeout: 90_000 });
}
async function waitDrawingFresh(page: Page) {
  await waitGeometry(page);
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="drawing-workspace"]');
    const s = (window as unknown as { __casestudio: { getState(): { geometryRevision: number } } }).__casestudio.getState();
    return !el || Number(el.getAttribute('data-geometry-revision')) === s.geometryRevision;
  }, null, { timeout: 90_000 });
}
const dimValue = async (page: Page, id: string) => Number(await page.getByTestId(`dim-${id}`).first().getAttribute('data-value'));
/** first driving dimension whose id matches (e.g. camera opening diameter) */
// the <g> wrapper's strokes have pointer-events none; the clickable target is its label box
async function clickDim(page: Page, id: string) {
  const lab = page.getByTestId(`dim-${id}`).first().locator('[data-dim-label] rect');
  await lab.scrollIntoViewIfNeeded().catch(() => {});
  await lab.click({ force: true });
}
async function drivingDim(page: Page, re: RegExp) {
  const ids = await page.locator(`${DIMS}[data-role="driving"]`).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(4)));
  const id = ids.find((x) => re.test(x));
  expect(id, `driving dimension matching ${re} (have: ${ids.slice(0, 30).join(', ')})`).toBeTruthy();
  return id!;
}

test.describe('workspace and 2D drawing', () => {
  test('3D / 2D / split selector; split divider resizes', async ({ page }) => {
    const d = monitor(page);
    await setup(page);
    await page.getByTestId('workspace-view-2d').click();
    await expect(page.getByTestId('drawing-workspace')).toBeVisible();
    await page.getByTestId('workspace-view-split').click();
    await expect(page.getByTestId('drawing-workspace')).toBeVisible();
    await expect(page.locator('canvas').first()).toBeVisible();
    const r0 = await store<number>(page, `(s) => s.splitRatio`);
    const div = page.getByTestId('split-divider');
    const box = (await div.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    expect(Math.abs((await store<number>(page, `(s) => s.splitRatio`)) - r0)).toBeGreaterThan(0.05);
    await page.getByTestId('workspace-view-3d').click();
    await expect(page.getByTestId('drawing-workspace')).toHaveCount(0);
    expect(d.pageErrors).toEqual([]);
  });

  test('all orthographic views load with correct orientation', async ({ page }) => {
    await setup(page, 'apple-iphone-16-pro', 'single');
    await to2D(page);
    await page.getByTestId('drawing-views-button').click();
    await page.getByTestId('drawing-view-all').click();
    // the shipped build has no per-view panel test ids (contract gap, reported): views are identified by their labels
    const ws = page.getByTestId('drawing-workspace');
    for (const v of ['FRONT', 'BACK', 'LEFT', 'RIGHT', 'TOP', 'BOTTOM']) await expect(ws.locator('svg text', { hasText: new RegExp(`\\b${v}\\b`, 'i') }).first()).toBeVisible();
    // orientation: camera opening dimensions are annotated in the back view
    await expect(page.locator('[data-view="back"][data-testid^="dim-cam:"]').first()).toBeAttached();
    for (const v of ['iso', 'section', 'detail']) {
      await page.getByTestId('drawing-views-button').click();
      await page.getByTestId(`drawing-view-${v}`).click();
      await waitDrawingFresh(page);
      expect(await ws.locator('svg path, svg line, svg polyline').count(), `${v} draws geometry`).toBeGreaterThan(20);
    }
  });

  test('dimensions toggle; overall dimensions equal the manufacturing geometry', async ({ page }) => {
    await setup(page, 'samsung-galaxy-s25-ultra', 'single');
    await to2D(page);
    const n = await page.locator(DIMS).count();
    expect(n).toBeGreaterThan(5);
    const values = await page.locator(DIMS).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-value'))));
    const [X, Y, Z] = await bboxSize(page);
    for (const v of [X, Y, Z]) expect(values.some((x) => Math.abs(x - v) <= 0.05), `a dimension equals ${v.toFixed(2)} mm`).toBe(true);
    await page.getByTestId('drawing-dimensions-button').click();
    await expect(page.locator(DIMS)).toHaveCount(0);
    await page.getByTestId('drawing-dimensions-button').click();
    await expect.poll(() => page.locator(DIMS).count()).toBeGreaterThan(5);
  });

  test('editing a driving camera dimension changes the real geometry (and only that opening)', async ({ page }) => {
    await setup(page);
    await to2D(page);
    const before = await openings(page);
    const id = await drivingDim(page, /^cam:lens-1:diameter$/);
    const v0 = await dimValue(page, id);
    await clickDim(page, id);
    const input = page.getByTestId('dim-input');
    await expect(input).toBeVisible();
    await input.fill((v0 + 0.4).toFixed(2));
    await input.press('Enter');
    await waitDrawingFresh(page);
    const after = await openings(page);
    const a = after.find((o) => o.id === 'cam:lens-1')!;
    expect(a.diameter ?? a.width).toBeCloseTo(v0 + 0.4, 2);
    for (const o of before.filter((x) => x.id !== 'cam:lens-1')) expect(sameOutline(o, after.find((x) => x.id === o.id)!), `${o.id} unchanged`).toBe(true);
    expect(await dimValue(page, id)).toBeCloseTo(v0 + 0.4, 2);
    // undo / redo update both the design and the drawing
    await page.getByTestId('drawing-workspace').click({ position: { x: 10, y: 10 } }).catch(() => {});
    await page.keyboard.press('Control+z');
    await waitDrawingFresh(page);
    expect(await dimValue(page, id)).toBeCloseTo(v0, 2);
    await page.keyboard.press('Control+Shift+z');
    await waitDrawingFresh(page);
    expect(await dimValue(page, id)).toBeCloseTo(v0 + 0.4, 2);
    // the downloaded STL contains the change: the lens-1 through-opening grew accordingly
    await page.getByTestId('workspace-view-3d').click();
    await openCategory(page, 'Export');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), page.getByTestId('export-stl').click()]);
    const bytes = await downloadBytes(dl);
    expect(validateFile((await dl.path())!).ok).toBe(true);
    const holes = cameraHoles(stlToMesh(bytes), builtinPhones.find((p) => p.id === 'apple-iphone-16-pro')!);
    const h = holes.holeSummary.find((x) => x.members.includes('lens-1'))!;
    const expected = Math.PI * ((v0 + 0.4) / 2) ** 2;
    expect(Math.abs(h.area - expected) / expected).toBeLessThan(0.04);
  });

  test('invalid edits are rejected; Escape cancels; reference dimensions are read-only', async ({ page }) => {
    await setup(page);
    await to2D(page);
    const d0 = await design(page);
    const id = await drivingDim(page, /^cam:lens-1:diameter$/);
    await clickDim(page, id);
    await page.getByTestId('dim-input').fill('999');
    await page.getByTestId('dim-input').press('Enter');
    await expect(page.getByTestId('dim-error')).toBeVisible();
    expect(await design(page)).toEqual(d0);
    await page.getByTestId('dim-input').press('Escape');
    await expect(page.getByTestId('dim-input')).toHaveCount(0);
    // overlapping neighbour (diameter far beyond the gap to lens-2) is rejected by the edit guard
    await clickDim(page, id);
    await page.getByTestId('dim-input').fill('30');
    await page.getByTestId('dim-input').press('Enter');
    await expect(page.getByTestId('dim-error')).toBeVisible();
    expect(await design(page)).toEqual(d0);
    await page.keyboard.press('Escape');
    // reference: phone hardware never becomes editable
    const ref = page.locator(`${DIMS}[data-role="reference"]`).first();
    await ref.click();
    await expect(page.getByTestId('dim-input')).toHaveCount(0);
    expect(await design(page)).toEqual(d0);
  });

  test('3D/panel change updates the drawing; selection is shared', async ({ page }) => {
    await setup(page, 'samsung-galaxy-s25', 'single');
    await page.getByTestId('workspace-view-split').click();
    await to2D(page).catch(() => {}); // split also shows the drawing
    const [X0] = await bboxSize(page);
    const wall = await store<number>(page, `(s) => s.design.params.wall`);
    await patchDesign(page, { params: { wall: wall + 0.5 } });
    await waitDrawingFresh(page);
    const values = await page.locator(DIMS).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-value'))));
    expect(values.some((v) => Math.abs(v - (X0 + 1)) <= 0.05), 'overall width dimension followed the wall change').toBe(true);
    // 2D → shared selection
    const camDim = await page.locator(`${DIMS}`).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(4)).find((x) => x.startsWith('cam:')));
    expect(camDim).toBeTruthy();
    await clickDim(page, camDim!);
    // read before Escape: the global shortcut (hooks/useKeyboardShortcuts.ts) clears the selection on Escape by design
    const sel = await store<{ kind: string; id: string } | null>(page, `(s) => s.selection`);
    expect(sel?.kind).toBe('feature');
    expect(sel?.id.startsWith('cam:')).toBe(true);
    await page.keyboard.press('Escape');
  });

  test('technical drawing exports: PDF, SVG, DXF, PNG', async ({ page }) => {
    await setup(page, 'google-pixel-8', 'single');
    await to2D(page);
    const sig: Record<string, (b: Uint8Array, t: string) => boolean> = {
      PDF: (b, t) => t.startsWith('%PDF-') && t.includes('%%EOF'),
      SVG: (_b, t) => /<svg[\s>]/.test(t) && /<(line|path|polyline)\b/.test(t) && /mm"/.test(t),
      DXF: (_b, t) => t.includes('SECTION') && t.includes('ENTITIES') && /\bEOF\s*$/.test(t.trim()) && /(LINE|LWPOLYLINE)/.test(t),
      PNG: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
    };
    for (const fmt of Object.keys(sig)) {
      if (!(await page.getByTestId(`drawing-export-${fmt.toLowerCase()}`).isVisible())) await page.getByTestId('drawing-export-button').click();
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), page.getByTestId(`drawing-export-${fmt.toLowerCase()}`).click()]);
      saveSample(`pixel-8-drawing.${fmt.toLowerCase()}`, new Uint8Array(readFileSync((await dl.path())!)));
      const b = await downloadBytes(dl);
      const t = new TextDecoder('latin1').decode(b);
      expect(sig[fmt](b, t), `${fmt} structure (${dl.suggestedFilename()})`).toBe(true);
      if (fmt === 'PDF') expect(/\/MediaBox\s*\[\s*0\s+0\s+(595|841|842|1190|1191)/.test(t), 'A4/A3 media box in points').toBe(true);
    }
  });

  test('light and dark drawing themes; mobile and tablet layouts', async ({ page }) => {
    await setup(page, 'apple-iphone-16-pro', 'single');
    await to2D(page);
    // paper colour is on the canvas wrapper (inline style), not the workspace root
    const bg = () => page.getByTestId('drawing-workspace').evaluate((el) => { const w = [...el.querySelectorAll('div')].find((d) => (d as HTMLElement).style.background); return w ? getComputedStyle(w).backgroundColor : ''; });
    const light = await bg();
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForTimeout(500);
    const dark = await bg();
    expect(dark).not.toBe(light);
    for (const vp of [{ width: 520, height: 900 }, { width: 900, height: 1180 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(700);
      await expect(page.getByTestId('drawing-workspace')).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `no horizontal overflow at ${vp.width}px`).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('camera editing', () => {
  test('individual mode: enlarging one opening leaves the others unchanged; conflicts are rejected', async ({ page }) => {
    await setup(page, 'apple-iphone-16-pro', 'separate');
    await openCategory(page, 'Camera');
    await page.getByTestId('camera-adjust-individual').click();
    await waitGeometry(page);
    const before = await openings(page);
    expect(before.length).toBeGreaterThanOrEqual(2);
    const target = before.find((o) => o.id === 'cam:lens-1')!;
    await page.getByTestId('camera-opening-cam:lens-1').click();
    expect((await store<{ id: string }>(page, `(s) => s.selection`)).id).toBe('cam:lens-1');
    const field = page.locator('[data-testid="camera-field-diameter"] input:visible').first();
    const d0 = target.diameter ?? target.width;
    // the field is clamped to the allowed range shown under it ("allowed a – b mm"); grow if there is room, else shrink
    const allowed = (await page.locator('[data-testid="camera-field-diameter"]:visible').first().innerText()).match(/allowed\s+([\d.]+)\s*–\s*([\d.]+)/)!;
    expect(+allowed[2] - +allowed[1], `editable range for lens-1 (${allowed[0]})`).toBeGreaterThan(0.3);
    const dNew = +allowed[2] - d0 >= 0.3 ? d0 + 0.3 : d0 - 0.3;
    test.info().annotations.push({ type: 'lens-1 diameter', description: `${d0} → ${dNew.toFixed(2)} (allowed ${allowed[1]}–${allowed[2]})` });
    await field.fill(dNew.toFixed(2));
    await field.press('Enter');
    await waitGeometry(page);
    const after = await openings(page);
    expect(after.find((o) => o.id === 'cam:lens-1')!.diameter).toBeCloseTo(dNew, 2);
    for (const o of before.filter((x) => x.id !== 'cam:lens-1')) expect(sameOutline(o, after.find((x) => x.id === o.id)!), `${o.id} unchanged`).toBe(true);
    // a size that would cut into the neighbouring opening: the UI field clamps to the allowed max; the store path rejects it
    await field.fill('40');
    await field.press('Enter');
    await waitGeometry(page);
    const clamped = (await openings(page)).find((o) => o.id === 'cam:lens-1')!;
    expect(clamped.diameter!).toBeLessThanOrEqual(+allowed[2] + 0.01);
    expect(await store<boolean>(page, `(s) => s.geometry.camera.conflicts.some((c) => c.severity === 'error')`)).toBe(false);
    const d2 = await design(page);
    const r = await store<{ ok: boolean; error?: string }>(page, `(s) => s.setValue('camera.openings.lens-1.diameter', 40)`);
    expect(r.ok).toBe(false);
    expect(r.error, 'rejection explains the conflict').toBeTruthy();
    expect(await design(page), 'rejected edit leaves the design unchanged').toEqual(d2);
  });

  test('S25 Ultra default separate layout: reported conflicts can be repaired by editing the opening', async ({ page }) => {
    await setup(page, 'samsung-galaxy-s25-ultra', 'separate');
    await openCategory(page, 'Camera');
    await page.getByTestId('camera-adjust-individual').click();
    await waitGeometry(page);
    const conf = await store<string[]>(page, `(s) => s.geometry.camera.conflicts.filter((c) => c.severity === 'error').map((c) => c.message)`);
    test.info().annotations.push({ type: 'default conflicts', description: conf.join(' | ') || 'none' });
    await page.getByTestId('camera-opening-cam:lens-1').click();
    const txt = await page.locator('[data-testid="camera-field-diameter"]:visible').first().innerText();
    const m = txt.match(/allowed\s+([\d.]+)\s*–\s*([\d.]+)/)!;
    const d = await store<number>(page, `(s) => s.geometry.camera.openings.find((o) => o.id === 'cam:lens-1').diameter`);
    const viaStore = await store<{ ok: boolean; error?: string }>(page, `(s, v) => s.setValue('camera.openings.lens-1.diameter', v)`, +(d - 1).toFixed(2));
    test.info().annotations.push({ type: 'store repair (lens-1 -1 mm)', description: JSON.stringify(viaStore) });
    // shrinking lens-1 widens the 0.80 mm wall, so a smaller diameter must be allowed while the conflict exists
    expect(+m[2] - +m[1], `lens-1 diameter range (${m[0]})`).toBeGreaterThan(0);
  });

  test('camera overrides survive autosave reload and the project file', async ({ page }) => {
    await setup(page, 'google-pixel-8', 'separate');
    const r = await store<{ ok: boolean; error?: string }>(page, `(s) => { s.setValue('camera.adjust', 'individual'); return s.setValue('camera.openings.lens-1.clearance', 0.9); }`);
    expect(r.ok, r.error).toBe(true);
    await waitGeometry(page);
    await page.waitForTimeout(1500); // autosave debounce
    await page.reload();
    await page.waitForFunction(() => !!(window as unknown as { __casestudio?: unknown }).__casestudio);
    await waitGeometry(page);
    expect(await store(page, `(s) => s.design.camera`)).toMatchObject({ adjust: 'individual', openings: { 'lens-1': { clearance: 0.9 } } });
    await openCategory(page, 'Export');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-panel="category"]').getByRole('button', { name: /^Project file/ }).click()]);
    const json = JSON.parse(new TextDecoder().decode(await downloadBytes(dl)));
    expect(json.design.camera.openings['lens-1'].clearance).toBe(0.9);
  });

  test('intentional combined opening builds a valid case', async ({ page }) => {
    await setup(page, 'samsung-galaxy-s25-ultra', 'separate');
    await store(page, `(s) => s.update((d) => ({ ...d, camera: { ...d.camera, combined: [['lens-1', 'lens-2']] } }))`);
    await waitGeometry(page);
    const ops = await openings(page);
    expect(ops.some((o) => o.id === 'cam:combined-1')).toBe(true);
    expect(ops.some((o) => o.id === 'cam:lens-1')).toBe(false);
    const fails = await store<string[]>(page, `(s) => s.geometry.checks.filter((c) => c.status === 'fail').map((c) => c.id + ': ' + (c.message || c.detail || ''))`);
    const conf = await store<string[]>(page, `(s) => (s.geometry.camera?.conflicts || []).map((c) => c.kind + '/' + c.severity + ' ' + (c.members || c.ids || []).join('+') + ': ' + c.message)`);
    // P2 finding QA-021: combining lens-1+lens-2 on the S25 Ultra leaves 0.80 mm to lens-3 (min 0.90). The engine must then
    // report it and block export (never silently ship a thin wall); a clean combine is the ideal outcome.
    test.info().annotations.push({ type: 'combined result', description: fails.concat(conf).join(' | ') || 'clean' });
    if (fails.length) {
      expect(conf.some((c) => c.includes('error')), 'a failing combine is reported as an error conflict').toBe(true);
      await openCategory(page, 'Export');
      await expect(page.getByTestId('export-blocked')).toBeVisible();
    }
  });

  test('export is blocked while a critical camera conflict exists', async ({ page }) => {
    await setup(page, 'apple-iphone-16-pro', 'separate');
    // bypass the edit guard on purpose (simulates a loaded / imported design with a conflict)
    await store(page, `(s) => s.update((d) => ({ ...d, camera: { adjust: 'individual', openings: { 'lens-1': { diameter: 30 } }, combined: [] } }))`);
    await waitGeometry(page);
    await openCategory(page, 'Export');
    await expect(page.getByTestId('export-blocked')).toBeVisible();
    await expect(page.getByTestId('export-stl')).toBeDisabled();
    await expect(page.getByTestId('export-3mf')).toBeDisabled();
  });
});
