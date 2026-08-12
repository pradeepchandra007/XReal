-- Local gazetteer of localities, so search autocomplete runs against our own
-- database instead of an external geocoder. Populated from OpenStreetMap by
-- scripts/import-places.mjs. A few thousand rows for one state — small enough
-- to query instantly and refresh occasionally.
create table if not exists public.places (
  id          bigint primary key,          -- OSM node id, so re-imports upsert cleanly
  name        text not null,
  kind        text,                        -- city | town | village | suburb | neighbourhood | hamlet | locality
  district    text,
  state       text,
  latitude    double precision not null,
  longitude   double precision not null,
  updated_at  timestamptz not null default now()
);

-- Trigram index makes `ilike '%kompall%'` fast — a plain btree can't help with
-- a leading wildcard, which is exactly what prefix-as-you-type needs.
create extension if not exists pg_trgm;
create index if not exists idx_places_name_trgm on public.places using gin (name gin_trgm_ops);
create index if not exists idx_places_geo on public.places (latitude, longitude);

alter table public.places enable row level security;

-- Place names are public reference data — anyone searching needs to read them.
drop policy if exists "Anyone can read places" on public.places;
create policy "Anyone can read places"
on public.places
for select
to anon, authenticated
using (true);

-- Only the import script (service role) writes.
grant select on public.places to anon, authenticated;
grant select, insert, update, delete on public.places to service_role;
