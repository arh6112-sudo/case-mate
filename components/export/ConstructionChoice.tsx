'use client';
/**
 * One-piece case or separate parts: the same choice in the export center, the Material tab and the parts panel. It writes
 * design.assembly.enabled, which the engine builds the 3D view, the drawing and every file from. The text says what the
 * files will be, so nobody downloads the other construction by mistake.
 */
import { Box, Boxes } from 'lucide-react';
import { cx } from '@/components/glass-ui';
import { useEditor } from '@/store/editor';
import { setMultipartEnabled } from '@/store/assembly';
import { multipartAllowed } from '@/services/multipartAccess';
import { useRelease } from '@/store/release';

export function ConstructionChoice() {
  useRelease((s) => s.state);
  const separate = useEditor((s) => !!s.design.assembly?.enabled);
  const readOnly = useEditor((s) => !!s.releaseReview);
  const count = useEditor((s) => (s.geometryRevision >= s.designRevision ? s.geometry?.assembly?.components.length : undefined));
  if (!multipartAllowed('multipart.view')) return null;
  const options = [
    { on: false, icon: <Box size={16} />, title: 'One-piece case', text: 'The whole case is one model. One print, one material.' },
    { on: true, icon: <Boxes size={16} />, title: 'Separate parts', text: `Case, camera and flash contours are ${separate && count && count > 1 ? `${count} models` : 'models'} of their own. Print each alone, then assemble.` },
  ];
  return (
    <div role="radiogroup" aria-label="How the case is printed" data-testid="construction-choice" className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <button key={o.title} type="button" role="radio" aria-checked={separate === o.on} aria-label={o.title} disabled={readOnly} onClick={() => separate !== o.on && setMultipartEnabled(o.on)}
          data-testid={o.on ? 'construction-separate' : 'construction-one-piece'}
          className={cx('flex flex-col items-start gap-1 rounded-2xl p-3 text-left transition-colors disabled:opacity-50', separate === o.on ? 'bg-[var(--glass-strong)] ring-2 ring-inset ring-[var(--color-accent)]' : 'field')}>
          <span className="flex items-center gap-1.5 text-[13px] font-semibold">{o.icon}{o.title}</span>
          <span className="text-[11.5px] leading-snug ink-3">{o.text}</span>
        </button>
      ))}
    </div>
  );
}
