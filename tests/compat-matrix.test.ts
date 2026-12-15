/**
 * Phone × material × case-style compatibility matrix (docs/compatibility). Runs only with COMPAT_MATRIX=1: it generates
 * every combination (about 20 minutes in five shards; then run scripts/compat-matrix-doc.mjs). Classes: "Computationally validated" (no failed or review check in the automated
 * geometry and mechanics checks; the notice that a part needs supports has its own column), "Experimental" (exportable, but
 * a model check is marginal, spring arms are used, or the hard lip runs around the corners, which the insertion simulation doubts),
 * "Unsupported" (export blocked or a mechanical check fails). "Physically validated" needs a recorded physical test;
 * none exists yet, so no combination gets it.
 */
import { it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import { builtinMaterials } from '@/data/materials';
import { caseStyles, defaultParams } from '@/data/case-styles';
import { shellDefaults } from '@/engine/release/eligibility';
import { generate } from '@/engine/pipeline';
import { exportBlockers } from '@/engine/validation/exportBlockers';
import { input, wasmP } from './helpers';

/** optional: COMPAT_SHARD=0/4 … 3/4 for parallel runs; each writes matrix.<n>.csv without a header */
const [SHARD, SHARDS] = (process.env.COMPAT_SHARD ?? '0/1').split('/').map(Number);
const RUN = process.env.COMPAT_MATRIX === '1';
/** combinations with a recorded physical test (docs/physical-testing/Test_results.csv); empty until a test is done */
const PHYSICALLY_TESTED = new Set<string>();

it.runIf(RUN)('writes the compatibility matrix', async () => {
  const wasm = await wasmP;
  const rows: string[][] = [];
  for (const [n, p] of builtinPhones.entries()) if (n % SHARDS === SHARD) for (const m of builtinMaterials) for (const s of caseStyles) {
    const base = createDefaultDesign({ phoneId: p.id, materialId: m.id, style: s.id });
    const d = { ...base, params: { ...defaultParams, ...s.defaults, ...shellDefaults(s.id, m.id) } };
    const r = generate(wasm, input(d));
    const blockers = exportBlockers(r);
    const mech = r.checks.filter((c) => c.group === 'mechanical');
    const failed = r.checks.filter((c) => c.status === 'fail');
    const review = r.checks.filter((c) => c.status === 'review' && c.id !== 'overhang');
    const supports = r.checks.some((c) => c.id === 'overhang' && c.status === 'review');
    const corners = r.construction.mode === 'rigid' && !r.construction.cornerRelief;
    const arms = !!r.construction.springArms?.length;
    const key = `${p.id}/${m.id}/${s.id}`;
    const cls = blockers.length || mech.some((c) => c.status === 'fail') ? 'Unsupported'
      : PHYSICALLY_TESTED.has(key) ? 'Physically validated'
      : failed.length || review.length || arms || corners ? 'Experimental' : 'Computationally validated';
    const reasons = [...failed.map((c) => c.id), ...review.map((c) => c.id), ...(arms ? ['spring-arms'] : []), ...(corners ? ['corner-lips'] : [])];
    const ins = mech.find((c) => c.id === 'mech-insertion')?.detail.match(/\((\d+)% of limit\)/)?.[1] ?? '';
    rows.push([p.id, `${p.brand} ${p.model}`, p.verification, m.id, s.id, cls, r.construction.mode, r.construction.lip, r.construction.cornerRelief ? 'ends only' : '', ins, supports ? 'yes' : 'no', [...new Set(reasons)].join(' ')]);
  }
  const dir = join(__dirname, '..', 'docs', 'compatibility');
  mkdirSync(dir, { recursive: true });
  const q = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  writeFileSync(join(dir, SHARDS > 1 ? `matrix.${SHARD}.csv` : 'matrix.csv'), [...(SHARDS > 1 ? [] : [['phone_id', 'phone', 'phone_data', 'material', 'style', 'class', 'construction', 'lip', 'lip_layout', 'insertion_%_of_limit', 'supports', 'reasons']]), ...rows].map((r) => r.map(q).join(',')).join('\n') + '\n');
}, 6 * 3600 * 1000);
