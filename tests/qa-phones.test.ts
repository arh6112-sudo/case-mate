/**
 * QA sweep over EVERY builtin phone: default design × {TPU 95A, PLA} × {single, separate} camera openings.
 *
 * The exported solid (exportMeshes → the same meshes STL/3MF are written from) is inspected independently with
 * tests/qa-lib.ts (mesh slicing; the product's camera code is not used for the measurement).
 *
 * INVARIANTS (must hold at every commit):
 *   - the solid is watertight, one body, no self-intersection (engine checks)
 *   - every lens / flash / sensor / mic of the profile is fully open (not covered, not obstructed)
 *   - changing the material does not move or resize camera openings (opening mask IoU TPU vs PLA ≥ 0.97)
 * TARGETS (failing on the baseline 52c1342, expected to pass after the camera-geometry correction):
 *   - NO UNINTENDED GAPS: no through-opening without hardware in the camera region (slivers where a pocket
 *     runs past a clipped surround), unless the engine reports it
 *   - NO SILENT MERGE: with separate openings, components never share one opening unless the engine reports it
 *     (camera check 'fail', a 'camera-conflicts' check that is not 'pass', or EngineResult.camera.valid === false)
 *   - NO SILENT THIN WALL: material between two distinct openings ≥ QA_MIN_WALL (0.8 mm: two 0.4 mm perimeters,
 *     minus raster tolerance), or the engine reports it the same way
 * Results for every case are written to docs/audit/<QA_REPORT or qa-phones-latest.json>.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exportMeshes, generate } from '@/engine/pipeline';
import { createDefaultDesign } from '@/data/defaults';
import { builtinPhones } from '@/data/phones';
import type { EngineResult } from '@/types/engine';
import { input, wasmP } from './helpers';
import { cameraHoles, maskIoU, type CameraHoleReport } from './qa-lib';

const QA_MIN_WALL = 0.8;
const MATERIALS = ['tpu-95a', 'pla'] as const;
const MODES = ['single', 'separate'] as const;

interface Row {
  phone: string; brand: string; material: string; mode: string;
  checks: Record<string, string>;
  engineReportsCamera: boolean;
  engineMinWall?: number;
  holes: number; covered: string[]; obstructed: CameraHoleReport['obstructed']; shared: string[][]; unintended: CameraHoleReport['unintended'];
  minWall: number | null; minWallPair: string;
}
const rows: Row[] = [];
const masks = new Map<string, CameraHoleReport['mask']>();

function engineReports(r: EngineResult) {
  const cam = r.checks.find((c) => c.id === 'camera');
  const conf = r.checks.find((c) => c.id === 'camera-conflicts');
  return cam?.status === 'fail' || (!!conf && conf.status !== 'pass') || r.camera?.valid === false;
}

describe('QA: every phone × material × camera mode', () => {
  it('generates and inspects every case', async () => {
    const wasm = await wasmP;
    for (const phone of builtinPhones) {
      for (const materialId of MATERIALS) {
        for (const mode of MODES) {
          const d = createDefaultDesign({ phoneId: phone.id, materialId });
          d.params = { ...d.params, cameraOpening: mode };
          const res = generate(wasm, input(d));
          const holes = cameraHoles(exportMeshes(wasm, input(d, 'final')).combined, phone, { mode });
          masks.set(`${phone.id}/${materialId}/${mode}`, holes.mask);
          // yield to the event loop so the runner's RPC heartbeat is answered during this long sweep
          await new Promise((r) => setTimeout(r, 0));
          rows.push({
            phone: phone.id, brand: phone.brand, material: materialId, mode,
            checks: Object.fromEntries(res.checks.filter((c) => ['watertight', 'disconnected', 'self-intersection', 'camera', 'camera-conflicts', 'camera-shape'].includes(c.id)).map((c) => [c.id, c.status])),
            engineReportsCamera: engineReports(res), engineMinWall: res.camera?.minWall,
            holes: holes.holes, covered: holes.covered, obstructed: holes.obstructed, shared: holes.shared, unintended: holes.unintended,
            minWall: Number.isFinite(holes.minWall) ? holes.minWall : null, minWallPair: holes.minWallPair,
          });
        }
      }
    }
    expect(rows.length).toBe(builtinPhones.length * MATERIALS.length * MODES.length);
  }, 1_800_000);

  it('INVARIANT: every case is a watertight single body without self-intersection', () => {
    const bad = rows.filter((r) => ['watertight', 'disconnected', 'self-intersection'].some((k) => r.checks[k] !== 'pass'));
    expect(bad.map((r) => `${r.phone}/${r.material}/${r.mode}: ${JSON.stringify(r.checks)}`)).toEqual([]);
  });

  it('INVARIANT: every camera component is fully open in the exported solid', () => {
    const bad = rows.filter((r) => r.covered.length || r.obstructed.length);
    expect(bad.map((r) => `${r.phone}/${r.material}/${r.mode}: covered ${r.covered.join(',') || '-'} obstructed ${r.obstructed.map((o) => `${o.id}(${o.clearedFraction})`).join(',') || '-'}`)).toEqual([]);
  });

  it('INVARIANT: changing the material does not move camera openings', () => {
    const bad: string[] = [];
    for (const phone of builtinPhones) for (const mode of MODES) {
      const a = masks.get(`${phone.id}/tpu-95a/${mode}`), b = masks.get(`${phone.id}/pla/${mode}`);
      if (!a || !b) continue;
      const iou = maskIoU(a, b);
      // Lead decision (docs/audit/ISSUES.md, QA-MAT-1): hardware openings are material-independent (verified exactly at
      // layout level by tests/camera-matrix.test.ts). In separate mode the raised plate is clipped to the case's outer
      // outline, which grows with the material's fit clearance, so the uncovered strip of camera pocket at the back edge
      // legitimately differs. Accepted only when the engine REPORTS the uncovered pocket ('camera-shape' review);
      // any other material-dependent change still fails.
      const reported = (m: string) => rows.find((r) => r.phone === phone.id && r.material === m && r.mode === mode)?.checks['camera-shape'] === 'review';
      if (iou < 0.97 && !(mode === 'separate' && (reported('tpu-95a') || reported('pla')))) bad.push(`${phone.id}/${mode}: IoU ${iou.toFixed(3)}`);
    }
    expect(bad).toEqual([]);
  });

  it('TARGET: no unintended through-gaps (≥ 0.1 mm²) in the camera region unless reported', () => {
    // the engine's 'camera-shape' review ("… mm² of the camera pocket is left open") counts as reported
    const bad = rows.filter((r) => r.unintended.length && !r.engineReportsCamera && (r.checks['camera-shape'] ?? 'pass') === 'pass');
    expect(bad.map((r) => `${r.phone}/${r.material}/${r.mode}: ${r.unintended.map((g) => `${g.area} mm² @${g.centroid.map((v) => v.toFixed(1))}`).join(' ; ')}`)).toEqual([]);
  });

  it('TARGET: separate openings never merge silently', () => {
    const bad = rows.filter((r) => r.mode === 'separate' && r.shared.length && !r.engineReportsCamera);
    expect(bad.map((r) => `${r.phone}/${r.material}: merged ${r.shared.map((g) => g.join('+')).join(' ; ')}`)).toEqual([]);
  });

  it(`TARGET: material between distinct openings ≥ ${QA_MIN_WALL} mm unless reported`, () => {
    const bad = rows.filter((r) => r.minWall !== null && r.minWall < QA_MIN_WALL && !r.engineReportsCamera);
    expect(bad.map((r) => `${r.phone}/${r.material}/${r.mode}: ${r.minWall} mm (${r.minWallPair})`)).toEqual([]);
  });

  afterAll(() => {
    const dir = join(__dirname, '..', 'docs', 'audit');
    mkdirSync(dir, { recursive: true });
    const summary = {
      generated: new Date().toISOString(),
      cases: rows.length,
      separateMerged: rows.filter((r) => r.mode === 'separate' && r.shared.length).length,
      separateMergedUnreported: rows.filter((r) => r.mode === 'separate' && r.shared.length && !r.engineReportsCamera).length,
      thinWallUnreported: rows.filter((r) => r.minWall !== null && r.minWall < QA_MIN_WALL && !r.engineReportsCamera).length,
      coveredOrObstructed: rows.filter((r) => r.covered.length || r.obstructed.length).length,
      unintendedGaps: rows.filter((r) => r.unintended.length).length,
      unintendedGapsUnreported: rows.filter((r) => r.unintended.length && !r.engineReportsCamera && (r.checks['camera-shape'] ?? 'pass') === 'pass').length,
    };
    writeFileSync(join(dir, process.env.QA_REPORT ?? 'qa-phones-latest.json'), JSON.stringify({ summary, rows }, null, 1));
  });
});
