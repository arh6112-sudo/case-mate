# CaseStudio

Parametric, material-aware, 3D-printable phone case designer. Pick a phone, a material and (optionally) a printer, customise the case on a live 3D model, and export STL / 3MF that reflects the real, material-dependent geometry.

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

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together.

## Honest status: unfinished and unverified

- **No phone profile is physically verified.** All 92 are *demonstration* profiles. Body width/height/depth follow published manufacturer specifications (the newest models were cross-checked against current spec listings; the base Pixel 10 is assumed to match the Pixel 10 Pro). Corner radii, camera geometry, button and port positions are estimates from each brand's typical layout. Nothing has been fit-tested. Print a test case before trusting fit, retention or removal. Foldables are not supported. Add or correct models in Admin → Phones or `data/phones/`.
- **Mechanical checks are models, not physics.** Insertion strain, retention and cracking risk are simplified estimates from material data.
- **Material and printer values are typical datasheet ranges**, not tied to a specific filament brand.
- **Admin is local only.** Custom phones, printers and materials are validated with the engine schemas but stored per browser. There is no server-side admin role or shared database for profiles yet.
- **OpenCascade.js is not used.** All solid modelling runs on Manifold (exact, robust booleans, guaranteed-manifold output), which covers the current feature set. B-rep/STEP workflows would need OpenCascade later.
- **Tests:** unit and geometry tests run in Vitest (Node, the same engine code as the worker). Browser-level checks run in the Playwright visual review (`npm run visual`). They use emulated desktop, tablet and phone viewports; physical devices have not been tested.
- **Lens positions** for separate lens holes are estimated from each camera island's shape (profiles can specify exact lenses). Check them against your phone before printing.
- **Background removal** is a border flood-fill, not ML segmentation. It works for logos and plain backgrounds, not for complex photos.
- **Curved/vertical text in "visual" mode** is previewed approximately. Printed modes (engrave/emboss/inlay) use the exact engine geometry.
