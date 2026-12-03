-- Slack for late renewal notices, and access stays on while Bachs retries a failed card (7 days).
create or replace function public.is_entitled(p_user uuid, p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = p_user and s.role = p_role and (
      (s.status = 'trialing' and coalesce(s.trial_ends_at, '-infinity') > now() - interval '1 day')
      or (s.status = 'active' and coalesce(s.current_period_end, 'infinity') + case when s.source = 'card' then interval '1 day' else interval '0' end > now())
      or (s.status = 'past_due' and coalesce(s.current_period_end, '-infinity') + interval '7 days' > now())
      or (s.status = 'canceled' and coalesce(s.current_period_end, '-infinity') > now())
    )
  );
$$;
revoke all on function public.is_entitled(uuid, text) from public, anon, authenticated;
grant execute on function public.is_entitled(uuid, text) to service_role;
