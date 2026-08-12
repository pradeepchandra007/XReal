-- Indian place names have many transliterations of the same locality —
-- Kompally / Kompalli / Kompalle. A plain `ilike '%kompally%'` matches none of
-- the others, so autocomplete misses the place the user meant. This uses
-- pg_trgm similarity so near-spellings still match, while still preferring
-- literal substring hits.
create extension if not exists pg_trgm;

create or replace function public.search_places(
  p_query    text,
  p_min_lat  double precision default -90,
  p_max_lat  double precision default  90,
  p_min_lng  double precision default -180,
  p_max_lng  double precision default  180,
  p_limit    integer          default 40
)
returns table (
  name       text,
  kind       text,
  latitude   double precision,
  longitude  double precision,
  score      real
)
language sql
stable
as $$
  select
    p.name,
    p.kind,
    p.latitude,
    p.longitude,
    -- Exact substring beats a fuzzy match, so it sorts first
    (case when p.name ilike '%' || p_query || '%' then 1.0
          else similarity(p.name, p_query) end)::real as score
  from public.places p
  where p.latitude between p_min_lat and p_max_lat
    and p.longitude between p_min_lng and p_max_lng
    and (
      p.name ilike '%' || p_query || '%'
      or similarity(p.name, p_query) > 0.35   -- tolerates a letter or two differing
    )
  order by score desc, length(p.name)         -- shorter name = less noise
  limit p_limit;
$$;

grant execute on function public.search_places(text, double precision, double precision, double precision, double precision, integer)
  to anon, authenticated;
