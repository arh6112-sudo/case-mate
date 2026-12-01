// `npm run visual`: production build → Playwright capture + tests → HTML review + ZIP.
// The review is generated even when tests fail, so failures can be inspected. Exit code = Playwright's.
// Pass --no-build to reuse an existing ./out build; other arguments go to Playwright (e.g. -g "3D views").
import { spawnSync } from 'node:child_process';
import { rmSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT = join(ROOT, 'visual-review');
const args = process.argv.slice(2);
const skipBuild = args.includes('--no-build');
const pwArgs = args.filter((a) => a !== '--no-build');
const run = (script, scriptArgs) => spawnSync(process.execPath, [join(ROOT, script), ...scriptArgs], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } }).status ?? 1;

if (!skipBuild) {
  console.log('▸ Building the production static site…');
  if (run('node_modules/next/dist/bin/next', ['build']) !== 0) process.exit(1);
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
console.log('▸ Capturing screenshots and running interactive tests…');
const status = run('node_modules/@playwright/test/cli.js', ['test', '-c', 'visual/playwright.config.ts', ...pwArgs]);
console.log('▸ Generating the visual review…');
run('visual/report.mjs', []);
process.exit(status);
