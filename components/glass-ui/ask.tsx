'use client';
/** Questions in the app's own style: \`await ask({...})\`. Resolves with null when cancelled, otherwise with the typed text ('' without an input). */
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { Button } from '.';
import { Modal } from './Modal';

export interface Question { title: string; body?: string; confirm: string; danger?: boolean; input?: { label: string; value?: string; type?: string; autoComplete?: string; maxLength?: number } }
interface Open { q: Question; answer: (v: string | null) => void }
const useAsk = create<{ open: Open | null }>(() => ({ open: null }));

export function ask(q: Question): Promise<string | null> {
  useAsk.getState().open?.answer(null);
  return new Promise((resolve) => useAsk.setState({ open: { q, answer: (v) => { useAsk.setState({ open: null }); resolve(v); } } }));
}

function Dialog({ q, answer }: Open) {
  const [value, setValue] = useState(q.input?.value ?? '');
  return (
    <Modal labelledBy="ask-title" onClose={() => answer(null)}>
      <form className="space-y-4 p-6" data-testid="ask-dialog" onSubmit={(e) => { e.preventDefault(); if (!q.input || value.trim()) answer(q.input ? value : ''); }}>
        <h2 id="ask-title" className="text-[18px] font-semibold tracking-tight">{q.title}</h2>
        {q.body && <p className="text-[13.5px] leading-relaxed ink-2">{q.body}</p>}
        {q.input && (
          <label className="block space-y-1.5 text-[13px] ink-2">{q.input.label}
            <input autoFocus onFocus={(e) => e.target.select()} type={q.input.type ?? 'text'} autoComplete={q.input.autoComplete ?? 'off'} maxLength={q.input.maxLength ?? 120} value={value} onChange={(e) => setValue(e.target.value)}
              className="field h-10 w-full rounded-xl px-3 text-[14px] text-[var(--ink)] outline-none" />
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => answer(null)}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!!q.input && !value.trim()} className={q.danger ? '!bg-[var(--color-bad)] !text-white' : undefined}>{q.confirm}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function AskHost() {
  const open = useAsk((s) => s.open);
  useEffect(() => () => useAsk.getState().open?.answer(null), []);
  return open ? <Dialog key={open.q.title} {...open} /> : null;
}
