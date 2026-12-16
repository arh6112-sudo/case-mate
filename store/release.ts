/**
 * Current release state in the app + the Coming Soon window. The state comes from, in this order: a build-time override
 * (staging / QA builds only), the server, the DEVELOPMENT public preview. It is never read from localStorage or the URL.
 */
import { create } from 'zustand';
import { DEVELOPMENT, buildOverride, type ReleaseState } from '@/data/release/state';
import { availability, isAvailable } from '@/engine/release/eligibility';
import { fetchReleaseState } from '@/services/release';

interface ReleaseStore {
  state: ReleaseState;
  loaded: boolean;
  /** feature shown in the Coming Soon window */
  notice: string | null;
  setState: (s: ReleaseState) => void;
  showNotice: (featureId: string | null) => void;
}

const override = buildOverride();

export const useRelease = create<ReleaseStore>((set) => ({
  state: override ?? DEVELOPMENT,
  loaded: override !== null,
  notice: null,
  setState: (state) => set({ state, loaded: true }),
  showNotice: (notice) => set({ notice }),
}));

let pending: Promise<ReleaseState> | null = null;
/** Loads the authorized release state once. Any failure keeps the baseline (fails closed). */
export function loadRelease(): Promise<ReleaseState> {
  if (override) return Promise.resolve(override);
  pending ??= fetchReleaseState().then((s) => {
    const next = s ?? DEVELOPMENT;
    useRelease.getState().setState(next);
    return next;
  });
  return pending;
}

export const releaseState = () => useRelease.getState().state;
/** Non-reactive check, for stores and services. Components use useFeature. */
export const can = (featureId: string) => isAvailable(featureId, releaseState());
export const useFeature = (featureId: string) => useRelease((s) => isAvailable(featureId, s.state));
export const useAvailability = (featureId: string) => useRelease((s) => availability(featureId, s.state));
export const showComingSoon = (featureId: string) => useRelease.getState().showNotice(featureId);
