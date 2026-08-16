-- "Plot around ORR" as a first-class property type.
--
-- These are land parcels along the Outer Ring Road corridor, which buyers
-- shop for as their own category rather than as generic land. Made a real
-- type (not a saved filter) so agents pick it once at listing time and it
-- can't drift out of sync with an area list.
--
-- Trade-off worth knowing: a listing is one type, so an ORR plot no longer
-- appears under "Land". The clients compensate by including orr_plot wherever
-- land is filtered.
alter table public.properties
  drop constraint if exists properties_type_check;

alter table public.properties
  add constraint properties_type_check
  check (type in ('apartment', 'house', 'villa', 'land', 'commercial', 'orr_plot'));
