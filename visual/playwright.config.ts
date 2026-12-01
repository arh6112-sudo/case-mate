/**
 * Visual review: captures every page / panel / view of the production static build in a real Chromium
 * with WebGL, and checks interactive controls, console errors, failed assets and WebGL errors.
 *
 * Run everything with `npm run visual` (build → capture → HTML review → ZIP). See visual/README.md.
 */
import { defineConfig } from '@playwright/test';

export const PORT = Number(process.env.VISUAL_PORT) || 4173;
export const OUT_DIR = 'visual-review';

// Uses the locally installed Google Chrome by default (no browser download). Set VISUAL_BROWSER=chromium
// to use Playwright's bundled Chromium instead (after `npx playwright install chromium`, e.g. on CI).
const channel = process.env.VISUAL_BROWSER === 'chromium' ? undefined : 'chrome';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.visual\.ts$/,
  outputDir: `../${OUT_DIR}/test-output`,
  // one browser at a time: software WebGL is CPU-heavy and screenshots must not race each other
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 6 * 60_000,
  expect: { timeout: 30_000 },
  reporter: [
    ['list'],
    ['json', { outputFile: `../${OUT_DIR}/playwright-results.json` }],
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel,
    headless: true,
    deviceScaleFactor: 2,
    viewport: { width: 1440, height: 900 },
    colorScheme: 'light',
    actionTimeout: 30_000,
    navigationTimeout: 60_000,
    launchOptions: {
      // real WebGL in headless Chromium without a GPU: ANGLE on SwiftShader
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
    },
  },
  webServer: {
    // serves the static export in ./out exactly as Cloudflare does
    command: `node ../scripts/serve.mjs`,
    env: { PORT: String(PORT) },
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
