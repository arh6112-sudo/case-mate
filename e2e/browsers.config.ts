/**
 * The same browser tests in Edge, Firefox, WebKit (the engine of Safari) and a phone-sized WebKit.
 *   node node_modules/@playwright/test/cli.js install firefox webkit
 *   E2E_RELEASE=preview node node_modules/@playwright/test/cli.js test -c e2e/browsers.config.ts --project=firefox exports.spec
 */
import { devices } from '@playwright/test';
import base from './playwright.config';

const { launchOptions: _chromeFlags, channel: _chrome, ...common } = base.use!;
const { defaultBrowserType: _webkit, ...iPhone } = devices['iPhone 15'];
const baseURL = base.projects![0].use!.baseURL;

export default {
  ...base,
  use: common,
  projects: [
    { name: 'edge', use: { ...base.use, baseURL, channel: 'msedge' } },
    { name: 'firefox', use: { browserName: 'firefox' as const, baseURL, launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } } } },
    { name: 'webkit', use: { browserName: 'webkit' as const, baseURL } },
    // phone size and touch in Chrome: WebKit has no graphics card here and draws the 3D view at about 2 frames a second
    { name: 'phone', use: { ...base.use, ...iPhone, baseURL } },
    { name: 'iphone', use: { ...iPhone, browserName: 'webkit' as const, baseURL } },
  ],
};
