-- Rate limiting for the public AI assistant endpoint.
--
-- The function runs with --no-verify-jwt so signed-out visitors can use it,
-- which means anyone who finds the URL can script it. Each call costs real
-- money, so requests are counted per IP per hour.
--
-- Written and read only by the Edge Function via the service role — no RLS
-- policies for anon/authenticated, so the table is invisible to the client.
create table if not exists public.ai_rate_limits (
  ip          text        not null,
  window_start timestamptz not null,
  count       integer     not null default 0,
  primary key (ip, window_start)
);

create index if not exists idx_ai_rate_limits_window
  on public.ai_rate_limits (window_start);

alter table public.ai_rate_limits enable row level security;
-- No policies granted to anon/authenticated: only the service role reaches it.
grant select, insert, update, delete on public.ai_rate_limits to service_role;

/**
 * Count one request and report whether the caller is over the limit.
 *
 * Does the increment and the check in a single statement so two concurrent
 * requests can't both read "9 of 20" and both proceed — the atomic upsert is
 * the whole point of doing this in SQL rather than in the function.
 */
create or replace function public.ai_rate_limit_hit(
  p_ip text,
  p_limit integer default 20,
  p_window_minutes integer default 60
)
returns table (allowed boolean, used integer, limit_per_window integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz;
  v_count  integer;
begin
  -- Fixed windows rather than a sliding log: one row per IP per window keeps
  -- this to a single upsert, and the extra precision isn't worth the writes.
  v_window := date_trunc('hour', now())
            + (floor(extract(minute from now()) / p_window_minutes) * p_window_minutes) * interval '1 minute';

  insert into public.ai_rate_limits (ip, window_start, count)
  values (p_ip, v_window, 1)
  on conflict (ip, window_start)
    do update set count = public.ai_rate_limits.count + 1
  returning public.ai_rate_limits.count into v_count;

  -- Opportunistic cleanup, roughly 1 call in 100 — avoids needing a cron job
  -- for a table that would otherwise grow forever.
  if random() < 0.01 then
    delete from public.ai_rate_limits where window_start < now() - interval '1 day';
  end if;

  return query select v_count <= p_limit, v_count, p_limit;
end;
$$;

revoke execute on function public.ai_rate_limit_hit(text, integer, integer) from anon, authenticated;
grant execute on function public.ai_rate_limit_hit(text, integer, integer) to service_role;
