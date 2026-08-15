-- Manual boost. Higher sorts first, everywhere a list of properties is built.
--
-- 0 is the default and means "no boost", so existing listings keep their
-- current created_at ordering and nothing changes until a value is set.
-- Negative values are allowed and push a listing down, which is occasionally
-- useful for stale stock you don't want to delete.
alter table public.properties
  add column if not exists priority integer not null default 0;

-- Every listing query sorts priority desc, created_at desc. A composite index
-- matching that order lets Postgres skip the sort entirely.
create index if not exists idx_properties_priority_created
  on public.properties (priority desc, created_at desc)
  where status = 'active';

comment on column public.properties.priority is
  'Manual boost: higher sorts first. 0 = normal. Set from the admin panel.';
