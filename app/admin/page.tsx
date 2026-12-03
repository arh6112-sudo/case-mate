'use client';
import { useEffect, useMemo, useState } from 'react';
import { Save, CopyPlus } from 'lucide-react';
import { PageShell } from '@/components/navigation/SiteNav';
import { Badge, Button, Segmented, Select } from '@/components/glass-ui';
import { CUSTOM_KEYS, writeCustom } from '@/data/registry';
import { builtinPhones } from '@/data/phones';
import { builtinPrinters } from '@/data/printers';
import { builtinMaterials } from '@/data/materials';
import { templates } from '@/data/templates';

type Kind = keyof typeof CUSTOM_KEYS;
const BUILTIN: Record<Kind, { id: string; label: string; verification: string }[]> = {
  phones: builtinPhones.map((p) => ({ id: p.id, label: `${p.brand} ${p.model}`, verification: p.verification })),
  printers: builtinPrinters.map((p) => ({ id: p.id, label: `${p.brand} ${p.model}`, verification: p.verification })),
  materials: builtinMaterials.map((m) => ({ id: m.id, label: m.name, verification: m.verification })),
};
const SOURCE: Record<Kind, readonly { id: string }[]> = { phones: builtinPhones, printers: builtinPrinters, materials: builtinMaterials };

/**
 * Local admin for the expandable databases. Custom entries are validated against the same zod schemas
 * the engine uses. In this build they are stored per browser; a server-side admin with roles is a
 * documented follow-up (see README → Unfinished).
 */
export default function AdminPage() {
  const [kind, setKind] = useState<Kind>('phones');
  const [text, setText] = useState('[]');
  const [base, setBase] = useState(BUILTIN.phones[0].id);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    try { setText(JSON.stringify(JSON.parse(localStorage.getItem(CUSTOM_KEYS[kind]) ?? '[]'), null, 2)); } catch { setText('[]'); }
    setBase(BUILTIN[kind][0].id);
    setResult(null);
  }, [kind]);

  const count = useMemo(() => { try { return (JSON.parse(text) as unknown[]).length; } catch { return null; } }, [text]);

  const duplicate = () => {
    try {
      const list = JSON.parse(text) as unknown[];
      const src = SOURCE[kind].find((x) => x.id === base)!;
      const copy = { ...structuredClone(src), id: `custom-${base}-${Date.now().toString(36)}`, verification: 'demonstration' };
      setText(JSON.stringify([...list, copy], null, 2));
    } catch { setResult({ ok: false, msg: 'Fix the JSON before adding entries.' }); }
  };

  const save = () => {
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch (e) { setResult({ ok: false, msg: `Invalid JSON: ${(e as Error).message}` }); return; }
    if (!Array.isArray(parsed)) { setResult({ ok: false, msg: 'Expected a JSON array.' }); return; }
    const ids = new Set(SOURCE[kind].map((x) => x.id));
    const clash = parsed.find((x) => ids.has((x as { id?: string })?.id ?? ''));
    if (clash) { setResult({ ok: false, msg: `id "${(clash as { id: string }).id}" collides with a built-in profile.` }); return; }
    const r = writeCustom(kind, parsed);
    setResult(r.ok ? { ok: true, msg: `Saved ${parsed.length} custom ${kind}. They appear in the studio immediately.` } : { ok: false, msg: r.error });
  };

  return (
    <PageShell title="Admin" subtitle="Manage phones, printers, materials and templates. Built-in profiles are read-only; custom profiles are validated against the engine schemas.">
      <div className="mb-6 max-w-md"><Segmented value={kind} onChange={setKind} options={[{ value: 'phones', label: 'Phones' }, { value: 'printers', label: 'Printers' }, { value: 'materials', label: 'Materials' }]} /></div>
      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <section className="glass max-h-[640px] overflow-y-auto rounded-[24px] p-5 scroll-thin">
          <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] ink-3">Built-in ({BUILTIN[kind].length})</h2>
          <ul className="space-y-1 text-[13px]">
            {BUILTIN[kind].map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-[var(--field)]">
                <span className="truncate">{b.label}</span>
                <Badge tone={b.verification === 'demonstration' ? 'warn' : 'ok'}>{b.verification}</Badge>
              </li>
            ))}
          </ul>
          {kind === 'phones' && (
            <>
              <h2 className="mb-3 mt-6 text-[13px] font-semibold uppercase tracking-[0.08em] ink-3">Templates ({templates.length})</h2>
              <ul className="space-y-1 text-[13px] ink-2">{templates.map((t) => <li key={t.id} className="px-2">{t.name}</li>)}</ul>
              <p className="mt-2 px-2 text-[11.5px] ink-3">Templates are defined in data/templates.ts.</p>
            </>
          )}
        </section>
        <section className="glass flex flex-col gap-3 rounded-[24px] p-5">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1"><Select label="Start from built-in" value={base} onChange={setBase} options={BUILTIN[kind].map((b) => ({ value: b.id, label: b.label }))} /></div>
            <Button onClick={duplicate}><CopyPlus size={15} />Add copy</Button>
            <Button variant="primary" onClick={save}><Save size={15} />Validate and save</Button>
          </div>
          <label className="text-[12px] ink-3">Custom {kind} (JSON array{count !== null ? `, ${count} entr${count === 1 ? 'y' : 'ies'}` : ', invalid JSON'})</label>
          <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label={`Custom ${kind} JSON`}
            className="field min-h-[460px] flex-1 rounded-2xl p-4 font-mono text-[12px] leading-relaxed outline-none" />
          {result && <p className={`whitespace-pre-wrap text-[12.5px] ${result.ok ? 'text-[var(--color-ok)]' : 'text-[var(--color-bad)]'}`}>{result.msg}</p>}
        </section>
      </div>
    </PageShell>
  );
}
