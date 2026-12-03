# Visual review

Automated screenshots and interactive checks of the **production static build**, in a real Chromium with WebGL.

```bash
npm run visual                 # build → capture → review page → ZIP
npm run visual -- --no-build   # reuse the existing ./out build
npm run visual -- -g "3D views"   # only tests whose title matches
npm run visual:report          # rebuild the review page + ZIP from the last capture
```

Output (git-ignored) in `visual-review/`:

| File | Contents |
| --- | --- |
| `index.html` | Visual review: every screenshot with a description, test results, console / asset / WebGL issues, control sweep |
| `screenshots/<group>/*.png` | 2× resolution captures |
| `results.json` | Summary: tests, issue counts and details, every operated control |
| `playwright-results.json` | Raw Playwright results |
| `diagnostics.jsonl` | Per-test console errors, page errors, failed assets, WebGL errors, notes |
| `casestudio-visual-review.zip` | All of the above |

## What is captured

- **Every page** (`/`, templates, projects, printers, materials, export, help, account, admin, 404) at desktop 1440 px, tablet 820 px and mobile 390 px, plus dark mode on desktop, as full-page screenshots.
- **Studio** in light and dark mode on desktop, tablet and mobile (with the bottom sheet open on tablet / mobile).
- **Every customisation panel**, plus the properties panel for each case region and for text and image layers.
- **3D views**: front, back, side, perspective; case-only, exploded, wireframe and print preview.
- **TPU vs PLA**: the same case in both materials (construction panel, volume-button side, power-button side).
- **Every case style** and **camera opening options**.

## What is tested

- WebGL is available (renderer recorded in the review).
- Each test fails on uncaught page errors, console errors, failed or 4xx/5xx assets (except the intentional 404 test), and WebGL errors including context loss.
- **Control sweep**: every slider, switch, option, card and select in the Style, Material, Construction and Colours panels, the text-layer editor and the case-region editors is operated. Each must change the design or view state, and the geometry must still regenerate without error.
- **Direct 3D interaction**: clicking the case back selects that region; dragging a text layer on the case moves it; undo / redo restore it; toolbar toggles change the view; saving creates a project with a thumbnail.

## How "fully rendered" is detected

For the studio, the engine must have finished generating geometry. Then the 3D canvas is sampled every 350 ms until it has real content and two consecutive samples are identical, so camera animations, lighting and shadows have settled. The auto-rotating landing hero only requires rendered content. Fonts and entrance animations are awaited on every page.

The `?debug` query parameter exposes the editor store **read-only** for these state checks. All interaction goes through the real UI.

## Browser

By default the locally installed **Google Chrome** is used (no download). WebGL runs on SwiftShader (`--use-angle=swiftshader`), so no GPU is needed. To use Playwright's bundled Chromium instead (e.g. on CI):

```bash
npx playwright install chromium
VISUAL_BROWSER=chromium npm run visual
```

Ignored console noise: `GPU stall due to ReadPixels` (a performance notice caused by reading the canvas for screenshots).

Recorded as a note, not a failure: the occasional SwiftShader `glBlitFramebuffer: Blit feedback loop` warning. The app issues no blits; it comes from Chrome resolving the antialiased canvas inside the software renderer.
