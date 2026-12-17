'use client';
/** What the user sees instead of a 3D preview that does not draw: the reason, what still works, how to get it back. */
import { Component, type ReactNode } from 'react';
import { Loader2, MonitorOff, RotateCcw, X } from 'lucide-react';
import { Button, IconButton, cx } from '@/components/glass-ui';
import { isLoadError } from '@/services/load';
import { useViewer } from '@/store/viewer';

export const VIEWER_TITLE = '3D preview unavailable';
const TEXT = 'Your browser could not initialize the 3D preview. You can continue designing and exporting your case using the 2D editor.';

export function ViewerNotice({ onRetry, onOpen2D, onClose, className }: { onRetry?: () => void; onOpen2D?: () => void; onClose?: () => void; className?: string }) {
  const { problem, detail, retryFailed, status, retry } = useViewer();
  const busy = status === 'starting' || status === 'lost';
  return (
    <section role="status" aria-label={VIEWER_TITLE} data-testid="viewer-notice" className={cx('relative flex gap-3 px-4 pb-3 pt-5 text-[12px] leading-snug sm:p-4 sm:text-[12.5px] sm:leading-relaxed', className)}>
      <MonitorOff size={20} strokeWidth={1.7} className="mt-0.5 hidden shrink-0 text-[var(--color-warn)] sm:block" aria-hidden />
      <div className="min-w-0 flex-1 space-y-2">
        <div className={cx(onClose && 'pr-9')}>
          <h2 className="text-[14px] font-semibold">{VIEWER_TITLE}</h2>
          <p className="ink-2">{TEXT}</p>
          {problem === 'context-lost' && <p className="mt-1 ink-3">The graphics connection was interrupted and could not be restored. Nothing in your design was lost.</p>}
          {retryFailed && <p className="mt-1 font-medium" data-testid="viewer-retry-failed">It still does not start. Check the settings below and restart the browser.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" disabled={busy} onClick={onRetry ?? retry} data-testid="viewer-retry">{busy ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}Retry 3D preview</Button>
          {onOpen2D && <Button size="sm" onClick={onOpen2D}>Open 2D editor</Button>}
        </div>
        <details>
          <summary className="cursor-pointer select-none font-medium ink-2">How to turn on graphics acceleration</summary>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 ink-2">
            <li><b className="font-medium">Chrome, Edge:</b> in Settings, open System and turn on “Use graphics acceleration when available”.</li>
            <li><b className="font-medium">Firefox:</b> in Settings, General, Performance, turn on “Use hardware acceleration when available”.</li>
            <li><b className="font-medium">Safari:</b> version 15 or newer is needed. Update macOS or iOS.</li>
            <li>Restart the browser afterwards. If that does not help, update the graphics driver.</li>
          </ul>
          {detail && <p className="mt-1.5 break-words text-[11px] ink-3">Reported by the browser: {detail.slice(0, 200)}</p>}
        </details>
      </div>
      {onClose && <IconButton label="Close this message" onClick={onClose} className="absolute right-2 top-2"><X size={15} /></IconButton>}
    </section>
  );
}

/** An error while drawing costs the 3D preview, not the page. A missing script still goes to app/error.tsx, which reloads. */
export class SceneBoundary extends Component<{ onError: (e: Error) => void; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { if (!isLoadError(error)) { console.error(error); this.props.onError(error); } }
  render() {
    if (!this.state.error) return this.props.children;
    if (isLoadError(this.state.error)) throw this.state.error;
    return null;
  }
}
