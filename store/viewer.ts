/**
 * Is the 3D preview drawing? This is only about graphics: it never says anything about the case itself, whose validity
 * comes from `geometryStatus` and the checks in the editor store.
 *
 *   idle -> starting -> ready <-> lost -> starting (new canvas) -> ...
 *                \________________\____-> unavailable -> (retry only) -> starting
 *
 * `attempt` names the canvas: events of an older canvas are ignored, and a new number gives a new canvas. `epoch` rises when
 * the browser gave the same canvas its graphics context back, so pictures kept only on the graphics card are drawn again.
 */
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { webglSupport, type WebGLSupport } from '@/engine/rendering/webgl';

export type ViewerStatus = 'idle' | 'starting' | 'ready' | 'lost' | 'unavailable';
export type ViewerProblem = 'unsupported' | 'init-failed' | 'context-lost' | 'scene-error';

/** how long the browser gets to give the context back, before a new canvas is tried; then once more */
export const RECOVERY_WAITS = [4_000, 8_000];
/** more losses than this within a minute: the graphics card cannot hold the scene, stop trying */
export const MAX_LOSSES = 3;
const LOSS_WINDOW = 60_000;

export interface ViewerState {
  status: ViewerStatus;
  problem: ViewerProblem | null;
  /** technical reason from the browser */
  detail: string | null;
  attempt: number;
  epoch: number;
  /** recoveries tried since the last time the view was drawing */
  tries: number;
  losses: number[];
  /** the user asked for another try that did not work */
  retryFailed: boolean;
  retrying: boolean;
  noticeOpen: boolean;
  begin: () => void;
  end: () => void;
  created: (attempt: number) => void;
  failed: (attempt: number, problem: ViewerProblem, detail?: string) => void;
  lost: (attempt: number, now?: number) => void;
  restored: (attempt: number) => void;
  /** the context did not come back: try a new canvas */
  recreate: () => void;
  retry: () => void;
  setNoticeOpen: (open: boolean) => void;
}

export type ViewerStore = UseBoundStore<StoreApi<ViewerState>>;

export const createViewer = (support: (fresh?: boolean) => WebGLSupport = webglSupport): ViewerStore => create<ViewerState>((set, get) => {
  const unavailable = (problem: ViewerProblem, detail: string | null = null) =>
    set({ status: 'unavailable', problem, detail, retryFailed: get().retrying, retrying: false, tries: 0, losses: [], noticeOpen: true });
  const start = () => set({ status: 'starting', attempt: get().attempt + 1 });
  return {
    status: 'idle', problem: null, detail: null, attempt: 0, epoch: 0, tries: 0, losses: [], retryFailed: false, retrying: false, noticeOpen: true,
    begin: () => {
      if (get().status !== 'idle') return; // an unavailable viewer stays off until the user asks again
      const s = support();
      if (s.ok) start(); else unavailable('unsupported', s.detail);
    },
    end: () => { if (get().status !== 'unavailable') set({ status: 'idle', tries: 0, retrying: false }); },
    created: (attempt) => {
      if (attempt !== get().attempt || get().status !== 'starting') return;
      set({ status: 'ready', problem: null, detail: null, tries: 0, retrying: false, retryFailed: false });
    },
    failed: (attempt, problem, detail) => { if (attempt === get().attempt && get().status !== 'unavailable') unavailable(get().tries ? 'context-lost' : problem, detail); },
    lost: (attempt, now = Date.now()) => {
      const { status, losses } = get();
      if (attempt !== get().attempt || (status !== 'ready' && status !== 'starting')) return;
      const recent = [...losses.filter((t) => now - t < LOSS_WINDOW), now];
      if (recent.length > MAX_LOSSES) { unavailable('context-lost', 'The graphics context was lost repeatedly.'); return; }
      set({ status: 'lost', losses: recent });
    },
    restored: (attempt) => {
      if (attempt !== get().attempt || get().status !== 'lost') return;
      set({ status: 'ready', epoch: get().epoch + 1, tries: 0, retrying: false, retryFailed: false });
    },
    recreate: () => {
      const { status, tries } = get();
      if (status !== 'lost') return;
      const s = support(true);
      if (s.ok) { set({ tries: tries + 1 }); start(); }
      else if (tries + 1 < RECOVERY_WAITS.length) set({ tries: tries + 1 });
      else unavailable('context-lost', s.detail);
    },
    retry: () => {
      if (get().status !== 'unavailable') return;
      set({ retrying: true, retryFailed: false });
      const s = support(true);
      if (s.ok) start(); else unavailable('unsupported', s.detail);
    },
    setNoticeOpen: (noticeOpen) => set({ noticeOpen }),
  };
});

/** The viewer of the studio and the export page (never both at once). */
export const useViewer = createViewer();

/** Why a function that needs the 3D preview is switched off, or null. Never used for geometry or printing files. */
export const viewerProblem = (status: ViewerStatus): string | null =>
  status === 'unavailable' ? 'Needs the 3D preview, which is unavailable in this browser.'
    : status === 'lost' ? 'Needs the 3D preview, which is being restored.' : null;
