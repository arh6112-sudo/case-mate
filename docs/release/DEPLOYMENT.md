# Deployment

Pushing to `main` builds and deploys the site through Cloudflare (`https://case-mate.arh6112.workers.dev`). There is no separate release step.

## Public preview (stage 0)

1. All tests pass on the integration branch; `node node_modules/next/dist/bin/next build` succeeds.
2. In the Cloudflare build variables, `NEXT_PUBLIC_RELEASE_STAGE` is **not set**.
3. Merge to `main` and push.
4. On the live site, check: the studio opens, the "Public preview" label shows, the 2D view opens, a download on `/export` works, `/admin` shows nothing without an administrator account.

No Supabase or Stripe setup is needed for this. Without a release state on the server the site stays in the preview.

What changes for visitors of the current site: downloads are open and free, and people can sign up and save designs online (setup: [../ACCOUNTS.md](../ACCOUNTS.md)). Saved projects stay; projects with locked features open read-only.

## Official launch (stage 1)

Follow [PAYMENTS.md](../PAYMENTS.md) (migrations 004 and 005, Edge Functions, Stripe, SMTP, build variables), then close the open points in [OWNER-DECISIONS.md](OWNER-DECISIONS.md), then set the stage and the approvals in `/admin`. Test on a staging project with Stripe test mode first.

## Going back

- **Release state:** `/admin` → History → roll back. Takes effect on the next page load.
- **Site version:** in Cloudflare, Workers & Pages → `case-mate` → Deployments, roll back to the previous deployment; or `git revert` the merge commit and push.
- **Database:** 004 and 005 add tables and functions; leave them in place when rolling the site back.
