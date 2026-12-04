-- Guest records (kept after cleanup), conversion stats, recruiter Candidates and Discover.

-- Helpers for onboarding answers, which hold either a string or a list -----------------------------------------------------
create or replace function public._ans1(a jsonb, k text) returns text
language sql immutable set search_path = '' as $$
  select case jsonb_typeof(a -> k) when 'array' then a -> k ->> 0 when 'string' then a ->> k else null end
$$;
create or replace function public._ansl(a jsonb, k text) returns text[]
language sql immutable set search_path = '' as $$
  select case jsonb_typeof(a -> k)
           when 'array' then array(select jsonb_array_elements_text(a -> k))
           when 'string' then array[a ->> k]
           else '{}'::text[] end
$$;
revoke all on function public._ans1(jsonb, text), public._ansl(jsonb, text) from public, anon;
grant execute on function public._ans1(jsonb, text), public._ansl(jsonb, text) to authenticated;

-- A permanent record of every guest who took a test ------------------------------------------------------------------------
create table if not exists public.guest_records (
  guest_id          uuid primary key,            -- the anonymous user's id; no foreign key so cleanup can delete the user
  name              text not null default '',
  email             text not null default '',
  first_seen        timestamptz not null default now(),
  last_seen         timestamptz not null default now(),
  tests             int not null default 0,
  best_percent      smallint,
  last_test         text,
  converted_user_id uuid,
  converted_at      timestamptz,
  cleaned_at        timestamptz
);
create index if not exists guest_records_seen_idx on public.guest_records (last_seen desc);
alter table public.guest_records enable row level security;
revoke all on table public.guest_records from anon, authenticated;

create or replace function public._record_guest() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select is_anonymous from auth.users where id = new.user_id), false) then return new; end if;
  insert into public.guest_records (guest_id, name, email, tests, best_percent, last_test)
  values (new.user_id, coalesce(new.guest_name, ''), coalesce(new.guest_email, ''), 0, null, new.title)
  on conflict (guest_id) do update set
    name = case when coalesce(new.guest_name, '') <> '' then new.guest_name else public.guest_records.name end,
    email = case when coalesce(new.guest_email, '') <> '' then new.guest_email else public.guest_records.email end,
    last_seen = now(), last_test = new.title;
  update public.guest_records g set
    tests = (select count(*) from public.test_attempts a where a.user_id = new.user_id and a.status <> 'in_progress'),
    best_percent = (select max(a.percent) from public.test_attempts a where a.user_id = new.user_id and a.status <> 'in_progress')
   where g.guest_id = new.user_id;
  return new;
end; $$;
revoke all on function public._record_guest() from public, anon, authenticated;

drop trigger if exists test_attempts_record_guest on public.test_attempts;
create trigger test_attempts_record_guest after insert or update of status, percent on public.test_attempts
  for each row execute function public._record_guest();

-- Backfill guests that already exist.
insert into public.guest_records (guest_id, name, email, first_seen, last_seen, tests, best_percent, last_test)
select u.id,
       coalesce((select a.guest_name from public.test_attempts a where a.user_id = u.id and a.guest_name is not null order by a.started_at desc limit 1), ''),
       coalesce((select a.guest_email from public.test_attempts a where a.user_id = u.id and a.guest_email is not null order by a.started_at desc limit 1), ''),
       u.created_at, coalesce(u.last_sign_in_at, u.created_at),
       (select count(*) from public.test_attempts a where a.user_id = u.id and a.status <> 'in_progress'),
       (select max(a.percent) from public.test_attempts a where a.user_id = u.id and a.status <> 'in_progress'),
       (select a.title from public.test_attempts a where a.user_id = u.id order by a.started_at desc limit 1)
  from auth.users u
 where u.is_anonymous and exists (select 1 from public.test_attempts a where a.user_id = u.id)
on conflict (guest_id) do nothing;

-- Claiming marks the guest as converted ----------------------------------------------------------------------------------
create or replace function public.claim_guest(p_code uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); g uuid; moved int;
begin
  if uid is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then raise exception 'not signed in'; end if;
  select guest_id into g from public.guest_claims where code = p_code and created_at > now() - interval '3 days';
  if g is null then return 0; end if;
  update public.test_attempts a set user_id = uid
   where a.user_id = g
     and not exists (select 1 from public.test_attempts x where x.user_id = uid and x.test_id is not distinct from a.test_id and a.test_id is not null);
  get diagnostics moved = row_count;
  update public.guest_records set converted_user_id = uid, converted_at = now() where guest_id = g and converted_user_id is null;
  delete from public.guest_claims where code = p_code;
  if moved > 0 then perform public.log_activity(uid, null, 'guest_results_saved', jsonb_build_object('attempts', moved)); end if;
  return moved;
end; $$;
revoke all on function public.claim_guest(uuid) from public, anon;
grant execute on function public.claim_guest(uuid) to authenticated;

-- Paid means a Pro plan or a live subscription/trial on either side.
create or replace function public._is_paid(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select plan from public.account_settings where user_id = p_user), 'free') = 'pro'
      or public.is_entitled(p_user, 'recruiter') or public.is_entitled(p_user, 'seeker')
$$;
revoke all on function public._is_paid(uuid) from public, anon, authenticated;

-- Cleanup: delete guest accounts that hold nothing a recruiter needs. Guests who submitted a result stay, because their
-- attempts belong to the recruiter's test. Their record is kept for good either way.
create or replace function public.cleanup_guests() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.guest_records set cleaned_at = now()
   where cleaned_at is null and guest_id in (
     select u.id from auth.users u where u.is_anonymous and u.created_at < now() - interval '7 days'
        and not exists (select 1 from public.test_attempts a where a.user_id = u.id and a.status <> 'in_progress'));
  with gone as (
    delete from auth.users u where u.is_anonymous and u.created_at < now() - interval '7 days'
       and not exists (select 1 from public.test_attempts a where a.user_id = u.id and a.status <> 'in_progress')
    returning 1)
  select count(*) into n from gone;
  delete from public.guest_claims where created_at < now() - interval '3 days';
  return n;
end; $$;
revoke all on function public.cleanup_guests() from public, anon, authenticated;

create or replace function public.admin_cleanup_guests() returns int
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return public.cleanup_guests();
end; $$;
revoke all on function public.admin_cleanup_guests() from public, anon;
grant execute on function public.admin_cleanup_guests() to authenticated;

-- Run it every night when pg_cron can be turned on.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('cleanup-guests', '30 3 * * *', 'select public.cleanup_guests()');
exception when others then
  raise notice 'pg_cron not available: run cleanup from the admin page instead (%)', sqlerrm;
end $$;

-- Admin: conversion numbers ----------------------------------------------------------------------------------------------
create or replace function public.admin_conversion() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare g int; w int; c int; cp int; a int; ap int;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select count(*), count(*) filter (where tests > 0), count(*) filter (where converted_user_id is not null),
         count(*) filter (where converted_user_id is not null and public._is_paid(converted_user_id))
    into g, w, c, cp from public.guest_records;
  select count(*), count(*) filter (where public._is_paid(id)) into a, ap from auth.users where not is_anonymous;
  return jsonb_build_object(
    'guests', g, 'guests_with_results', w, 'converted', c, 'converted_paid', cp, 'converted_free', c - cp,
    'guest_rate', case when g = 0 then 0 else round(100.0 * c / g, 1) end,
    'accounts', a, 'paid', ap, 'free', a - ap,
    'free_to_paid', case when a = 0 then 0 else round(100.0 * ap / a, 1) end,
    'guest_to_paid', case when g = 0 then 0 else round(100.0 * cp / g, 1) end);
end; $$;
revoke all on function public.admin_conversion() from public, anon;
grant execute on function public.admin_conversion() to authenticated;

-- Admin: the guest list. p_state is all, open, free or paid.
create or replace function public.admin_guests(p_search text default '', p_state text default 'all', p_page int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || coalesce(trim(p_search), '') || '%'; total int; rows jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  with f as (
    select g.*, case when g.converted_user_id is null then 'open'
                     when public._is_paid(g.converted_user_id) then 'paid' else 'free' end as state
      from public.guest_records g where (g.name ilike q or g.email ilike q))
  select count(*) into total from f where p_state = 'all' or state = p_state;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.last_seen desc), '[]'::jsonb) into rows from (
    select * from (
      select g.guest_id, g.name, g.email, g.first_seen, g.last_seen, g.tests, g.best_percent, g.last_test, g.converted_at, g.cleaned_at,
             case when g.converted_user_id is null then 'open' when public._is_paid(g.converted_user_id) then 'paid' else 'free' end as state,
             (select u.email from auth.users u where u.id = g.converted_user_id) as account_email, g.converted_user_id as account_id
        from public.guest_records g where (g.name ilike q or g.email ilike q)) s
     where p_state = 'all' or s.state = p_state
     order by s.last_seen desc limit 25 offset greatest(p_page, 0) * 25) r;
  return jsonb_build_object('total', total, 'rows', rows);
end; $$;
revoke all on function public.admin_guests(text, text, int) from public, anon;
grant execute on function public.admin_guests(text, text, int) to authenticated;

-- Recruiter: everyone who took my tests ----------------------------------------------------------------------------------
create or replace function public.my_candidates(p_test uuid default null, p_result text default 'all', p_min int default 0, p_sort text default 'score') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); pro boolean; rows jsonb; total int; shown int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  pro := public._recruiter_pro(uid);
  select count(*) into total from public.test_attempts a join public.tests t on t.id = a.test_id where t.owner_id = uid and a.status <> 'in_progress';
  with x as (
    select a.id, a.test_id, t.title as test_title, a.percent, a.passed, a.needs_review, a.submitted_at, a.user_id, a.guest_name, a.guest_email,
           row_number() over (partition by a.test_id order by a.submitted_at) as n
      from public.test_attempts a join public.tests t on t.id = a.test_id
     where t.owner_id = uid and a.status <> 'in_progress'),
  y as (
    select x.*, u.email, coalesce(u.is_anonymous, false) as guest, rr.answers as ans, coalesce(rr.visible, false) as visible
      from x join auth.users u on u.id = x.user_id
      left join public.account_roles rr on rr.user_id = x.user_id and rr.role = 'seeker'
     where (pro or x.n <= 5)
       and (p_test is null or x.test_id = p_test)
       and (p_min <= 0 or coalesce(x.percent, 0) >= p_min)
       and (p_result = 'all' or (p_result = 'passed' and x.passed) or (p_result = 'review' and x.needs_review)))
  select coalesce(jsonb_agg(jsonb_build_object(
      'attempt', y.id, 'test_id', y.test_id, 'test', y.test_title, 'percent', y.percent, 'passed', y.passed, 'needs_review', y.needs_review,
      'submitted_at', y.submitted_at, 'guest', y.guest,
      'name', coalesce(nullif(y.ans ->> 'name', ''), nullif(y.guest_name, ''), nullif(split_part(coalesce(y.email, ''), '@', 1), ''), 'Guest'),
      'email', coalesce(y.email, y.guest_email, ''),
      'profile', case when y.visible then y.user_id end,
      'track', public._ans1(y.ans, 'track'), 'level', public._ans1(y.ans, 'level'), 'place', nullif(public._ans1(y.ans, 'place'), '')
    ) order by case when p_sort = 'recent' then extract(epoch from y.submitted_at) else coalesce(y.percent, -1) end desc, y.submitted_at), '[]'::jsonb)
    into rows from (select * from y limit 300) y;
  shown := jsonb_array_length(rows);
  return jsonb_build_object('total', total, 'rows', rows, 'locked', case when pro then 0 else
    greatest(total - (select count(*) from public.test_attempts a join public.tests t on t.id = a.test_id
      where t.owner_id = uid and a.status <> 'in_progress'
        and (select count(*) from public.test_attempts b where b.test_id = a.test_id and b.status <> 'in_progress' and b.submitted_at <= a.submitted_at) <= 5), 0) end);
end; $$;
revoke all on function public.my_candidates(uuid, text, int, text) from public, anon;
grant execute on function public.my_candidates(uuid, text, int, text) to authenticated;

-- Recruiter: browse visible job seekers --------------------------------------------------------------------------------------
create or replace function public.discover_candidates(p_track text default '', p_level text default '', p_skills text[] default '{}', p_min int default 0, p_page int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); total int; rows jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  with base as (
    select r.user_id, r.answers,
           public._ans1(r.answers, 'track') as track, public._ans1(r.answers, 'level') as level,
           array(select distinct s from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s <> '') as skills,
           (select max(a.percent) from public.test_attempts a where a.user_id = r.user_id and a.status = 'submitted' and a.mode = 'real') as best,
           (select count(*) from public.test_attempts a where a.user_id = r.user_id and a.status = 'submitted') as tests
      from public.account_roles r
      join auth.users u on u.id = r.user_id and not u.is_anonymous
      left join public.cv_profiles cv on cv.user_id = r.user_id
     where r.role = 'seeker' and r.visible and r.user_id <> uid),
  f as (
    select b.*, (select count(*) from unnest(b.skills) s where s = any (p_skills)) as hits from base b
     where (p_track = '' or b.track = p_track) and (p_level = '' or b.level = p_level)
       and (coalesce(cardinality(p_skills), 0) = 0 or b.skills && p_skills)
       and (p_min <= 0 or coalesce(b.best, 0) >= p_min))
  select (select count(*) from f), coalesce(jsonb_agg(jsonb_build_object(
      'id', s.user_id, 'name', coalesce(nullif(split_part(coalesce(s.answers ->> 'name', ''), ' ', 1), ''), 'Candidate'),
      'track', s.track, 'level', s.level, 'place', nullif(public._ans1(s.answers, 'place'), ''), 'role', nullif(public._ans1(s.answers, 'role'), ''),
      'skills', to_jsonb(s.skills[1:8]), 'more', greatest(cardinality(s.skills) - 8, 0), 'hits', s.hits, 'best', s.best, 'tests', s.tests
    ) order by s.hits desc, s.best desc nulls last, s.tests desc), '[]'::jsonb)
    into total, rows from (select * from f order by hits desc, best desc nulls last, tests desc limit 18 offset greatest(p_page, 0) * 18) s;
  return jsonb_build_object('total', total, 'rows', rows);
end; $$;
revoke all on function public.discover_candidates(text, text, text[], int, int) from public, anon;
grant execute on function public.discover_candidates(text, text, text[], int, int) to authenticated;

-- The most common skills among visible job seekers, to build the skill picker.
create or replace function public.discover_facets(p_track text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  return jsonb_build_object('skills', coalesce((
    select jsonb_agg(jsonb_build_object('name', s.skill, 'n', s.n) order by s.n desc, s.skill) from (
      select skill, count(*) n from (
        select distinct r.user_id, unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) as skill
          from public.account_roles r join auth.users u on u.id = r.user_id and not u.is_anonymous
          left join public.cv_profiles cv on cv.user_id = r.user_id
         where r.role = 'seeker' and r.visible and (p_track = '' or public._ans1(r.answers, 'track') = p_track)) d
       where skill <> '' group by skill order by n desc, skill limit 24) s), '[]'::jsonb));
end; $$;
revoke all on function public.discover_facets(text) from public, anon;
grant execute on function public.discover_facets(text) to authenticated;
