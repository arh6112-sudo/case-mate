'use client';
/**
 * Export center: the complete case package, then every other format by purpose. Formats come from data/exports.ts and the
 * release registry; a format that cannot work for this design is disabled with the reason, and one that is not released is
 * not shown at all. Every download runs through store/exports.ts (one at a time, with progress and history).
 */
import { useRef, useState } from 'react';
import { CheckCircle2, Download, FileUp, Loader2, RotateCcw } from 'lucide-react';
import { Button, Section } from '@/components/glass-ui';
import { LockedGroup } from '@/components/release';
import { PackageCard } from './PackageCard';
import { Note } from '@/components/panels/controls';
import { CostSection, PrintPrepSection } from '@/components/panels/AdvancedPanels';
import { criticalIssues, waitForCurrentGeometry } from '@/components/panels/exportGuard';
import { currentDrawingArgs, exportDrawing, type DrawingFormat } from '@/components/drawing/exportDrawing';
import { EXPORT_GROUPS, MULTIPART, ONE_PIECE, OTHER, type ExportInfo } from '@/data/exports';
import { findMaterial, findPrinter, phoneOf } from '@/data/registry';
import { estimateBytes, formatBytes } from '@/engine/export/estimate';
import { parseProject } from '@/engine/export/project';
import { deviceExportProblem, isAvailable, measuredProfile } from '@/engine/release/eligibility';
import { exportDesign, type ExportFormat } from '@/services/download';
import { exportMultipart, multipartBlockers } from '@/services/multipartExport';
import { useEditor } from '@/store/editor';
import { useExports } from '@/store/exports';
import { useRelease } from '@/store/release';
import { useViewer, viewerProblem } from '@/store/viewer';

const current = () => waitForCurrentGeometry();

/** Builds and downloads one format from the design as it is now. Resolves with the file size, 0 when nothing was granted. */
async function start(id: string): Promise<number> {
  const result = await current();
  const { design, geometryRevision } = useEditor.getState();
  if (id.startsWith('part3mf:')) return exportMultipart(design, { kind: 'part-3mf', componentId: id.slice(8) }, { current });
  if (id.startsWith('part:')) return exportMultipart(design, { kind: 'stl', componentId: id.slice(5) }, { current });
  if (id === '3mf-separate' || id === '3mf-assembled') return exportMultipart(design, { kind: '3mf', mode: id === '3mf-assembled' ? 'assembled' : 'separate' }, { current });
  if (id.startsWith('drawing-')) {
    if (!result) throw new Error('The case has not been generated yet. Please wait a moment and try again.');
    return (await exportDrawing(id.slice(8) as DrawingFormat, currentDrawingArgs(design, result, geometryRevision)))?.bytes ?? 0;
  }
  return exportDesign(design, id as ExportFormat, current);
}

type Outcome = { id: string; label: string } & ({ ok: true; bytes: number } | { ok: false; message: string });

export function ExportPanel({ compact }: { compact?: boolean }) {
  const release = useRelease((s) => s.state);
  const readOnly = useEditor((s) => !!s.releaseReview);
  const design = useEditor((s) => s.design);
  const g = useEditor((s) => s.geometry);
  const load = useEditor((s) => s.load);
  const stale = useEditor((s) => s.geometryRevision < s.designRevision || s.geometryStatus === 'working');
  const { busy, step } = useExports();
  const no3D = useViewer((s) => viewerProblem(s.status));
  const [pending, setPending] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const phone = phoneOf(design);
  const printer = findPrinter(design.printerId);
  const multipart = !!design.assembly?.enabled;
  const fails = g?.checks.filter((c) => c.status === 'fail') ?? [];
  // critical geometry errors block every file made of the final geometry; pictures, drawings and the project stay available
  const blockers = stale || !g ? [] : multipart ? multipartBlockers(design, g) : criticalIssues(g);
  const deviceProblem = deviceExportProblem(phone, release);
  const formats = [...(multipart ? MULTIPART : ONE_PIECE), ...OTHER].filter((f) => isAvailable(f.feature, release));
  const packageOpen = isAvailable('multipart.export', release);
  const parts = multipart && packageOpen ? g?.assembly?.components ?? [] : [];

  const run = async (id: string, label: string) => {
    if (pending || busy) return; // a second click never starts a second download
    setPending(id); setOutcome(null);
    try {
      const bytes = await start(id);
      if (bytes > 0) setOutcome({ id, label, ok: true, bytes });
    } catch (e) { setOutcome({ id, label, ok: false, message: (e as Error).message }); } finally { setPending(null); }
  };

  const row = (id: string, title: string, desc: string, manufacturing: boolean, opts: { reason?: string | null; testId?: string; swatch?: string } = {}) => {
    const size = estimateBytes(id, g);
    const off = readOnly || (manufacturing && (blockers.length > 0 || !!deviceProblem)) || !!opts.reason;
    const active = pending === id;
    return (
      <button key={id} type="button" onClick={() => run(id, title)} disabled={off || !!pending || !!busy} data-testid={opts.testId ?? `export-${id}`} aria-busy={active}
        className="field flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-all active:scale-[0.99] disabled:opacity-50">
        {opts.swatch && <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: opts.swatch }} />}
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold">{title}</span>
          <span className="block text-[11.5px] leading-snug ink-3">{active ? `${step ?? 'Waiting for the current design'}…` : opts.reason ?? desc}</span>
        </span>
        {size !== null && !active && <span className="shrink-0 text-[11px] tabular-nums ink-3">about {formatBytes(size, true)}</span>}
        {active ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Download size={16} className="shrink-0 opacity-60" />}
      </button>
    );
  };
  // the only download made from the 3D view; every other file comes from the geometry
  const info = (f: ExportInfo) => row(f.id, f.title, f.desc, !!f.manufacturing, { reason: f.id === 'png' && no3D ? `${no3D} All other downloads work.` : null });

  const importButton = (
    <Section title="Import">
      <Button size="sm" onClick={() => fileRef.current?.click()}><FileUp size={14} />Open project file</Button>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden data-testid="project-file" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setImportError(null);
        const r = f.size > 12_000_000 ? { ok: false as const, error: 'This file is too large to be a CASEVO project.' } : parseProject(await f.text());
        if (r.ok) load(r.design); else setImportError(r.error);
      }} />
      {importError && <Note tone="warn">{importError}</Note>}
    </Section>
  );

  if (!formats.length && !packageOpen) {
    return (
      <div className="space-y-5" data-testid="export-locked">
        <div className="field rounded-2xl p-4"><PackageCard /></div>
        <LockedGroup ids={['export.stl', 'export.3mf', 'multipart.export']} title="Downloads" />
        {!compact && importButton}
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="export-panel">
      {blockers.length > 0 ? (
        <div data-testid="export-blocked" role="alert" className="rounded-2xl bg-[var(--color-bad)]/10 p-3 text-[12px] leading-relaxed">
          <p className="font-semibold text-[var(--color-bad)]">Printing files are blocked</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 ink-2">{blockers.slice(0, 5).map((b) => <li key={b}>{b}</li>)}</ul>
          <p className="mt-1.5 text-[11px] ink-3">Resolve these first (see Check). The case would not print as a valid, independent solid.</p>
        </div>
      ) : fails.length > 0 && <Note tone="warn">{fails.length} check{fails.length > 1 ? 's' : ''} failed: {fails.map((f) => f.label).join(', ')}. You can still export, but review them first.</Note>}
      {deviceProblem && <div data-testid="export-device-locked"><Note tone="warn">{deviceProblem} Pictures, drawings, the GLB model and the project file are available.</Note></div>}
      {stale && <p className="flex items-center gap-1.5 text-[12px] ink-3"><Loader2 size={13} className="animate-spin" />The case is being regenerated. Downloads wait for the current design.</p>}

      {outcome && (outcome.ok ? (
        <p role="status" data-testid="export-done" className="flex items-center gap-1.5 text-[12.5px] text-[var(--color-ok)]"><CheckCircle2 size={14} />{outcome.label} downloaded ({formatBytes(outcome.bytes)})</p>
      ) : (
        <div role="alert" data-testid="export-error" className="space-y-2 rounded-2xl bg-[var(--color-bad)]/10 p-3 text-[12.5px]">
          <p><b className="font-medium">{outcome.label} was not downloaded.</b> {outcome.message}</p>
          <Button size="sm" disabled={!!busy} onClick={() => run(outcome.id, outcome.label)}><RotateCcw size={13} />Try again</Button>
        </div>
      ))}

      {EXPORT_GROUPS.map((group) => {
        const rows = formats.filter((f) => f.group === group.id);
        if (!rows.length && !(group.id === 'print' && packageOpen)) return null;
        return (
          <section key={group.id} aria-labelledby={`export-group-${group.id}`} data-testid={`export-group-${group.id}`} className="space-y-1.5">
            <h3 id={`export-group-${group.id}`} className="text-[11px] font-semibold uppercase tracking-[0.08em] ink-3">{group.title}</h3>
            <p className="pb-0.5 text-[11.5px] leading-snug ink-3">{group.hint}</p>
            {group.id === 'print' && packageOpen && <div className="field rounded-2xl p-4"><PackageCard /></div>}
            {rows.map(info)}
            {group.id === 'print' && parts.length > 0 && (
              <details data-testid="export-parts" className="pt-1">
                <summary className="cursor-pointer select-none text-[12.5px] font-medium ink-2">Download single parts ({parts.length})</summary>
                <div className="mt-2 space-y-1.5">
                  {parts.flatMap((c) => (['stl', '3mf'] as const).map((k) => row(`${k === 'stl' ? 'part' : 'part3mf'}:${c.id}`, `${c.name} (${k.toUpperCase()})`, `${findMaterial(c.materialId).name}, ${c.size.map((v) => v.toFixed(1)).join(' × ')} mm, turned for printing`, true, {
                    swatch: c.color, testId: `export-part-${k === 'stl' ? '' : '3mf-'}${c.id}`, reason: c.exportable ? null : c.checks.find((k) => k.status === 'fail')?.detail ?? 'This part cannot be printed as it is.',
                  })))}
                </div>
              </details>
            )}
          </section>
        );
      })}

      {phone.verification !== 'print-tested' && (
        <Note tone="warn">
          {phone.verification === 'demonstration' && !measuredProfile(phone)
            ? `${phone.model}: camera, button and port positions are estimates, not measurements. Print a calibration coupon or a test print before relying on the fit.`
            : `${phone.model}: dimensions come from documented measurements, but this profile has not been print-tested. Only a test print confirms the fit.`}
        </Note>
      )}
      {!compact && isAvailable('reports.manufacturing', release) && <PrintPrepSection />}
      {!compact && isAvailable('reports.cost', release) && <CostSection />}
      {!compact && (
        <>
          <Section title="Slicers">
            <p className="text-[12px] leading-relaxed ink-2">Print with the back on the build plate{printer ? `, ${printer.layerHeight.default} mm layers on your ${printer.model}` : ''}. CASEVO does not generate G-code: slice with your printer&apos;s own validated profile.</p>
          </Section>
          {importButton}
        </>
      )}
    </div>
  );
}

