-- Optional back-office field for the property owner's contact (distinct from
-- contact_phone, which is the public-facing number shown to buyers). Only
-- surfaced in the admin panel's create/edit form and detail view — the web
-- and app property pages never select/render this column.
alter table public.properties add column if not exists owner_contact text;
