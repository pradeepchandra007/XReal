-- Adds "commercial" as a valid properties.type value.
-- Postgres auto-names an inline CHECK constraint "<table>_<column>_check"
-- unless it was created with an explicit name, so this targets that default.
alter table public.properties drop constraint if exists properties_type_check;
alter table public.properties add constraint properties_type_check
  check (type in ('apartment', 'house', 'villa', 'land', 'commercial'));
