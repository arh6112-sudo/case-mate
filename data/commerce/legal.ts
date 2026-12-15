/**
 * Legal and information pages (/legal/…). Drafts: they describe what the software does and name what the owner still has
 * to supply. They are not legal advice and have not been reviewed. Business details come from ./business.ts.
 */
import { REWARDS } from './rewards';

export interface LegalPage {
  slug: string;
  title: string;
  intro: string;
  sections: { heading: string; text: string[] }[];
  /** what the owner must add before launch */
  missing: string[];
  /** shows the business details */
  business?: boolean;
}

/**
 * Consent before buying digital content (EU consumer law: immediate delivery and loss of the right of withdrawal).
 * DRAFT wording, to be approved by the owner's legal adviser; the version is stored with every Stripe session.
 */
export const CHECKOUT_CONSENT = {
  version: 'draft-2026-12-14',
  text: 'I want my exports to be available immediately. I understand that I lose my right of withdrawal for an export once its download has started.',
} as const;

export const LEGAL_PAGES: readonly LegalPage[] = [
  { slug: 'imprint', title: 'Imprint', intro: 'Who runs CASEVO.', business: true, sections: [], missing: ['Full business details (Impressum)'] },
  {
    slug: 'privacy', title: 'Privacy', intro: 'What CASEVO stores, and where.',
    sections: [
      { heading: 'In your browser', text: ['Designs, settings and uploaded pictures are kept in your browser’s storage. You can clear them on the Account page.', 'Cases are calculated on your device.'] },
      { heading: 'With an account', text: ['Accounts use Supabase. It stores your email address, your sign-in data and your projects with their preview pictures, your name if you enter it, and a list of your downloads.', 'Other users cannot see your projects.'] },
      { heading: 'Payments', text: ['Payments are not open yet. They will be handled by Stripe. CASEVO does not receive your card number; it stores which plan or exports you bought.'] },
      { heading: 'Hosting', text: ['The site is delivered through Cloudflare, which processes technical data such as your IP address.'] },
    ],
    missing: ['Controller and contact details', 'Legal bases and storage periods', 'Processor agreements and server locations', 'Your rights and the responsible authority'],
  },
  {
    slug: 'terms', title: 'Terms of use', intro: 'The rules for using CASEVO.',
    sections: [
      { heading: 'Public preview', text: ['CASEVO starts as a public preview. Features are released step by step and can change.'] },
      { heading: 'Your designs', text: ['Use only pictures, logos and text you have the right to use.'] },
      { heading: 'Printing and fit', text: ['Checks in the studio are estimates. Print a test case before you rely on the fit.'] },
    ],
    missing: ['Contract partner', 'Liability, governing law and dispute resolution', 'Rules for prohibited content'],
  },
  {
    slug: 'subscription', title: 'Subscription terms', intro: 'For monthly plans and single exports.',
    sections: [
      { heading: 'Monthly plans', text: ['The planned prices are on the Pricing page. Plans renew monthly until cancelled.'] },
      { heading: 'Exports', text: ['Only exports that finish are counted. A failed export does not use up your quota.'] },
    ],
    missing: ['What counts as one export', 'When monthly exports reset, and whether purchased exports expire', 'Whether prices include VAT', 'Fair use for unlimited exports'],
  },
  {
    slug: 'refunds', title: 'Cancellation and refunds', intro: 'For plans and purchased exports.',
    sections: [
      { heading: 'Cancelling a plan', text: ['Plans can be cancelled at any time from your account (Manage subscription). The plan stays active until the end of the period already paid.'] },
      { heading: 'Immediate delivery', text: ['Before paying you are asked to agree that exports are available immediately and that the right of withdrawal ends once a download has started. Without that agreement no purchase can be started.'] },
    ],
    missing: ['Withdrawal instructions and model form', 'Approved wording of the consent to immediate delivery', 'Refund rules for plans and exports'],
  },
  {
    slug: 'digital-delivery', title: 'Digital delivery', intro: 'What you receive when you export.',
    sections: [
      { heading: 'What is delivered', text: ['An export is a set of files generated in your browser from your design, for example one ZIP per case, with a print file for every part, the complete 3MF, component information and assembly instructions.', 'Nothing is shipped. Files are not stored on our servers.'] },
      { heading: 'When it counts', text: ['An export counts only once its files were produced. Failed or cancelled exports, and retries of the same request, are not counted.'] },
      { heading: 'Printing', text: ['Fit depends on your printer, material and settings. Profiles marked as estimated have not been measured; no case has been confirmed by a test print yet.'] },
    ],
    missing: ['Approved wording for the delivery and withdrawal rules', 'Support and complaint process'],
  },
  {
    slug: 'crowdfunding', title: 'Crowdfunding information', intro: 'What the campaign plans to offer. Rewards cannot be redeemed yet.',
    sections: [
      { heading: 'Goals', text: ['The Roadmap shows every goal and its funding target. Reaching a target does not release a feature at once; it becomes available once it is ready.'] },
      { heading: 'Planned rewards', text: REWARDS.map((r) => `€${r.euros}: ${r.access}, ${r.exportsPerMonth} exports per month${r.alternative ? `, or ${r.alternative}% off instead` : ''}.`) },
    ],
    missing: ['Campaign platform and its terms', 'Which plan the free access corresponds to', 'What the discounts apply to, and for how long', 'What happens if a goal is not reached'],
  },
  {
    slug: 'account-data', title: 'Your account data', intro: 'How to see or remove your data.',
    sections: [
      { heading: 'On this device', text: ['The Account page can remove everything stored in this browser.'] },
      { heading: 'In your account', text: ['Delete saved designs under My Designs. Change your name, email address and password on the Account page.'] },
    ],
    missing: ['How to request a copy of your data (contact address)', 'How to delete your account and what is kept for tax records'],
  },
  { slug: 'contact', title: 'Contact', intro: 'How to reach CASEVO.', business: true, sections: [], missing: ['Contact address'] },
];
