-- saved_properties had RLS policies but no explicit table grants and no UPDATE
-- policy. RLS policies alone don't grant table access in Postgres — without
-- these grants, the admin panel's service-role reads (and any upsert-on-conflict
-- from a logged-in user) can fail with 42501: permission denied.

drop policy if exists "saved_update_own" on public.saved_properties;
create policy "saved_update_own"
on public.saved_properties
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

grant select, insert, update, delete on public.saved_properties to authenticated;
grant select, insert, update, delete on public.saved_properties to service_role;
