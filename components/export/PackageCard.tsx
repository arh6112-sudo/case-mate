'use client';
/**
 * Export center: the complete case package (one ZIP). Shows exactly what the archive will contain before anything is
 * downloaded.
 */
import { useState } from 'react';
import { CheckCircle2, Download, FileArchive, FileText, Layers, Loader2, Lock } from 'lucide-react';
import { cx } from '@/components/glass-ui';
import { ComingSoonBadge } from '@/components/release';
import { useEditor } from '@/store/editor';
import { useFeature, useRelease } from '@/store/release';
import {  findPhone , phoneOf } from '@/data/registry';
import { deviceExportProblem } from '@/engine/release/eligibility';
import { EXPORT_PACK, formatEuro, SINGLE_EXPORT_CENTS } from '@/data/commerce/plans';
import { estimateBytes, formatBytes } from '@/engine/export/estimate';
import { useExports } from '@/store/exports';
import { describePackage, downloadPackage, packageBuilderAvailable, registerPackageBuilder } from '@/services/packageExport';
import { packageBuilder } from '@/services/multipartExport';
import { ConstructionChoice } from './ConstructionChoice';
import { waitForCurrentGeometry } from '@/components/panels/exportGuard';
import { AdhesiveNote } from '@/components/panels/AdhesiveNote';

registerPackageBuilder(packageBuilder({ current: () => waitForCurrentGeometry() }));

export function PackageCard() {
  const design = useEditor((s) => s.design);
  const g = useEditor((s) => s.geometry);
  const stale = useEditor((s) => s.geometryRevision < s.designRevision || s.geometryStatus === 'working');
  const readOnly = useEditor((s) => !!s.releaseReview);
  const release = useRelease((s) => s.state);
  const open = useFeature('multipart.export');
  const { busy: exporting, step } = useExports();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const phone = phoneOf(design);
  const plan = describePackage(design, g);
  const deviceProblem = deviceExportProblem(phone, release);
  const built = packageBuilderAvailable();
  const separate = !!design.assembly?.enabled;
  const title = separate ? 'Separate parts' : 'One-piece case';
  const files = plan.files.filter((f) => f.kind === 'stl').length;
  const size = estimateBytes('package', g);
  const blocked = !open || !built || readOnly || stale || !plan.ready || !!deviceProblem;

  const download = async () => {
    if (busy || exporting) return; // one download at a time
    setBusy(true); setError(null); setDone(null);
    try {
      const bytes = await downloadPackage(useEditor.getState().design);
      if (bytes > 0) setDone(`${title} downloaded (${formatBytes(bytes)})`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <section data-testid="package-card" aria-labelledby="package-title" className="space-y-3">
      <ConstructionChoice />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="package-title" className="flex items-center gap-2 text-[15px] font-semibold"><FileArchive size={16} />{title}</h3>
          <p className="mt-0.5 text-[12px] ink-3">{phone.brand} {phone.model} · {separate ? (files ? `${files} parts, each as its own file` : 'every part as its own file') : 'the complete case as one model'} · one ZIP</p>
        </div>
        {!open && <ComingSoonBadge />}
      </div>

      <ul className="space-y-1" data-testid="package-parts" aria-label="Parts">
        {plan.parts.map((p) => (
          <li key={p.id} className="field flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px]">
            <span aria-hidden className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: p.color }} />
            <span className="min-w-0 flex-1"><span className="block font-medium">{p.name}</span><span className="block text-[11px] ink-3">{p.materialName}{p.massGrams !== null ? ` · ${p.massGrams.toFixed(1)} g` : ''}</span>{p.size && <span className="block text-[11px] tabular-nums ink-3">{p.size.map((v) => v.toFixed(1)).join(' × ')} mm</span>}</span>
            {p.ok ? <CheckCircle2 size={13} className="text-[var(--color-ok)]" aria-label="valid" /> : <span className="text-[11px] text-[var(--color-bad)]">check</span>}
          </li>
        ))}
      </ul>

      {separate && !stale && <AdhesiveNote components={g?.assembly?.components} />}
      {separate && !!plan.notSeparate?.length && !stale && (
        <div data-testid="package-not-separate" className="rounded-xl bg-[var(--color-warn)]/10 p-2.5 text-[11.5px] leading-snug ink-2">
          <p className="font-medium">Stays part of the main body on this phone</p>
          <ul className="mt-0.5 space-y-0.5">{plan.notSeparate.map((u) => <li key={u.name}><b className="font-medium">{u.name}</b>: {u.reason}</li>)}</ul>
        </div>
      )}
      {separate && !stale && g?.assembly?.notes.map((n) => <p key={n} className="text-[11.5px] leading-snug ink-3">{n}</p>)}

      <details className="group text-[12px]" data-testid="package-files">
        <summary className="cursor-pointer select-none font-medium ink-2">What the ZIP contains ({plan.files.length} files)</summary>
        <ul className="mt-1.5 space-y-0.5 pl-1">
          {plan.files.map((f) => (
            <li key={f.name} className="flex items-baseline gap-2">
              {f.kind === 'stl' || f.kind === '3mf' ? <Layers size={11} className="shrink-0 ink-3" /> : <FileText size={11} className="shrink-0 ink-3" />}
              <span className="min-w-0"><span className="break-all font-mono text-[11.5px]">{f.name}</span> <span className="ink-3">{f.detail}</span></span>
            </li>
          ))}
        </ul>
      </details>

      {plan.archive && <p className="break-all font-mono text-[11px] ink-3" data-testid="package-name">{plan.archive}</p>}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
        <dt className="ink-3">Checks</dt>
        <dd data-testid="package-validation">{!g || stale ? 'Updating…' : plan.problems.length ? <span className="text-[var(--color-bad)]">{plan.problems[0]}</span> : separate ? 'Every part is a valid solid of its own' : 'The case is a valid solid'}</dd>
        <dt className="ink-3">Material</dt><dd>{plan.massGrams !== null ? `about ${plan.massGrams.toFixed(0)} g of filament (estimate, without supports and purge)` : 'shown once the parts are generated'}</dd>
        {size !== null && <><dt className="ink-3">File size</dt><dd>about {formatBytes(size, true)}</dd></>}
        {release.exportAccess === 'metered' && <><dt className="ink-3">Counts as</dt>
        <dd>one export for the whole package, whatever the number of parts. Without a plan {formatEuro(SINGLE_EXPORT_CENTS)}; extra exports {formatEuro(SINGLE_EXPORT_CENTS)} each or {EXPORT_PACK.exports} for {formatEuro(EXPORT_PACK.cents)}.</dd></>}
      </dl>
      {deviceProblem && open && <p className="text-[12px] text-[var(--color-warn)]">{deviceProblem}</p>}

      <button type="button" data-testid="package-download" onClick={download} disabled={blocked || busy || !!exporting} aria-busy={busy}
        aria-describedby={!open ? 'package-locked' : undefined}
        className={cx('flex w-full items-center justify-center gap-2 rounded-2xl p-3 text-[13.5px] font-semibold transition-all active:scale-[0.99]',
          blocked ? 'field cursor-not-allowed opacity-70' : 'bg-[var(--ink)] text-[var(--bg-1)]')}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : open ? <Download size={16} /> : <Lock size={15} />}
        {busy ? `${step ?? 'Preparing'}…` : error ? 'Try again' : separate ? `Download ${files || ''} separate parts (ZIP)`.replace('  ', ' ') : 'Download one-piece case (ZIP)'}
      </button>
      {!open && <p id="package-locked" className="text-[12px] leading-relaxed ink-2">Printing files are not available at the moment. You can design, check and compare everything you see here; your design stays saved.</p>}
      {open && !built && <p className="text-[12px] ink-3">The package builder is not part of this build.</p>}
      {done && <p className="flex items-center gap-1.5 text-[12px] text-[var(--color-ok)]"><CheckCircle2 size={14} />{done}</p>}
      {error && <p role="alert" className="text-[12px] text-[var(--color-bad)]">{error}</p>}
    </section>
  );
}
