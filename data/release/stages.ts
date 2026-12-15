/**
 * Release stages of the crowdfunding plan ("casevo final final.pdf", pages 2–10). Funding targets are USD, as in the plan.
 * Reaching a target does NOT switch anything on: see engine/release/eligibility.ts for what makes a feature available.
 */
export const STAGE_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type StageId = (typeof STAGE_IDS)[number];

export interface StageDef {
  id: StageId;
  slug: string;
  title: string;
  /** USD; null = available before the campaign */
  fundingTarget: number | null;
  summary: string;
  /** what the plan schedules for this goal */
  items: string[];
  /** illustrations supplied with the plan (public/plan) */
  images: { src: string; alt: string; width: number; height: number }[];
  /** clarification shown with the illustration, where the picture shows more than the goal includes */
  imageNote?: string;
}

const img = (name: string, alt: string, height: number, width = 1400) => ({ src: `/plan/${name}.jpg`, alt, width, height });

export const FUNDING_CURRENCY = 'USD' as const;

export const STAGES: readonly StageDef[] = [
  {
    id: 0, slug: 'preview', title: 'Public preview', fundingTarget: null,
    summary: 'Design your own case in 3D and download the files to print it yourself.',
    items: ['Pick a phone and design a case in real-time 3D', 'Colours, materials, basic patterns and textures', 'Designs save in your browser or your account', 'Download STL, 3MF, 3D models and drawings'],
    images: [],
  },
  {
    id: 1, slug: 'official-launch', title: 'Official launch', fundingTarget: 5000,
    summary: 'More phones, more materials and a full set of textures.',
    items: ['30+ phones available', 'Multicolour printing and material choices (PLA, PETG, TPU)', 'Many options in the Textures category', 'STL and multicolour 3MF export'],
    images: [img('launch-patterns', 'Honeycomb, Voronoi, wave, topographic and knurl cases', 702, 1378), img('launch-materials', 'PETG, TPU and PLA cases', 758, 1378)],
    imageNote: 'Concept illustration. Engraved and raised shapes, shown in the picture, arrive with goal 5; until then patterns are flush inlays.',
  },
  {
    id: 2, slug: 'advanced-customization', title: 'Advanced customization', fundingTarget: 7000,
    summary: 'More phones and full control over the shell.',
    items: ['20 more phones', 'Adjustable wall and back thickness', 'Edge forms', 'Camera protection shapes'],
    images: [],
  },
  {
    id: 3, slug: 'personalization', title: 'Personalization', fundingTarget: 10000,
    summary: 'Put your photos, logos and words on the case.',
    items: ['Photos and silhouettes', 'Logos', 'Custom text'],
    images: [img('personalization', 'Photo, silhouette, logo and text cases', 730)],
    imageNote: 'Concept illustration. Starts in inlay form (flush colour); raised and recessed versions follow with goal 5.',
  },
  {
    id: 4, slug: 'tablets', title: 'iPads and tablets', fundingTarget: 15000,
    summary: 'The same studio for tablets, with every feature that applies.',
    items: ['Up to 12 iPad models', 'Up to 15 Samsung Galaxy Tab models', 'All applicable released features'],
    images: [img('tablets', 'iPad and Galaxy Tab cases', 810)],
  },
  {
    id: 5, slug: 'engrave-emboss', title: 'Engraving and embossing', fundingTarget: 18000,
    summary: 'Recessed and raised 3D relief for photos, logos, text and shapes.',
    items: ['20 more phones', 'Engrave and emboss photos, logos, text and shapes', 'Raised and recessed textures'],
    images: [img('engrave-emboss', 'Engraved and embossed cases', 785)],
  },
  {
    id: 6, slug: 'accessories', title: 'Accessories', fundingTarget: 22000,
    summary: 'Functional add-ons built into the case.',
    items: ['Back ring grip', 'Kickstand, horizontal and vertical', 'Slots for necklace, keychain or charms', 'Back card holder'],
    images: [img('accessories', 'Ring grip, kickstand, lanyard and card-holder cases', 768)],
  },
  {
    id: 7, slug: 'ai-guidance', title: 'AI guidance and customer service', fundingTarget: 27000,
    summary: 'Help with your idea, from a guide and from people.',
    items: ['A chatbot that guides you and advises based on your idea', '24/7 customer service'],
    images: [img('ai-guidance', 'From idea to finished case with guidance', 703)],
  },
  {
    id: 8, slug: 'slicer-reports', title: 'Slicer integration and print reports', fundingTarget: 30000,
    summary: 'From design to slicer, with a report on what to expect.',
    items: ['Bambu Studio and OrcaSlicer presets on the platform', 'Reports on weak walls, possible failures and support needs', 'How many pieces the case prints in'],
    images: [img('slicer-reports', 'Slicer presets and printability report workflow', 808)],
  },
  {
    id: 9, slug: 'surface-effects', title: 'Premium surface effects', fundingTarget: 33000,
    summary: 'Fine flush inlays that stay smooth in the hand.',
    items: ['Carbon fibre', 'Galaxy and stars', 'Starry textures', 'Diamonds'],
    images: [img('surface-effects', 'Carbon fibre, galaxy, starry and diamond effects', 758)],
    imageNote: 'Concept illustration. Glitter and holographic looks depend on the filament; how close a print can get is still to be tested.',
  },
  {
    id: 10, slug: 'ai-design', title: 'AI works for you', fundingTarget: 40000,
    summary: 'Describe a case. Get an editable design.',
    items: ['Describe your idea in your own words', 'AI generates the case design', 'Edit the result and add your own touches'],
    images: [img('ai-design', 'Describe, generate and edit a case with AI', 796)],
  },
];

export const stageById = (id: StageId): StageDef => STAGES[id];
export const formatUSD = (n: number) => `$${n.toLocaleString('en-US')}`;
