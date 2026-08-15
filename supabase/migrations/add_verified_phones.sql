-- Phone numbers proven to belong to whoever submitted them, via Firebase phone
-- auth. Stored once and reused: a number verified last month doesn't get asked
-- for an OTP again, which is the whole point — each verification costs money.
--
-- Written only by the verify-firebase-phone Edge Function using the service
-- role. Nothing client-side may insert here, or the check would be worthless.
create table if not exists public.verified_phones (
  -- Normalised to 10 digits, matching normalizePhone() on the clients
  phone       text primary key,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  -- Attribution only; a number can be verified by a signed-out visitor
  user_id     uuid references auth.users(id) on delete set null,
  verify_count integer not null default 1
);

alter table public.verified_phones enable row level security;
-- No policies for anon/authenticated: the table is invisible and unwritable
-- from the client. Reads happen through the function below.
grant select, insert, update on public.verified_phones to service_role;

/**
 * Is this number already verified? Callable from the client so the UI can skip
 * the OTP step, but it only ever returns a boolean — the table itself stays
 * private, so this can't be used to enumerate who has used the site.
 */
create or replace function public.is_phone_verified(p_phone text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.verified_phones
    where phone = regexp_replace(p_phone, '\D', '', 'g')
       or phone = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
  );
$$;

grant execute on function public.is_phone_verified(text) to anon, authenticated;

/**
 * Enforce verification at insert time.
 *
 * The clients skip the OTP step when is_phone_verified() says so, but that's a
 * UX decision made in the browser. This trigger is what actually holds the
 * line — without it, anyone could POST an inquiry with an unverified number
 * straight to PostgREST and never touch our UI.
 */
create or replace function public.require_verified_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- No phone on the inquiry: nothing to verify (call-type inquiries)
  if new.phone is null or trim(new.phone) = '' then
    return new;
  end if;

  if not public.is_phone_verified(new.phone) then
    raise exception 'Phone number not verified'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

-- Deliberately NOT created yet. Enable it once the clients are deployed and
-- verifying, otherwise every existing inquiry form breaks immediately:
--
--   create trigger trg_require_verified_phone
--     before insert on public.inquiries
--     for each row execute function public.require_verified_phone();
