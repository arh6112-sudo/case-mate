/**
 * End-to-end + audit suite (QA). Real Chrome with WebGL (ANGLE on SwiftShader), one worker.
 *
 *   node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts                 # local static build (./out) on :4320
 *   E2E_LIVE=1 node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=live -g audit   # deployed site
 *
 * Build first: node node_modules/next/dist/bin/next build
 */
import { defineConfig } from '@playwright/test';

export const PORT = Number(process.env.E2E_PORT) || 4320;
export const LIVE_URL = process.env.E2E_LIVE_URL ?? 'https://case-mate.arh6112.workers.dev';
const channel = process.env.VISUAL_BROWSER === 'chromium' ? undefined : 'chrome';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts$/,
  outputDir: '../test-results/e2e',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 8 * 60_000,
  expect: { timeout: 45_000 },
  reporter: [['list'], ['json', { outputFile: '../test-results/e2e/results.json' }]],
  use: {
    channel,
    headless: true,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
    actionTimeout: 30_000,
    navigationTimeout: 90_000,
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] },
  },
  projects: [
    { name: 'local', use: { baseURL: `http://localhost:${PORT}` } },
    ...(process.env.E2E_LIVE ? [{ name: 'live', use: { baseURL: LIVE_URL } }] : []),
  ],
  webServer: process.env.E2E_NO_SERVER ? undefined : {
    command: 'node ../scripts/serve.mjs',
    env: { PORT: String(PORT) },
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
