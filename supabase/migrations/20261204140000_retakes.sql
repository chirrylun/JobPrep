-- Retakes for recruiter tests.
-- A recruiter sets how many times a candidate can retake (0 to 9 extra attempts).
-- A candidate who has already taken a test must confirm before starting again.

alter table public.tests add column if not exists max_attempts smallint not null default 1 check (max_attempts between 1 and 10);

-- Used to be "one attempt per person per test". The limit now lives in tests.max_attempts.
drop index if exists public.test_attempts_one_per_test;
create index if not exists test_attempts_user_test_idx on public.test_attempts (user_id, test_id, started_at desc) where test_id is not null;

-- Recruiter changes how many attempts each candidate gets. Existing attempts are kept.
create or replace function public.set_test_retakes(p_test uuid, p_retakes int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_retakes is null or p_retakes not between 0 and 9 then raise exception 'bad retakes'; end if;
  update public.tests set max_attempts = p_retakes + 1, updated_at = now()
   where id = p_test and owner_id = (select auth.uid());
  if not found then raise exception 'not found'; end if;
end; $$;
revoke all on function public.set_test_retakes(uuid, int) from public, anon;
grant execute on function public.set_test_retakes(uuid, int) to authenticated;

-- Starting a test. Same as before, except a finished test can be started again when
-- retakes are left and the person has confirmed (p_retake = true).
drop function if exists public.start_attempt(uuid, text, text, text);
create or replace function public.start_attempt(
  p_template uuid default null, p_slug text default null, p_name text default null, p_email text default null,
  p_retake boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  guest boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_name text := left(trim(coalesce(p_name, '')), 60);
  v_email text := left(trim(coalesce(p_email, '')), 120);
  tpl public.test_templates%rowtype;
  t public.tests%rowtype;
  existing public.test_attempts%rowtype;
  v_id uuid; items jsonb; it jsonb; used int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if guest and p_slug is null then raise exception 'sign up first'; end if;
  if guest and v_name = '' then raise exception 'name needed'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := ''; end if;

  if p_slug is not null then
    select * into t from public.tests where slug = p_slug and status = 'published';
    if not found then raise exception 'test not found'; end if;
    if t.owner_id = uid then raise exception 'this is your own test'; end if;

    select count(*) into used from public.test_attempts where user_id = uid and test_id = t.id;
    select * into existing from public.test_attempts where user_id = uid and test_id = t.id order by started_at desc limit 1;
    if found then
      if existing.status = 'in_progress' and (existing.expires_at is null or existing.expires_at > now()) then return existing.id; end if;
      if used >= t.max_attempts then raise exception 'already taken'; end if;
      if not coalesce(p_retake, false) then raise exception 'confirm retake'; end if;
    end if;

    insert into public.test_attempts (user_id, template_id, test_id, title, mode, track, level, duration_minutes, pass_mark, expires_at, guest_name, guest_email)
    values (uid, t.template_id, t.id, t.title, t.mode, t.track, t.level, t.duration_minutes, t.pass_mark,
            case when t.duration_minutes is null then null else now() + make_interval(mins => t.duration_minutes) end,
            case when guest then v_name end, case when guest and v_email <> '' then v_email end)
    returning id into v_id;
    insert into public.attempt_items (attempt_id, position, section_title, section_scenario, snapshot, points)
    select v_id, ti.position, ti.section_title, ti.section_scenario, ti.snapshot, ti.points
      from public.test_items ti where ti.test_id = t.id and ti.snapshot ->> 'kind' <> 'code';
  else
    select * into tpl from public.test_templates where id = p_template and status = 'published' and mode = 'practice';
    if not found then raise exception 'test not found'; end if;
    select * into existing from public.test_attempts
     where user_id = uid and template_id = tpl.id and test_id is null and status = 'in_progress' and (expires_at is null or expires_at > now())
     order by started_at desc limit 1;
    if found then return existing.id; end if;
    items := public._pick_items(tpl.id);
    if jsonb_array_length(items) = 0 then raise exception 'no questions yet'; end if;
    insert into public.test_attempts (user_id, template_id, title, mode, track, level, duration_minutes, pass_mark, expires_at)
    values (uid, tpl.id, tpl.name, tpl.mode, tpl.track, tpl.level, tpl.duration_minutes, tpl.pass_mark,
            case when tpl.duration_minutes is null then null else now() + make_interval(mins => tpl.duration_minutes) end)
    returning id into v_id;
    for it in select value from jsonb_array_elements(items) loop
      insert into public.attempt_items (attempt_id, position, section_title, section_scenario, snapshot, points)
      values (v_id, (it ->> 'position')::int, it ->> 'section_title', it ->> 'section_scenario', it -> 'snapshot', (it ->> 'points')::smallint);
    end loop;
  end if;

  perform public.log_activity(uid, null, 'attempt_started', jsonb_build_object('title', coalesce(t.title, tpl.name), 'guest', guest, 'retake', coalesce(p_retake, false) and p_slug is not null and used > 0));
  return v_id;
end; $$;
revoke all on function public.start_attempt(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.start_attempt(uuid, text, text, text, boolean) to authenticated;

-- What the test page shows: the person's latest attempt and how many they have used.
create or replace function public.test_preview(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', t.title, 'duration_minutes', t.duration_minutes, 'track', t.track, 'level', t.level,
    'pass_mark', t.pass_mark, 'max_attempts', t.max_attempts,
    'company', nullif(trim(coalesce((select r.answers ->> 'company' from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter'), '')), ''),
    'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code'),
    'own', t.owner_id = (select auth.uid()),
    'attempts_used', (select count(*) from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())),
    'attempt', (select jsonb_build_object('id', a.id, 'status', a.status, 'percent', a.percent, 'passed', a.passed, 'submitted_at', a.submitted_at)
                  from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())
                 order by a.started_at desc limit 1))
  from public.tests t where t.slug = p_slug and t.status = 'published';
$$;
revoke all on function public.test_preview(text) from public;
grant execute on function public.test_preview(text) to anon, authenticated;

-- The public list also says which tests the signed-in person has already taken.
create or replace function public.public_tests(p_track text default null, p_limit int default 12) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x ->> 'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object('slug', t.slug, 'title', t.title, 'track', t.track, 'level', t.level,
      'duration_minutes', t.duration_minutes, 'created_at', t.created_at, 'max_attempts', t.max_attempts,
      'company', nullif(trim(coalesce((select r.answers ->> 'company' from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter'), '')), ''),
      'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code'),
      'attempts_used', (select count(*) from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())),
      'mine', (select jsonb_build_object('id', a.id, 'status', a.status, 'percent', a.percent, 'passed', a.passed)
                 from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())
                order by a.started_at desc limit 1)) as x
    from public.tests t
    where t.listed and t.status = 'published' and t.slug is not null and (p_track is null or t.track = p_track)
    order by t.created_at desc
    limit least(greatest(coalesce(p_limit, 12), 1), 50)
  ) s;
$$;
revoke all on function public.public_tests(text, int) from public;
grant execute on function public.public_tests(text, int) to anon, authenticated;

-- Recruiter's list: "taken" counts people, not attempts, and shows the retake setting.
create or replace function public.my_launched_tests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'slug', t.slug, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'created_at', t.created_at, 'listed', t.listed, 'max_attempts', t.max_attempts,
    'taken', (select count(distinct a.user_id) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress'),
    'average', (select round(avg(a.percent)) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.tests t where t.owner_id = (select auth.uid()) and t.slug is not null and t.status <> 'archived';
$$;

-- Results: one row per person, showing their best attempt and how many they made.
create or replace function public.test_results(p_test uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); pro boolean; rows jsonb; total int;
begin
  if not exists (select 1 from public.tests where id = p_test and owner_id = uid) then raise exception 'not found'; end if;
  pro := public._recruiter_pro(uid);
  select count(distinct user_id) into total from public.test_attempts where test_id = p_test and status <> 'in_progress';
  select coalesce(jsonb_agg(r order by (r ->> 'percent')::int desc nulls last, r ->> 'submitted_at'), '[]'::jsonb) into rows from (
    select jsonb_build_object('attempt', x.id, 'percent', x.percent, 'passed', x.passed, 'needs_review', x.needs_review,
      'submitted_at', x.submitted_at, 'attempts', x.tries,
      'name', coalesce(nullif(rr.answers ->> 'name', ''), nullif(x.guest_name, ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'Guest'),
      'email', coalesce(u.email, x.guest_email, ''),
      'guest', coalesce(u.is_anonymous, false),
      'blur', (x.integrity ->> 'blur')::int, 'paste', (x.integrity ->> 'paste')::int) as r
    from (
      select b.*, row_number() over (order by b.first_at) as n from (
        select distinct on (a.user_id) a.*,
               count(*) over (partition by a.user_id) as tries,
               min(a.submitted_at) over (partition by a.user_id) as first_at
          from public.test_attempts a
         where a.test_id = p_test and a.status <> 'in_progress'
         order by a.user_id, a.percent desc nulls last, a.submitted_at desc
      ) b
    ) x
    join auth.users u on u.id = x.user_id
    left join public.account_roles rr on rr.user_id = x.user_id and rr.role = 'seeker'
    where pro or x.n <= 5
  ) s;
  return jsonb_build_object('total', total, 'shown', jsonb_array_length(rows), 'locked', total - jsonb_array_length(rows), 'rows', rows);
end; $$;
