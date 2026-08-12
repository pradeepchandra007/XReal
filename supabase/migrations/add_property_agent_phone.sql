-- The public "Call" button needs the assigned agent's number. Reading it from
-- profiles client-side would mean exposing other users' phone numbers to
-- anyone, so instead mirror just the assigned agent's number onto the listing.
-- Kept in sync by triggers on both sides.
alter table public.properties add column if not exists agent_phone text;

-- Backfill from the currently assigned agent/poster.
update public.properties p
set agent_phone = pr.phone
from public.profiles pr
where pr.id = p.user_id and pr.phone is not null;

-- Reassigning a listing should pull in the new agent's number.
create or replace function public.sync_property_agent_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is null then
    new.agent_phone := null;
  elsif tg_op = 'INSERT' or new.user_id is distinct from old.user_id then
    select phone into new.agent_phone from public.profiles where id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_property_agent_phone on public.properties;
create trigger trg_sync_property_agent_phone
before insert or update of user_id on public.properties
for each row execute function public.sync_property_agent_phone();

-- An agent updating their own phone should update their listings too.
create or replace function public.sync_agent_phone_to_properties()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.phone is distinct from old.phone then
    update public.properties set agent_phone = new.phone where user_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_sync_agent_phone_to_properties on public.profiles;
create trigger trg_sync_agent_phone_to_properties
after update of phone on public.profiles
for each row execute function public.sync_agent_phone_to_properties();
