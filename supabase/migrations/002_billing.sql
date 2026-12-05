-- CaseStudio billing: who may export what. Rows are written ONLY by the Stripe webhook (Edge Function with the
-- service-role key). Signed-in users can read their own rows; there are no insert/update/delete policies, so a
-- browser can never grant itself access.

-- Stripe customer per user (created by the create-checkout function on first purchase)
create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  created_at timestamptz not null default now()
);

alter table public.billing_customers enable row level security;
create policy "Users read their own billing customer" on public.billing_customers
  for select using (auth.uid() = user_id);

-- Entitlements: a single-design purchase (design id + phone model) or a subscription (monthly / yearly)
create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('design', 'subscription')),
  -- single design purchase: exports of this design for this phone model
  design_id text,
  phone_id text,
  design_name text,
  -- subscription
  plan text check (plan in ('monthly', 'yearly')),
  -- Stripe status: 'active' for paid designs; subscription status ('active', 'trialing', 'past_due', 'canceled', ...)
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_session_id text unique,
  stripe_subscription_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint entitlement_shape check (
    (kind = 'design' and design_id is not null and phone_id is not null)
    or (kind = 'subscription' and stripe_subscription_id is not null)
  )
);

create index if not exists entitlements_user_idx on public.entitlements (user_id);

alter table public.entitlements enable row level security;
create policy "Users read their own entitlements" on public.entitlements
  for select using (auth.uid() = user_id);
