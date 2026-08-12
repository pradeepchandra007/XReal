-- Who originally created a listing. Distinct from user_id, which is now the
-- *assigned* agent and can be reassigned by an admin — without this, the
-- original creator would be lost on reassignment.
-- References auth.users (not profiles): created_by comes from auth.uid(), and
-- admin accounts created directly in Supabase Auth have no profiles row.
alter table public.properties add column if not exists created_by uuid references auth.users(id) on delete set null;

-- Backfill: before reassignment existed, the poster was the owner.
update public.properties set created_by = user_id where created_by is null and user_id is not null;

-- Stamp the creator automatically so no client has to remember to send it.
-- auth.uid() resolves to whoever is logged in — the posting user on web/app,
-- or the admin/agent when created from the admin panel.
create or replace function public.set_property_created_by()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_by is null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_set_property_created_by on public.properties;
create trigger trg_set_property_created_by
before insert on public.properties
for each row execute function public.set_property_created_by();
