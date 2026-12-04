-- Recruiters build their own tests, step by step, from published multiple-choice questions.
-- (Applied to the live project as recruiter_test_builder + recruiter_test_builder_fix_variable.)
--
--   bank_summary(track, level)   how many questions exist, by difficulty and topic
--   bank_count(track, level, topics)   live "N available" count while building
--   sample_questions(track, level)   3 example questions (no answers) so recruiters know what they'll get
--   create_recruiter_test(...)   picks the questions and makes a shareable test
--   my_attempts() now also returns template_id, test_id, track and level so the app can tag taken tests

create or replace function public.bank_summary(p_track text, p_level text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total', count(*),
    'difficulty', jsonb_build_object(
      '1', count(*) filter (where q.difficulty = 1),
      '2', count(*) filter (where q.difficulty = 2),
      '3', count(*) filter (where q.difficulty = 3)),
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object('topic', x.t, 'count', x.c) order by x.c desc, x.t)
        from (select u.t, count(*) c
                from public.question_bank b, unnest(b.topics) as u(t)
               where b.status = 'published' and b.kind = 'mcq' and b.track = p_track and b.level = p_level
               group by u.t order by count(*) desc, u.t limit 24) x
    ), '[]'::jsonb))
  from public.question_bank q
  where q.status = 'published' and q.kind = 'mcq' and q.track = p_track and q.level = p_level
    and (select auth.uid()) is not null;
$$;
revoke all on function public.bank_summary(text, text) from public, anon;
grant execute on function public.bank_summary(text, text) to authenticated;

create or replace function public.bank_count(p_track text, p_level text, p_topics text[] default '{}') returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.question_bank q
   where q.status = 'published' and q.kind = 'mcq' and q.track = p_track and q.level = p_level
     and (coalesce(cardinality(p_topics), 0) = 0 or q.topics && p_topics)
     and (select auth.uid()) is not null;
$$;
revoke all on function public.bank_count(text, text, text[]) from public, anon;
grant execute on function public.bank_count(text, text, text[]) to authenticated;

create or replace function public.sample_questions(p_track text, p_level text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'prompt', s.prompt, 'scenario', s.scenario, 'difficulty', s.difficulty, 'topics', s.topics,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o ->> 'id', 'text', o ->> 'text')), '[]'::jsonb)
                  from jsonb_array_elements(s.body -> 'options') o)
  ) order by md5(s.id::text)), '[]'::jsonb)
  from (select * from public.question_bank q
         where q.status = 'published' and q.kind = 'mcq' and q.track = p_track and q.level = p_level
         order by md5(q.id::text) limit 3) s
  where exists (select 1 from public.account_roles r where r.user_id = (select auth.uid()) and r.role = 'recruiter');
$$;
revoke all on function public.sample_questions(text, text) from public, anon;
grant execute on function public.sample_questions(text, text) to authenticated;

create or replace function public.create_recruiter_test(
  p_title text, p_track text, p_level text, p_duration integer, p_pass_mark integer, p_slots jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  slot jsonb; q record;
  want int := 0; pos int := 0; need int;
  used uuid[] := '{}';
  v_topics text[] := '{}';
  v_test uuid; v_slug text;
  items jsonb := '[]'::jsonb; it jsonb;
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
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) not between 1 and 6 then raise exception 'bad slots'; end if;

  for slot in select value from jsonb_array_elements(p_slots) loop
    want := want + least(greatest(coalesce((slot ->> 'count')::int, 0), 0), 40);
  end loop;
  if want not between 1 and 40 then raise exception 'bad count'; end if;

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
      pos := pos + 1; used := used || q.id;
      items := items || jsonb_build_object('position', pos, 'question_id', q.id,
        'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status');
    end loop;
  end loop;

  -- Not enough at the asked difficulty: top up from any difficulty.
  if pos < want then
    for q in
      select qb.* from public.question_bank qb
       where qb.status = 'published' and qb.kind = 'mcq' and qb.track = p_track and qb.level = p_level
         and (cardinality(v_topics) = 0 or qb.topics && v_topics)
         and not (qb.id = any (used))
       order by random() limit want - pos
    loop
      pos := pos + 1; used := used || q.id;
      items := items || jsonb_build_object('position', pos, 'question_id', q.id,
        'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status');
    end loop;
  end if;

  if pos = 0 then raise exception 'no questions yet'; end if;
  if pos < want then raise exception 'not enough questions'; end if;

  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, settings)
  values (uid, trim(p_title), 'real', p_track, p_level, p_duration, p_pass_mark, 'published', v_slug,
          jsonb_build_object('builder', true, 'slots', p_slots))
  returning id into v_test;
  for it in select value from jsonb_array_elements(items) loop
    insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
    values (v_test, (it ->> 'position')::int, '', '', (it ->> 'question_id')::uuid, it -> 'snapshot', 1);
  end loop;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end; $$;
revoke all on function public.create_recruiter_test(text, text, text, integer, integer, jsonb) from public, anon;
grant execute on function public.create_recruiter_test(text, text, text, integer, integer, jsonb) to authenticated;

-- Built and picked tests now share one free-plan limit and one list.
create or replace function public.launch_test(p_template uuid, p_title text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); tpl public.test_templates%rowtype; items jsonb; it jsonb; v_test uuid; v_slug text;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if not public._recruiter_pro(uid)
     and (select count(*) from public.tests where owner_id = uid and slug is not null and status <> 'archived') >= 1 then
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

create or replace function public.my_launched_tests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'slug', t.slug, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'created_at', t.created_at,
    'taken', (select count(*) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress'),
    'average', (select round(avg(a.percent)) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.tests t where t.owner_id = (select auth.uid()) and t.slug is not null and t.status <> 'archived';
$$;

create or replace function public.my_attempts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'mode', a.mode, 'status', a.status, 'percent', a.percent,
    'passed', a.passed, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
    'template_id', a.template_id, 'test_id', a.test_id, 'track', a.track, 'level', a.level) order by a.started_at desc), '[]'::jsonb)
  from public.test_attempts a where a.user_id = (select auth.uid());
$$;
