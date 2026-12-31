-- Execute no SQL Editor do seu próprio projeto Supabase.
create table if not exists public.planner_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.planner_states enable row level security;
drop policy if exists "own planner" on public.planner_states;
create policy "own planner" on public.planner_states for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.push_subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null,
  primary key (user_id,endpoint)
);
alter table public.push_subscriptions enable row level security;
-- Server-only: authenticated users cannot read any subscriptions directly.
revoke all on public.push_subscriptions from anon, authenticated;

create table if not exists public.push_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  delivery_key text not null,
  created_at timestamptz default now(),
  primary key(user_id,endpoint,delivery_key)
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from anon, authenticated;
