-- Contact form submissions from the public "Contact Us" page
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text,
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'replied')),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

-- Anyone (including logged-out visitors) can submit a message
drop policy if exists "Public can submit contact messages" on public.contact_messages;
create policy "Public can submit contact messages"
on public.contact_messages
for insert
to anon, authenticated
with check (true);

-- No public select/update policy — admin panel reads/writes via the service-role key,
-- which bypasses RLS entirely, so contact messages stay private.

-- Base table grants — required even for service_role, since RLS bypass doesn't
-- imply table-level privileges. Without this, PostgREST returns 42501.
grant insert on public.contact_messages to anon, authenticated;
grant select, insert, update, delete on public.contact_messages to service_role;
