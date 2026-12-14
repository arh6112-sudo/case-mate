/** Crowdfunding rewards (plan, page 1). Contributions in EUR. The plan leaves the questions below open, so nothing here is redeemable yet. */
export interface Reward { euros: number; access: string; exportsPerMonth: number; months: number | null; alternative: number | null }

export const REWARDS: readonly Reward[] = [
  { euros: 29, access: '3 months free', exportsPerMonth: 20, months: 3, alternative: 20 },
  { euros: 49, access: '6 months free', exportsPerMonth: 20, months: 6, alternative: 20 },
  { euros: 79, access: '1 year free', exportsPerMonth: 30, months: 12, alternative: 30 },
  { euros: 119, access: '18 months free', exportsPerMonth: 30, months: 18, alternative: 50 },
  { euros: 189, access: 'Lifetime free use', exportsPerMonth: 50, months: null, alternative: null },
];

/** For the owner (docs/release/OWNER-DECISIONS.md), not shown publicly. */
export const REWARD_OPEN_QUESTIONS = [
  'Which subscription tier does the free access correspond to?',
  'What does the discount apply to, and for how long?',
  'When and how does a backer choose the discount instead of free access?',
];
