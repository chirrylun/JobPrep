-- Taking tests. Admin-made templates become tests that job seekers practise on and recruiters send out.
--
-- Anti-cheating basics, all on the server:
--   * Answers never leave the database while a test is open. Candidates call functions that return questions WITHOUT
--     correct answers, and the answer-bearing tables have no policies at all.
--   * The timer is the server's clock (expires_at). Answers saved after time is up are refused.
--   * Marking happens in the database, never in the browser.
--   * One attempt per person per recruiter test. Option order is shuffled per person.
--   * Tab switches and pastes are counted and shown to the recruiter (a signal, not a verdict).
-- Code questions are skipped for now: they need a hosted code runner (see the notes the team has on options).

create table if not exists public.test_attempts (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  template_id       uuid references public.test_templates (id) on delete set null,
  test_id           uuid references public.tests (id) on delete set null,
  title             text not null,
  mode              text not null check (mode in ('practice', 'real')),
  track             text not null,
  level             text not null,
  duration_minutes  smallint,
  pass_mark         smallint not null default 60,
  status            text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'expired')),
  started_at        timestamptz not null default now(),
  expires_at        timestamptz,
  submitted_at      timestamptz,
  answers           jsonb not null default '{}'::jsonb,
  integrity         jsonb not null default '{"blur":0,"paste":0,"events":[]}'::jsonb,
  score             numeric,
  max_score         numeric,
  percent           smallint,
  passed            boolean,
  needs_review      boolean not null default false
);
create index if not exists test_attempts_user_idx on public.test_attempts (user_id, started_at desc);
create index if not exists test_attempts_test_idx on public.test_attempts (test_id, submitted_at);
-- One attempt per person per recruiter test.
create unique index if not exists test_attempts_one_per_test on public.test_attempts (user_id, test_id) where test_id is not null;

create table if not exists public.attempt_items (
  attempt_id        uuid not null references public.test_attempts (id) on delete cascade,
  position          int not null,
  section_title     text not null default '',
  section_scenario  text not null default '',
  snapshot          jsonb not null,
  points            smallint not null default 1,
  primary key (attempt_id, position)
);

alter table public.test_attempts enable row level security;
alter table public.attempt_items enable row level security;
revoke all on table public.test_attempts, public.attempt_items from anon, authenticated;
-- No policies on purpose: everything goes through the functions below.

-- Does this recruiter have the paid plan (or a manual override)?
create or replace function public._recruiter_pro(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select plan from public.account_settings where user_id = p_user), 'free') = 'pro'
      or public.is_entitled(p_user, 'recruiter');
$$;
revoke all on function public._recruiter_pro(uuid) from public, anon, authenticated;

-- Pick questions for a template. Returns a json array of items. Internal.
create or replace function public._pick_items(p_template uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  tpl public.test_templates%rowtype;
  sec jsonb; slot jsonb; q record;
  pos int := 0; used uuid[] := '{}'; out jsonb := '[]'::jsonb;
begin
  select * into tpl from public.test_templates where id = p_template and status = 'published';
  if not found then raise exception 'test not found'; end if;
  for sec in select value from jsonb_array_elements(coalesce(tpl.blueprint -> 'sections', '[]'::jsonb)) loop
    for slot in select value from jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb)) loop
      -- code questions need a code runner, so they are left out for now
      continue when slot ->> 'kind' = 'code';
      for q in
        select qb.* from public.question_bank qb
         where qb.status = 'published' and qb.kind = slot ->> 'kind' and qb.track = tpl.track and qb.level = tpl.level
           and (slot ->> 'difficulty' is null or qb.difficulty = (slot ->> 'difficulty')::smallint)
           and (coalesce(jsonb_array_length(slot -> 'topics'), 0) = 0 or qb.topics && array(select jsonb_array_elements_text(slot -> 'topics')))
           and not (qb.id = any (used))
         order by random()
         limit least(greatest(coalesce((slot ->> 'count')::int, 1), 0), 20)
      loop
        pos := pos + 1; used := used || q.id;
        out := out || jsonb_build_object(
          'position', pos, 'section_title', coalesce(sec ->> 'title', ''), 'section_scenario', coalesce(sec ->> 'scenario', ''),
          'question_id', q.id, 'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status',
          'points', coalesce((slot ->> 'points')::smallint, 1));
      end loop;
    end loop;
  end loop;
  return out;
end; $$;
revoke all on function public._pick_items(uuid) from public, anon, authenticated;

-- Which tests can people see? Published templates, with how many questions are ready to use.
create or replace function public.available_tests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'description', t.description, 'mode', t.mode, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'pass_mark', t.pass_mark,
    'questions', (select coalesce(sum((s ->> 'count')::int), 0)
                    from jsonb_array_elements(t.blueprint -> 'sections') sec, jsonb_array_elements(sec -> 'slots') s
                   where s ->> 'kind' <> 'code'),
    'ready', exists (select 1 from public.question_bank q where q.status = 'published' and q.track = t.track and q.level = t.level and q.kind <> 'code')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.test_templates t
  where t.status = 'published' and (select auth.uid()) is not null;
$$;
revoke all on function public.available_tests() from public, anon;
grant execute on function public.available_tests() to authenticated;

-- Start (or resume) a practice test from a template, or take a recruiter's test from its link.
create or replace function public.start_attempt(p_template uuid default null, p_slug text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  tpl public.test_templates%rowtype;
  t public.tests%rowtype;
  existing public.test_attempts%rowtype;
  v_id uuid; items jsonb; it jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;

  if p_slug is not null then
    select * into t from public.tests where slug = p_slug and status = 'published';
    if not found then raise exception 'test not found'; end if;
    if t.owner_id = uid then raise exception 'this is your own test'; end if;
    select * into existing from public.test_attempts where user_id = uid and test_id = t.id;
    if found then
      if existing.status = 'in_progress' and (existing.expires_at is null or existing.expires_at > now()) then return existing.id; end if;
      raise exception 'already taken';
    end if;
    insert into public.test_attempts (user_id, template_id, test_id, title, mode, track, level, duration_minutes, pass_mark, expires_at)
    values (uid, t.template_id, t.id, t.title, t.mode, t.track, t.level, t.duration_minutes, t.pass_mark,
            case when t.duration_minutes is null then null else now() + make_interval(mins => t.duration_minutes) end)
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

  perform public.log_activity(uid, null, 'attempt_started', jsonb_build_object('title', coalesce(t.title, tpl.name)));
  return v_id;
end; $$;
revoke all on function public.start_attempt(uuid, text) from public, anon;
grant execute on function public.start_attempt(uuid, text) to authenticated;

-- Marks an attempt. Used when someone submits, or when their time ran out.
create or replace function public._finish_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.test_attempts%rowtype;
  it record; ans jsonb; sel jsonb; right_ids jsonb;
  got numeric := 0; max numeric := 0; review boolean := false; pct int;
begin
  select * into a from public.test_attempts where id = p_attempt for update;
  if not found or a.status <> 'in_progress' then return; end if;
  for it in select * from public.attempt_items where attempt_id = p_attempt order by position loop
    ans := a.answers -> (it.position::text);
    if it.snapshot ->> 'kind' = 'mcq' then
      max := max + it.points;
      sel := coalesce(ans -> 'selected', '[]'::jsonb);
      select coalesce(jsonb_agg(o ->> 'id' order by o ->> 'id'), '[]'::jsonb) into right_ids
        from jsonb_array_elements(it.snapshot -> 'body' -> 'options') o where (o ->> 'correct')::boolean;
      if (select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from jsonb_array_elements_text(sel) x) = right_ids then got := got + it.points; end if;
    elsif it.snapshot ->> 'kind' = 'written' then
      review := true; -- a person reads these; they are not part of the automatic score
    end if;
  end loop;
  pct := case when max > 0 then round(100 * got / max) else 0 end;
  update public.test_attempts
     set status = 'submitted',
         submitted_at = now(), score = got, max_score = max, percent = pct, passed = (max > 0 and pct >= a.pass_mark), needs_review = review
   where id = p_attempt;
  perform public.log_activity(a.user_id, null, 'attempt_submitted', jsonb_build_object('title', a.title, 'percent', pct));
end; $$;
revoke all on function public._finish_attempt(uuid) from public, anon, authenticated;

-- The questions of an open attempt, with no answers in them.
create or replace function public.get_attempt(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; items jsonb;
begin
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not found'; end if;
  if a.status = 'in_progress' and a.expires_at is not null and a.expires_at + interval '15 seconds' <= now() then
    perform public._finish_attempt(a.id);
    select * into a from public.test_attempts where id = p_attempt;
  end if;
  if a.status <> 'in_progress' then
    return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'position', i.position, 'section_title', i.section_title, 'section_scenario', i.section_scenario,
      'kind', i.snapshot ->> 'kind', 'prompt', i.snapshot ->> 'prompt', 'scenario', i.snapshot ->> 'scenario', 'points', i.points,
      'multi', case when i.snapshot ->> 'kind' = 'mcq'
                    then (select count(*) from jsonb_array_elements(i.snapshot -> 'body' -> 'options') o where (o ->> 'correct')::boolean) > 1 end,
      'options', case when i.snapshot ->> 'kind' = 'mcq' then
         (select jsonb_agg(jsonb_build_object('id', o ->> 'id', 'text', o ->> 'text') order by md5(a.id::text || (o ->> 'id')))
            from jsonb_array_elements(i.snapshot -> 'body' -> 'options') o) end
    ) order by i.position), '[]'::jsonb) into items
  from public.attempt_items i where i.attempt_id = a.id;
  return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode, 'started_at', a.started_at,
    'expires_at', a.expires_at, 'now', now(), 'answers', a.answers, 'items', items);
end; $$;
revoke all on function public.get_attempt(uuid) from public, anon;
grant execute on function public.get_attempt(uuid) to authenticated;

create or replace function public.save_answer(p_attempt uuid, p_position int, p_answer jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype;
begin
  if pg_column_size(p_answer) > 12000 then raise exception 'answer too long'; end if;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid for update;
  if not found or a.status <> 'in_progress' then raise exception 'not open'; end if;
  if a.expires_at is not null and a.expires_at + interval '5 seconds' <= now() then raise exception 'time is up'; end if;
  if not exists (select 1 from public.attempt_items where attempt_id = p_attempt and position = p_position) then raise exception 'no such question'; end if;
  update public.test_attempts set answers = jsonb_set(answers, array[p_position::text], p_answer, true) where id = p_attempt;
end; $$;
revoke all on function public.save_answer(uuid, int, jsonb) from public, anon;
grant execute on function public.save_answer(uuid, int, jsonb) to authenticated;

create or replace function public.log_integrity(p_attempt uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; k text;
begin
  if p_kind not in ('blur', 'paste', 'copy') then return; end if;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found or a.status <> 'in_progress' then return; end if;
  k := case when p_kind = 'copy' then 'paste' else p_kind end;
  update public.test_attempts set integrity = jsonb_set(
    case when jsonb_array_length(integrity -> 'events') < 40
         then jsonb_set(integrity, '{events}', (integrity -> 'events') || jsonb_build_object('kind', p_kind, 'at', now()))
         else integrity end,
    array[k], to_jsonb(coalesce((integrity ->> k)::int, 0) + 1))
   where id = p_attempt;
end; $$;
revoke all on function public.log_integrity(uuid, text) from public, anon;
grant execute on function public.log_integrity(uuid, text) to authenticated;

create or replace function public.submit_attempt(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.test_attempts where id = p_attempt and user_id = uid) then raise exception 'not found'; end if;
  perform public._finish_attempt(p_attempt);
  return public.get_result(p_attempt);
end; $$;
revoke all on function public.submit_attempt(uuid) from public, anon;
grant execute on function public.submit_attempt(uuid) to authenticated;

-- The result. Practice tests show every question with the right answer and why. Real tests show the score only.
create or replace function public.get_result(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; review jsonb;
begin
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not found'; end if;
  if a.status = 'in_progress' then return jsonb_build_object('status', 'in_progress'); end if;
  if a.mode = 'practice' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'position', i.position, 'kind', i.snapshot ->> 'kind', 'prompt', i.snapshot ->> 'prompt', 'explanation', i.snapshot ->> 'explanation',
        'selected', a.answers -> (i.position::text) -> 'selected',
        'text', a.answers -> (i.position::text) ->> 'text',
        'options', case when i.snapshot ->> 'kind' = 'mcq' then i.snapshot -> 'body' -> 'options' end,
        'model_answer', i.snapshot -> 'body' ->> 'modelAnswer',
        'key_points', i.snapshot -> 'body' -> 'keyPoints'
      ) order by i.position), '[]'::jsonb) into review
    from public.attempt_items i where i.attempt_id = a.id;
  end if;
  return jsonb_build_object('status', a.status, 'title', a.title, 'mode', a.mode, 'percent', a.percent, 'passed', a.passed,
    'pass_mark', a.pass_mark, 'needs_review', a.needs_review, 'review', review);
end; $$;
revoke all on function public.get_result(uuid) from public, anon;
grant execute on function public.get_result(uuid) to authenticated;

create or replace function public.my_attempts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'mode', a.mode, 'status', a.status, 'percent', a.percent,
    'passed', a.passed, 'started_at', a.started_at, 'submitted_at', a.submitted_at) order by a.started_at desc), '[]'::jsonb)
  from public.test_attempts a where a.user_id = (select auth.uid());
$$;
revoke all on function public.my_attempts() from public, anon;
grant execute on function public.my_attempts() to authenticated;

-- What a link shows before the person starts. No questions, no answers.
create or replace function public.test_by_slug(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', t.title, 'duration_minutes', t.duration_minutes, 'track', t.track, 'level', t.level,
    'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code'),
    'own', t.owner_id = (select auth.uid()),
    'attempt', (select jsonb_build_object('id', a.id, 'status', a.status) from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())))
  from public.tests t where t.slug = p_slug and t.status = 'published' and (select auth.uid()) is not null;
$$;
revoke all on function public.test_by_slug(text) from public, anon;
grant execute on function public.test_by_slug(text) to authenticated;

-- Recruiters: turn a template into their own test with a link ---------------------------------------------------

create or replace function public.launch_test(p_template uuid, p_title text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); tpl public.test_templates%rowtype; items jsonb; it jsonb; v_test uuid; v_slug text;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  -- Free plan: one test. Paid plan: as many as they like.
  if not public._recruiter_pro(uid)
     and (select count(*) from public.tests where owner_id = uid and template_id is not null and slug is not null and status <> 'archived') >= 1 then
    raise exception 'free limit';
  end if;
  select * into tpl from public.test_templates where id = p_template and status = 'published';
  if not found then raise exception 'test not found'; end if;
  items := public._pick_items(tpl.id);
  if jsonb_array_length(items) = 0 then raise exception 'no questions yet'; end if;
  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.tests (template_id, owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug)
  values (tpl.id, uid, coalesce(nullif(trim(p_title), ''), tpl.name), 'real', tpl.track, tpl.level, tpl.duration_minutes, tpl.pass_mark, 'published', v_slug)
  returning id into v_test;
  for it in select value from jsonb_array_elements(items) loop
    insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
    values (v_test, (it ->> 'position')::int, it ->> 'section_title', it ->> 'section_scenario', (it ->> 'question_id')::uuid, it -> 'snapshot', (it ->> 'points')::smallint);
  end loop;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end; $$;
revoke all on function public.launch_test(uuid, text) from public, anon;
grant execute on function public.launch_test(uuid, text) to authenticated;

create or replace function public.my_launched_tests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'slug', t.slug, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'created_at', t.created_at,
    'taken', (select count(*) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress'),
    'average', (select round(avg(a.percent)) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.tests t where t.owner_id = (select auth.uid()) and t.template_id is not null and t.slug is not null and t.status <> 'archived';
$$;
revoke all on function public.my_launched_tests() from public, anon;
grant execute on function public.my_launched_tests() to authenticated;

-- Results for one of the recruiter's own tests. Free plan: full details for the first 5 people, a count for the rest.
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
      'name', coalesce(nullif(rr.answers ->> 'name', ''), split_part(u.email, '@', 1)), 'email', u.email,
      'blur', (x.integrity ->> 'blur')::int, 'paste', (x.integrity ->> 'paste')::int) as r
    from (select a.*, row_number() over (order by a.submitted_at) as n from public.test_attempts a where a.test_id = p_test and a.status <> 'in_progress') x
    join auth.users u on u.id = x.user_id
    left join public.account_roles rr on rr.user_id = x.user_id and rr.role = 'seeker'
    where pro or x.n <= 5
  ) s;
  return jsonb_build_object('total', total, 'shown', jsonb_array_length(rows), 'locked', total - jsonb_array_length(rows), 'rows', rows);
end; $$;
revoke all on function public.test_results(uuid) from public, anon;
grant execute on function public.test_results(uuid) to authenticated;

-- One person's answers, for the recruiter who sent the test.
create or replace function public.attempt_for_review(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; pro boolean; n int;
begin
  select * into a from public.test_attempts where id = p_attempt and status <> 'in_progress'
     and test_id in (select id from public.tests where owner_id = uid);
  if not found then raise exception 'not found'; end if;
  pro := public._recruiter_pro(uid);
  select count(*) into n from public.test_attempts where test_id = a.test_id and status <> 'in_progress' and submitted_at <= a.submitted_at;
  if not pro and n > 5 then raise exception 'upgrade'; end if;
  return jsonb_build_object('percent', a.percent, 'integrity', a.integrity,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
        'position', i.position, 'kind', i.snapshot ->> 'kind', 'prompt', i.snapshot ->> 'prompt',
        'options', case when i.snapshot ->> 'kind' = 'mcq' then i.snapshot -> 'body' -> 'options' end,
        'selected', a.answers -> (i.position::text) -> 'selected', 'text', a.answers -> (i.position::text) ->> 'text',
        'key_points', i.snapshot -> 'body' -> 'keyPoints', 'red_flags', i.snapshot -> 'body' -> 'redFlags'
      ) order by i.position), '[]'::jsonb) from public.attempt_items i where i.attempt_id = a.id));
end; $$;
revoke all on function public.attempt_for_review(uuid) from public, anon;
grant execute on function public.attempt_for_review(uuid) to authenticated;
