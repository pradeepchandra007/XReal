-- Stadia Maps replaces Photon as the external geocoder when an API key is
-- configured. Both values stay allowed: existing rows reference 'photon', and
-- a deploy without the key still falls back to it.
alter table public.geo_lookup_logs
  drop constraint if exists geo_lookup_logs_source_check;

alter table public.geo_lookup_logs
  add constraint geo_lookup_logs_source_check
  check (source in ('properties', 'places', 'photon', 'stadia', 'none'));
