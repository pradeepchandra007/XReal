-- property_views has one row per (user, property) — great for "recently
-- visited" but it can't tell "1 user viewed 5 times" apart from "1 user
-- viewed once" since a re-view just bumped viewed_at. Add a counter so the
-- admin panel can show both total views and unique viewers per property:
--   unique viewers = count(*) rows for that property
--   total views    = sum(view_count) for that property
alter table public.property_views add column if not exists view_count integer not null default 1;

-- Atomically log a view: insert a new row (view_count = 1), or bump the
-- existing row's view_count + timestamp if this user already viewed it.
-- Runs as the caller (not SECURITY DEFINER) so the existing RLS policies
-- (insert/update own row only) still apply.
create or replace function public.log_property_view(p_property_id uuid)
returns void
language sql
as $$
  insert into public.property_views (user_id, property_id, viewed_at, view_count)
  values (auth.uid(), p_property_id, now(), 1)
  on conflict (user_id, property_id)
  do update set view_count = public.property_views.view_count + 1, viewed_at = now();
$$;

grant execute on function public.log_property_view(uuid) to authenticated;
