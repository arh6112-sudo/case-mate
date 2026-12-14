# CASEVO

Design your own 3D-printable phone case in the browser: pick a phone, a style, colours, a pattern and a material, see the case in real-time 3D, and (from the official launch) export STL / multicolour 3MF that reflects the real, material-dependent geometry. (The code base was called CaseStudio; internal storage keys keep that name so saved work survives.)

## Releases

Features open in the order of the crowdfunding plan. **The public site is a preview** until an administrator authorizes the launch: designing works, exports, sharing and purchases do not. How releases work, what is open, the feature inventory and the decisions still open for the owner: [docs/release/README.md](docs/release/README.md).

- Production builds: leave `NEXT_PUBLIC_RELEASE_STAGE` unset (the server decides; without a server the site is the preview).
- QA builds: `NEXT_PUBLIC_RELEASE_STAGE=internal` unlocks everything implemented, `0`–`10` fixes a stage.
- `node scripts/release-inventory.mjs` regenerates docs/release/FEATURE-INVENTORY.md and MATRIX.md from the registry.

> The phone sets the dimensions, the material sets the construction, the printer sets the manufacturing limits, the user sets the design.

## Quick start

Requires Node.js 20+.

```bash
npm install          # also copies manifold.wasm and font files into public/ (scripts/copy-assets.mjs)
npm run dev          # http://localhost:3000
```

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Static production build to `out/` / local preview of it |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: geometry (every phone, flexible + rigid), construction, features, export, store, WASM memory, and a sweep proving every control changes the output (~2 min) |
| `npm run check` | typecheck + tests + build |
| `npm run assets` | Re-copy WASM/fonts into `public/` |
| `npm run visual` | Visual review: Playwright screenshots of every page, panel, view, style and layout, interactive-control and console/asset/WebGL checks, an HTML review page and a ZIP in `visual-review/` (see [visual/README.md](visual/README.md)) |

### Local mode vs. cloud mode

Out of the box everything runs in the browser: projects, autosave and custom profiles live in `localStorage`, and no account is needed. To enable accounts and cloud projects, copy `.env.example` to `.env.local`, create a Supabase project, run `supabase/migrations/001_projects.sql`, enable the email (magic-link) provider and fill in `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`. When signed in, Save writes to the `projects` table (row-level security restricts rows to their owner); otherwise it falls back to local storage.

## Deploying (Cloudflare)

The app is a fully static site (`output: 'export'`): all 3D rendering, geometry and file export happen in the browser. `npm run build` writes `out/`, and `wrangler.jsonc` tells Cloudflare Workers to serve that folder as static assets. In Cloudflare (Workers & Pages → your project → Settings → Build) use build command `npm run build` and deploy command `npx wrangler deploy`. Any static host (Cloudflare, Netlify, GitHub Pages, Vercel) can serve `out/`.

## What's in it

**Pages:** landing (`/`), studio (`/studio`), templates, my projects, printer library, material library, export center, account, help center, admin.

**Studio:** top bar (name, undo/redo, save, export), category rail and panels on the left, the 3D viewport in the centre, a context-sensitive properties panel on the right, a floating view toolbar and a status bar. Below the `lg` breakpoint the panels become a bottom sheet.

- **Phones:** 92 models across Apple (iPhone 11 to iPhone 17 Pro Max, Air, SE), Samsung (Galaxy S21 to S26 incl. Ultra/Edge/FE, A-series), Google (Pixel 7 to 10 Pro XL), Xiaomi / Redmi, OnePlus, Motorola and Sony. Body width, height and depth follow the manufacturers' published specifications. Changing the phone regenerates the case.
- **Styles:** slim, rugged, bumper, lattice, magnetic and designer, all parametric (wall, back, corners, lips, camera ring, edge shape, grip, patterns, textures).
- **Camera opening:** one opening in a chosen shape (fitted, rectangle, square, circle, pill, triangle, hexagon, with corner rounding) or separate holes per lens. Every shape is sized to enclose the camera island plus clearance; with separate lenses the island sits in an inner pocket under an automatic raised surround. Shapes too large for the back are trimmed at its edge, and the checks say so.
- **Material-aware construction:** flexible materials get closed button covers and a continuous lip. Rigid ones (PLA, ABS, ASA; PETG and PA are semi-rigid and use rigid mode) automatically get open button sections, an interrupted lip, a removal notch and local reinforcement. Everything can be overridden and edited, including by clicking the orange relief area in 3D.
- **Direct 3D editing:** click the back, sidewall, lip, port edge, camera ring, buttons or relief to edit that region. Click or drag text and image layers on the case back. Hover highlights editable parts.
- **Text:** six bundled OFL fonts with search, weights, size in mm, alignment, letter and line spacing, rotation, horizontal/vertical/curved orientation, colour, and engrave / emboss / inlay / visual mode with depth. Thin strokes are flagged against the nozzle size.
- **Images:** PNG/JPG/WebP/SVG upload and drag-and-drop, width, rotation, crop, background removal, threshold, and conversion to a silhouette, stepped relief or multicolour regions, printed as engrave / emboss / inlay. Opacity affects the preview only.
- **Viewer:** orbit, zoom, pan, camera presets, auto-rotate, case-only, exploded, wireframe, print preview (printable parts only, simulated layer lines), toggle for helpers, focus/fullscreen mode, PBR materials, a local studio environment and contact shadows.
- **Validation (re-run on every change):** watertightness, self-intersection, disconnected bodies, build volume, wall and floor thickness, camera clearance, material/printer compatibility, multicolour capacity, minimum feature size (morphological opening with the extrusion width), layer/opening conflicts, overhangs, plus mechanical checks (insertion strain, cracking risk, removal, retention, lip, relief access, stress near openings, sidewall integrity, button access, tolerances). Some checks offer one-click fixes. Every check states whether it was computed from the mesh, estimated by a model, or taken from profile data.
- **Export:** 3MF (one object per filament colour), binary STL, OBJ+MTL, GLB (visual only), PNG render, and a project file (`.casestudio.json`) that can be re-imported. Final-quality geometry is regenerated at export time in millimetres. There is no G-code generation by design.
- **Engineering:** undo/redo with slider coalescing, debounced autosave and session restore, keyboard shortcuts (see Help), light/dark/system themes.

### New in 2.0

- **Workspace:** Basic and Advanced Engineering modes, grouped and scrollable category rail, resizable panel, numeric entry and reset next to every slider, collapsible sections, a status bar that collapses by priority instead of overflowing, and a version history dialog.
- **Precision Fit:** per-side X / Y / Z clearance on top of the material recommendation, printer XY compensation, shrinkage override, screen and lens protector allowances, and per-side vs total clearance shown side by side.
- **Calibration prints:** corner, buttons/relief, port, camera and lip coupons cut from the real case at several clearances. Export as 3MF or STL, record test results and apply the best offset. See [docs/CALIBRATION.md](docs/CALIBRATION.md).
- **Patterns:** 16 procedural patterns (honeycomb, hexagonal, diamond, wave, Voronoi, grid, ripple, dot matrix, ribbed, striped, Kumiko, topographic, gyroid-inspired, carbon-fibre-inspired, Art Deco fan, geometric) with scale, line width, rotation, depth, border and seed. They can be engraved, embossed or inlaid, and web patterns can also be perforated.
- **Shapes and QR codes:** 10 shape types (filled or outline) and QR codes (link, text, contact, Wi-Fi) as real geometry. QR codes get a module-size check, a reserved quiet zone, and a digital decode test of the generated code.
- **Inspection:** cross-section planes with cut caps, point-to-point measurement, approximate overhang and phone-gap heatmaps, a transparent phone, an orthographic camera, more view presets, a reference grid, six lighting environments with exposure, and rim lighting so dark cases stay visible.
- **Finishes (preview only):** matte, satin, glossy, silk, metallic, marble, translucent.
- **Phones:** three verification levels (demonstration / dimension-verified / print-tested), a phone library page and a custom phone editor (`/phones/new`) with a measuring guide, plausibility checks, live drawings, a live 3D preview and JSON import/export.
- **Cost:** filament grams and length, material, electricity, machine, labour and failure allowance. The figure is a solid-model upper bound unless you enter the slicer's weight; there are no time-based costs unless you enter a print time.
- **Accessories:** lanyard tab (flat loop that prints without supports) and wrist-strap slots, both as real geometry. Slots that would collide with the camera or other openings are refused with a warning.
- **Project files:** schema v2 with automatic migration of v1 projects.

### Camera geometry and 2D engineering drawing (project schema v3)

- **Camera openings from the hardware.** Each camera component (lens, flash, sensor, microphone, module) gets its own opening, sized from the phone profile plus clearance. Openings are never silently merged. Each layout is checked for opening overlap, minimum wall between openings (two extrusion lines, 0.9 mm with a 0.4 mm nozzle), surround overlap, back edge, keep-out zones and enclosure. Shapes and modes that cannot be built on the selected phone are disabled, and the reason is shown. Openings can be adjusted globally or one by one (size, offset, shape, rotation, corner radius, protection ring), or combined on purpose. Edits that would create a conflict are rejected, so the previous valid design is kept. See [docs/CAMERA-GEOMETRY.md](docs/CAMERA-GEOMETRY.md).
- **3D / 2D / Split workspace.** The 2D view projects the same printable meshes that STL/3MF are written from. Available views:
  - front, back, left, right, top, bottom and isometric, plus all views at once;
  - sections with hatching, and detail views;
  - first- or third-angle projection;
  - hidden lines.
- **Dimensions.** Driving dimensions can be edited by clicking them. The edit goes through the same validated design state as the panels, and undo and redo work. Reference dimensions, such as phone hardware or derived values, are read-only and say why. Selection is shared between 2D, 3D and the properties panel.
- **Drawing export:** PDF, SVG, DXF and PNG, with a title block and scale.
- **No stale or broken exports.** STL/3MF export waits for the geometry that matches the current design. It is blocked while critical errors exist: not watertight, self-intersection, camera conflicts, or floor.
- **Projects:** schema v3. v1 and v2 projects are migrated automatically.

**Export paywall (optional):** 1,50 € per design, 10 €/month or 100 €/year with Stripe and Supabase accounts. It is off until `NEXT_PUBLIC_PAYWALL=on`; see [docs/PAYMENTS.md](docs/PAYMENTS.md).

Tests: `npm test` runs the Vitest suite. It includes an all-phone camera matrix that measures wall thickness independently of the engine, and a mesh-level QA sweep across all phones. For the browser suites (Playwright), see [e2e/README.md](e2e/README.md).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together and [docs/CASESTUDIO-2.0-REPORT.md](docs/CASESTUDIO-2.0-REPORT.md) for the status of every requirement in the 2.0 specification.

## Honest status: unfinished and unverified

- **Phone data.** No profile is print-tested. **26 iPhones (12 to 17 family, Air, 16e, SE) are dimension-verified:** body, camera island/plateau, lenses, flash, sensors, buttons, port and acoustic holes come from Apple's official dimensional drawings (links in each profile); corner and edge radii are still estimates. The iPhone 11 family (no published drawing) and **all 63 Android phones are demonstration profiles**: body size from the manufacturer's specifications, camera *structure* (island or separate rings, lens count and arrangement, flash/laser/periscope outside the island) from the product design, but lens/flash/button/port *positions* estimated, because Samsung, Google, Xiaomi, OnePlus, Motorola and Sony publish no dimensioned drawings. Measure your phone (custom phone editor) or print the camera calibration coupon before trusting those positions. Foldables are not supported.
- **Mechanical checks are models, not physics.** Insertion strain, retention and cracking risk are simplified estimates from material data.
- **Material and printer values are typical datasheet ranges**, not tied to a specific filament brand.
- **Admin is local only.** Custom phones, printers and materials are validated with the engine schemas but stored per browser. There is no server-side admin role or shared database for profiles yet.
- **OpenCascade.js is not used.** All solid modelling runs on Manifold (exact, robust booleans, guaranteed-manifold output), which covers the current feature set. B-rep/STEP workflows would need OpenCascade later.
- **Tests:** unit and geometry tests run in Vitest (Node, the same engine code as the worker). Browser-level checks run in the Playwright visual review (`npm run visual`). They use emulated desktop, tablet and phone viewports; physical devices have not been tested.
- **Not physically tested in 2.0 either.** Calibration coupons, Precision Fit and QR codes are implemented and tested in software only. See [docs/PHYSICAL-VALIDATION.md](docs/PHYSICAL-VALIDATION.md).
- **Heatmaps are indicators**, not simulations: overhang uses face normals, and the phone gap uses a rounded-box model of the phone without camera bump or buttons. There is no wall-thickness heatmap or FEA.
- **Topographic and Art Deco patterns** are sampled and take about 4–7 s to regenerate.
- **Version history and calibration records** are stored in this browser only.
- **Lens positions** for separate lens holes are estimated from each camera island's shape (profiles can specify exact lenses). Check them against your phone before printing.
- **Separate camera holes are often unavailable.** Many phones' lenses sit too close together to leave the minimum printable wall between separate openings. The app reports this and disables the mode instead of producing thin walls or merged holes.
- **In separate mode the uncovered camera pocket depends slightly on the material.** The openings themselves never change with material, but the raised plate is clipped to the case outline, which grows with the fit clearance. This is reported as a camera-shape review (docs/audit/ISSUES.md, QA-MAT-1).
- **The 2D drawing is computed, not checked against a real phone.** Hidden lines come from a sampled depth buffer, so very short hidden segments can be missing or slightly misplaced. PDF scale has been checked in the file, not on paper: verify the scale bar after printing. Button and port dimensions are read-only reference dimensions in this version.
- **Background removal** is a border flood-fill, not ML segmentation. It works for logos and plain backgrounds, not for complex photos.
- **Curved/vertical text in "visual" mode** is previewed approximately. Printed modes (engrave/emboss/inlay) use the exact engine geometry.
