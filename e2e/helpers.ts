/** Shared e2e helpers: debug-store access, regeneration waits, downloads, diagnostics. */
import { expect, type Download, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
export { monitor, type Diagnostics } from '../visual/helpers';

type W = { __casestudio?: { getState(): Record<string, unknown> } };

export async function hasStore(page: Page) {
  return page.evaluate(() => !!(window as unknown as W).__casestudio);
}

/** Evaluate `fn(state)` against the editor store (studio opened with ?debug). */
export function store<T>(page: Page, fn: string, arg?: unknown): Promise<T> {
  return page.evaluate(([src, a]) => (new Function('s', 'a', `return (${src})(s, a)`))((window as unknown as W).__casestudio!.getState(), a), [fn, arg] as const) as Promise<T>;
}

/**
 * Wait until the geometry shown is the geometry of the CURRENT design: status idle and (when the store has
 * revisions) geometryRevision === designRevision. Falls back to status only on builds without revisions.
 */
export async function waitGeometry(page: Page, timeout = 120_000) {
  await page.waitForFunction(() => {
    const s = (window as unknown as W).__casestudio?.getState() as { geometry?: unknown; geometryStatus?: string; designRevision?: number; geometryRevision?: number } | undefined;
    if (!s) return false;
    if (s.geometryStatus === 'error') return true;
    const fresh = s.designRevision === undefined || s.geometryRevision === s.designRevision;
    return !!s.geometry && s.geometryStatus === 'idle' && fresh;
  }, null, { timeout, polling: 150 });
  await page.waitForTimeout(150);
}

export async function openStudio(page: Page, opts: { advanced?: boolean; fresh?: boolean } = {}) {
  if (opts.fresh !== false) {
    // start from a clean browser state (no autosave restore)
    // not from the home page: Firefox reports the 3D scripts it was still loading there as failed when the page is left
    await page.goto('/icon.svg');
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('casestudio.onboarded', '1'); });
  }
  await page.goto('/studio?debug');
  await page.waitForFunction(() => !!(window as unknown as W).__casestudio, null, { timeout: 90_000 });
  await waitGeometry(page);
  if (opts.advanced !== false) await store(page, `(s) => s.setWorkspace('advanced')`);
  await page.waitForTimeout(200);
}

/** Patch the design through the store's own update() (one undo step, same path as the UI controls). */
export async function patchDesign(page: Page, patch: Record<string, unknown>) {
  await store(page, `(s, p) => s.update((d) => ({ ...d, ...p, params: { ...d.params, ...(p.params || {}) }, fit: { ...d.fit, ...(p.fit || {}) } }))`, patch);
  await waitGeometry(page);
}

export async function openCategory(page: Page, label: string) {
  await page.locator('nav[aria-label="Customisation categories"]').getByRole('button', { name: label, exact: true }).filter({ visible: true }).first().click();
  await page.waitForTimeout(300);
}

export async function downloadBytes(d: Download): Promise<Uint8Array> {
  const p = await d.path();
  expect(p).toBeTruthy();
  return new Uint8Array(readFileSync(p!));
}

export interface CameraOpeningLite { id: string; outline: [number, number][]; center: [number, number]; diameter?: number; width: number; height: number }
/** Camera openings of the current geometry (contract: EngineResult.camera). */
export function openings(page: Page): Promise<CameraOpeningLite[]> {
  return store(page, `(s) => (s.geometry && s.geometry.camera ? s.geometry.camera.openings : []).map((o) => ({ id: o.id, outline: o.outline, center: o.center, diameter: o.diameter, width: o.width, height: o.height }))`);
}

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
export interface ValidatorReport { ok: boolean; kind: string; unit: string; objects: { name: string; ok: boolean; problems: string[]; volume: number; components: number; bbox: { size: number[] } }[]; error?: string }
/** Run the independent validator (scripts/validate-mesh.mjs) as a separate Node process on a downloaded file. */
export function validateFile(path: string): ValidatorReport {
  const script = join(__dirname, '..', 'scripts', 'validate-mesh.mjs');
  let out: string;
  try { out = execFileSync(process.execPath, [script, path, '--json'], { encoding: 'utf8', maxBuffer: 64 << 20 }); }
  catch (e) { out = (e as { stdout?: string }).stdout ?? '[]'; }
  return (JSON.parse(out) as ValidatorReport[])[0];
}

/** Opens the value of a dimension in the 2D drawing. With the real mouse: Playwright looks for turned text in the wrong place in WebKit. */
export async function clickDimension(dimension: Locator) {
  const label = dimension.locator('[data-dim-label] text');
  await label.waitFor();
  const [x, y] = await label.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await label.page().mouse.click(x, y);
}
