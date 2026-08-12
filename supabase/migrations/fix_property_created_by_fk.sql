-- created_by is stamped from auth.uid(), but not every authenticated account
-- has a public.profiles row (admin accounts created straight in Supabase Auth
-- never went through the signup trigger). Pointing the FK at auth.users — the
-- table auth.uid() actually comes from — fixes the insert failure.
alter table public.properties drop constraint if exists properties_created_by_fkey;
alter table public.properties
  add constraint properties_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;
