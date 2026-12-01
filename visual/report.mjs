// Builds visual-review/index.html, visual-review/results.json and the ZIP from the captured screenshots,
// the per-test diagnostics and Playwright's JSON results. Usage: node visual/report.mjs
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const OUT = join(ROOT, 'visual-review');
const ZIP_NAME = 'casestudio-visual-review.zip';
const readJsonl = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

if (!existsSync(OUT)) { console.error('No visual-review/ folder. Run `npm run visual` first.'); process.exit(1); }

// ---- screenshots (last capture of a file wins)
const shots = [...new Map(readJsonl(join(OUT, 'manifest.jsonl')).filter((s) => existsSync(join(OUT, s.file))).map((s) => [s.file, s])).values()];

// ---- test results
const tests = [];
const walk = (suite, path) => {
  for (const s of suite.suites ?? []) walk(s, [...path, s.title]);
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      const r = t.results?.[t.results.length - 1];
      tests.push({
        title: [...path, spec.title].filter((x) => x && !x.endsWith('.ts')).join(' › '),
        status: r?.status ?? 'skipped',
        durationMs: r?.duration ?? 0,
        errors: (r?.errors ?? []).map((e) => (e.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 6).join('\n')),
      });
    }
  }
};
const pwFile = join(OUT, 'playwright-results.json');
const pw = existsSync(pwFile) ? JSON.parse(readFileSync(pwFile, 'utf8')) : { suites: [] };
for (const s of pw.suites ?? []) walk(s, []);
const diagnostics = readJsonl(join(OUT, 'diagnostics.jsonl'));
const all = (k) => diagnostics.flatMap((d) => (d[k] ?? []).map((m) => ({ test: d.test, message: m })));
const issues = { consoleErrors: all('consoleErrors'), pageErrors: all('pageErrors'), failedRequests: all('failedRequests'), webglErrors: all('webglErrors') };
const env = diagnostics.find((d) => d.test.startsWith('environment'))?.notes ?? [];
const controlsNote = diagnostics.find((d) => d.test.includes('every panel control'))?.notes ?? [];
const controls = (() => { const n = controlsNote.find((x) => x.startsWith('controls: ')); try { return n ? JSON.parse(n.slice(10)) : []; } catch { return []; } })();
const passed = tests.filter((t) => t.status === 'passed').length;
const failed = tests.filter((t) => t.status !== 'passed' && t.status !== 'skipped').length;
const generatedAt = new Date().toISOString();

const summary = {
  generatedAt, environment: env,
  tests: { total: tests.length, passed, failed, list: tests },
  screenshots: shots.length,
  issues: Object.fromEntries(Object.entries(issues).map(([k, v]) => [k, v.length])),
  issueDetails: issues,
  controls: { operated: controls.filter((c) => c.result === 'ok').length, skipped: controls.filter((c) => c.result.startsWith('skip')).length, problems: controls.filter((c) => c.result !== 'ok' && !c.result.startsWith('skip')), list: controls },
};
writeFileSync(join(OUT, 'results.json'), JSON.stringify(summary, null, 2));

// ---- HTML
const GROUPS = [
  ['studio', 'Studio workspace', 'Light and dark mode on desktop, tablet and mobile.'],
  ['views', '3D views', 'Front, back, side and perspective camera views, plus the viewer modes.'],
  ['construction', 'TPU vs PLA', 'The same case in flexible TPU and rigid PLA: the material changes the physical construction.'],
  ['styles', 'Case styles', 'All six parametric case styles on the same phone.'],
  ['camera', 'Camera openings', 'Opening shapes and separate lens holes.'],
  ['panels', 'Customisation panels', 'Every category panel of the studio sidebar.'],
  ['properties', 'Properties panels', 'Context-sensitive editors for each case region and for text and image layers.'],
  ['pages-desktop', 'Pages · desktop', 'Every page at 1440 px, light and dark.'],
  ['pages-tablet', 'Pages · tablet', 'Every page at 820 px.'],
  ['pages-mobile', 'Pages · mobile', 'Every page at 390 px.'],
];
const known = new Set(GROUPS.map((g) => g[0]));
for (const s of shots) if (!known.has(s.group)) { GROUPS.push([s.group, s.group, '']); known.add(s.group); }

const issueCount = Object.values(issues).reduce((a, v) => a + v.length, 0);
const stat = (label, value, tone) => `<div class="stat ${tone}"><div class="v">${value}</div><div class="l">${esc(label)}</div></div>`;
const issueList = (title, list) => list.length
  ? `<details class="issues" open><summary>${esc(title)} (${list.length})</summary><ul>${list.slice(0, 60).map((i) => `<li><b>${esc(i.test)}</b><code>${esc(i.message)}</code></li>`).join('')}</ul></details>`
  : '';
const failedTests = tests.filter((t) => t.status !== 'passed' && t.status !== 'skipped');

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CaseStudio visual review</title>
<style>
:root{--bg:#eef0f5;--bg2:#e2e6ee;--card:rgba(255,255,255,.72);--line:rgba(15,23,42,.08);--ink:#0e1116;--ink2:#4a5160;--ink3:#8a91a0;--accent:#ff7a1a;--ok:#2fb36b;--warn:#e8a317;--bad:#e5484d;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#0b0d12;--bg2:#141821;--card:rgba(30,34,44,.7);--line:rgba(255,255,255,.08);--ink:#f3f5f9;--ink2:#b4bac6;--ink3:#737a88;color-scheme:dark}}
:root[data-theme=dark]{--bg:#0b0d12;--bg2:#141821;--card:rgba(30,34,44,.7);--line:rgba(255,255,255,.08);--ink:#f3f5f9;--ink2:#b4bac6;--ink3:#737a88;color-scheme:dark}
*{box-sizing:border-box}html,body{margin:0}
body{background:linear-gradient(180deg,var(--bg),var(--bg2)) fixed;color:var(--ink);font:15px/1.5 -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1280px;margin:0 auto;padding:40px 24px 80px}
h1{font-size:34px;letter-spacing:-.02em;margin:0}h2{font-size:22px;letter-spacing:-.01em;margin:0}
.sub{color:var(--ink2);margin:6px 0 0}.muted{color:var(--ink3);font-size:13px}
.glass{background:var(--card);border:1px solid var(--line);border-radius:20px;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:28px 0}
.stat{padding:16px 18px}.stat .v{font-size:26px;font-weight:650;font-variant-numeric:tabular-nums}.stat .l{color:var(--ink2);font-size:13px}
.stat.ok .v{color:var(--ok)}.stat.bad .v{color:var(--bad)}.stat.warn .v{color:var(--warn)}
.env{padding:14px 18px;font-size:13px;color:var(--ink2)}.env div{margin:2px 0}
nav.toc{position:sticky;top:0;z-index:5;display:flex;gap:6px;overflow-x:auto;padding:12px 0;margin:8px 0 16px;background:linear-gradient(var(--bg) 70%,transparent)}
nav.toc a{flex:none;padding:6px 12px;border-radius:999px;background:var(--card);border:1px solid var(--line);color:var(--ink2);text-decoration:none;font-size:13px}
nav.toc a:hover{color:var(--ink)}
section{margin-top:44px}section>header{margin-bottom:16px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}
.grid.narrow{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
figure{margin:0;overflow:hidden;display:flex;flex-direction:column}
figure button{all:unset;cursor:zoom-in;display:block;background:var(--bg2);aspect-ratio:16/10;overflow:hidden}
figure.tall button{aspect-ratio:9/16}
figure img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block}
figure.contain img{object-fit:contain}
figcaption{padding:12px 14px 14px}figcaption b{display:block;font-size:14px}figcaption p{margin:4px 0 8px;color:var(--ink2);font-size:13px}
.tags{display:flex;flex-wrap:wrap;gap:4px}.tag{font-size:11px;padding:2px 8px;border-radius:999px;background:var(--bg2);color:var(--ink3)}
.issues{margin:10px 0;padding:12px 16px}.issues summary{cursor:pointer;font-weight:600}.issues ul{margin:8px 0 0;padding-left:18px}.issues li{margin:6px 0;font-size:13px}
.issues code{display:block;white-space:pre-wrap;word-break:break-word;color:var(--ink2);font-size:12px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{padding:8px 10px;border-top:1px solid var(--line);text-align:left;vertical-align:top}
.pill{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:600}.pill.passed{background:color-mix(in srgb,var(--ok) 18%,transparent);color:var(--ok)}
.pill.failed,.pill.timedOut,.pill.interrupted{background:color-mix(in srgb,var(--bad) 18%,transparent);color:var(--bad)}
dialog{border:none;padding:0;max-width:96vw;max-height:94vh;background:transparent}dialog::backdrop{background:rgba(5,6,10,.82)}
dialog img{max-width:96vw;max-height:86vh;display:block;border-radius:12px}dialog p{color:#e9ecf2;margin:10px 4px 0;font-size:14px}
.theme{position:fixed;right:18px;top:18px;z-index:10}.theme button{all:unset;cursor:pointer;padding:6px 12px;border-radius:999px;background:var(--card);border:1px solid var(--line);font-size:13px}
@media (max-width:640px){.wrap{padding:24px 16px 60px}h1{font-size:26px}.grid{grid-template-columns:1fr}}
</style></head>
<body>
<div class="theme"><button id="theme" type="button">Theme</button></div>
<div class="wrap">
  <h1>CaseStudio visual review</h1>
  <p class="sub">Production static build captured in a real Chromium with WebGL. Generated ${esc(generatedAt.replace('T', ' ').slice(0, 16))} UTC · regenerate with <code>npm run visual</code>.</p>
  <div class="stats">
    ${stat('tests passed', `${passed}/${tests.length}`, failed ? 'bad' : 'ok')}
    ${stat('screenshots', shots.length, '')}
    ${stat('controls operated', summary.controls.operated, summary.controls.problems.length ? 'bad' : 'ok')}
    ${stat('console / page errors', issues.consoleErrors.length + issues.pageErrors.length, issues.consoleErrors.length + issues.pageErrors.length ? 'bad' : 'ok')}
    ${stat('failed assets', issues.failedRequests.length, issues.failedRequests.length ? 'bad' : 'ok')}
    ${stat('WebGL errors', issues.webglErrors.length, issues.webglErrors.length ? 'bad' : 'ok')}
  </div>
  ${env.length ? `<div class="glass env">${env.map((e) => `<div>${esc(e)}</div>`).join('')}</div>` : ''}
  ${failedTests.length ? `<details class="glass issues" open><summary>Failed tests (${failedTests.length})</summary><ul>${failedTests.map((t) => `<li><b>${esc(t.title)}</b><code>${esc(t.errors.join('\n'))}</code></li>`).join('')}</ul></details>` : ''}
  ${issueCount ? `<div class="glass" style="padding:4px 0">${issueList('Console errors', issues.consoleErrors)}${issueList('Uncaught page errors', issues.pageErrors)}${issueList('Failed assets', issues.failedRequests)}${issueList('WebGL errors', issues.webglErrors)}</div>` : ''}
  <nav class="toc">${GROUPS.filter(([g]) => shots.some((s) => s.group === g)).map(([g, t]) => `<a href="#${g}">${esc(t)}</a>`).join('')}<a href="#tests">Test results</a></nav>
  ${GROUPS.map(([g, title, blurb]) => {
    const list = shots.filter((s) => s.group === g);
    if (!list.length) return '';
    const narrow = g === 'panels' || g === 'properties' || g === 'pages-mobile';
    return `<section id="${g}"><header><h2>${esc(title)}</h2><p class="sub">${esc(blurb)}</p></header>
    <div class="grid${narrow ? ' narrow' : ''}">${list.map((s) => `<figure class="glass${narrow ? ' tall contain' : ''}">
      <button type="button" data-full="${esc(s.file)}" data-caption="${esc(`${s.title}: ${s.description}`)}"><img loading="lazy" src="${esc(s.file)}" alt="${esc(s.title)}"></button>
      <figcaption><b>${esc(s.title)}</b><p>${esc(s.description)}</p><div class="tags"><span class="tag">${esc(s.viewport)}</span><span class="tag">${esc(s.theme)}</span><span class="tag">@${esc(s.scale)}x</span></div></figcaption>
    </figure>`).join('')}</div></section>`;
  }).join('')}
  <section id="tests"><header><h2>Test results</h2><p class="sub">Every test also checks console errors, uncaught exceptions, failed assets and WebGL errors.</p></header>
    <div class="glass" style="padding:6px 8px"><table><thead><tr><th>Test</th><th>Status</th><th>Time</th></tr></thead><tbody>
    ${tests.map((t) => `<tr><td>${esc(t.title)}${t.errors.length ? `<code style="display:block;color:var(--ink3);white-space:pre-wrap;font-size:12px">${esc(t.errors[0])}</code>` : ''}</td><td><span class="pill ${esc(t.status)}">${esc(t.status)}</span></td><td class="muted">${(t.durationMs / 1000).toFixed(1)} s</td></tr>`).join('')}
    </tbody></table></div>
    ${controls.length ? `<details class="glass issues"><summary>Interactive controls (${summary.controls.operated} operated, ${summary.controls.skipped} skipped)</summary><table>${controls.map((c) => `<tr><td>${esc(c.context)}</td><td>${esc(c.label)}</td><td class="muted">${esc(c.result)}</td></tr>`).join('')}</table></details>` : ''}
  </section>
</div>
<dialog id="viewer"><img alt=""><p></p></dialog>
<script>
const v=document.getElementById('viewer');
document.addEventListener('click',e=>{const b=e.target.closest('[data-full]');if(b){v.querySelector('img').src=b.dataset.full;v.querySelector('p').textContent=b.dataset.caption;v.showModal();}else if(e.target===v||e.target.closest('dialog')){v.close();}});
const t=document.getElementById('theme');let theme=null;try{theme=localStorage.getItem('vr-theme')}catch(e){}
const apply=()=>{if(theme)document.documentElement.dataset.theme=theme;else delete document.documentElement.dataset.theme;t.textContent=theme?theme[0].toUpperCase()+theme.slice(1):'System'};
t.onclick=()=>{theme=theme===null?'light':theme==='light'?'dark':null;try{theme?localStorage.setItem('vr-theme',theme):localStorage.removeItem('vr-theme')}catch(e){}apply()};apply();
</script>
</body></html>`;
writeFileSync(join(OUT, 'index.html'), html);

// ---- ZIP (screenshots + review page + results)
const files = {};
const add = (abs) => { files[relative(OUT, abs).split(sep).join('/')] = [readFileSync(abs), { level: abs.endsWith('.png') ? 0 : 6 }]; };
const addDir = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) addDir(p); else add(p); } };
if (existsSync(join(OUT, 'screenshots'))) addDir(join(OUT, 'screenshots'));
for (const f of ['index.html', 'results.json', 'playwright-results.json', 'diagnostics.jsonl', 'manifest.jsonl']) if (existsSync(join(OUT, f))) add(join(OUT, f));
writeFileSync(join(OUT, ZIP_NAME), zipSync(files));

console.log(`Visual review: ${shots.length} screenshots, ${passed}/${tests.length} tests passed, ${issueCount} issues.`);
console.log(`  ${join(OUT, 'index.html')}\n  ${join(OUT, ZIP_NAME)}`);
