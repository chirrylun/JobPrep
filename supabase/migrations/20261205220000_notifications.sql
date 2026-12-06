-- Email notifications for job seekers:
--   1. a recruiter lists a test that matches their role or skills
--   2. a new practice template that matches their role or skills is published
--   3. a recruiter looks at their profile for the first time (once per recruiter, ever)
-- Triggers only write a small "event". A worker (the API) turns events into outbox rows and sends the emails,
-- so a test is fully built (with its questions) before anyone is matched to it.

-- Who has looked at whom --------------------------------------------------------------------------------------------------
create table if not exists public.profile_views (
  recruiter_id    uuid not null references auth.users (id) on delete cascade,
  seeker_id       uuid not null references auth.users (id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at  timestamptz not null default now(),
  view_count      int not null default 1,
  primary key (recruiter_id, seeker_id)
);
create index if not exists profile_views_seeker_idx on public.profile_views (seeker_id, first_viewed_at desc);
alter table public.profile_views enable row level security;
revoke all on table public.profile_views from anon, authenticated;

-- Per-person switches (default on) and the secret behind the unsubscribe link ---------------------------------------------
create table if not exists public.notification_prefs (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  new_tests      boolean not null default true,
  new_practice   boolean not null default true,
  profile_views  boolean not null default true,
  unsub_token    uuid not null default gen_random_uuid() unique,
  updated_at     timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
revoke all on table public.notification_prefs from anon, authenticated;

-- Things that happened (one per test / template, so relisting never resends) ----------------------------------------------
create table if not exists public.notification_events (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('new_test', 'new_practice')),
  ref_id       uuid not null,
  created_at   timestamptz not null default now(),
  processed_at timestamptz,
  unique (kind, ref_id)
);
alter table public.notification_events enable row level security;
revoke all on table public.notification_events from anon, authenticated;

-- Emails waiting to go out ------------------------------------------------------------------------------------------------
create table if not exists public.notification_outbox (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  kind         text not null check (kind in ('new_test', 'new_practice', 'profile_view')),
  payload      jsonb not null default '{}'::jsonb,
  dedupe_key   text not null unique,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz,
  attempts     smallint not null default 0,
  locked_until timestamptz,
  last_error   text
);
create index if not exists notification_outbox_pending_idx on public.notification_outbox (created_at) where sent_at is null;
create index if not exists notification_outbox_user_idx on public.notification_outbox (user_id);
alter table public.notification_outbox enable row level security;
revoke all on table public.notification_outbox from anon, authenticated;

-- Events from the two places tests and templates go live ------------------------------------------------------------------
create or replace function public._queue_test_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.mode = 'real' and new.listed and new.status = 'published'
     and (tg_op = 'INSERT' or not (old.listed and old.status = 'published')) then
    insert into public.notification_events (kind, ref_id) values ('new_test', new.id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists tests_notify on public.tests;
create trigger tests_notify after insert or update of listed, status on public.tests
  for each row execute function public._queue_test_event();

create or replace function public._queue_template_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.mode = 'practice' and new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    insert into public.notification_events (kind, ref_id) values ('new_practice', new.id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists templates_notify on public.test_templates;
create trigger templates_notify after insert or update of status on public.test_templates
  for each row execute function public._queue_template_event();

-- Fan events out to the seekers they match -------------------------------------------------------------------------------
-- A seeker matches when the track and level are the same, or when one of their skills is one of the topics.
create or replace function public.process_notification_events() returns int
language plpgsql security definer set search_path = '' as $$
declare
  ev record; t record; topics text[]; made int := 0; n int; diff int;
begin
  for ev in select * from public.notification_events where processed_at is null order by created_at limit 50 for update skip locked loop
    if ev.kind = 'new_test' then
      select id, owner_id, title, track, level, duration_minutes, slug into t
        from public.tests where id = ev.ref_id and listed and status = 'published';
      if found then
        select coalesce(array_agg(distinct lower(x)), '{}') into topics
          from public.test_items i, jsonb_array_elements_text(coalesce(i.snapshot -> 'topics', '[]'::jsonb)) x where i.test_id = t.id;
        select greatest(1, least(3, round(coalesce(avg((i.snapshot ->> 'difficulty')::numeric), 1))))::int into diff
          from public.test_items i where i.test_id = t.id;
        insert into public.notification_prefs (user_id)
          select s.user_id from public.account_roles s join auth.users u on u.id = s.user_id
          where s.role = 'seeker' and not coalesce(u.is_anonymous, false) and s.user_id <> t.owner_id
          on conflict do nothing;
        insert into public.notification_outbox (user_id, kind, payload, dedupe_key)
          select s.user_id, 'new_test',
                 jsonb_build_object('title', t.title, 'track', t.track, 'level', t.level, 'minutes', t.duration_minutes, 'slug', t.slug,
                                    'difficulty', diff),
                 'new_test:' || t.id || ':' || s.user_id
          from public.account_roles s
          join auth.users u on u.id = s.user_id
          join public.notification_prefs p on p.user_id = s.user_id and p.new_tests
          left join public.cv_profiles cv on cv.user_id = s.user_id
          where s.role = 'seeker' and not coalesce(u.is_anonymous, false) and s.user_id <> t.owner_id
            and ((public._ans1(s.answers, 'track') = t.track and public._ans1(s.answers, 'level') = t.level)
              or exists (select 1 from unnest(public._ansl(s.answers, 'skills') || coalesce(cv.skills, '{}')) k where lower(k) = any (topics)))
          on conflict do nothing;
        get diagnostics n = row_count; made := made + n;
      end if;
    else
      select id, name, track, level, blueprint, duration_minutes into t
        from public.test_templates where id = ev.ref_id and mode = 'practice' and status = 'published';
      if found then
        select coalesce(array_agg(distinct lower(x)), '{}') into topics
          from jsonb_array_elements(coalesce(t.blueprint -> 'sections', '[]'::jsonb)) sec,
               jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb)) sl,
               jsonb_array_elements_text(coalesce(sl -> 'topics', '[]'::jsonb)) x;
        insert into public.notification_prefs (user_id)
          select s.user_id from public.account_roles s join auth.users u on u.id = s.user_id
          where s.role = 'seeker' and not coalesce(u.is_anonymous, false)
          on conflict do nothing;
        insert into public.notification_outbox (user_id, kind, payload, dedupe_key)
          select s.user_id, 'new_practice',
                 jsonb_build_object('title', t.name, 'track', t.track, 'level', t.level, 'minutes', t.duration_minutes,
                                    'difficulty', public._template_difficulty(t.blueprint, t.track, t.level)),
                 'new_practice:' || t.id || ':' || s.user_id
          from public.account_roles s
          join auth.users u on u.id = s.user_id
          join public.notification_prefs p on p.user_id = s.user_id and p.new_practice
          left join public.cv_profiles cv on cv.user_id = s.user_id
          where s.role = 'seeker' and not coalesce(u.is_anonymous, false)
            and ((public._ans1(s.answers, 'track') = t.track and public._ans1(s.answers, 'level') = t.level)
              or exists (select 1 from unnest(public._ansl(s.answers, 'skills') || coalesce(cv.skills, '{}')) k where lower(k) = any (topics)))
          on conflict do nothing;
        get diagnostics n = row_count; made := made + n;
      end if;
    end if;
    update public.notification_events set processed_at = now() where id = ev.id;
  end loop;
  return made;
end $$;
revoke all on function public.process_notification_events() from public, anon, authenticated;
grant execute on function public.process_notification_events() to service_role;

-- The worker takes a batch, and marks it as being worked on for 10 minutes -------------------------------------------------
create or replace function public.claim_notifications(p_limit int default 200) returns setof public.notification_outbox
language sql security definer set search_path = '' as $$
  update public.notification_outbox o set attempts = attempts + 1, locked_until = now() + interval '10 minutes'
  where o.id in (
    select id from public.notification_outbox
    where sent_at is null and attempts < 5 and (locked_until is null or locked_until < now())
    order by created_at limit p_limit for update skip locked)
  returning o.*
$$;
revoke all on function public.claim_notifications(int) from public, anon, authenticated;
grant execute on function public.claim_notifications(int) to service_role;

create or replace function public.finish_notifications(p_ids uuid[], p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update public.notification_outbox
     set sent_at = case when p_error is null then now() end, last_error = p_error, locked_until = null
   where id = any (p_ids)
$$;
revoke all on function public.finish_notifications(uuid[], text) from public, anon, authenticated;
grant execute on function public.finish_notifications(uuid[], text) to service_role;

-- Unsubscribe link (no sign-in): token + which kind of mail ----------------------------------------------------------------
create or replace function public.unsubscribe_by_token(p_token uuid, p_kind text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_prefs set
    new_tests = case when p_kind in ('new_test', 'all') then false else new_tests end,
    new_practice = case when p_kind in ('new_practice', 'all') then false else new_practice end,
    profile_views = case when p_kind in ('profile_view', 'all') then false else profile_views end,
    updated_at = now()
  where unsub_token = p_token;
  return found;
end $$;
revoke all on function public.unsubscribe_by_token(uuid, text) from public, anon, authenticated;
grant execute on function public.unsubscribe_by_token(uuid, text) to service_role;

-- What the worker needs to write an email: the address and the unsubscribe token ------------------------------------------------
create or replace function public.notification_targets(p_users uuid[]) returns table (user_id uuid, email text, name text, token uuid)
language sql security definer set search_path = '' as $$
  select u.id, u.email::text, public._ans1(r.answers, 'name'), p.unsub_token
  from auth.users u
  join public.notification_prefs p on p.user_id = u.id
  left join public.account_roles r on r.user_id = u.id and r.role = 'seeker'
  where u.id = any (p_users) and u.email is not null
$$;
revoke all on function public.notification_targets(uuid[]) from public, anon, authenticated;
grant execute on function public.notification_targets(uuid[]) to service_role;

-- My switches ------------------------------------------------------------------------------------------------------------
create or replace function public.my_notification_prefs() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object('new_tests', coalesce(p.new_tests, true), 'new_practice', coalesce(p.new_practice, true), 'profile_views', coalesce(p.profile_views, true))
  from (select 1) x left join public.notification_prefs p on p.user_id = (select auth.uid())
$$;
create or replace function public.set_notification_prefs(p_new_tests boolean, p_new_practice boolean, p_profile_views boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  insert into public.notification_prefs (user_id, new_tests, new_practice, profile_views)
  values (uid, coalesce(p_new_tests, true), coalesce(p_new_practice, true), coalesce(p_profile_views, true))
  on conflict (user_id) do update set new_tests = excluded.new_tests, new_practice = excluded.new_practice,
    profile_views = excluded.profile_views, updated_at = now();
end $$;
revoke all on function public.my_notification_prefs(), public.set_notification_prefs(boolean, boolean, boolean) from public, anon;
grant execute on function public.my_notification_prefs(), public.set_notification_prefs(boolean, boolean, boolean) to authenticated;

-- Who viewed me: Pro sees names and times, free sees only how many ---------------------------------------------------------
create or replace function public.my_profile_views() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); pro boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  pro := coalesce((select plan from public.account_settings where user_id = uid), 'free') = 'pro' or public.is_entitled(uid, 'seeker');
  return jsonb_build_object('pro', pro,
    'total', (select count(*) from public.profile_views where seeker_id = uid),
    'recent', case when pro then coalesce((
        select jsonb_agg(jsonb_build_object('name', coalesce(nullif(public._ans1(r.answers, 'name'), ''), 'A recruiter'),
                 'company', nullif(public._ans1(r.answers, 'company'), ''), 'first_viewed_at', v.first_viewed_at, 'last_viewed_at', v.last_viewed_at, 'views', v.view_count)
               order by v.last_viewed_at desc)
        from (select * from public.profile_views where seeker_id = uid order by last_viewed_at desc limit 30) v
        left join public.account_roles r on r.user_id = v.recruiter_id and r.role = 'recruiter'), '[]'::jsonb)
      else '[]'::jsonb end);
end $$;
revoke all on function public.my_profile_views() from public, anon;
grant execute on function public.my_profile_views() to authenticated;

-- Record the view inside candidate_preview; only the first one by a recruiter sends mail ----------------------------------
create or replace function public._record_profile_view(p_recruiter uuid, p_seeker uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare first_time boolean; pro boolean; rr public.account_roles;
begin
  if p_recruiter = p_seeker then return; end if;
  insert into public.profile_views (recruiter_id, seeker_id) values (p_recruiter, p_seeker)
  on conflict (recruiter_id, seeker_id) do update set last_viewed_at = now(), view_count = public.profile_views.view_count + 1
  returning (xmax = 0) into first_time;
  if not first_time then return; end if;

  insert into public.notification_prefs (user_id) values (p_seeker) on conflict do nothing;
  if not (select profile_views from public.notification_prefs where user_id = p_seeker) then return; end if;
  pro := coalesce((select plan from public.account_settings where user_id = p_seeker), 'free') = 'pro' or public.is_entitled(p_seeker, 'seeker');
  select * into rr from public.account_roles where user_id = p_recruiter and role = 'recruiter';
  insert into public.notification_outbox (user_id, kind, payload, dedupe_key)
  values (p_seeker, 'profile_view',
    case when pro then jsonb_build_object('pro', true, 'name', coalesce(nullif(public._ans1(rr.answers, 'name'), ''), 'A recruiter'),
                                          'company', nullif(public._ans1(rr.answers, 'company'), ''))
         else jsonb_build_object('pro', false) end,
    'profile_view:' || p_recruiter || ':' || p_seeker)
  on conflict do nothing;
end $$;
revoke all on function public._record_profile_view(uuid, uuid) from public, anon, authenticated;

-- candidate_preview now records the view (same output as before)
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
  perform public._record_profile_view(uid, p_candidate);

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
