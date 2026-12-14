/** Public status of a crowdfunding goal, for the roadmap. A reached target never reads as "Available". */
import { isAvailable } from '@/engine/release/eligibility';
import { FEATURES } from '@/data/release/features';
import type { StageDef } from '@/data/release/stages';
import type { ReleaseState } from '@/data/release/state';

export type StageStatus = 'available' | 'development' | 'funded' | 'soon';
export const STATUS_LABEL: Record<StageStatus, string> = {
  available: 'Available', development: 'In final development', funded: 'Funding target reached', soon: 'Coming soon',
};

export function stageStatus(stage: StageDef, st: ReleaseState): StageStatus {
  if (stage.id === 0) return 'available';
  if (st.stage >= stage.id) {
    // everything the goal promises works; payments are part of the service, not of the promise
    const promised = FEATURES.filter((f) => f.stage === stage.id && f.visibility === 'public' && !f.id.startsWith('commerce.'));
    return promised.length > 0 && promised.every((f) => isAvailable(f.id, st)) ? 'available' : 'development';
  }
  return st.fundingReached.includes(stage.id) ? 'funded' : 'soon';
}
