-- Records where each place lookup was answered from, so the admin panel can
-- show how much traffic is served locally vs sent to the external geocoder.
-- Written from the browser on every search, so it's deliberately tiny.
create table if not exists public.geo_lookup_logs (
  id          bigserial primary key,
  term        text,
  source      text not null check (source in ('properties', 'places', 'photon', 'none')),
  created_at  timestamptz not null default now()
);

create index if not exists idx_geo_lookup_logs_created on public.geo_lookup_logs (created_at desc);
create index if not exists idx_geo_lookup_logs_source on public.geo_lookup_logs (source, created_at desc);

alter table public.geo_lookup_logs enable row level security;

-- Anyone searching can write a log line...
drop policy if exists "Anyone can log a lookup" on public.geo_lookup_logs;
create policy "Anyone can log a lookup"
on public.geo_lookup_logs
for insert
to anon, authenticated
with check (true);

-- ...but nobody can read them back. The admin panel reads via the service-role
-- key, which bypasses RLS, so search terms stay private from other visitors.
grant insert on public.geo_lookup_logs to anon, authenticated;
grant usage, select on sequence public.geo_lookup_logs_id_seq to anon, authenticated;
grant select, insert, update, delete on public.geo_lookup_logs to service_role;

-- Daily counts per source. Aggregating in SQL keeps the admin page from
-- downloading every row just to count them.
create or replace function public.geo_lookup_stats(p_days integer default 30)
returns table (day date, source text, count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select date_trunc('day', created_at)::date as day,
         source,
         count(*) as count
  from public.geo_lookup_logs
  where created_at >= now() - (p_days || ' days')::interval
  group by 1, 2
  order by 1;
$$;

-- Only the admin panel (service role) calls this.
revoke execute on function public.geo_lookup_stats(integer) from anon, authenticated;
grant execute on function public.geo_lookup_stats(integer) to service_role;
