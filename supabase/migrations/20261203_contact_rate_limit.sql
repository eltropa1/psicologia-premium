create table if not exists public.contact_rate_limits (
  key text primary key,
  window_start timestamptz not null,
  attempts integer not null check (attempts >= 0)
);

alter table public.contact_rate_limits enable row level security;
revoke all on table public.contact_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.contact_rate_limits to service_role;

create or replace function public.check_contact_rate_limit(p_client_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_window timestamptz := date_trunc('hour', now());
  client_attempts integer;
  global_attempts integer;
begin
  if p_client_key !~ '^[a-f0-9]{64}$' then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(563218074);
  delete from public.contact_rate_limits where window_start < current_window;
  insert into public.contact_rate_limits as limits (key, window_start, attempts)
    values ('global', current_window, 0), (p_client_key, current_window, 0)
    on conflict (key) do update set
      window_start = excluded.window_start,
      attempts = case when limits.window_start = excluded.window_start then limits.attempts else 0 end;
  select attempts into client_attempts from public.contact_rate_limits where key = p_client_key;
  select attempts into global_attempts from public.contact_rate_limits where key = 'global';
  if client_attempts >= 5 or global_attempts >= 100 then return false; end if;
  update public.contact_rate_limits set attempts = attempts + 1 where key in ('global', p_client_key);
  return true;
end;
$$;

revoke execute on function public.check_contact_rate_limit(text) from public, anon, authenticated;
grant execute on function public.check_contact_rate_limit(text) to service_role;
