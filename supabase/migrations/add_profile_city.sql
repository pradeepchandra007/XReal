-- Lets a user set a home city, used as a fallback signal (after saved/viewed
-- history) to personalize the "Featured Listings" section on Home.
alter table public.profiles add column if not exists city text;

-- profiles already has "profiles_update_own"; ensure it exists in case this
-- environment's schema drifted from lib/schema.sql.
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

drop policy if exists "profiles_select_all" on public.profiles;
create policy "profiles_select_all"
on public.profiles
for select
to authenticated, anon
using (true);

-- Explicit grants — RLS policies alone don't grant table access in Postgres.
grant select, update on public.profiles to authenticated;
grant select on public.profiles to anon;
grant select, insert, update, delete on public.profiles to service_role;
