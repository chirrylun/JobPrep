-- Hands-on attempts (simulations, coding) that ran out of time and were never closed. The API closes them on a timer.
-- Looked up here so abandoned question tests, which the database closes itself, never crowd them out of the list.
create or replace function public.expired_hands_on(p_grace_seconds int, p_limit int) returns table (attempt_id uuid, user_id uuid, settings jsonb)
language sql stable security definer set search_path = '' as $$
  select a.id, a.user_id, t.settings
    from public.test_attempts a join public.tests t on t.id = a.test_id
   where a.status = 'in_progress' and a.expires_at is not null and a.expires_at < now() - make_interval(secs => p_grace_seconds)
     and (t.settings ? 'sim' or t.settings ? 'code')
   order by a.expires_at limit least(greatest(p_limit, 1), 200)
$$;
revoke all on function public.expired_hands_on(int, int) from public, anon, authenticated;
grant execute on function public.expired_hands_on(int, int) to service_role;
