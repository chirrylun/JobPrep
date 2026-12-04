-- How the API records a confirmed payment. Service role only: nothing here is callable from the browser.

-- Naira paid up front. Safe to call twice for the same checkout: the second call does nothing.
create or replace function public.grant_prepaid(p_user uuid, p_role text, p_months int, p_checkout text, p_customer text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur public.subscriptions;
  base timestamptz;
begin
  if p_role not in ('seeker', 'recruiter') or p_months not in (1, 3, 12) then raise exception 'bad plan'; end if;
  insert into public.billing_events (event_id, kind) values (p_checkout, 'prepaid') on conflict do nothing;
  if not found then return 'already-applied'; end if;

  select * into cur from public.subscriptions where user_id = p_user and role = p_role for update;
  -- Extend from the end of any time they have already paid for, so nobody loses days by paying early.
  base := greatest(now(), case when cur.status in ('active', 'canceled') then coalesce(cur.current_period_end, now()) else now() end);

  insert into public.subscriptions (user_id, role, source, status, currency, current_period_end, bachs_customer_id)
  values (p_user, p_role, 'prepaid', 'active', 'NGN', base + make_interval(months => p_months), p_customer)
  on conflict (user_id, role) do update set
    source = case when public.subscriptions.source = 'card' and public.subscriptions.status in ('trialing', 'active', 'past_due')
                  then public.subscriptions.source else 'prepaid' end,
    status = 'active',
    currency = 'NGN',
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = false,
    bachs_customer_id = coalesce(excluded.bachs_customer_id, public.subscriptions.bachs_customer_id),
    updated_at = now();
  return 'applied';
end;
$$;
revoke all on function public.grant_prepaid(uuid, text, int, text, text) from public, anon, authenticated;
grant execute on function public.grant_prepaid(uuid, text, int, text, text) to service_role;

-- Mirror a Bachs card subscription. It states the whole truth each time, so it is safe to repeat.
create or replace function public.sync_card_subscription(
  p_user uuid, p_role text, p_status text, p_interval text, p_trial_end timestamptz,
  p_period_end timestamptz, p_cancel_at_end boolean, p_customer text, p_sub text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare mapped text;
begin
  if p_role not in ('seeker', 'recruiter') then raise exception 'bad role'; end if;
  mapped := case p_status
    when 'trialing' then 'trialing' when 'active' then 'active' when 'past_due' then 'past_due'
    when 'canceled' then 'canceled' else 'expired' end;

  insert into public.subscriptions (user_id, role, source, status, billing_interval, currency, trial_ends_at,
                                    current_period_end, cancel_at_period_end, bachs_customer_id, bachs_subscription_id)
  values (p_user, p_role, 'card', mapped, p_interval, 'USD', p_trial_end, p_period_end, coalesce(p_cancel_at_end, false), p_customer, p_sub)
  on conflict (user_id, role) do update set
    source = 'card', status = excluded.status, billing_interval = excluded.billing_interval, currency = 'USD',
    trial_ends_at = excluded.trial_ends_at, current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end, bachs_customer_id = excluded.bachs_customer_id,
    bachs_subscription_id = excluded.bachs_subscription_id, updated_at = now();
end;
$$;
revoke all on function public.sync_card_subscription(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text) from public, anon, authenticated;
grant execute on function public.sync_card_subscription(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text) to service_role;
