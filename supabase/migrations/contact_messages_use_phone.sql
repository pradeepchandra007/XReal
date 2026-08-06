-- Contact form now collects a mobile number instead of an email address.
alter table public.contact_messages add column if not exists phone text;
alter table public.contact_messages alter column email drop not null;

update public.contact_messages set phone = '' where phone is null;
alter table public.contact_messages alter column phone set not null;
