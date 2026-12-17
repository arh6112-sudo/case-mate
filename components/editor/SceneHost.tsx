'use client';
/**
 * Owns the life of one 3D canvas: checks the browser first (the 3D code is not even loaded without WebGL 2), removes the
 * canvas when it cannot draw, and brings it back after a lost graphics context. State: store/viewer.ts.
 */
import dynamic from 'next/dynamic';
import { useEffect, type ReactNode } from 'react';
import { load } from '@/services/load';
import { RECOVERY_WAITS, type ViewerStore } from '@/store/viewer';
import type { CaseSceneProps } from './CaseScene';
import { SceneBoundary } from './ViewerNotice';

const CaseScene = dynamic(() => load(() => import('./CaseScene')), { ssr: false });

type SceneProps = Omit<CaseSceneProps, 'epoch' | 'onReady' | 'onInitError' | 'onContextLost' | 'onContextRestored'>;

export function SceneHost({ viewer, fallback, ...scene }: SceneProps & { viewer: ViewerStore; fallback: ReactNode }) {
  const status = viewer((s) => s.status);
  const attempt = viewer((s) => s.attempt);
  const epoch = viewer((s) => s.epoch);
  const tries = viewer((s) => s.tries);
  useEffect(() => {
    viewer.getState().begin();
    return () => viewer.getState().end();
  }, [viewer]);
  // The browser normally restores a lost context by itself. If it does not, try a new canvas, but never for a page in the
  // background: phones take the context away there on purpose and give it back when the page is shown.
  useEffect(() => {
    if (status !== 'lost') return;
    const wait = RECOVERY_WAITS[Math.min(tries, RECOVERY_WAITS.length - 1)];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => { clearTimeout(timer); if (!document.hidden) timer = setTimeout(() => viewer.getState().recreate(), wait); };
    arm();
    document.addEventListener('visibilitychange', arm);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', arm); };
  }, [viewer, status, tries]);

  if (status === 'unavailable') return <>{fallback}</>;
  if (status === 'idle') return null;
  const v = viewer.getState();
  return (
    <SceneBoundary key={attempt} onError={(e) => v.failed(attempt, 'scene-error', e.message)}>
      <CaseScene {...scene} epoch={epoch} paused={scene.paused || status === 'lost'}
        onReady={() => v.created(attempt)}
        onInitError={(e) => v.failed(attempt, 'init-failed', e.message)}
        onContextLost={() => v.lost(attempt)}
        onContextRestored={() => v.restored(attempt)} />
    </SceneBoundary>
  );
}
