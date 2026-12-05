-- One-off plans can now be paid in naira, US dollars or pounds.
alter table public.subscriptions drop constraint if exists subscriptions_currency_check;
alter table public.subscriptions add constraint subscriptions_currency_check check (currency in ('USD', 'GBP', 'NGN'));

drop function if exists public.grant_prepaid(uuid, text, int, text, text);
create or replace function public.grant_prepaid(p_user uuid, p_role text, p_months int, p_checkout text, p_customer text, p_currency text default 'NGN')
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  cur public.subscriptions;
  base timestamptz;
begin
  if p_role not in ('seeker', 'recruiter') or p_months not in (1, 3, 12) or p_currency not in ('NGN', 'USD', 'GBP') then raise exception 'bad plan'; end if;
  insert into public.billing_events (event_id, kind) values (p_checkout, 'prepaid') on conflict do nothing;
  if not found then return 'already-applied'; end if;

  select * into cur from public.subscriptions where user_id = p_user and role = p_role for update;
  base := greatest(now(), case when cur.status in ('active', 'canceled') then coalesce(cur.current_period_end, now()) else now() end);

  insert into public.subscriptions (user_id, role, source, status, currency, current_period_end, bachs_customer_id)
  values (p_user, p_role, 'prepaid', 'active', p_currency, base + make_interval(months => p_months), p_customer)
  on conflict (user_id, role) do update set
    source = case when public.subscriptions.source = 'card' and public.subscriptions.status in ('trialing', 'active', 'past_due')
                  then public.subscriptions.source else 'prepaid' end,
    status = 'active',
    currency = case when public.subscriptions.source = 'card' and public.subscriptions.status in ('trialing', 'active', 'past_due')
                    then public.subscriptions.currency else p_currency end,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = false,
    bachs_customer_id = coalesce(excluded.bachs_customer_id, public.subscriptions.bachs_customer_id),
    updated_at = now();
  return 'applied';
end;
$$;
revoke all on function public.grant_prepaid(uuid, text, int, text, text, text) from public, anon, authenticated;
grant execute on function public.grant_prepaid(uuid, text, int, text, text, text) to service_role;
