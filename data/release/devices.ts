/**
 * Device release groups. Every built-in phone belongs to exactly one group; a phone that is missing here counts as
 * 'unassigned' (not public). Assignments are a proposal awaiting owner approval (docs/release/OWNER-DECISIONS.md) and can
 * be overridden per device by the release state (`deviceGroups`), without a new build.
 */
import type { StageId } from './stages';

export const DEVICE_GROUPS = ['preview', 'launch', 'stage2', 'stage4-tablets', 'stage5', 'unassigned'] as const;
export type DeviceGroup = (typeof DEVICE_GROUPS)[number];

export const GROUP_STAGE: Record<DeviceGroup, StageId | null> = { preview: 0, launch: 1, stage2: 2, 'stage4-tablets': 4, stage5: 5, unassigned: null };
export const GROUP_LABEL: Record<DeviceGroup, string> = {
  preview: 'Public preview', launch: 'Official launch', stage2: 'Goal 2 (+20 phones)', 'stage4-tablets': 'Goal 4 (tablets)', stage5: 'Goal 5 (+20 phones)', unassigned: 'Not scheduled',
};

const list = (s: string) => s.trim().split(/\s+/);

/** The preview catalog is part of the launch catalog: preview + launch = 32 phones. */
const GROUPS: Record<Exclude<DeviceGroup, 'unassigned'>, string[]> = {
  preview: list(`
    apple-iphone-17-pro-max apple-iphone-17-pro apple-iphone-17 apple-iphone-air apple-iphone-16-pro-max apple-iphone-16-pro
    apple-iphone-16 apple-iphone-15-pro apple-iphone-15 apple-iphone-14 samsung-galaxy-s26-ultra samsung-galaxy-s25-ultra`),
  launch: list(`
    apple-iphone-16-plus apple-iphone-16e apple-iphone-15-pro-max apple-iphone-15-plus apple-iphone-14-pro-max apple-iphone-14-pro
    apple-iphone-14-plus apple-iphone-13-pro-max apple-iphone-13-pro apple-iphone-13 apple-iphone-13-mini apple-iphone-12-pro-max
    apple-iphone-12-pro apple-iphone-12 apple-iphone-12-mini apple-iphone-se-3
    samsung-galaxy-s26-plus samsung-galaxy-s26 samsung-galaxy-s25-plus samsung-galaxy-s25`),
  stage2: list(`
    samsung-galaxy-s25-edge samsung-galaxy-s25-fe samsung-galaxy-s26-fe samsung-galaxy-s24-ultra samsung-galaxy-s24-plus
    samsung-galaxy-s24 samsung-galaxy-s24-fe google-pixel-10-pro-xl google-pixel-10-pro google-pixel-10 google-pixel-9-pro-xl
    google-pixel-9-pro google-pixel-9 google-pixel-9a apple-iphone-11-pro-max apple-iphone-11-pro apple-iphone-11
    samsung-galaxy-s23-ultra samsung-galaxy-s23-plus samsung-galaxy-s23`),
  'stage4-tablets': [],
  stage5: list(`
    samsung-galaxy-s23-fe samsung-galaxy-s22-ultra samsung-galaxy-s22-plus samsung-galaxy-s22 samsung-galaxy-a56 samsung-galaxy-a36
    samsung-galaxy-a55 samsung-galaxy-a35 google-pixel-8-pro google-pixel-8 google-pixel-8a xiaomi-15-ultra xiaomi-15
    xiaomi-14-ultra xiaomi-14t-pro xiaomi-14t xiaomi-14 oneplus-13 oneplus-13r oneplus-12`),
};

export const DEFAULT_DEVICE_GROUP: ReadonlyMap<string, DeviceGroup> = new Map(
  (Object.entries(GROUPS) as [DeviceGroup, string[]][]).filter(([, ids]) => ids.length).flatMap(([g, ids]) => ids.map((id) => [id, g] as const)),
);
