-- Generalised rate limiting, so each new paid endpoint doesn't need its own
-- table. `scope` separates counters ('otp_ip', 'otp_phone', 'ai', …).
--
-- ai_rate_limits stays as-is; the AI function keeps using it. New callers use
-- this one, and that can be consolidated later without a rush.
create table if not exists public.rate_limits (
  scope        text        not null,
  -- IP, phone number, user id — whatever the caller counts by
  subject      text        not null,
  window_start timestamptz not null,
  count        integer     not null default 0,
  primary key (scope, subject, window_start)
);

create index if not exists idx_rate_limits_window
  on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;
-- No anon/authenticated policies: only Edge Functions using the service role.
grant select, insert, update, delete on public.rate_limits to service_role;

/**
 * Count one request against a scope+subject and report whether it's allowed.
 *
 * Increment and check happen in a single statement so two concurrent requests
 * can't both read "4 of 5" and both proceed.
 */
create or replace function public.rate_limit_hit(
  p_scope text,
  p_subject text,
  p_limit integer,
  p_window_minutes integer
)
returns table (allowed boolean, used integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz;
  v_count  integer;
begin
  -- Fixed windows: one row per subject per window, a single upsert to maintain
  v_window := to_timestamp(
    floor(extract(epoch from now()) / (p_window_minutes * 60)) * (p_window_minutes * 60)
  );

  insert into public.rate_limits (scope, subject, window_start, count)
  values (p_scope, p_subject, v_window, 1)
  on conflict (scope, subject, window_start)
    do update set count = public.rate_limits.count + 1
  returning public.rate_limits.count into v_count;

  -- Opportunistic cleanup, ~1 call in 100 — no cron job needed
  if random() < 0.01 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;

  return query select v_count <= p_limit, v_count;
end;
$$;

revoke execute on function public.rate_limit_hit(text, text, integer, integer) from anon, authenticated;
grant execute on function public.rate_limit_hit(text, text, integer, integer) to service_role;
