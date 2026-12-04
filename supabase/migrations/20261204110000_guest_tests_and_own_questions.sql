-- Recruiters write their own questions, list tests publicly, and candidates take tests without an account.
--
-- Guests:
--   * A guest is a Supabase anonymous sign-in (switch on "Allow anonymous sign-ins" in Auth settings). They get a real
--     user id with the normal "authenticated" role, so every test function works for them unchanged.
--   * Guests can only take a test from a link (never practice tests) and must give a name. An email is optional.
--   * When a guest creates an account, guest_claim_code() + claim_guest() move their attempts to the new account.
--   * Guests are left out of every admin user count and list.
--
-- Recruiters:
--   * create_recruiter_test() now accepts their own multiple-choice questions (p_custom) and a "list publicly" choice.
--   * Public tests show on a list anyone can read (public_tests), and on a preview page per link (test_preview).

alter table public.tests add column if not exists listed boolean not null default false;
create index if not exists tests_listed_idx on public.tests (created_at desc) where listed and status = 'published';

alter table public.test_attempts add column if not exists guest_name text check (char_length(guest_name) <= 60);
alter table public.test_attempts add column if not exists guest_email text check (char_length(guest_email) <= 120);

-- What a test link shows before anyone starts. No questions, no answers. Works without signing in.
create or replace function public.test_preview(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', t.title, 'duration_minutes', t.duration_minutes, 'track', t.track, 'level', t.level,
    'pass_mark', t.pass_mark,
    'company', nullif(trim(coalesce((select r.answers ->> 'company' from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter'), '')), ''),
    'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code'),
    'own', t.owner_id = (select auth.uid()),
    'attempt', (select jsonb_build_object('id', a.id, 'status', a.status) from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())))
  from public.tests t where t.slug = p_slug and t.status = 'published';
$$;
revoke all on function public.test_preview(text) from public;
grant execute on function public.test_preview(text) to anon, authenticated;

-- Tests recruiters chose to list for every job seeker.
create or replace function public.public_tests(p_track text default null, p_limit int default 12) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x ->> 'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object('slug', t.slug, 'title', t.title, 'track', t.track, 'level', t.level,
      'duration_minutes', t.duration_minutes, 'created_at', t.created_at,
      'company', nullif(trim(coalesce((select r.answers ->> 'company' from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter'), '')), ''),
      'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code')) as x
    from public.tests t
    where t.listed and t.status = 'published' and t.slug is not null and (p_track is null or t.track = p_track)
    order by t.created_at desc
    limit least(greatest(coalesce(p_limit, 12), 1), 50)
  ) s;
$$;
revoke all on function public.public_tests(text, int) from public;
grant execute on function public.public_tests(text, int) to anon, authenticated;

create or replace function public.set_test_listed(p_test uuid, p_listed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); t public.tests%rowtype;
begin
  select * into t from public.tests where id = p_test and (owner_id = uid or (select public.is_admin()));
  if not found then raise exception 'not found'; end if;
  update public.tests set listed = coalesce(p_listed, false), updated_at = now() where id = p_test;
  perform public.log_activity(t.owner_id, 'recruiter', case when p_listed then 'test_listed' else 'test_unlisted' end, jsonb_build_object('title', t.title));
end; $$;
revoke all on function public.set_test_listed(uuid, boolean) from public, anon;
grant execute on function public.set_test_listed(uuid, boolean) to authenticated;

create or replace function public.my_launched_tests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'slug', t.slug, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'created_at', t.created_at, 'listed', t.listed,
    'taken', (select count(*) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress'),
    'average', (select round(avg(a.percent)) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.tests t where t.owner_id = (select auth.uid()) and t.slug is not null and t.status <> 'archived';
$$;

-- Build a test from our questions, the recruiter's own, or both -------------------------------------------------------

drop function if exists public.create_recruiter_test(text, text, text, integer, integer, jsonb);

create or replace function public.create_recruiter_test(
  p_title text, p_track text, p_level text, p_duration integer, p_pass_mark integer, p_slots jsonb,
  p_custom jsonb default '[]'::jsonb, p_listed boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  slot jsonb; q record; c record;
  want int := 0; got int := 0; pos int := 0; need int;
  used uuid[] := '{}';
  v_topics text[] := '{}';
  v_test uuid; v_slug text;
  items jsonb := '[]'::jsonb; it jsonb;
  n_custom int; opts jsonb; n_opts int; bad int; n_right int; v_prompt text; v_scenario text; v_expl text;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then
    raise exception 'recruiters only';
  end if;
  if not public._recruiter_pro(uid)
     and (select count(*) from public.tests where owner_id = uid and slug is not null and status <> 'archived') >= 1 then
    raise exception 'free limit';
  end if;
  if char_length(trim(coalesce(p_title, ''))) not between 1 and 120 then raise exception 'bad title'; end if;
  if p_track not in ('frontend', 'backend') or p_level not in ('entry', 'junior', 'mid', 'senior', 'lead') then raise exception 'bad role'; end if;
  if p_duration is not null and p_duration not between 5 and 240 then raise exception 'bad time'; end if;
  if p_pass_mark not between 0 and 100 then raise exception 'bad pass mark'; end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) > 6 then raise exception 'bad slots'; end if;
  if jsonb_typeof(coalesce(p_custom, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_custom, '[]'::jsonb)) > 40 then raise exception 'bad questions'; end if;
  n_custom := jsonb_array_length(coalesce(p_custom, '[]'::jsonb));

  for slot in select value from jsonb_array_elements(p_slots) loop
    want := want + least(greatest(coalesce((slot ->> 'count')::int, 0), 0), 40);
  end loop;
  if want + n_custom not between 1 and 40 then raise exception 'bad count'; end if;

  -- The recruiter's own questions come first.
  for c in select value as v from jsonb_array_elements(coalesce(p_custom, '[]'::jsonb)) loop
    if jsonb_typeof(c.v) <> 'object' or jsonb_typeof(c.v -> 'options') <> 'array' then raise exception 'bad question'; end if;
    v_prompt := trim(coalesce(c.v ->> 'prompt', ''));
    v_scenario := trim(coalesce(c.v ->> 'scenario', ''));
    v_expl := trim(coalesce(c.v ->> 'explanation', ''));
    if char_length(v_prompt) not between 1 and 2000 or char_length(v_scenario) > 1500 or char_length(v_expl) > 2000 then raise exception 'bad question'; end if;
    n_opts := jsonb_array_length(c.v -> 'options');
    if n_opts not between 2 and 6 then raise exception 'bad question'; end if;
    select count(*) filter (where char_length(trim(coalesce(o ->> 'text', ''))) not between 1 and 300),
           count(*) filter (where coalesce((o ->> 'correct')::boolean, false))
      into bad, n_right from jsonb_array_elements(c.v -> 'options') o;
    if bad > 0 or n_right < 1 then raise exception 'bad question'; end if;
    select jsonb_agg(jsonb_build_object('id', chr(96 + o.n::int), 'text', trim(o.v ->> 'text'),
             'correct', coalesce((o.v ->> 'correct')::boolean, false), 'why', left(trim(coalesce(o.v ->> 'why', '')), 400)) order by o.n)
      into opts from jsonb_array_elements(c.v -> 'options') with ordinality as o(v, n);
    pos := pos + 1;
    items := items || jsonb_build_object('position', pos, 'question_id', null, 'snapshot', jsonb_build_object(
      'id', gen_random_uuid(), 'kind', 'mcq', 'track', p_track, 'level', p_level, 'difficulty', 2, 'topics', '[]'::jsonb,
      'scenario', v_scenario, 'prompt', v_prompt, 'explanation', v_expl, 'version', 1, 'custom', true,
      'body', jsonb_build_object('options', opts, 'shuffle', true)));
  end loop;

  for slot in select value from jsonb_array_elements(p_slots) loop
    v_topics := array(select jsonb_array_elements_text(coalesce(slot -> 'topics', '[]'::jsonb)));
    need := least(greatest(coalesce((slot ->> 'count')::int, 0), 0), 40);
    for q in
      select qb.* from public.question_bank qb
       where qb.status = 'published' and qb.kind = 'mcq' and qb.track = p_track and qb.level = p_level
         and (slot ->> 'difficulty' is null or qb.difficulty = (slot ->> 'difficulty')::smallint)
         and (cardinality(v_topics) = 0 or qb.topics && v_topics)
         and not (qb.id = any (used))
       order by random() limit need
    loop
      pos := pos + 1; got := got + 1; used := used || q.id;
      items := items || jsonb_build_object('position', pos, 'question_id', q.id,
        'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status');
    end loop;
  end loop;

  -- Not enough at the asked difficulty: top up from any difficulty.
  if got < want then
    for q in
      select qb.* from public.question_bank qb
       where qb.status = 'published' and qb.kind = 'mcq' and qb.track = p_track and qb.level = p_level
         and (cardinality(v_topics) = 0 or qb.topics && v_topics)
         and not (qb.id = any (used))
       order by random() limit want - got
    loop
      pos := pos + 1; got := got + 1; used := used || q.id;
      items := items || jsonb_build_object('position', pos, 'question_id', q.id,
        'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status');
    end loop;
  end if;

  if pos = 0 then raise exception 'no questions yet'; end if;
  if got < want then raise exception 'not enough questions'; end if;

  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
  values (uid, trim(p_title), 'real', p_track, p_level, p_duration, p_pass_mark, 'published', v_slug, coalesce(p_listed, false),
          jsonb_build_object('builder', true, 'slots', p_slots, 'custom', n_custom))
  returning id into v_test;
  for it in select value from jsonb_array_elements(items) loop
    insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
    values (v_test, (it ->> 'position')::int, '', '', (it ->> 'question_id')::uuid, it -> 'snapshot', 1);
  end loop;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end; $$;
revoke all on function public.create_recruiter_test(text, text, text, integer, integer, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.create_recruiter_test(text, text, text, integer, integer, jsonb, jsonb, boolean) to authenticated;

-- Taking a test as a guest -------------------------------------------------------------------------------------------

drop function if exists public.start_attempt(uuid, text);

create or replace function public.start_attempt(
  p_template uuid default null, p_slug text default null, p_name text default null, p_email text default null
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
  v_id uuid; items jsonb; it jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if guest and p_slug is null then raise exception 'sign up first'; end if;
  if guest and v_name = '' then raise exception 'name needed'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := ''; end if;

  if p_slug is not null then
    select * into t from public.tests where slug = p_slug and status = 'published';
    if not found then raise exception 'test not found'; end if;
    if t.owner_id = uid then raise exception 'this is your own test'; end if;
    select * into existing from public.test_attempts where user_id = uid and test_id = t.id;
    if found then
      if existing.status = 'in_progress' and (existing.expires_at is null or existing.expires_at > now()) then return existing.id; end if;
      raise exception 'already taken';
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

  perform public.log_activity(uid, null, 'attempt_started', jsonb_build_object('title', coalesce(t.title, tpl.name), 'guest', guest));
  return v_id;
end; $$;
revoke all on function public.start_attempt(uuid, text, text, text) from public, anon;
grant execute on function public.start_attempt(uuid, text, text, text) to authenticated;

-- Recruiters see the guest's name, and the email if they gave one.
create or replace function public.test_results(p_test uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); pro boolean; rows jsonb; total int;
begin
  if not exists (select 1 from public.tests where id = p_test and owner_id = uid) then raise exception 'not found'; end if;
  pro := public._recruiter_pro(uid);
  select count(*) into total from public.test_attempts where test_id = p_test and status <> 'in_progress';
  select coalesce(jsonb_agg(r order by (r ->> 'percent')::int desc nulls last, r ->> 'submitted_at'), '[]'::jsonb) into rows from (
    select jsonb_build_object('attempt', x.id, 'percent', x.percent, 'passed', x.passed, 'needs_review', x.needs_review,
      'submitted_at', x.submitted_at,
      'name', coalesce(nullif(rr.answers ->> 'name', ''), nullif(x.guest_name, ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'Guest'),
      'email', coalesce(u.email, x.guest_email, ''),
      'guest', coalesce(u.is_anonymous, false),
      'blur', (x.integrity ->> 'blur')::int, 'paste', (x.integrity ->> 'paste')::int) as r
    from (select a.*, row_number() over (order by a.submitted_at) as n from public.test_attempts a where a.test_id = p_test and a.status <> 'in_progress') x
    join auth.users u on u.id = x.user_id
    left join public.account_roles rr on rr.user_id = x.user_id and rr.role = 'seeker'
    where pro or x.n <= 5
  ) s;
  return jsonb_build_object('total', total, 'shown', jsonb_array_length(rows), 'locked', total - jsonb_array_length(rows), 'rows', rows);
end; $$;

-- Keeping a guest's results when they create an account ------------------------------------------------------------------

create table if not exists public.guest_claims (
  code        uuid primary key default gen_random_uuid(),
  guest_id    uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.guest_claims enable row level security;
revoke all on table public.guest_claims from anon, authenticated;

create or replace function public.guest_claim_code() returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); v uuid;
begin
  if uid is null or not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then raise exception 'not a guest'; end if;
  insert into public.guest_claims (guest_id) values (uid) returning code into v;
  return v;
end; $$;
revoke all on function public.guest_claim_code() from public, anon;
grant execute on function public.guest_claim_code() to authenticated;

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
  delete from public.guest_claims where code = p_code;
  if moved > 0 then perform public.log_activity(uid, null, 'guest_results_saved', jsonb_build_object('attempts', moved)); end if;
  return moved;
end; $$;
revoke all on function public.claim_guest(uuid) from public, anon;
grant execute on function public.claim_guest(uuid) to authenticated;

-- Guests stay out of the admin numbers ---------------------------------------------------------------------------------

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'users',          (select count(*) from auth.users where not is_anonymous),
    'new_7d',         (select count(*) from auth.users where not is_anonymous and created_at > now() - interval '7 days'),
    'active_7d',      (select count(distinct user_id) from (
                         select id as user_id from auth.users where not is_anonymous and last_sign_in_at > now() - interval '7 days'
                         union select e.user_id from public.activity_events e join auth.users eu on eu.id = e.user_id
                                where not eu.is_anonymous and e.created_at > now() - interval '7 days') a),
    'seekers',        (select count(*) from public.account_roles where role = 'seeker'),
    'recruiters',     (select count(*) from public.account_roles where role = 'recruiter'),
    'both',           (select count(*) from (select user_id from public.account_roles group by user_id having count(*) = 2) b),
    'no_role',        (select count(*) from auth.users u where not u.is_anonymous and not exists (select 1 from public.account_roles r where r.user_id = u.id)),
    'visible',        (select count(*) from public.account_roles where role = 'seeker' and visible),
    'onboarding_started',   (select count(*) from public.onboarding_responses),
    'onboarding_finished',  (select count(*) from public.onboarding_responses where completed),
    'cvs',            (select count(*) from public.cv_profiles),
    'portfolio_items',(select count(*) from public.portfolio_projects),
    'tests_created',  (select count(*) from public.tests where owner_id not in (select user_id from public.app_admins)),
    'questions',      (select count(*) from public.question_bank where status = 'published'),
    'questions_total',(select count(*) from public.question_bank),
    'templates',      (select count(*) from public.test_templates),
    'guests',         (select count(*) from auth.users where is_anonymous),
    'guest_tests',    (select count(*) from public.test_attempts a join auth.users gu on gu.id = a.user_id where gu.is_anonymous and a.status <> 'in_progress'),
    'signups', coalesce((
      select jsonb_agg(jsonb_build_object('day', d::date, 'n', coalesce(s.n, 0)) order by d)
        from generate_series((now() - interval '13 days')::date, now()::date, interval '1 day') d
        left join (select created_at::date as day, count(*) as n from auth.users
                    where not is_anonymous and created_at > now() - interval '15 days' group by 1) s on s.day = d::date
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x) from (
        select e.id, e.user_id, u.email, e.role, e.kind, e.meta, e.created_at
          from public.activity_events e join auth.users u on u.id = e.user_id
         where not u.is_anonymous
         order by e.created_at desc limit 20
      ) x), '[]'::jsonb)
  );
end; $$;

create or replace function public.admin_users(p_search text default '', p_role text default '', p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := '%' || lower(coalesce(trim(p_search), '')) || '%';
  lim int := least(greatest(coalesce(p_limit, 25), 1), 100);
  off int := greatest(coalesce(p_offset, 0), 0);
  total bigint;
  v_rows jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;

  select count(*) into total
    from auth.users u
   where not u.is_anonymous
     and (lower(coalesce(u.email, '')) like q
          or exists (select 1 from public.account_roles r where r.user_id = u.id and lower(coalesce(r.answers ->> 'name', '')) like q))
     and (coalesce(p_role, '') = ''
          or (p_role = 'none' and not exists (select 1 from public.account_roles r where r.user_id = u.id))
          or exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = p_role));

  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc), '[]'::jsonb) into v_rows from (
    select u.id, u.email, u.created_at, u.last_sign_in_at,
           coalesce((select r.answers ->> 'name' from public.account_roles r where r.user_id = u.id order by r.created_at limit 1),
                    u.raw_user_meta_data ->> 'full_name', '') as name,
           coalesce(array(select jsonb_array_elements_text(u.raw_app_meta_data -> 'providers')), '{}') as providers,
           coalesce(array(select r.role from public.account_roles r where r.user_id = u.id order by r.role), '{}') as roles,
           (select s.active_role from public.account_settings s where s.user_id = u.id) as active_role,
           exists (select 1 from public.app_admins a where a.user_id = u.id) as is_admin,
           exists (select 1 from public.onboarding_responses o where o.user_id = u.id and o.completed) as onboarded,
           exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = 'seeker' and r.visible) as visible,
           exists (select 1 from public.cv_profiles c where c.user_id = u.id) as has_cv,
           (select count(*) from public.portfolio_projects p where p.user_id = u.id) as portfolio,
           (select count(*) from public.tests t where t.owner_id = u.id) as tests,
           greatest(u.last_sign_in_at, (select max(e.created_at) from public.activity_events e where e.user_id = u.id)) as last_active
      from auth.users u
     where not u.is_anonymous
       and (lower(coalesce(u.email, '')) like q
            or exists (select 1 from public.account_roles r where r.user_id = u.id and lower(coalesce(r.answers ->> 'name', '')) like q))
       and (coalesce(p_role, '') = ''
            or (p_role = 'none' and not exists (select 1 from public.account_roles r where r.user_id = u.id))
            or exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = p_role))
     order by u.created_at desc
     limit lim offset off
  ) f;

  return jsonb_build_object('total', total, 'rows', v_rows);
end; $$;
