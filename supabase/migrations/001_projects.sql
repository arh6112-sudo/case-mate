-- CaseStudio cloud projects (optional; the app runs fully in local mode without Supabase).
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default 'Untitled case',
  design jsonb not null,
  thumbnail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_user_updated_idx on public.projects (user_id, updated_at desc);

alter table public.projects enable row level security;

create policy "Users read their own projects" on public.projects
  for select using (auth.uid() = user_id);
create policy "Users insert their own projects" on public.projects
  for insert with check (auth.uid() = user_id);
create policy "Users update their own projects" on public.projects
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete their own projects" on public.projects
  for delete using (auth.uid() = user_id);
