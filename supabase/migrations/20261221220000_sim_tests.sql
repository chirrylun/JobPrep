-- Simulations are tests. A ready-made role test can be backed by a published simulation scenario:
-- recruiters pick it like any other role test, seekers take it like any other test, and the score
-- lands in test_attempts.result in the same shape the ranking screens already read.

alter table public.role_packs add column if not exists sim_slug text check (sim_slug is null or sim_slug ~ '^[a-z][a-z0-9_]{0,39}$');
create unique index if not exists sim_attempts_one_per_test_attempt on public.sim_attempts (test_attempt_id) where test_attempt_id is not null;

-- A role test made from a simulation has no questions: the test row points at the scenario.
create or replace function public.create_test_from_pack(p_slug text, p_vars jsonb default '{}'::jsonb, p_title text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); p public.role_packs; vars jsonb; tok jsonb; it jsonb; opts jsonb; pos int := 0;
  v_test uuid; v_slug text; v_title text; v_min numeric; n_best int;
  sc jsonb;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if public._recruiter_tier(uid) <> 'business'
     and (select count(*) from public.tests where owner_id = uid and slug is not null and status <> 'archived') >= public._test_limit(uid) then
    raise exception '%', case when public._recruiter_tier(uid) = 'free' then 'free limit' else 'pro limit' end;
  end if;
  select * into p from public.role_packs where slug = p_slug and status = 'published';
  if not found then raise exception 'pack not found'; end if;
  v_title := left(trim(coalesce(nullif(trim(p_title), ''), p.name)), 120);
  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);

  if p.sim_slug is not null then
    if not exists (select 1 from public.sim_scenarios where slug = p.sim_slug and status = 'published') then raise exception 'pack not found'; end if;
    insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
    values (uid, v_title, 'real', p.name, p.level, null, 0, 'published', v_slug, false,
            jsonb_build_object('builder', true, 'pack', p.slug, 'sim', p.sim_slug, 'minutes', p.duration_minutes, 'otherRole', false))
    returning id into v_test;
    return jsonb_build_object('id', v_test, 'slug', v_slug);
  end if;

  vars := public._pack_vars(p, coalesce(p_vars, '{}'::jsonb)); tok := public._pack_tokens(vars);
  sc := p.scorecard || jsonb_build_object('pack', p.slug);
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
  values (uid, v_title, 'real', p.name, p.level, p.duration_minutes, 0, 'published', v_slug, false,
          jsonb_build_object('builder', true, 'pack', p.slug, 'vars', vars, 'scorecard', sc, 'otherRole', false))
  returning id into v_test;
  for it in select value from jsonb_array_elements(p.items) loop
    pos := pos + 1; opts := null; v_min := null;
    if it ->> 'kind' = 'mcq' then
      select jsonb_agg(jsonb_build_object('id', chr(96 + o.n::int), 'text', public._pack_fill(o.v ->> 'text', tok),
               'correct', (o.v ->> 'score')::numeric >= 1, 'score', (o.v ->> 'score')::numeric, 'why', '') order by o.n)
        into opts from jsonb_array_elements(it -> 'options') with ordinality as o(v, n);
    elsif it ->> 'kind' = 'number' then
      v_min := case when it ? 'min_from' then (vars ->> (it ->> 'min_from'))::numeric * coalesce((it ->> 'factor')::numeric, 1) else (it ->> 'min')::numeric end;
    end if;
    insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
    values (v_test, pos, '', '', null, jsonb_strip_nulls(jsonb_build_object(
      'id', gen_random_uuid(), 'kind', it ->> 'kind', 'track', p.name, 'level', p.level, 'difficulty', 2, 'topics', '[]'::jsonb,
      'scenario', public._pack_fill(coalesce(it ->> 'scenario', ''), tok), 'prompt', public._pack_fill(it ->> 'prompt', tok), 'explanation', '',
      'version', 1, 'custom', true, 'competency', it ->> 'competency',
      'must_have', coalesce((it ->> 'must_have')::boolean, false), 'must_text', public._pack_fill(it ->> 'must_text', tok),
      'label', it ->> 'label',
      'body', jsonb_build_object('options', opts, 'shuffle', true, 'min', v_min, 'unit', it ->> 'unit'))), 1);
  end loop;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end $$;
revoke all on function public.create_test_from_pack(text, jsonb, text) from public, anon;
grant execute on function public.create_test_from_pack(text, jsonb, text) to authenticated;

-- What a recruiter sees before publishing a simulation test: the areas it checks, from the scenario's skills.
create or replace function public.role_pack_preview(p_slug text, p_vars jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.role_packs; vars jsonb; tok jsonb;
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  select * into p from public.role_packs where slug = p_slug and status = 'published';
  if not found then raise exception 'pack not found'; end if;
  if p.sim_slug is not null then
    return jsonb_build_object('slug', p.slug, 'name', p.name, 'minutes', p.duration_minutes, 'musts', '[]'::jsonb,
      'checks', coalesce((select jsonb_agg(s ->> 'label' order by coalesce((s ->> 'weight')::numeric, 1) desc)
                           from public.sim_scenarios sc, jsonb_array_elements(sc.content -> 'scoring' -> 'skills') s
                          where sc.id = (select id from public.sim_scenarios where slug = p.sim_slug and status = 'published' order by version desc limit 1)), '[]'::jsonb));
  end if;
  vars := public._pack_vars(p, coalesce(p_vars, '{}'::jsonb)); tok := public._pack_tokens(vars);
  return jsonb_build_object('slug', p.slug, 'name', p.name, 'minutes', p.duration_minutes,
    'musts', (select coalesce(jsonb_agg(public._pack_fill(i ->> 'must_text', tok)), '[]'::jsonb)
                from jsonb_array_elements(p.items) i where (i ->> 'must_have')::boolean is true),
    'checks', (select coalesce(jsonb_agg(c ->> 'name' order by (c ->> 'weight')::int desc), '[]'::jsonb)
                from jsonb_array_elements(p.scorecard -> 'competencies') c));
end $$;
revoke all on function public.role_pack_preview(text, jsonb) from public, anon;
grant execute on function public.role_pack_preview(text, jsonb) to authenticated;

-- The seeker's page says "N questions" for a normal test. A simulation test shows its minutes instead.
create or replace function public.test_preview(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', t.title, 'duration_minutes', coalesce(t.duration_minutes, (t.settings ->> 'minutes')::int), 'track', t.track, 'level', t.level,
    'pass_mark', t.pass_mark, 'max_attempts', t.max_attempts, 'difficulty', public._test_difficulty(t.id), 'sim', t.settings ? 'sim',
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

-- A started attempt at a simulation test tells the browser to open the simulation player.
create or replace function public.get_attempt(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; items jsonb; is_sim boolean; mins int;
begin
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not found'; end if;
  select t.settings ? 'sim', (t.settings ->> 'minutes')::int into is_sim, mins from public.tests t where t.id = a.test_id;
  if not coalesce(is_sim, false) and a.status = 'in_progress' and a.expires_at is not null and a.expires_at + interval '15 seconds' <= now() then
    perform public._finish_attempt(a.id);
    select * into a from public.test_attempts where id = p_attempt;
  end if;
  if a.status <> 'in_progress' then
    return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode);
  end if;
  if coalesce(is_sim, false) then
    return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode, 'sim', true, 'minutes', mins);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'position', i.position, 'section_title', i.section_title, 'section_scenario', i.section_scenario,
      'kind', i.snapshot ->> 'kind', 'difficulty', (i.snapshot ->> 'difficulty')::int, 'prompt', i.snapshot ->> 'prompt', 'scenario', i.snapshot ->> 'scenario', 'points', i.points, 'unit', i.snapshot -> 'body' ->> 'unit',
      'multi', case when i.snapshot ->> 'kind' = 'mcq'
                    then (select count(*) from jsonb_array_elements(i.snapshot -> 'body' -> 'options') o where (o ->> 'correct')::boolean) > 1 end,
      'options', case when i.snapshot ->> 'kind' = 'mcq' then
         (select jsonb_agg(jsonb_build_object('id', o ->> 'id', 'text', o ->> 'text') order by md5(a.id::text || (o ->> 'id')))
            from jsonb_array_elements(i.snapshot -> 'body' -> 'options') o) end
    ) order by i.position), '[]'::jsonb) into items
  from public.attempt_items i where i.attempt_id = a.id;
  return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode, 'started_at', a.started_at,
    'expires_at', a.expires_at, 'now', now(), 'answers', a.answers, 'items', items);
end; $function$;
revoke all on function public.get_attempt(uuid) from public, anon;
grant execute on function public.get_attempt(uuid) to authenticated;

-- The seeker's result for a simulation: a score, and at most one strength and one gap.
create or replace function public.get_result(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; review jsonb;
begin
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not found'; end if;
  if a.status = 'in_progress' then return jsonb_build_object('status', 'in_progress'); end if;
  if a.mode = 'practice' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'position', i.position, 'kind', i.snapshot ->> 'kind', 'difficulty', (i.snapshot ->> 'difficulty')::int, 'prompt', i.snapshot ->> 'prompt', 'explanation', i.snapshot ->> 'explanation',
        'selected', a.answers -> (i.position::text) -> 'selected',
        'text', a.answers -> (i.position::text) ->> 'text',
        'options', case when i.snapshot ->> 'kind' = 'mcq' then i.snapshot -> 'body' -> 'options' end,
        'model_answer', i.snapshot -> 'body' ->> 'modelAnswer',
        'key_points', i.snapshot -> 'body' -> 'keyPoints'
      ) order by i.position), '[]'::jsonb) into review
    from public.attempt_items i where i.attempt_id = a.id;
  end if;
  return jsonb_build_object('status', a.status, 'title', a.title, 'mode', a.mode, 'percent', a.percent, 'passed', a.passed,
    'pass_mark', a.pass_mark, 'pack', (a.result is not null and not (a.result ? 'sim')), 'needs_review', a.needs_review, 'review', review,
    'sim', (a.result ? 'sim'), 'band', a.result ->> 'band', 'strongest', a.result ->> 'strongest', 'weakest', a.result ->> 'weakest');
end; $function$;
revoke all on function public.get_result(uuid) from public, anon;
grant execute on function public.get_result(uuid) to authenticated;

-- Called by the API (service role only) when a simulation is scored from its saved log.
-- Writes the score into the normal test attempt, in the shape the ranking and result screens already read.
create or replace function public.finish_sim_test_attempt(p_attempt uuid, p_result jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.test_attempts%rowtype; overall numeric := coalesce((p_result ->> 'overall')::numeric, 0);
begin
  select * into a from public.test_attempts where id = p_attempt for update;
  if not found or a.status <> 'in_progress' then return; end if;
  update public.test_attempts
     set status = 'submitted', submitted_at = now(), score = round(overall, 1), max_score = 100, percent = round(overall)::int, passed = true,
         needs_review = false, result = p_result || jsonb_build_object('sim', true)
   where id = p_attempt;
  perform public.log_activity(a.user_id, null, 'attempt_submitted', jsonb_build_object('title', a.title, 'percent', round(overall)::int));
end $$;
revoke all on function public.finish_sim_test_attempt(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.finish_sim_test_attempt(uuid, jsonb) to service_role;
