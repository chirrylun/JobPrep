-- Plans and billing, one plan per role.
--
-- A person can be a job seeker and a recruiter on the same account, and the two roles have their own plan.
--
-- source says how the plan is paid for:
--   trial    a 14 day free trial that JobPrep switches on itself (no card). For people who will pay in naira.
--   card     an auto-renewing subscription on a USD card (Bachs). A trial on this plan is a Bachs trial.
--   prepaid  naira paid up front for 1, 3 or 12 months (Bachs one-off payment). It does not renew by itself.
--
-- People can read their own plan through my_billing(). Only the API (service role) writes to these tables,
-- after Bachs confirms a payment. Nothing here is writable from the browser.

create table if not exists public.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users (id) on delete cascade,
  role                   text not null check (role in ('seeker', 'recruiter')),
  source                 text not null check (source in ('trial', 'card', 'prepaid')),
  status                 text not null check (status in ('trialing', 'active', 'past_due', 'canceled', 'expired')),
  billing_interval       text check (billing_interval in ('month', 'year')),
  currency               text check (currency in ('USD', 'NGN')),
  trial_ends_at          timestamptz,
  current_period_end     timestamptz,
  cancel_at_period_end   boolean not null default false,
  bachs_customer_id      text,
  bachs_subscription_id  text unique,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (user_id, role)
);

alter table public.subscriptions enable row level security;
revoke all on table public.subscriptions from anon, authenticated;
-- No policies on purpose: people read through my_billing(), the API writes with the service role.

-- Payments and webhook events we have already handled, so a repeat never grants a plan twice.
create table if not exists public.billing_events (
  event_id     text primary key,
  kind         text not null,
  received_at  timestamptz not null default now()
);
alter table public.billing_events enable row level security;
revoke all on table public.billing_events from anon, authenticated;

-- Does this person have the paid plan for this role right now?
create or replace function public.is_entitled(p_user uuid, p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = p_user
      and s.role = p_role
      and (
        (s.status = 'trialing' and coalesce(s.trial_ends_at, '-infinity') > now())
        or (s.status = 'active' and coalesce(s.current_period_end, 'infinity') > now())
        -- a failed renewal keeps the plan for 3 days while the card is retried
        or (s.status = 'past_due' and coalesce(s.current_period_end, '-infinity') + interval '3 days' > now())
        -- cancelled, but paid up to the end of the period
        or (s.status = 'canceled' and coalesce(s.current_period_end, '-infinity') > now())
      )
  );
$$;
revoke all on function public.is_entitled(uuid, text) from public, anon, authenticated;
grant execute on function public.is_entitled(uuid, text) to service_role;

-- What the app shows on the Plans & billing page. Only the caller's own plans.
create or replace function public.my_billing()
returns table (
  role text, source text, status text, billing_interval text, currency text,
  trial_ends_at timestamptz, current_period_end timestamptz, cancel_at_period_end boolean, entitled boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  return query
    select s.role, s.source, s.status, s.billing_interval, s.currency, s.trial_ends_at, s.current_period_end,
           s.cancel_at_period_end, public.is_entitled(uid, s.role)
    from public.subscriptions s where s.user_id = uid;
end;
$$;
revoke all on function public.my_billing() from public, anon;
grant execute on function public.my_billing() to authenticated;

-- 14 days of Plus, no card. Once per account. Job seekers only.
create or replace function public.start_free_trial()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'seeker') then
    raise exception 'job seekers only';
  end if;
  if exists (select 1 from public.subscriptions where user_id = uid and role = 'seeker') then
    raise exception 'trial already used';
  end if;
  insert into public.subscriptions (user_id, role, source, status, currency, trial_ends_at)
  values (uid, 'seeker', 'trial', 'trialing', 'NGN', now() + interval '14 days');
end;
$$;
revoke all on function public.start_free_trial() from public, anon;
grant execute on function public.start_free_trial() to authenticated;

-- Recruiters see the full CV when they are on the paid plan.
-- account_settings.plan = 'pro' still works as a manual override (for example to give someone the plan for free).
create or replace function public.candidate_preview(p_candidate uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  plan_now text;
  cv public.cv_profiles;
  projects jsonb;
  shown boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then
    raise exception 'recruiters only';
  end if;
  select exists (select 1 from public.account_roles where user_id = p_candidate and role = 'seeker' and visible) into shown;
  if not shown then return null; end if;

  select case
           when coalesce((select plan from public.account_settings where user_id = uid), 'free') = 'pro'
             or public.is_entitled(uid, 'recruiter') then 'pro'
           else 'free'
         end into plan_now;
  select * into cv from public.cv_profiles where user_id = p_candidate;
  select coalesce(jsonb_agg(jsonb_build_object('title', title, 'description', description, 'url', url, 'repo_url', repo_url, 'tags', to_jsonb(tags)) order by created_at desc), '[]'::jsonb)
    into projects from public.portfolio_projects where user_id = p_candidate;

  if plan_now = 'pro' then
    return jsonb_build_object('full', true, 'headline', cv.headline, 'summary', cv.summary, 'skills', to_jsonb(cv.skills),
      'experience', cv.experience, 'education', cv.education, 'links', cv.links, 'projects', projects);
  end if;

  return jsonb_build_object('full', false, 'headline', coalesce(cv.headline, ''),
    'summary', left(coalesce(cv.summary, ''), 140) || case when char_length(coalesce(cv.summary, '')) > 140 then '…' else '' end,
    'skills', to_jsonb(coalesce(cv.skills[1:4], '{}')),
    'hidden', jsonb_build_object('skills', greatest(coalesce(cardinality(cv.skills), 0) - 4, 0),
      'experience', coalesce(jsonb_array_length(cv.experience), 0), 'education', coalesce(jsonb_array_length(cv.education), 0),
      'projects', jsonb_array_length(projects)));
end;
$$;
revoke all on function public.candidate_preview(uuid) from public, anon;
grant execute on function public.candidate_preview(uuid) to authenticated;
