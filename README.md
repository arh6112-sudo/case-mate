# CASEVO

Design a 3D-printable phone case in your browser.

**[Open the live preview](https://case-mate.arh6112.workers.dev)**: no installation and no account needed.

![The CASEVO studio with a case for the iPhone 15](docs/release/screenshots/after/studio-light.png)

Pick a phone, a style, a material, colours and a pattern. The case is rebuilt as real, printable geometry after every change, not just as a picture. The material decides how it is built: flexible TPU gets a closed frame and button covers, stiffer PLA and PETG get button openings and a lip they can flex around.

## What you can do today

The website is a **free public preview**. You can design cases, save them and download the files, without an account or a payment. An account is optional.

| | In the preview |
| --- | --- |
| **Phones** | 12: iPhone 17 Pro Max, 17 Pro, 17, Air, 16 Pro Max, 16 Pro, 16, 15 Pro, 15 and 14; Galaxy S26 Ultra and S25 Ultra |
| **Custom phones** | Any other phone, from your own measurements: body, corners, up to five camera islands (also oval or turned), buttons and ports on every side, with a measuring guide. The fit is not verified |
| **Dimensions** | Wall and back thickness, edges, camera protection, clearances and part sizes, open while the website is in development |
| **Fit tests** | Small test pieces cut from your own case (corner, wall clearance, lip, camera, buttons, port) in several clearances |
| **Styles** | Slim, Rugged, Bumper, Lattice, Designer |
| **Materials** | PLA, PETG, TPU, ABS, ASA, nylon |
| **Patterns** | Honeycomb, Voronoi, waves, ripple, topographic, diamond, printed flush with the back |
| **Textures** | Ribbed, dotted, knurled, or smooth |
| **Colours** | Any colour for the case and its accents, with preview finishes |
| **Material per part** | Each separate part in its own material and colour, with the gap, print settings, print jobs and warnings that follow from it. Calculated, not tested on prints |
| **Separate parts** | The camera contours as their own parts, each in its own colour and material, assembled or exploded |
| **2D drawing** | Seven views with dimensions, in 2D or side by side with 3D. Fit, camera, button and port openings can be edited in the drawing. On a custom phone, camera parts, buttons and openings can also be dragged |
| **Checks** | Every change is checked for closed geometry, thin walls, camera clearance and how well the case holds the phone |
| **Downloads** | STL, multicolour 3MF, a ZIP with every part and an assembly guide, OBJ, GLB, PNG, and drawings as PDF, SVG, DXF or PNG. Files for printing are open for the 10 iPhones |
| **Saving** | Autosave and projects in your browser. With a free account, your designs save online and open on every device |

It works on desktop and phone screens, in light and dark mode.

| Separate parts | 2D drawing |
| --- | --- |
| ![A case split into a body and a camera contour](docs/release/screenshots/after/parts-exploded.png) | ![Seven dimensioned views of a case](docs/release/screenshots/after/drawing-2d-edited.png) |

## What comes next

Features open in the order of the crowdfunding plan. The full list is on the [roadmap page](https://case-mate.arh6112.workers.dev/roadmap).

| Goal | What opens |
| --- | --- |
| Official launch, $5,000 | 30+ phones |
| $7,000 | 20 more phones, wall and back thickness, edge forms, camera protection shapes |
| $10,000 | Photos, logos and text |
| $15,000 | iPads and Galaxy tablets |
| $18,000 | 20 more phones, engraving and embossing |
| $22,000 and above | Accessories, AI guidance, slicer integration, premium surface effects, AI design |

Nothing is for sale yet. The pricing page shows the planned prices; purchases are switched off.

## Good to know

- **No case has been printed and tried on a phone yet.** All checks are calculations.
- The 10 iPhones in the preview use Apple's official dimensional drawings. The two Galaxy phones are measured from Samsung's accessory drawings and are not print-tested yet; their print files are available since 2026-12-19.
- PLA is too stiff to hold the very thin iPhone Air. The studio says so; choose TPU or PETG.

---

## For developers

The site is fully static: Next.js, React and Three.js for the interface, and [Manifold](https://github.com/elalish/manifold) in a web worker for the solid geometry. There is no server-side rendering or geometry.

Requires Node.js 20 or newer.

```bash
npm install     # also copies the geometry kernel and fonts into public/
npm run dev     # http://localhost:3000
```

| Command | Purpose |
| --- | --- |
| `npm run build`, then `npm start` | Production build in `out/`, and a local server for it |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit and geometry tests (several minutes) |
| `npm run check` | Type check, tests and build |

Browser tests: [e2e/README.md](e2e/README.md).

**Accounts and cloud projects** are optional. Without configuration everything runs and saves in the browser. With `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (see `.env.example`) and the setup in [docs/ACCOUNTS.md](docs/ACCOUNTS.md), designs save to the account.

**Releases.** The code contains more than the website shows: 92 phone profiles, text and images, engraving, calibration prints and more. What visitors get is controlled per feature.

- Leave `NEXT_PUBLIC_RELEASE_STAGE` unset for the public preview.
- `NEXT_PUBLIC_RELEASE_STAGE=internal` unlocks everything for development; `0` to `10` fixes one stage.

**Deployment.** Cloudflare builds and publishes every push to `main`. Steps, and how to go back: [docs/release/DEPLOYMENT.md](docs/release/DEPLOYMENT.md).

**Accounts (optional).** Without configuration everything stays in the browser. For a Supabase project, copy `.env.example` to `.env.local` and fill it in.

| Document | Contents |
| --- | --- |
| [docs/release/README.md](docs/release/README.md) | How releases work, feature list, open decisions |
| [docs/release/LAUNCH-READINESS.md](docs/release/LAUNCH-READINESS.md) | What is ready and what is missing |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the code fits together |
| [docs/EXPORTS.md](docs/EXPORTS.md) | File formats and who may download |
| [docs/CAMERA-GEOMETRY.md](docs/CAMERA-GEOMETRY.md) | Camera openings |
| [docs/MULTIPART.md](docs/MULTIPART.md) | Cases made of separate parts |
| [docs/PHONE-DATA.md](docs/PHONE-DATA.md) | Where the phone dimensions come from |
| [docs/PHYSICAL-VALIDATION.md](docs/PHYSICAL-VALIDATION.md) | What still has to be tested in print |

The project was first called CaseStudio. Some internal names keep that, so saved work survives.
