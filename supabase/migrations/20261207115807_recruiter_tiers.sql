-- Recruiter tiers: Free, Pro and Business.
--
--   Free      3 live tests, first 5 results per test, short CV preview
--   Pro       10 live tests, every result, 25 full CVs a month
--   Business  unlimited tests and CVs (not on sale yet; today's old "Pro" subscriptions become Business)
--
-- This file records a migration that was applied to the live database on 7 Dec 2026 under the same version.
-- It is written to be safe to run again.

alter table public.subscriptions add column if not exists tier text;
-- Anything that existed before tiers was the old Pro, which is now Business.
update public.subscriptions set tier = 'business' where role = 'recruiter' and tier is null;
alter table public.subscriptions drop constraint if exists subscriptions_tier_check;
alter table public.subscriptions add constraint subscriptions_tier_check check (tier in ('pro', 'business'));

-- A manual override on account_settings can now be 'pro' or 'business'.
alter table public.account_settings drop constraint if exists account_settings_plan_check;
alter table public.account_settings add constraint account_settings_plan_check check (plan in ('free', 'pro', 'business'));

-- The numbers, in one place. Keep PRO_TEST_LIMIT and PRO_CV_OPENS in packages/shared/src/billing.ts in step.
create or replace function public._pro_test_limit() returns integer language sql immutable set search_path = '' as $$ select 10 $$;
create or replace function public._cv_open_limit() returns integer language sql immutable set search_path = '' as $$ select 25 $$;

-- Which tier does this recruiter have right now: 'free', 'pro' or 'business'. The higher of a manual override and a live subscription.
create or replace function public._recruiter_tier(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case greatest(
    case coalesce((select plan from public.account_settings where user_id = p_user), 'free')
      when 'business' then 2 when 'pro' then 1 else 0 end,
    case when public.is_entitled(p_user, 'recruiter')
      then case coalesce((select tier from public.subscriptions where user_id = p_user and role = 'recruiter'), 'pro')
             when 'business' then 2 else 1 end
      else 0 end
  ) when 2 then 'business' when 1 then 'pro' else 'free' end
$$;
revoke all on function public._recruiter_tier(uuid) from public, anon, authenticated;

create or replace function public._test_limit(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case public._recruiter_tier(p_user)
    when 'business' then 1000000 when 'pro' then public._pro_test_limit() else public._free_test_limit() end
$$;
revoke all on function public._test_limit(uuid) from public, anon, authenticated;

-- "Is a paid recruiter" stays true for Pro and Business, so results, topics and the rest keep working.
create or replace function public._recruiter_pro(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public._recruiter_tier(p_user) <> 'free'
$$;
revoke all on function public._recruiter_pro(uuid) from public, anon, authenticated;

-- Live test limit by tier, in launch_test and create_recruiter_test. The two functions carry the old
-- "free plan, 3 tests" check; swap it for the tier check without touching anything else in them.
do $do$
declare f record; def text; fixed text;
begin
  for f in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname in ('launch_test', 'create_recruiter_test') loop
    def := pg_get_functiondef(f.oid);
    fixed := regexp_replace(def,
      'if not public\._recruiter_pro\(uid\)\s+and \(select count\(\*\) from public\.tests where owner_id = uid and slug is not null and status <> ''archived''\) >= (public\._free_test_limit\(\)|1) then\s+raise exception ''free limit'';\s+end if;',
      E'if public._recruiter_tier(uid) <> ''business''\n     and (select count(*) from public.tests where owner_id = uid and slug is not null and status <> ''archived'') >= public._test_limit(uid) then\n    raise exception ''%'', case when public._recruiter_tier(uid) = ''free'' then ''free limit'' else ''pro limit'' end;\n  end if;');
    if fixed <> def then execute fixed; end if;
  end loop;
end $do$;

-- Full CVs a recruiter on Pro has opened this month (a Business recruiter is never counted).
create table if not exists public.cv_opens (
  recruiter_id  uuid not null references auth.users (id) on delete cascade,
  candidate_id  uuid not null references auth.users (id) on delete cascade,
  month         date not null,
  opened_at     timestamptz not null default now(),
  primary key (recruiter_id, candidate_id, month)
);
alter table public.cv_opens enable row level security;
revoke all on table public.cv_opens from anon, authenticated;
-- No policies on purpose: only candidate_preview() reads and writes it.

-- A candidate's CV. Pro opens up to 25 different candidates a month. Opening the same one again is free, and so is
-- anyone who has taken one of your tests. Once the 25 are used the CV stays short until the 1st (Lagos time).
create or replace function public.candidate_preview(p_candidate uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  tier text;
  cv public.cv_profiles;
  projects jsonb;
  shown boolean;
  full_access boolean := false;
  month_start date := date_trunc('month', now() at time zone 'Africa/Lagos')::date;
  cap int := public._cv_open_limit();
  used int := 0;
  quota jsonb := null;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then
    raise exception 'recruiters only';
  end if;
  select exists (select 1 from public.account_roles where user_id = p_candidate and role = 'seeker' and visible) into shown;
  if not shown then return null; end if;
  perform public._record_profile_view(uid, p_candidate);

  tier := public._recruiter_tier(uid);
  if tier = 'business' then
    full_access := true;
  elsif tier = 'pro' then
    perform pg_advisory_xact_lock(hashtextextended(uid::text, 7));
    select count(*) into used from public.cv_opens where recruiter_id = uid and month = month_start;
    if exists (select 1 from public.cv_opens where recruiter_id = uid and candidate_id = p_candidate and month = month_start)
       or exists (select 1 from public.test_attempts a join public.tests t on t.id = a.test_id
                   where t.owner_id = uid and a.user_id = p_candidate and a.status <> 'in_progress') then
      full_access := true;
    elsif used < cap then
      insert into public.cv_opens (recruiter_id, candidate_id, month) values (uid, p_candidate, month_start) on conflict do nothing;
      used := used + 1;
      full_access := true;
    end if;
    quota := jsonb_build_object('used', used, 'limit', cap,
      'resets', (date_trunc('month', now() at time zone 'Africa/Lagos') + interval '1 month')::date);
  end if;

  select * into cv from public.cv_profiles where user_id = p_candidate;
  select coalesce(jsonb_agg(jsonb_build_object('title', title, 'description', description, 'url', url, 'repo_url', repo_url, 'tags', to_jsonb(tags)) order by created_at desc), '[]'::jsonb)
    into projects from public.portfolio_projects where user_id = p_candidate;

  if full_access then
    return jsonb_build_object('full', true, 'headline', cv.headline, 'summary', cv.summary, 'skills', to_jsonb(cv.skills),
      'experience', cv.experience, 'education', cv.education, 'links', cv.links, 'projects', projects, 'quota', quota);
  end if;

  return jsonb_build_object('full', false, 'capped', tier = 'pro', 'quota', quota, 'headline', coalesce(cv.headline, ''),
    'summary', left(coalesce(cv.summary, ''), 140) || case when char_length(coalesce(cv.summary, '')) > 140 then '…' else '' end,
    'skills', to_jsonb(coalesce(cv.skills[1:4], '{}')),
    'hidden', jsonb_build_object('skills', greatest(coalesce(cardinality(cv.skills), 0) - 4, 0),
      'experience', coalesce(jsonb_array_length(cv.experience), 0), 'education', coalesce(jsonb_array_length(cv.education), 0),
      'projects', jsonb_array_length(projects)));
end;
$$;
revoke all on function public.candidate_preview(uuid) from public, anon;
grant execute on function public.candidate_preview(uuid) to authenticated;

-- Topic strengths: Pro and Business (and either manual override).
create or replace function public.candidate_topics(p_candidate uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); pro boolean; stats jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if not exists (select 1 from public.account_roles where user_id = p_candidate and role = 'seeker' and visible) then
    return jsonb_build_object('full', true, 'topics', '[]'::jsonb);
  end if;
  pro := coalesce((select plan from public.account_settings where user_id = uid), 'free') in ('pro', 'business') or public.is_entitled(uid, 'recruiter');
  stats := public._topic_stats(p_candidate);
  if pro then return jsonb_build_object('full', true, 'topics', stats); end if;
  return jsonb_build_object('full', false, 'topics', '[]'::jsonb, 'count', jsonb_array_length(stats));
end $$;
revoke all on function public.candidate_topics(uuid) from public, anon;
grant execute on function public.candidate_topics(uuid) to authenticated;

-- What the billing page reads. Recruiters also get their tier.
drop function if exists public.my_billing();
create function public.my_billing()
returns table (
  role text, source text, status text, billing_interval text, currency text,
  trial_ends_at timestamptz, current_period_end timestamptz, cancel_at_period_end boolean, entitled boolean, tier text
)
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  return query
    select s.role, s.source, s.status, s.billing_interval, s.currency, s.trial_ends_at, s.current_period_end,
           s.cancel_at_period_end, public.is_entitled(uid, s.role),
           case when s.role = 'recruiter' then public._recruiter_tier(uid) else null end
    from public.subscriptions s where s.user_id = uid;
end;
$$;
revoke all on function public.my_billing() from public, anon;
grant execute on function public.my_billing() to authenticated;

-- The API passes the tier it sold. Buying Pro while Business is still running keeps Business.
drop function if exists public.grant_prepaid(uuid, text, int, text, text, text);
create or replace function public.grant_prepaid(p_user uuid, p_role text, p_months int, p_checkout text, p_customer text, p_currency text default 'NGN', p_tier text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  cur public.subscriptions;
  base timestamptz;
  want text := case when p_role = 'recruiter' then coalesce(p_tier, 'pro') else null end;
  final_tier text;
begin
  if p_role not in ('seeker', 'recruiter') or p_months not in (1, 3, 12) or p_currency not in ('NGN', 'USD', 'GBP')
     or (want is not null and want not in ('pro', 'business')) then raise exception 'bad plan'; end if;
  insert into public.billing_events (event_id, kind) values (p_checkout, 'prepaid') on conflict do nothing;
  if not found then return 'already-applied'; end if;

  select * into cur from public.subscriptions where user_id = p_user and role = p_role for update;
  base := greatest(now(), case when cur.status in ('active', 'canceled') then coalesce(cur.current_period_end, now()) else now() end);
  final_tier := case when want is not null and cur.tier = 'business' and public.is_entitled(p_user, p_role) then 'business' else want end;

  insert into public.subscriptions (user_id, role, source, status, currency, current_period_end, bachs_customer_id, tier)
  values (p_user, p_role, 'prepaid', 'active', p_currency, base + make_interval(months => p_months), p_customer, final_tier)
  on conflict (user_id, role) do update set
    source = case when public.subscriptions.source = 'card' and public.subscriptions.status in ('trialing', 'active', 'past_due')
                  then public.subscriptions.source else 'prepaid' end,
    status = 'active',
    currency = case when public.subscriptions.source = 'card' and public.subscriptions.status in ('trialing', 'active', 'past_due')
                    then public.subscriptions.currency else p_currency end,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = false,
    bachs_customer_id = coalesce(excluded.bachs_customer_id, public.subscriptions.bachs_customer_id),
    tier = excluded.tier,
    updated_at = now();
  return 'applied';
end;
$$;
revoke all on function public.grant_prepaid(uuid, text, int, text, text, text, text) from public, anon, authenticated;
grant execute on function public.grant_prepaid(uuid, text, int, text, text, text, text) to service_role;

drop function if exists public.sync_card_subscription(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text);
create or replace function public.sync_card_subscription(
  p_user uuid, p_role text, p_status text, p_interval text, p_trial_end timestamptz, p_period_end timestamptz,
  p_cancel_at_end boolean, p_customer text, p_sub text, p_tier text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mapped text;
  want text := case when p_role = 'recruiter' then coalesce(p_tier, 'pro') else null end;
begin
  if p_role not in ('seeker', 'recruiter') then raise exception 'bad role'; end if;
  if want is not null and want not in ('pro', 'business') then raise exception 'bad plan'; end if;
  mapped := case p_status
    when 'trialing' then 'trialing' when 'active' then 'active' when 'past_due' then 'past_due'
    when 'canceled' then 'canceled' else 'expired' end;

  insert into public.subscriptions (user_id, role, source, status, billing_interval, currency, trial_ends_at,
                                    current_period_end, cancel_at_period_end, bachs_customer_id, bachs_subscription_id, tier)
  values (p_user, p_role, 'card', mapped, p_interval, 'USD', p_trial_end, p_period_end, coalesce(p_cancel_at_end, false), p_customer, p_sub, want)
  on conflict (user_id, role) do update set
    source = 'card', status = excluded.status, billing_interval = excluded.billing_interval, currency = 'USD',
    trial_ends_at = excluded.trial_ends_at, current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end, bachs_customer_id = excluded.bachs_customer_id,
    bachs_subscription_id = excluded.bachs_subscription_id, tier = excluded.tier, updated_at = now();
end;
$$;
revoke all on function public.sync_card_subscription(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.sync_card_subscription(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, text) to service_role;
