-- Safe to run even if add_property_view_count.sql wasn't applied yet.
alter table public.property_views add column if not exists view_count integer not null default 1;

-- Denormalize view stats onto properties itself so the admin panel can sort
-- and paginate by them directly (aggregating property_views on every list
-- query wouldn't support server-side ORDER BY + pagination cleanly).
alter table public.properties add column if not exists view_count integer not null default 0;
alter table public.properties add column if not exists unique_viewer_count integer not null default 0;

create index if not exists idx_properties_view_count on public.properties(view_count desc);
create index if not exists idx_properties_unique_viewer_count on public.properties(unique_viewer_count desc);

-- Backfill from existing property_views rows.
update public.properties p set
  view_count = coalesce(v.total_views, 0),
  unique_viewer_count = coalesce(v.unique_viewers, 0)
from (
  select property_id, sum(view_count) as total_views, count(*) as unique_viewers
  from public.property_views
  group by property_id
) v
where v.property_id = p.id;

-- Re-log a view: bump properties.view_count every time, and
-- properties.unique_viewer_count only the first time this user views it.
-- SECURITY DEFINER because a regular user's RLS only lets them update their
-- OWN listings, but view logging has to update whichever property was
-- viewed. auth.uid() still correctly resolves to the calling user even in a
-- SECURITY DEFINER function, so we pass that through explicitly rather than
-- trusting any caller-supplied user id.
create or replace function public.log_property_view(p_property_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  was_new_viewer boolean;
begin
  insert into public.property_views (user_id, property_id, viewed_at, view_count)
  values (auth.uid(), p_property_id, now(), 1)
  on conflict (user_id, property_id)
  do update set view_count = public.property_views.view_count + 1, viewed_at = now()
  returning (xmax = 0) into was_new_viewer;

  update public.properties
  set view_count = view_count + 1,
      unique_viewer_count = unique_viewer_count + (case when was_new_viewer then 1 else 0 end)
  where id = p_property_id;
end;
$$;

grant execute on function public.log_property_view(uuid) to authenticated;
