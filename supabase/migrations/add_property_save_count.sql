-- Denormalized count of how many users have saved/bookmarked each listing, so
-- the admin panel can filter and sort on it with normal indexed queries.
-- Maintained by trigger because saves are plain inserts/deletes from the web
-- and app clients (no RPC to hook into).
alter table public.properties add column if not exists save_count integer not null default 0;

create index if not exists idx_properties_save_count on public.properties(save_count desc);

-- Backfill from existing saves.
update public.properties p
set save_count = coalesce(s.cnt, 0)
from (
  select property_id, count(*) as cnt
  from public.saved_properties
  group by property_id
) s
where s.property_id = p.id;

-- Zero out anything with no saves (in case of stale values from a re-run).
update public.properties p
set save_count = 0
where not exists (select 1 from public.saved_properties s where s.property_id = p.id)
  and save_count <> 0;

create or replace function public.sync_property_save_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'INSERT') then
    update public.properties set save_count = save_count + 1 where id = new.property_id;
  elsif (tg_op = 'DELETE') then
    update public.properties set save_count = greatest(save_count - 1, 0) where id = old.property_id;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_sync_property_save_count on public.saved_properties;
create trigger trg_sync_property_save_count
after insert or delete on public.saved_properties
for each row execute function public.sync_property_save_count();
