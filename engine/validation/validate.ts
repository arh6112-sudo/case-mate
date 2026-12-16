/**
 * Printability validation: geometry checks on the generated mesh + profile-driven manufacturing checks.
 * Each check states its basis (geometry / model / profile). Nothing here is physical verification.
 */
import type { Design } from '@/types/design';
import type { MaterialProfile, PhoneProfile, PrinterProfile } from '@/types/profiles';
import type { Check, GeometryStats, ResolvedConstruction } from '@/types/engine';
import type { Dimensions } from '@/engine/geometry/construction';
import type { CaseBuild } from '@/engine/geometry/case';
import { cameraTop } from '@/engine/geometry/camera';

export interface ValidationInput {
  design: Design;
  phone: PhoneProfile;
  material: MaterialProfile;
  printer: PrinterProfile | null;
  dims: Dimensions;
  construction: ResolvedConstruction;
  build: CaseBuild;
  stats: GeometryStats;
  status: string;
  watertight: { ok: boolean; openEdges: number; nonManifoldEdges: number; at?: [number, number, number] };
  /** morphological-opening loss per layer, computed in the pipeline */
  featureLoss: Record<string, number>;
  colorCount: number;
}

export function validate(v: ValidationInput): Check[] {
  const { design, phone, material, printer, dims, stats, build } = v;
  const checks: Check[] = [];
  const nozzle = printer?.nozzle ?? 0.4;
  const line = nozzle * 1.125;

  checks.push({
    id: 'profile', group: 'geometry', basis: 'profile',
    label: 'Phone dimensional profile',
    status: phone.verification === 'demonstration' ? 'info' : 'pass',
    detail: phone.verification === 'print-tested'
      ? 'Print-tested profile: documented fit tests exist for a specific printer/material/style configuration. Other configurations are not covered by those tests.'
      : phone.verification === 'dimension-verified'
        ? 'Dimension-verified profile (measurements or mechanical documentation). It has not been print-tested for this configuration.'
        : `${phone.custom ? 'Custom profile entered by a user' : 'Demonstration profile: overall size from published specs, feature positions estimated'}. Print a calibration piece or test fit before relying on it.`,
  });

  checks.push({
    id: 'watertight', group: 'geometry', basis: 'geometry',
    label: 'Watertight geometry',
    status: v.status === 'NoError' && v.watertight.ok ? 'pass' : 'fail',
    detail: v.watertight.ok ? `Closed 2-manifold mesh (${stats.triangles.toLocaleString()} triangles, genus ${stats.genus}).` : `${v.watertight.openEdges} open and ${v.watertight.nonManifoldEdges} non-manifold edges${v.watertight.at ? ` near (${v.watertight.at.map((n) => n.toFixed(1)).join(', ')}) mm` : ''} (kernel status ${v.status}).`,
  });
  checks.push({
    id: 'self-intersection', group: 'geometry', basis: 'geometry',
    label: 'Self-intersections & Boolean validity',
    status: v.status === 'NoError' ? 'pass' : 'fail',
    detail: v.status === 'NoError' ? 'All Boolean operations were evaluated by the Manifold kernel, which guarantees an intersection-free result.' : `Kernel reported ${v.status}.`,
  });
  checks.push({
    id: 'disconnected', group: 'geometry', basis: 'geometry',
    label: 'Disconnected objects',
    status: stats.bodies === 1 ? 'pass' : 'fail',
    detail: stats.bodies === 1 ? 'Single connected body.' : `${stats.bodies} separate bodies — some features float free of the case (check text near openings or the bumper cut-out).`,
  });

  // Build volume (case lies back-down; allow 90° rotation on the bed)
  const sx = stats.bbox.max[0] - stats.bbox.min[0], sy = stats.bbox.max[1] - stats.bbox.min[1], sz = stats.bbox.max[2] - stats.bbox.min[2];
  if (printer) {
    const [bx, by, bz] = printer.buildVolume;
    const fits = ((sx <= bx && sy <= by) || (sy <= bx && sx <= by)) && sz <= bz;
    checks.push({ id: 'build-volume', group: 'manufacturing', basis: 'profile', label: 'Build volume compatibility', status: fits ? 'pass' : 'fail', detail: `${sx.toFixed(1)} × ${sy.toFixed(1)} × ${sz.toFixed(1)} mm in ${bx} × ${by} × ${bz} mm.` });
  } else {
    checks.push({ id: 'build-volume', group: 'manufacturing', basis: 'profile', label: 'Build volume compatibility', status: 'info', detail: `${sx.toFixed(1)} × ${sy.toFixed(1)} × ${sz.toFixed(1)} mm. Select a printer to verify it fits.` });
  }

  // Wall thickness
  const minWall = Math.max(material.minWall, 2 * line);
  checks.push({
    id: 'wall', group: 'manufacturing', basis: 'profile',
    label: 'Minimum wall thickness',
    status: dims.t >= minWall ? 'pass' : dims.t >= minWall * 0.85 ? 'review' : 'fail',
    detail: `Wall ${dims.t.toFixed(2)} mm (minimum ${minWall.toFixed(2)} mm for ${material.name} with a ${nozzle} mm nozzle).`,
    fixes: dims.t < minWall ? [{ label: `Set wall to ${minWall.toFixed(1)} mm`, patch: { kind: 'params', values: { wall: Math.ceil(minWall * 10) / 10 } } }] : undefined,
  });
  const floor = dims.B - build.maxFloorRecess;
  checks.push({
    id: 'floor', group: 'manufacturing', basis: 'geometry',
    label: 'Back thickness under recesses',
    status: floor >= 0.6 ? 'pass' : 'fail',
    detail: `Thinnest back section ${floor.toFixed(2)} mm (back ${dims.B.toFixed(2)} mm − deepest recess ${build.maxFloorRecess.toFixed(2)} mm).`,
  });

  // Camera & port clearance
  const acc = printer?.accuracy ?? 0.15;
  const layout = build.camera;
  const camErrors = layout.conflicts.filter((x) => x.severity === 'error');
  const camWarnings = layout.conflicts.filter((x) => x.severity === 'warning');
  const minOpeningClear = layout.openings.length ? Math.min(...layout.openings.map((o) => o.clearance)) : design.params.cameraClearance;
  const camOk = minOpeningClear >= phone.tolerance + acc;
  const lensProtected = build.cameraLipHeight + dims.B >= cameraTop(phone.camera) + 0.2;
  checks.push({
    id: 'camera', group: 'manufacturing', basis: 'geometry',
    label: 'Camera and port clearance',
    status: camErrors.length ? 'fail' : camOk && lensProtected ? 'pass' : 'review',
    detail: `${camErrors.length ? `${camErrors.length} camera opening conflict${camErrors.length > 1 ? 's' : ''} (see Camera openings). ` : ''}${camOk ? 'Every camera opening clears its hardware' : `Smallest camera opening clearance ${minOpeningClear.toFixed(2)} mm is below profile + printer tolerance`}; ${lensProtected ? `lip rises ${(build.cameraLipHeight + dims.B - cameraTop(phone.camera)).toFixed(2)} mm beyond the lenses` : 'lenses are not protected by the camera lip'}. USB-C opening sized for 12.5 × 6.5 mm plug housings.`,
    fixes: !lensProtected ? [{ label: 'Raise camera protection to 0.6 mm', patch: { kind: 'params', values: { cameraProtection: 0.6 } } }] : !camOk ? [{ label: 'Increase camera clearance', patch: { kind: 'params', values: { cameraClearance: Math.ceil((phone.tolerance + acc + 0.1) * 10) / 10 } } }] : undefined,
  });

  // Camera openings: independent openings, separating material, edge, keep-outs, profile data
  checks.push({
    id: 'camera-conflicts', group: 'manufacturing', basis: 'geometry',
    label: 'Camera openings',
    status: camErrors.length ? 'fail' : camWarnings.length ? 'review' : 'pass',
    detail: camErrors.length || camWarnings.length
      ? [...camErrors, ...camWarnings].slice(0, 4).map((x) => x.message).join(' ') + ` Minimum separating material: ${layout.minWallBasis}`
      : `${layout.openings.length} independent opening${layout.openings.length === 1 ? '' : 's'}; every web between openings is at least ${layout.minWall.toFixed(2)} mm (${layout.minWallBasis})`,
    fixes: camErrors.length && design.params.cameraOpening === 'separate' ? [{ label: 'Use one opening around the camera', patch: { kind: 'params', values: { cameraOpening: 'single' } } }] : undefined,
  });

  // Camera opening shape
  const shapeName = { match: 'fitted', rectangle: 'rectangle', square: 'square', circle: 'circle', pill: 'pill', triangle: 'triangle', hexagon: 'hexagon' }[design.params.cameraShape ?? 'match'];
  if (build.cameraSeparate) {
    const covered = build.cameraClippedArea < 1;
    checks.push({
      id: 'camera-shape', group: 'manufacturing', basis: 'geometry',
      label: 'Camera opening',
      status: covered ? 'pass' : 'review',
      detail: covered
        ? `Separate lens openings; the camera island sits in a ${build.cameraPocketDepth.toFixed(1)} mm pocket${build.cameraLipHeight > 0.05 ? ` under a ${build.cameraLipHeight.toFixed(1)} mm raised ${shapeName} surround` : ''}.`
        : `The camera is too close to the edge for a full surround: ${build.cameraClippedArea.toFixed(0)} mm² of the camera pocket is left open around the lenses.`,
      fixes: covered ? undefined : [{ label: 'Use one opening', patch: { kind: 'params', values: { cameraOpening: 'single' } } }],
    });
  } else if (build.cameraClippedArea > 1) {
    checks.push({
      id: 'camera-shape', group: 'manufacturing', basis: 'geometry',
      label: 'Camera opening',
      status: 'review',
      detail: `A ${shapeName} large enough to clear this camera runs past the flat back, so ${build.cameraClippedArea.toFixed(0)} mm² was trimmed off its edge. The camera itself stays fully clear.`,
      fixes: [{ label: 'Fit the opening to the camera', patch: { kind: 'params', values: { cameraShape: 'match' } } }],
    });
  }

  // Camera contours as built: measured on the finished solids, not on the plan (engine/geometry/case.ts measureContours)
  const contours = build.cameraContours ?? [];
  if (contours.length) {
    const open = contours.filter((c) => !c.closed);
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const growth = Math.max(0, ...contours.map((c) => c.growth));
    const bevelled = contours.filter((c) => c.closed && c.topCoverage < 0.98);
    checks.push({
      id: 'camera-contour', group: 'geometry', basis: 'geometry',
      label: 'Camera contour complete',
      status: open.length ? 'fail' : 'pass',
      detail: open.length
        ? open.map((c) => `${c.label} is open: only ${pct(c.coverage)} of the ring next to the opening is material.`).join(' ') + ' A watertight mesh is not enough: the contour around the camera must be closed.'
        : `${contours.length === 1 ? 'The raised contour is' : `All ${contours.length} raised contours are`} closed all round the camera, measured on the finished solid${bevelled.length ? `; ${bevelled.map((c) => c.label.toLowerCase()).join(', ')} bevelled at the top beside the flash so its light leaves at 45°` : ''}.${growth > 0.05 ? ` Next to the edge of the case the back is filled up to a shoulder under the contour, which stands out up to ${growth.toFixed(1)} mm past the case outline.` : ''}`,
    });
  }

  // Material compatibility
  if (printer) {
    const issues: string[] = [];
    if (material.family !== 'CUSTOM' && !printer.materials.includes(material.family)) issues.push(`${printer.model} does not list ${material.family}`);
    if (material.nozzleTemp[0] > printer.maxNozzleTemp) issues.push(`needs ≥ ${material.nozzleTemp[0]} °C nozzle (max ${printer.maxNozzleTemp} °C)`);
    if (material.bedTemp[0] > printer.maxBedTemp) issues.push(`needs ≥ ${material.bedTemp[0]} °C bed (max ${printer.maxBedTemp} °C)`);
    const warn: string[] = [];
    if (material.requiresEnclosure && !printer.enclosed) warn.push('an enclosure is recommended to prevent warping');
    if (material.prefersDirectDrive && printer.extruder === 'bowden') warn.push('flexible filament on a Bowden extruder needs slow speeds');
    if (material.family === 'TPU' && printer.multicolor.system?.includes('AMS')) warn.push('TPU should bypass the AMS / multi-material unit');
    checks.push({
      id: 'material', group: 'material', basis: 'profile',
      label: 'Material compatibility',
      status: issues.length ? 'fail' : warn.length ? 'review' : 'pass',
      detail: issues.length ? issues.join('; ') + '.' : warn.length ? warn.join('; ') + '.' : `${material.name} is supported by ${printer.brand} ${printer.model}.`,
    });
  } else {
    checks.push({ id: 'material', group: 'material', basis: 'profile', label: 'Material compatibility', status: 'info', detail: `${material.name}: ${material.nozzleTemp[0]}–${material.nozzleTemp[1]} °C nozzle, ${material.bedTemp[0]}–${material.bedTemp[1]} °C bed${material.requiresEnclosure ? ', enclosure required' : ''}.` });
  }

  // Multicolour
  if (v.colorCount > 1) {
    const max = printer?.multicolor.supported ? printer.multicolor.maxColors : 1;
    checks.push({
      id: 'multicolor', group: 'manufacturing', basis: 'profile',
      label: 'Multicolour regions',
      status: !printer ? 'info' : v.colorCount <= max ? 'pass' : 'review',
      detail: !printer ? `${v.colorCount} filament colours. Export as 3MF for a multi-material printer, or print single-colour (inlays stay flush).`
        : v.colorCount <= max ? `${v.colorCount} colours within the ${max}-colour capacity of ${printer.multicolor.system ?? printer.model}.`
          : `${v.colorCount} colours but ${printer.model} supports ${max}. Extra regions need manual filament swaps or a single-colour print.`,
    });
  }

  // Minimum feature size + layer conflicts
  for (const r of build.layerReports) {
    const loss = v.featureLoss[r.id] ?? 0;
    const layer = design.layers.find((l) => l.id === r.id);
    const status = loss <= 0.12 ? 'pass' : loss <= 0.3 ? 'review' : 'fail';
    const sizeFix = layer && layer.type === 'text' && status !== 'pass'
      ? [{ label: `Increase text size to ${Math.ceil(layer.size * 1.4)} mm`, patch: { kind: 'layer' as const, id: layer.id, values: { size: Math.ceil(layer.size * 1.4) } } },
         ...(layer.weight < 700 ? [{ label: 'Use bold weight', patch: { kind: 'layer' as const, id: layer.id, values: { weight: 700 } } }] : [])]
      : undefined;
    checks.push({
      id: `feature-${r.id}`, group: 'manufacturing', basis: 'geometry',
      label: `Minimum feature size · ${r.name}`,
      status,
      detail: status === 'pass' ? `Features survive a ${line.toFixed(2)} mm extrusion width.` : `${(loss * 100).toFixed(0)}% of "${r.name}" is thinner than the ${line.toFixed(2)} mm extrusion width of a ${nozzle} mm nozzle.`,
      fixes: sizeFix,
    });
    if (r.kind === 'qr' && r.moduleMm) {
      const m = r.moduleMm;
      const qs = m >= 2 * line ? 'pass' : m >= line * 1.2 ? 'review' : 'fail';
      const qrLayer = layer?.type === 'qr' ? layer : null;
      checks.push({
        id: `qr-${r.id}`, group: 'manufacturing', basis: 'geometry',
        label: `QR module size · ${r.name}`,
        status: qs,
        detail: `Modules are ${m.toFixed(2)} mm (${(m / line).toFixed(1)}× the ${line.toFixed(2)} mm extrusion width). ${qs === 'pass' ? 'Large enough to print cleanly.' : 'Small modules print blurred and may not scan.'} The quiet zone is kept clear of patterns and textures. A printed code has not been scan-tested: test it with your phone before relying on it.`,
        fixes: qrLayer && qs !== 'pass' ? [
          { label: `Enlarge to ${Math.min(80, Math.ceil((qrLayer.size * 2 * line) / m))} mm`, patch: { kind: 'layer', id: qrLayer.id, values: { size: Math.min(80, Math.ceil((qrLayer.size * 2 * line) / m)) } } },
          ...(qrLayer.ecc !== 'L' ? [{ label: 'Lower error correction (fewer modules)', patch: { kind: 'layer' as const, id: qrLayer.id, values: { ecc: 'L' } } }] : []),
        ] : undefined,
      });
    }
    if (r.conflictArea > 0.5 || r.clippedArea > 0.5) {
      checks.push({
        id: `conflict-${r.id}`, group: 'manufacturing', basis: 'geometry',
        label: `Opening conflict · ${r.name}`,
        status: 'review',
        detail: `${r.clippedArea.toFixed(0)} mm² of "${r.name}" falls outside the flat back or on an opening and was clipped.`,
        fixes: layer ? [{ label: 'Move to centre of back', patch: { kind: 'layer', id: layer.id, values: { position: [0, -20] } } }] : undefined,
      });
    }
  }

  // Overhangs (printed back-down)
  const embossed = design.layers.some((l) => l.visible && l.mode === 'emboss') || (design.params.pattern !== 'none' && design.params.patternMode === 'emboss');
  checks.push({
    id: 'overhang', group: 'manufacturing', basis: 'geometry',
    label: 'Unsupported overhangs',
    status: stats.overhangArea < 40 ? 'pass' : stats.overhangArea < 400 ? 'review' : 'review',
    detail: `${stats.overhangArea.toFixed(0)} mm² faces down more than 50° when printed back-down${embossed ? ' — raised back features lift the back off the bed; prefer engrave/inlay or enable supports' : ' (mostly the retaining lip and port roofs, which normally bridge)'}.`,
    fixes: embossed ? design.layers.filter((l) => l.mode === 'emboss').map((l) => ({ label: `Switch "${l.name}" to inlay`, patch: { kind: 'layer' as const, id: l.id, values: { mode: 'inlay' } } })) : undefined,
  });

  return checks;
}
