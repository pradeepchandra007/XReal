-- Tracks the most recent time each logged-in user viewed each property.
-- One row per (user, property) pair — re-viewing just bumps viewed_at,
-- so "recently visited" is a simple order-by query, not a growing log.
create table if not exists public.property_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  unique (user_id, property_id)
);

create index if not exists idx_property_views_user on public.property_views(user_id, viewed_at desc);

alter table public.property_views enable row level security;

drop policy if exists "Users can log their own views" on public.property_views;
create policy "Users can log their own views"
on public.property_views
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own views" on public.property_views;
create policy "Users can update their own views"
on public.property_views
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can read their own views" on public.property_views;
create policy "Users can read their own views"
on public.property_views
for select
to authenticated
using (auth.uid() = user_id);

-- Base table grants — admin panel reads all users' views via the service-role key,
-- which bypasses RLS but still needs the underlying grant.
grant select, insert, update on public.property_views to authenticated;
grant select, insert, update, delete on public.property_views to service_role;
