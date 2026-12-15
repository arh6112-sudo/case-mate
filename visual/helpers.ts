/**
 * Shared helpers for the visual review: diagnostics collection, "scene fully rendered" detection and
 * screenshot capture with a manifest the HTML review is generated from.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';

export const OUT = resolve(__dirname, '..', 'visual-review');
export const SHOTS = join(OUT, 'screenshots');
export const MANIFEST = join(OUT, 'manifest.jsonl');
export const DIAGNOSTICS = join(OUT, 'diagnostics.jsonl');

export interface ShotMeta {
  group: string;
  id: string;
  title: string;
  description: string;
}

export interface Diagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  webglErrors: string[];
  notes: string[];
}

/** Console noise that is expected and harmless (documented in visual/README.md). */
const IGNORED = [
  /GPU stall due to ReadPixels/i, // performance notice triggered by reading the canvas for screenshots
  /Automatic fallback to software WebGL has been deprecated/i,
];

/**
 * Driver-level notices from the SwiftShader software renderer that the page itself cannot cause
 * (the app issues no blits; Chrome resolves the antialiased canvas internally). Recorded as notes,
 * shown in the review, but not counted as failures.
 */
const DRIVER_NOTICES = [/glBlitFramebuffer: Blit feedback loop/i];

/** Collect console errors, uncaught exceptions, failed / 4xx-5xx assets and WebGL problems for a page. */
export function monitor(page: Page, opts: { allow404?: RegExp } = {}): Diagnostics {
  const d: Diagnostics = { consoleErrors: [], pageErrors: [], failedRequests: [], webglErrors: [], notes: [] };
  page.on('console', (m) => {
    const text = m.text();
    if (IGNORED.some((r) => r.test(text))) return;
    if (DRIVER_NOTICES.some((r) => r.test(text))) { d.notes.push(`SwiftShader driver notice: ${text}`.slice(0, 300)); return; }
    const gl = /webgl|GL_INVALID|CONTEXT_LOST|THREE\.WebGLRenderer/i.test(text);
    if (gl && (m.type() === 'error' || m.type() === 'warning')) d.webglErrors.push(`${m.type()}: ${text}`.slice(0, 500));
    else if (m.type() === 'error') d.consoleErrors.push(text.slice(0, 500));
  });
  page.on('pageerror', (e) => {
    const text = String(e.stack ?? e).slice(0, 800);
    // WebKit's words for a request that was cancelled because the page was left; a refused one would fail the test itself
    if (/^(\w*Error: )?Fetch API cannot load \S+ due to access control checks/.test(text)) return;
    d.pageErrors.push(text);
  });
  page.on('requestfailed', (r) => d.failedRequests.push(`${r.failure()?.errorText ?? 'failed'} ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && !(opts.allow404 && r.status() === 404 && opts.allow404.test(r.url()))) d.failedRequests.push(`HTTP ${r.status()} ${r.url()}`);
  });
  // WebGL context loss is not a console message; listen for it in the page
  void page.addInitScript(() => {
    window.addEventListener('webglcontextlost', () => console.error('WebGL CONTEXT_LOST event'), true);
  });
  return d;
}

export function recordDiagnostics(testInfo: TestInfo, d: Diagnostics) {
  mkdirSync(OUT, { recursive: true });
  appendFileSync(DIAGNOSTICS, JSON.stringify({ test: testInfo.titlePath.slice(1).join(' › '), ...d }) + '\n');
}

/** True when WebGL 2 (or 1) is available in this browser. */
export function webglInfo(page: Page) {
  return page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return { supported: false, renderer: 'none' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { supported: true, version: gl instanceof WebGL2RenderingContext ? 'WebGL 2' : 'WebGL 1', renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) };
  });
}

/**
 * Wait until the 3D view is fully rendered: (studio) the engine finished generating geometry, then the
 * largest canvas has real content and two consecutive samples are identical (camera animations, shadows
 * and lighting have settled).
 */
export async function waitForScene(page: Page, opts: { studio?: boolean; timeout?: number; moving?: boolean; geometryOnly?: boolean } = {}) {
  const timeout = opts.timeout ?? 120_000;
  if (opts.studio) {
    await page.waitForFunction(() => {
      const st = (window as unknown as { __casestudio?: { getState(): { geometry: unknown; geometryStatus: string } } }).__casestudio?.getState();
      // an engine error ends the wait; callers check geometryStatus and report it
      return !!st && (st.geometryStatus === 'error' || (!!st.geometry && st.geometryStatus === 'idle'));
    }, null, { timeout, polling: 200 });
  }
  if (opts.geometryOnly) return; // state checks only need the engine result, not settled pixels
  const deadline = Date.now() + timeout;
  let previous = '';
  let stable = 0;
  while (Date.now() < deadline) {
    const sample = await page.evaluate(() => {
      const canvases = [...document.querySelectorAll('canvas')].filter((c) => c.width > 100 && c.height > 100);
      const c = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (!c) return null;
      const t = document.createElement('canvas');
      t.width = 64; t.height = 64;
      const ctx = t.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(c, 0, 0, 64, 64);
      const px = ctx.getImageData(0, 0, 64, 64).data;
      let opaque = 0, hash = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] > 8) opaque++;
        hash = (hash * 31 + px[i] + px[i + 1] * 3 + px[i + 2] * 7 + px[i + 3]) >>> 0;
      }
      return { opaque, hash: String(hash) };
    });
    if (sample && sample.opaque > 40) {
      // auto-rotating scenes (landing hero) never stop changing: require rendered content in consecutive samples
      stable = opts.moving || sample.hash === previous ? stable + 1 : 0;
      previous = sample.hash;
      if (stable >= 2) return;
    }
    await page.waitForTimeout(350);
  }
  throw new Error('3D scene did not finish rendering in time');
}

/** Studio with the read-only debug handle (`?debug` exposes the store for state checks; UI is unchanged). */
export async function openStudio(page: Page) {
  await page.goto('/studio?debug');
  await waitForScene(page, { studio: true });
  // the review covers every tool, so it runs in Advanced Engineering mode (Basic hides some categories)
  await page.evaluate(() => (window as unknown as { __casestudio: { getState(): { setWorkspace(w: string): void } } }).__casestudio.getState().setWorkspace('advanced'));
  await page.waitForTimeout(200);
}

export function store<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(`(s => (${fn})(s))(window.__casestudio.getState())`) as Promise<T>;
}

/** Click a studio category in the rail. */
export async function openCategory(page: Page, label: string) {
  await page.locator('nav[aria-label="Customisation categories"]').getByRole('button', { name: label, exact: true }).first().click();
  await page.waitForTimeout(350);
}

/** Wait for any geometry regeneration triggered by the last action, then for the canvas to settle. */
export async function settle(page: Page) {
  await page.waitForTimeout(250);
  await waitForScene(page, { studio: true });
}

/** Screenshot (page, full page or element) + manifest entry. */
export async function capture(page: Page, testInfo: TestInfo, meta: ShotMeta, opts: { fullPage?: boolean; target?: Locator } = {}) {
  const file = join(SHOTS, meta.group, `${meta.id}.png`);
  mkdirSync(dirname(file), { recursive: true });
  if (opts.target) await opts.target.screenshot({ path: file, animations: 'disabled' });
  else await page.screenshot({ path: file, fullPage: !!opts.fullPage, animations: 'disabled' });
  const vp = page.viewportSize();
  const env = await page.evaluate(() => ({ dark: document.documentElement.classList.contains('dark'), dpr: window.devicePixelRatio }));
  appendFileSync(MANIFEST, JSON.stringify({
    ...meta,
    file: `screenshots/${meta.group}/${meta.id}.png`,
    viewport: vp ? `${vp.width}×${vp.height}` : '',
    scale: env.dpr,
    theme: env.dark ? 'dark' : 'light',
    test: testInfo.title,
  }) + '\n');
}
