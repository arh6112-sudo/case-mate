# QA suites

All commands run from the repository root with Node on the PATH (`export PATH="/c/Program Files/nodejs:$PATH"` on this machine).

| Suite | Command | What it checks |
| --- | --- | --- |
| Export validator (CLI) | `node scripts/validate-mesh.mjs file.stl file.3mf [--json]` | Independent STL / 3MF checks (no product imports). Checks closed 2-manifold, orientation, degenerate triangles, positive volume, bodies and bbox. Exit 0 = pass. |
| Export QA (Node) | `node node_modules/vitest/vitest.mjs run tests/qa-export.test.ts` | The engine writes STL/3MF bytes exactly like the download, and the validator checks them. Also checks that a parameter change reaches the file and camera holes in the exported solid. |
| Phone sweep (Node, ~4 min) | `node node_modules/vitest/vitest.mjs run tests/qa-phones.test.ts` | Every builtin phone × {TPU, PLA} × {single, separate}. Mesh-based camera opening inspection (`tests/qa-lib.ts`). Writes `docs/audit/qa-phones-latest.json`, or the name in `QA_REPORT`. |
| Browser audit | `node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local -g audit` | Real Chrome + WebGL against `./out`, served on :4320. Uses the phone picker, camera modes, all shapes, clearance/protector and materials, and checks downloaded STL/3MF. Also runs undo/redo, text, autosave reload, dark and mobile. Writes `docs/audit/browser-audit-<project>.json` + screenshots. |
| Live audit | `E2E_LIVE=1 node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=live -g audit` | Same audit against the deployed site (`E2E_LIVE_URL` to override). |
| Feature e2e | `node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=local -g "workspace|camera editing"` | 2D viewer, dimension editing, sync, drawing exports and camera editing. Written against the test ids in `docs/CONTRACT.md`. |
| Preview | `E2E_RELEASE=preview … -c e2e/playwright.config.ts --project=local preview.spec exports.spec` | The public preview, and every download saved to disk, opened and checked. |
| WebGL | `E2E_RELEASE=preview … --project=local webgl.spec` (other browsers: `-c e2e/browsers.config.ts --project=firefox`) | Studio without a 3D preview, failed renderer, lost and restored graphics context, same files with and without WebGL. See docs/WEBGL.md. |
| Accounts | `E2E_RELEASE=accounts … --project=local accounts.spec` | Sign-up, sign-in, reset, saving, offline, conflicts, copying, isolation. Needs a build with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:4399 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon`; `e2e/supabase-stub.mjs` starts by itself. |

Build first: `node node_modules/next/dist/bin/next build`. Set `E2E_PORT` to use another port, and `E2E_NO_SERVER=1` to reuse a server you started yourself.

Waiting rule: geometry assertions wait for `geometryRevision === designRevision` and status `idle` (`e2e/helpers.ts › waitGeometry`). Drawing assertions also wait for `drawing-workspace[data-geometry-revision]` to match, so a test never reads stale geometry.

Invariants vs targets: tests named `INVARIANT` must pass at every commit. Tests named `TARGET` describe the corrected camera behaviour; they fail on the baseline (`52c1342`) by design and must pass after integration.
