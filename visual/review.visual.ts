/**
 * CaseStudio visual review. Captures screenshots of the production static build and tests the
 * interactive controls. Every test records console errors, failed assets and WebGL errors.
 */
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { capture, monitor, openCategory, openStudio, recordDiagnostics, settle, store, waitForScene, webglInfo, type Diagnostics } from './helpers';

const LAYOUTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
} as const;

const PAGES: { path: string; id: string; title: string; description: string; webgl?: boolean }[] = [
  { path: '/', id: 'home', title: 'Landing page', description: 'Animated introduction with a real engine-generated case rotating in the hero, the design principles and the call to action.', webgl: true },
  { path: '/templates', id: 'templates', title: 'Template gallery', description: 'Ready-made, fully editable starting points; each opens on the phone the user already picked.' },
  { path: '/projects', id: 'projects', title: 'My projects', description: 'Saved designs (browser storage, or the account when signed in) with import and new-project actions.' },
  { path: '/printers', id: 'printers', title: 'Printer library', description: 'Printer profiles grouped by brand: build volume, nozzle, temperatures, multicolour support and slicers.' },
  { path: '/materials', id: 'materials', title: 'Material library', description: 'Material properties and the construction rules that differ between flexible and rigid filaments.' },
  { path: '/export', id: 'export', title: 'Export center', description: 'Live preview of the current design, its printability summary and every download format.', webgl: true },
  { path: '/help', id: 'help', title: 'Help center', description: 'Printing and customisation guidance, including why rigid cases need removal relief.' },
  { path: '/account', id: 'account', title: 'Account', description: 'Theme preference, optional cloud sign-in and local data management.' },
  { path: '/admin', id: 'admin', title: 'Admin', description: 'Built-in profile overview and schema-validated editing of custom phones, printers and materials.' },
];

/** wait for fonts, entrance animations and (where present) the 3D scene */
async function pageReady(page: Page, webgl?: boolean) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  // the export preview is static once generated; the landing hero auto-rotates
  if (webgl) await waitForScene(page, { moving: !page.url().includes('/export') });
  await page.waitForTimeout(1200); // spring entrance animations
}

function finish(testInfo: TestInfo, d: Diagnostics) {
  recordDiagnostics(testInfo, d);
  expect.soft(d.pageErrors, 'uncaught page errors').toEqual([]);
  expect.soft(d.consoleErrors, 'console errors').toEqual([]);
  expect.soft(d.failedRequests, 'failed or 4xx/5xx assets').toEqual([]);
  expect.soft(d.webglErrors, 'WebGL errors').toEqual([]);
}

// ------------------------------------------------------------------ environment
test('environment: real Chromium with WebGL', async ({ page, browser }, testInfo) => {
  const d = monitor(page);
  await page.goto('/');
  const gl = await webglInfo(page);
  d.notes.push(`Browser ${browser.browserType().name()} ${browser.version()}`, `WebGL: ${gl.supported ? `${gl.version} · ${gl.renderer}` : 'NOT SUPPORTED'}`);
  expect(gl.supported, 'WebGL must be available').toBe(true);
  finish(testInfo, d);
});

// ------------------------------------------------------------------ every page × layout (+ dark desktop)
for (const [layout, use] of Object.entries(LAYOUTS)) {
  for (const scheme of layout === 'desktop' ? (['light', 'dark'] as const) : (['light'] as const)) {
    test.describe(`pages · ${layout} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      for (const p of PAGES) {
        test(`${p.title}`, async ({ page }, testInfo) => {
          const d = monitor(page);
          await page.goto(p.path);
          await pageReady(page, p.webgl);
          await capture(page, testInfo, { group: `pages-${layout}`, id: `${p.id}-${scheme}`, title: `${p.title} (${layout}, ${scheme})`, description: p.description }, { fullPage: true });
          finish(testInfo, d);
        });
      }
      test('Not found page', async ({ page }, testInfo) => {
        const d = monitor(page, { allow404: /does-not-exist/ });
        const res = await page.goto('/does-not-exist');
        expect(res?.status()).toBe(404);
        await pageReady(page);
        // Chrome logs the intentional 404 document response itself as a console error
        d.consoleErrors = d.consoleErrors.filter((e) => !/status of 404/.test(e));
        await capture(page, testInfo, { group: `pages-${layout}`, id: `404-${scheme}`, title: `404 page (${layout}, ${scheme})`, description: 'Unknown URLs return HTTP 404 with the not-found page.' }, { fullPage: true });
        finish(testInfo, d);
      });
    });
  }
}

// ------------------------------------------------------------------ studio: light/dark × desktop/tablet/mobile
for (const [layout, use] of Object.entries(LAYOUTS)) {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`studio · ${layout} · ${scheme}`, () => {
      test.use({ ...use, colorScheme: scheme });
      test('workspace', async ({ page }, testInfo) => {
        const d = monitor(page);
        await openStudio(page);
        await capture(page, testInfo, { group: 'studio', id: `${layout}-${scheme}`, title: `Studio · ${layout} · ${scheme}`, description: layout === 'desktop'
          ? 'Top bar, category rail and panel (left), 3D viewport, context-sensitive properties (right), floating view toolbar and printability status bar.'
          : 'Responsive layout: the 3D viewport fills the screen; categories sit in a bottom rail and panels open as a bottom sheet.' });
        if (layout !== 'desktop') {
          await page.locator('nav[aria-label="Customisation categories"]').getByRole('button', { name: 'Style', exact: true }).click();
          await page.waitForTimeout(700);
          await capture(page, testInfo, { group: 'studio', id: `${layout}-${scheme}-sheet`, title: `Studio · ${layout} · ${scheme} · panel open`, description: 'Customisation panel opened as a glass bottom sheet over the 3D view.' });
        }
        finish(testInfo, d);
      });
    });
  }
}

// ------------------------------------------------------------------ every customisation panel
test.describe('panels', () => {
  test.use({ viewport: { width: 1440, height: 1500 }, deviceScaleFactor: 2 });

  test('category panels', async ({ page }, testInfo) => {
    const d = monitor(page);
    await openStudio(page);
    const left = page.locator('[data-panel=category]').locator('xpath=..');
    const PANELS: [string, string][] = [
      ['Phone', 'Phone picker: brand filters with model counts, search, verification badges and the profile source note.'],
      ['Style', 'Case styles with pictograms, shell parameters, screen protection and camera opening settings.'],
      ['Camera', 'Camera opening shape, single or separate lens holes, clearance, surround and lens-protector allowance.'],
      ['Colours', 'Filament colours, accent targets and visual finishes (preview only).'],
      ['Patterns', 'Procedural back patterns (16) with geometry mode, scale, line width, rotation, depth, border and seed; physical textures.'],
      ['Shapes', 'Shape library (10 types) and QR code generator.'],
      ['Material', 'Material cards (flexibility, compatibility with the chosen printer) and resolved construction.'],
      ['Printer', 'Optional printer selection, specifications and custom printer form.'],
      ['Build', 'Material-aware construction: mode, button handling, retaining lip and removal relief parameters.'],
      ['Fit', 'Precision Fit: per-side X/Y/Z clearance, printer compensation, shrinkage, protector allowances.'],
      ['Calibrate', 'Calibration coupons (preview in the viewport), export and test-result records.'],
      ['Inspect', 'Engineering inspection: cross-section, measurement, heatmaps, lighting, orthographic camera, grid.'],
      ['Text', 'Text layers: add and list; editing happens in the properties panel.'],
      ['Images', 'Artwork upload (drag and drop) and image layers.'],
      ['Layers', 'All layers with visibility, lock, order, duplicate and delete.'],
      ['Checks', 'Printability and fit checks grouped by geometry, manufacturing, mechanics and material, with one-click fixes.'],
      ['Export', 'Downloads: 3MF, STL, OBJ+MTL, GLB, PNG render and project file, plus project import.'],
    ];
    for (const [label, description] of PANELS) {
      await openCategory(page, label);
      if (label === 'Text') { await page.getByRole('button', { name: 'Add text' }).click(); await settle(page); }
      if (label === 'Images') {
        const png = await page.evaluate(() => {
          const c = document.createElement('canvas'); c.width = 200; c.height = 200;
          const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 200, 200);
          g.fillStyle = '#111'; g.beginPath(); g.arc(100, 100, 70, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff'; g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; g.fillText('CS', 100, 122);
          return c.toDataURL('image/png').split(',')[1];
        });
        await page.locator('input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
        await expect.poll(() => store<number>(page, 's => s.design.layers.filter(l => l.type === "image").length')).toBe(1);
        await settle(page);
        await openCategory(page, 'Images');
      }
      if (label === 'Checks') await settle(page);
      await capture(page, testInfo, { group: 'panels', id: label.toLowerCase(), title: `${label} panel`, description }, { target: left });
    }
    finish(testInfo, d);
  });

  test('properties panels', async ({ page }, testInfo) => {
    const d = monitor(page);
    await openStudio(page);
    const right = page.locator('[data-panel=properties]').locator('xpath=..');
    await capture(page, testInfo, { group: 'properties', id: 'nothing-selected', title: 'Properties · nothing selected', description: 'Hint to click a part of the case, the resolved construction and open issues.' }, { target: right });
    // switch to PLA so the removal relief exists
    await openCategory(page, 'Material');
    await page.getByRole('button', { name: /^PLA\b/ }).click();
    await settle(page);
    const REGIONS: [string, string][] = [
      ['back', 'Back panel: thickness, pattern and physical texture (only the settings that apply are shown).'],
      ['sidewall', 'Sidewalls: wall thickness, corner reinforcement, edge profile and grip.'],
      ['lip', 'Screen lip: height above the screen and retaining overhang.'],
      ['camera', 'Camera: opening shape or separate lenses, lens protection, clearance and ring width.'],
      ['buttons', 'Buttons: material-aware covers or cutouts and the phone\'s button list.'],
      ['relief', 'Removal relief (rigid materials): slot position, length, depth, edge radius, notch and reinforcement.'],
      ['ports', 'Ports: the phone\'s bottom openings and fit clearance.'],
    ];
    for (const [region, description] of REGIONS) {
      await page.evaluate((r) => (window as unknown as { __casestudio: { getState(): { select(s: unknown): void } } }).__casestudio.getState().select({ kind: 'region', region: r }), region);
      await page.waitForTimeout(400);
      await capture(page, testInfo, { group: 'properties', id: `region-${region}`, title: `Properties · ${region}`, description }, { target: right });
    }
    for (const [type, description] of [['text', 'Text editor: font search, weight, size, spacing, orientation, transform, print mode, depth and printability warnings.'], ['image', 'Image editor: size, crop, conversion (silhouette, relief, multicolour), background removal, print mode and opacity.']] as const) {
      if (type === 'text') { await openCategory(page, 'Text'); await page.getByRole('button', { name: 'Add text' }).click(); }
      else {
        await openCategory(page, 'Images');
        const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 120; c.height = 120; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 120, 120); g.fillStyle = '#e5484d'; g.fillRect(20, 20, 80, 80); return c.toDataURL('image/png').split(',')[1]; });
        await page.locator('input[type=file]').setInputFiles({ name: 'square.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      }
      await settle(page);
      await page.setViewportSize({ width: 1440, height: 2400 }); // editors are long; show them whole
      await page.waitForTimeout(500);
      await capture(page, testInfo, { group: 'properties', id: `layer-${type}`, title: `Properties · ${type} layer`, description }, { target: right });
      await page.setViewportSize({ width: 1440, height: 1500 });
    }
    finish(testInfo, d);
  });
});

// ------------------------------------------------------------------ 3D views and view modes
async function focusMode(page: Page) {
  // label toggles between "Focus mode (F)" and "Exit focus mode (F)"
  await page.getByRole('toolbar', { name: 'View controls' }).getByRole('button', { name: /focus mode \(F\)/i }).click();
  await page.waitForTimeout(900);
}
async function preset(page: Page, label: 'Back' | 'Front' | 'Side' | '3/4') {
  await page.getByRole('toolbar', { name: 'View controls' }).getByRole('button', { name: label, exact: true }).click();
  await page.waitForTimeout(1200);
  await waitForScene(page, { studio: true });
}

test.describe('3D views', () => {
  test.use({ ...LAYOUTS.desktop });

  test('camera views and view modes', async ({ page }, testInfo) => {
    const d = monitor(page);
    await openStudio(page);
    await focusMode(page);
    const VIEWS: ['Front' | 'Back' | 'Side' | '3/4', string][] = [
      ['Front', 'Front: the phone screen inside the case, the screen lip and retaining edge.'],
      ['Back', 'Back: case back, camera opening and lip.'],
      ['Side', 'Side: button covers, side profile and lip height.'],
      ['3/4', 'Perspective: three-quarter product view.'],
    ];
    for (const [label, description] of VIEWS) {
      await preset(page, label);
      await capture(page, testInfo, { group: 'views', id: `view-${label === '3/4' ? 'perspective' : label.toLowerCase()}`, title: `${label === '3/4' ? 'Perspective' : label} view`, description });
    }
    const MODES: [string, string, string][] = [
      ['Case-only view', 'case-only', 'Case-only: phone hidden, showing the inside of the case.'],
      ['Lift the phone out', 'exploded', 'Exploded: the phone lifted out of the case.'],
      ['Wireframe', 'wireframe', 'Wireframe: mesh inspection of the generated geometry.'],
      ['Print preview: printable geometry only, simulated layer lines', 'print-preview', 'Print preview: only printable geometry, with simulated layer lines.'],
    ];
    for (const [label, id, description] of MODES) {
      const button = page.getByRole('button', { name: label });
      await button.click();
      await page.waitForTimeout(600);
      await waitForScene(page, { studio: true });
      await capture(page, testInfo, { group: 'views', id: `mode-${id}`, title: description.split(':')[0], description });
      await page.getByRole('button', { name: label === 'Case-only view' ? 'Show phone' : label }).click(); // back to normal
      await page.waitForTimeout(400);
    }
    finish(testInfo, d);
  });
});

// ------------------------------------------------------------------ PLA vs TPU, styles, camera options
test.describe('construction and styles', () => {
  test.use({ ...LAYOUTS.desktop });

  test('same case in TPU and PLA', async ({ page }, testInfo) => {
    const d = monitor(page);
    await openStudio(page);
    for (const [card, id, text] of [
      [/^TPU 95A\b/, 'tpu', 'Flexible TPU: closed frame, flexible button covers and a continuous retaining lip.'],
      [/^PLA\b/, 'pla', 'Rigid PLA: open button cutouts, a removal relief slot along the volume buttons (orange helper), an interrupted lip and a removal notch.'],
    ] as const) {
      await openCategory(page, 'Material');
      await page.getByRole('button', { name: card }).click();
      await settle(page);
      await openCategory(page, 'Build');
      await capture(page, testInfo, { group: 'construction', id: `${id}-panel`, title: `${id.toUpperCase()} · construction panel`, description: text }, { target: page.locator('[data-panel=category]').locator('xpath=..') });
      await focusMode(page);
      await preset(page, '3/4');
      await capture(page, testInfo, { group: 'construction', id: `${id}-perspective`, title: `${id.toUpperCase()} · volume-button side`, description: text });
      await preset(page, 'Side');
      await capture(page, testInfo, { group: 'construction', id: `${id}-side`, title: `${id.toUpperCase()} · power-button side`, description: text });
      await focusMode(page); // exit
    }
    expect(await store<string>(page, 's => s.geometry.construction.mode')).toBe('rigid');
    finish(testInfo, d);
  });

  test('every case style', async ({ page }, testInfo) => {
    const d = monitor(page);
    await openStudio(page);
    const STYLES: [string, string][] = [
      ['Slim', 'Minimal thickness.'], ['Rugged', 'Reinforced corner bumpers in the accent colour and grip ribs.'], ['Bumper', 'Open back frame.'],
      ['Lattice', 'Lightweight hexagon lattice back.'], ['Magnetic', 'Magnet ring recess inside the back.'], ['Designer', 'Two-colour diamond inlay pattern.'],
    ];
    for (const [name, description] of STYLES) {
      await openCategory(page, 'Style');
      await page.getByRole('button', { name: new RegExp(`^${name}\\b`) }).click();
      await settle(page);
      await focusMode(page);
      await preset(page, '3/4');
      await capture(page, testInfo, { group: 'styles', id: name.toLowerCase(), title: `${name} style`, description });
      await focusMode(page);
    }
    finish(testInfo, d);
  });

  test('camera opening options', async ({ page }, testInfo) => {
    const d = monitor(page);
    await openStudio(page);
    await openCategory(page, 'Camera');
    const OPTIONS: [string, string, 'One opening' | 'Separate lenses'][] = [
      ['Fit', 'Opening fitted to the camera island.', 'One opening'], ['Circle', 'Circular opening enclosing the whole island.', 'One opening'],
      ['Hexagon', 'Hexagonal opening with rounded corners.', 'One opening'], ['Pill', 'Pill-shaped opening.', 'One opening'],
      ['Fit', 'A separate hole for every lens; the camera bump sits in an inner pocket under a raised surround.', 'Separate lenses'],
      ['Circle', 'Separate lens holes in a circular raised surround.', 'Separate lenses'],
    ];
    for (const [shape, description, opening] of OPTIONS) {
      await page.getByRole('radio', { name: opening }).click();
      await page.getByRole('radiogroup', { name: 'Camera shape' }).getByRole('radio', { name: shape }).click();
      await settle(page);
      await focusMode(page);
      await preset(page, 'Back');
      await capture(page, testInfo, { group: 'camera', id: `${opening === 'Separate lenses' ? 'separate' : 'single'}-${shape.toLowerCase()}`, title: `Camera · ${opening} · ${shape}`, description });
      await focusMode(page);
    }
    finish(testInfo, d);
  });
});

// ------------------------------------------------------------------ interactive controls
test.describe('interactive controls', () => {
  test.use({ viewport: { width: 1440, height: 1500 }, deviceScaleFactor: 1 });

  test('every panel control changes the design or view, and geometry stays valid', async ({ page }, testInfo) => {
    test.setTimeout(30 * 60_000); // ~200 controls incl. sampled patterns that take seconds each on software WebGL
    const d = monitor(page);
    await openStudio(page);
    await page.addScriptTag({ path: require.resolve('./controls-sweep.js') });
    const results: { context: string; label: string; result: string }[] = [];
    const sweep = async (panel: string, context: string) => {
      const n = await page.evaluate((sel) => (window as unknown as { __sweep: { list(s: string): Element[] } }).__sweep.list(sel).length, panel);
      for (let i = 0; i < n; i++) {
        const before = await store<string>(page, 's => JSON.stringify([s.design, s.view])');
        const r = await page.evaluate(([sel, idx]) => (window as unknown as { __sweep: { act(s: string, i: number): { label: string; how: string } } }).__sweep.act(sel as string, idx as number), [panel, i] as const);
        if (r.how.startsWith('skip') || r.how === 'gone') { results.push({ context, label: r.label, result: r.how }); continue; }
        await page.waitForTimeout(150);
        const after = await store<string>(page, 's => JSON.stringify([s.design, s.view])');
        try { await waitForScene(page, { studio: true, geometryOnly: true, timeout: 45_000 }); } catch { /* reported below as GEOMETRY <status> */ }
        const status = await store<string>(page, 's => s.geometryStatus + (s.geometryError ? ": " + s.geometryError : "")');
        results.push({ context, label: r.label, result: before === after ? 'NO EFFECT' : status === 'idle' ? 'ok' : `GEOMETRY ${status}` });
      }
    };
    for (const cat of ['Style', 'Material', 'Build', 'Fit', 'Patterns', 'Colours']) { await openCategory(page, cat); await sweep('[data-panel=category]', cat); }
    await openCategory(page, 'Text'); await page.getByRole('button', { name: 'Add text' }).click(); await settle(page);
    await sweep('[data-panel=properties]', 'Text layer');
    for (const region of ['back', 'sidewall', 'lip', 'camera', 'buttons', 'relief']) {
      await page.evaluate((r) => (window as unknown as { __casestudio: { getState(): { select(s: unknown): void } } }).__casestudio.getState().select({ kind: 'region', region: r }), region);
      await page.waitForTimeout(250);
      await sweep('[data-panel=properties]', `Region ${region}`);
    }
    d.notes.push(`${results.filter((r) => r.result === 'ok').length} controls operated, ${results.filter((r) => r.result.startsWith('skip')).length} skipped (already selected or disabled)`);
    const bad = results.filter((r) => r.result === 'NO EFFECT' || r.result.startsWith('GEOMETRY'));
    d.notes.push(...bad.map((r) => `${r.context} · ${r.label}: ${r.result}`));
    recordDiagnostics(testInfo, { ...d, notes: [...d.notes, `controls: ${JSON.stringify(results)}`] });
    expect(bad, 'controls without effect or with broken geometry').toEqual([]);
    expect(results.filter((r) => r.result === 'ok').length).toBeGreaterThan(60);
  });

  test('3D selection, drag, undo/redo, toolbar and save', async ({ page }, testInfo) => {
    const d = monitor(page);
    await openStudio(page);
    // click the case back in the back view → selects the back region
    await preset(page, 'Back');
    const box = (await page.locator('canvas').first().boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.62);
    await expect.poll(() => store<string>(page, 's => JSON.stringify(s.selection)')).toContain('back');
    // add text and drag it on the case
    await openCategory(page, 'Text');
    await page.getByRole('button', { name: 'Add text' }).click();
    await settle(page);
    const before = await store<number[]>(page, 's => s.design.layers[0].position');
    const pxPerMm = box.height / 2 / (440 * Math.tan((16 * Math.PI) / 180));
    const sx = box.x + box.width / 2 - before[0] * pxPerMm, sy = box.y + box.height / 2 - before[1] * pxPerMm;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(sx - i * 4, sy - i * 6);
    await page.mouse.up();
    await expect.poll(() => store<number[]>(page, 's => s.design.layers[0].position')).not.toEqual(before);
    // undo / redo
    const moved = await store<number[]>(page, 's => s.design.layers[0].position');
    await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
    await expect.poll(() => store<number[]>(page, 's => s.design.layers[0].position')).toEqual(before);
    await page.getByRole('button', { name: 'Redo (Ctrl+Shift+Z)' }).click();
    await expect.poll(() => store<number[]>(page, 's => s.design.layers[0].position')).toEqual(moved);
    // toolbar toggles change the view state
    for (const [label, key] of [['Auto-rotate', 'autoRotate'], ['Lift the phone out', 'exploded'], ['Wireframe', 'wireframe']] as const) {
      await page.getByRole('button', { name: label }).click();
      await expect.poll(() => store<boolean>(page, `s => s.view.${key}`)).toBe(true);
      await page.getByRole('button', { name: label }).click();
    }
    // save, then the project appears (with a thumbnail) on My projects
    await page.getByRole('button', { name: 'Save project (Ctrl+S)' }).click();
    await expect.poll(() => store<string | null>(page, 's => s.projectId')).not.toBeNull();
    await page.goto('/projects');
    await expect(page.locator('img[src^="data:image"]').first()).toBeVisible();
    await page.waitForTimeout(800);
    await capture(page, testInfo, { group: 'pages-desktop', id: 'projects-with-saved', title: 'My projects with a saved design', description: 'After saving in the studio, the project appears with a rendered thumbnail.' }, { fullPage: true });
    finish(testInfo, d);
  });
});
