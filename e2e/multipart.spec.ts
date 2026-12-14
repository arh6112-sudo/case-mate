/**
 * Multipart in the real app (build with NEXT_PUBLIC_MULTIPART=full, or =export). Screenshots go to
 * docs/audit/multipart/screenshots. With the default build (multipart off) the Parts panel must not exist at all.
 */
import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { downloadBytes, openStudio, patchDesign, store, validateFile, waitGeometry } from './helpers';
import { unzipSync } from 'fflate';
import { writeFileSync } from 'node:fs';

const SHOTS = join(__dirname, '..', 'docs', 'audit', 'multipart', 'screenshots');
const STAGE = process.env.MULTIPART_STAGE ?? 'full';

const closePanel = (page: Page) => page.getByRole('button', { name: 'Close parts panel' }).click();
const openPanel = (page: Page) => page.getByRole('button', { name: /^\d+ parts$/ }).click();

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test.describe('multipart', () => {
  test.skip(STAGE === 'off', 'multipart not in this build');

  test('Galaxy S26 Ultra, PLA: parts, views, selection, export', async ({ page }) => {
    await openStudio(page);
    await patchDesign(page, { phoneId: 'samsung-galaxy-s26-ultra', materialId: 'pla' });
    await page.getByRole('button', { name: /Separate parts/ }).first().click();
    await page.getByRole('switch', { name: /Print as separate parts/ }).or(page.locator('label:has-text("Print as separate parts") [role=switch]')).first().click();
    await waitGeometry(page);
    const ids = await store<string[]>(page, `(s) => s.geometry.assembly.components.map((c) => c.id)`);
    expect(ids[0]).toBe('main-body');
    expect(ids).toContain('main-contour');
    await store(page, `(s) => s.presetCamera('three-quarter')`);
    await shot(page, '01-assembled-panel');

    await page.getByRole('radio', { name: 'Exploded' }).click();
    await closePanel(page);
    await store(page, `(s) => s.presetCamera('left')`);
    await shot(page, '02-exploded-side');
    await store(page, `(s) => s.presetCamera('three-quarter')`);
    await shot(page, '03-exploded-three-quarter');
    await openPanel(page);
    await page.getByRole('radio', { name: 'Assembled' }).click();

    await page.getByRole('radio', { name: 'Contours' }).click();
    await closePanel(page);
    await store(page, `(s) => s.presetCamera('back')`);
    await shot(page, '04-contours-only');
    await openPanel(page);
    await page.getByRole('radio', { name: 'Body' }).click();
    await closePanel(page);
    await shot(page, '05-body-only-pockets');
    await openPanel(page);
    await page.getByRole('radio', { name: 'All' }).click();

    // select the main contour in the list, recolour it: only that part changes
    const before = await store<Record<string, string>>(page, `(s) => Object.fromEntries(s.geometry.assembly.components.map((c) => [c.id, c.color]))`);
    await page.getByRole('button', { name: /Main camera contour/ }).first().click();
    await page.getByRole('button', { name: 'Colour #3a6df0' }).click();
    await waitGeometry(page);
    const after = await store<Record<string, string>>(page, `(s) => Object.fromEntries(s.geometry.assembly.components.map((c) => [c.id, c.color]))`);
    expect(after['main-contour'].toLowerCase()).toBe('#3a6df0');
    for (const id of Object.keys(before)) if (id !== 'main-contour') expect(after[id]).toBe(before[id]);
    await closePanel(page);
    await store(page, `(s) => s.presetCamera('camera-detail')`);
    await shot(page, '06-selected-recoloured');
    await openPanel(page);

    await page.locator('label:has-text("Inspect joints") [role=switch]').click();
    await page.getByRole('radio', { name: 'Exploded' }).click();
    await closePanel(page);
    await store(page, `(s) => s.presetCamera('back')`);
    await shot(page, '07-inspect-joints-exploded-back');
    await openPanel(page);
    await page.locator('label:has-text("Inspect joints") [role=switch]').click();
    await page.getByRole('radio', { name: 'Assembled' }).click();

    if (STAGE === 'export' || STAGE === 'full') {
      const dl = page.waitForEvent('download');
      await page.getByRole('button', { name: /Complete case \(ZIP\)/ }).click();
      const d = await dl;
      expect(d.suggestedFilename()).toMatch(/^CASEVO_Samsung_Galaxy_S26_Ultra.*\.zip$/);
      const files = unzipSync(await downloadBytes(d));
      const stls = Object.keys(files).filter((f) => f.endsWith('.stl'));
      expect(stls.length).toBe(ids.length);
      expect(stls.sort()[0]).toBe('01_Main_Case_Body.stl');
      for (const n of ['Component_Information.txt', 'Assembly_Guide.pdf', 'manifest.json']) expect(Object.keys(files)).toContain(n);
      mkdirSync(join(__dirname, '..', 'test-results', 'e2e', 'multipart'), { recursive: true });
      for (const f of [...stls, ...Object.keys(files).filter((k) => k.endsWith('.3mf'))]) {
        const p = join(__dirname, '..', 'test-results', 'e2e', 'multipart', f.split('/').pop()!);
        writeFileSync(p, files[f]);
        const r = validateFile(p);
        expect(r.ok, `${f}: ${r.objects?.flatMap((o) => o.problems).join(', ')}`).toBe(true);
      }
    }
  });
});

test('default build: no multipart UI', async ({ page }) => {
  test.skip(STAGE !== 'off', 'only for the default build');
  await openStudio(page);
  await expect(page.getByRole('button', { name: /Separate parts/ })).toHaveCount(0);
});
