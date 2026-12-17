# 3D preview: reliability and browser support

The 3D preview is optional. Geometry, checks, the 2D editor, saving and every printing file work without it.

## Root cause of the blank view (audit, December 2026)

`@react-three/fiber` 9 creates the Three.js renderer in an async function that its `Canvas` calls without waiting for it, after every render. When the browser has no WebGL 2, the error became an unhandled promise rejection: React, the error page and the studio never learned of it. The view stayed empty beside "Geometry valid" (which was true), and every later change of the page tried again.

Measured on the old build (main `97e755e`), Chrome with WebGL off, opening the studio and three edits: 20 failed attempts, 10 unhandled rejections, 130 console errors. Now: one check, no errors.

## How it works

| File | Task |
| --- | --- |
| `engine/rendering/webgl.ts` | One check per page for WebGL 2, the only requirement of the installed Three.js (r180 has no WebGL 1 path). The test context is released at once. |
| `store/viewer.ts` | State of the viewer: `idle`, `starting`, `ready`, `lost`, `unavailable`. Separate from `geometryStatus`; neither changes the other. |
| `components/editor/SceneHost.tsx` | Owns the canvas: removes it when it cannot draw, replaces it after a loss. Without WebGL 2 the 3D code is not even loaded. |
| `components/editor/ViewerNotice.tsx` | The message, Retry, and the browser settings. |
| `components/editor/CaseScene.tsx` | Reports a failed renderer, lost and restored contexts. |

**No 3D:** the 2D editor opens by itself with the same design. The status bar shows "No 3D preview" beside the result of the case. Only what is made from the 3D view is off, with the reason: the PNG picture, exploded view, camera views, sections, measuring and heatmaps in 3D. Nothing is tried again until the user clicks "Retry 3D preview"; when that works, the earlier view comes back.

**Context lost:** drawing stops and a message appears. If the browser restores the context, Three.js uploads the model again and reflections and contact shadows, which exist only on the graphics card, are drawn again in the same canvas. If nothing comes back in 4 seconds, a new canvas is tried; if that is refused, once more after 8 seconds; then the 2D editor opens. More than three losses in a minute also end there. A page in the background waits until it is shown.

## Performance review

| Checked | Result | Change |
| --- | --- | --- |
| Still view, AMD Radeon | 300 frames in 5 s, all the same | Drawn on demand: 0 frames. Auto-rotate still draws all the time. |
| Home page case scrolled out of view | kept turning | Stops until it is visible. |
| Graphics objects after 5, 10, 15 phone changes | constant (93 buffers, 10 textures) | none needed |
| Studio opened and closed 10 times | 1 live context, memory constant | none needed |
| Pixel ratio | already limited to 2 | none, the picture stays as sharp |
| PNG picture on large high-density screens | up to 33 megapixels, multisampled | limited to 24 megapixels; a normal window is not affected |

## Tests

`tests/viewer.test.ts` covers the states. `e2e/webgl.spec.ts` covers the app; the fault is simulated in the page so that it runs in every browser, and the tests named "real" start Chrome with graphics switched off. Results: section below.

## Results, 17 December 2026

| Browser | How | Fault | Result |
| --- | --- | --- | --- |
| Chrome 1440 px | installed browser, software drawing | simulated | 9 of 9 |
| Chrome with WebGL off; Chrome with graphics acceleration and software drawing off | installed browser | real (start options) | 2 of 2 |
| Edge | installed browser | simulated, plus the 2 real Chrome tests | 11 of 11 |
| Firefox | Playwright build | simulated | 9 of 9 |
| WebKit 26 (engine of Safari) | Playwright build for Windows | simulated | 9 of 9 |
| iPhone 15 size and touch | WebKit and Chrome | simulated | all pass |
| Chrome on an AMD Radeon | installed browser, real graphics card | none, frames counted | 300 to 0 frames on a still view |

Exported files: 12 one-piece and separate-part configurations (3 iPhones, TPU and PLA) are byte for byte the same on the old build, the new build and the new build without WebGL. Eight more are locked in the public preview in all three. No file under `engine/geometry`, `engine/camera`, `engine/assembly` or `engine/export` was changed. A picture of the studio before and after has no different pixel.

## Limits

- Not tested on a real iPhone, iPad, Mac or Android phone, and not with a real graphics driver crash; context loss was triggered with `WEBGL_lose_context`.
- Safari 14 and older has no WebGL 2 and gets the 2D editor.
- A library picture is made from the 3D view. Without it, an existing picture stays and a new design shows the placeholder.
- Text and pictures that are "visual only" (not printed) are drawn in 3D only.
- With graphics acceleration off, Chrome may draw in software. The 3D preview then works, but slowly.
