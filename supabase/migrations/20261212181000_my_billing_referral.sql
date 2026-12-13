-- my_billing also reports referral time. Someone with referral time and no subscription row of that kind
-- sees one line for it (source 'referral'), so the billing page can say "Plus until <date>".
create or replace function public.my_billing()
returns table(role text, source text, status text, billing_interval text, currency text, trial_ends_at timestamptz,
              current_period_end timestamptz, cancel_at_period_end boolean, entitled boolean, tier text)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  return query
    select s.role, s.source, s.status, s.billing_interval, s.currency, s.trial_ends_at, s.current_period_end,
           s.cancel_at_period_end, public.is_entitled(uid, s.role),
           case when s.role = 'recruiter' then public._recruiter_tier(uid) else null end
    from public.subscriptions s where s.user_id = uid
    union all
    select g.role, 'referral', 'active', null, null, null, max(g.ends_at), false, true,
           case when g.role = 'recruiter' then public._recruiter_tier(uid) else null end
    from public.referral_grants g
    where g.user_id = uid and g.starts_at <= now() and g.ends_at > now()
      and not exists (select 1 from public.subscriptions s2 where s2.user_id = uid and s2.role = g.role and public._sub_entitled(uid, g.role))
    group by g.role;
end; $$;
