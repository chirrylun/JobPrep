-- A role test can now include a coding part next to its simulations. A pack's module is a simulation unless it says "kind": "code",
-- in which case "slug" names a published code part. As with simulations, the skills the recruiter picks decide which parts are in the test.
-- Order in a test: simulations first, then coding parts. They share one clock.

alter table public.code_parts
  add column if not exists minutes integer not null default 20 check (minutes between 5 and 120),
  add column if not exists skill_labels jsonb not null default '{}'::jsonb; -- {"writing_apis": "Writing APIs"}

create or replace function public._pack_parts(p_modules jsonb, p_skills text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', q.kind, 'slug', q.slug, 'version', q.version, 'title', q.title, 'skills', to_jsonb(q.sel), 'minutes', q.minutes)
           order by (q.kind = 'code'), q.o), '[]'::jsonb)
  from (
    select 'sim'::text as kind, t.o, m ->> 'slug' as slug, s.version, s.content ->> 'title' as title, sel.ids as sel,
           greatest(2, ceil(((s.content -> 'length' ->> 'reference')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60)
                            * cardinality(sel.ids)::numeric / greatest(cardinality(resp.ids), 1)))::int as minutes
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on (m ->> 'kind') is distinct from 'code'
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          array(select sk ->> 'id' from jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk)) as ids) resp
      cross join lateral (select array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as ids) sel
    union all
    select 'code', t.o, m ->> 'slug', c.version, c.title, sel.ids, c.minutes
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.code_parts x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) c on (m ->> 'kind') = 'code'
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          c.skills) as ids) resp
      cross join lateral (select array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as ids) sel
  ) q
  where cardinality(q.sel) > 0
$$;

create or replace function public._pack_skills(p_modules jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'label', k.label) order by k.o, k.id), '[]'::jsonb) from (
    select distinct on (u.id) u.id, u.label, u.o from (
      select sk ->> 'id' as id, sk ->> 'label' as label, t.o
        from jsonb_array_elements(p_modules) with ordinality as t(m, o)
        join lateral (select x.content from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on (m ->> 'kind') is distinct from 'code'
        cross join lateral jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk
       where jsonb_typeof(m -> 'skills') is distinct from 'array' or jsonb_array_length(m -> 'skills') = 0 or (sk ->> 'id') in (select jsonb_array_elements_text(m -> 'skills'))
      union all
      select sid, coalesce(nullif(c.skill_labels ->> sid, ''), sid), t.o + 100
        from jsonb_array_elements(p_modules) with ordinality as t(m, o)
        join lateral (select x.* from public.code_parts x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) c on (m ->> 'kind') = 'code'
        cross join lateral unnest(c.skills) as sid
       where jsonb_typeof(m -> 'skills') is distinct from 'array' or jsonb_array_length(m -> 'skills') = 0 or sid in (select jsonb_array_elements_text(m -> 'skills'))
    ) u order by u.id, u.o) k
$$;

create or replace function public._pack_range(p_modules jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'min', greatest(5, ceil(coalesce(sum((s.content -> 'length' ->> 'min')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60), 0) + coalesce(sum(c.minutes), 0))),
    'max', least(240, greatest(5, ceil(coalesce(sum((s.content -> 'length' ->> 'max')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60), 0) + coalesce(sum(c.minutes), 0)))),
    'ready', jsonb_array_length(p_modules) > 0 and count(s.id) + count(c.id) = jsonb_array_length(p_modules))
  from jsonb_array_elements(p_modules) m
  left join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' and (m ->> 'kind') is distinct from 'code' order by x.version desc limit 1) s on true
  left join lateral (select x.* from public.code_parts x where x.slug = m ->> 'slug' and x.status = 'published' and (m ->> 'kind') = 'code' order by x.version desc limit 1) c on true
$$;

create or replace function public.create_test_from_pack(p_slug text, p_vars jsonb default '{}'::jsonb, p_title text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); p public.role_packs; r jsonb; mins int; sims jsonb; codes jsonb; sel text[]; parts jsonb;
  v_test uuid; v_slug text; v_title text; settings jsonb;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if public._recruiter_tier(uid) <> 'business'
     and (select count(*) from public.tests where owner_id = uid and slug is not null and status <> 'archived') >= public._test_limit(uid) then
    raise exception '%', case when public._recruiter_tier(uid) = 'free' then 'free limit' else 'pro limit' end;
  end if;
  select * into p from public.role_packs where slug = p_slug and status = 'published';
  if not found then raise exception 'pack not found'; end if;
  r := public._pack_range(p.modules);
  if not (r ->> 'ready')::boolean then raise exception 'pack not found'; end if;
  sel := public._pick_skills(p.modules, p_vars);
  if cardinality(sel) = 0 then raise exception 'pick skills'; end if;
  parts := public._pack_parts(p.modules, sel);
  select jsonb_agg(jsonb_build_object('slug', x ->> 'slug', 'version', (x ->> 'version')::int, 'weight', (x ->> 'minutes')::numeric, 'skills', x -> 'skills')) into sims
    from jsonb_array_elements(parts) x where x ->> 'kind' = 'sim';
  select jsonb_agg(jsonb_build_object('slug', x ->> 'slug', 'version', (x ->> 'version')::int, 'weight', (x ->> 'minutes')::numeric, 'skills', x -> 'skills')) into codes
    from jsonb_array_elements(parts) x where x ->> 'kind' = 'code';
  select least(240, greatest(5, sum((x ->> 'minutes')::int))) into mins from jsonb_array_elements(parts) x;
  v_title := left(trim(coalesce(nullif(trim(p_title), ''), p.name)), 120);
  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  settings := jsonb_build_object('builder', true, 'pack', p.slug, 'skills', to_jsonb(sel), 'minutes', mins, 'otherRole', false);
  if sims is not null then settings := settings || jsonb_build_object('sim', sims); end if;
  if codes is not null then settings := settings || jsonb_build_object('code', codes); end if;
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
  values (uid, v_title, 'real', p.name, p.level, mins, 0, 'published', v_slug, false, settings)
  returning id into v_test;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end $$;

-- Expired attempts at simulation or coding tests are scored by the API, which marks what was done.
-- Closing them here would score them as an empty list of questions.
create or replace function public._settle_expired(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select a.id from public.test_attempts a
            where a.user_id = p_user and a.status = 'in_progress' and a.expires_at is not null and a.expires_at + interval '15 seconds' <= now()
              and not exists (select 1 from public.tests t where t.id = a.test_id and (t.settings ? 'sim' or t.settings ? 'code'))
  loop
    perform public._finish_attempt(r.id);
  end loop;
end; $$;
revoke all on function public._settle_expired(uuid) from public, anon, authenticated;

-- A started attempt at a hands-on test tells the browser which parts it has, so it opens the right player.
create or replace function public.get_attempt(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; items jsonb; has_sim boolean; has_code boolean;
begin
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not found'; end if;
  select t.settings ? 'sim', t.settings ? 'code' into has_sim, has_code from public.tests t where t.id = a.test_id;
  if not (coalesce(has_sim, false) or coalesce(has_code, false)) and a.status = 'in_progress' and a.expires_at is not null and a.expires_at + interval '15 seconds' <= now() then
    perform public._finish_attempt(a.id);
    select * into a from public.test_attempts where id = p_attempt;
  end if;
  if a.status <> 'in_progress' then
    return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode);
  end if;
  if coalesce(has_sim, false) or coalesce(has_code, false) then
    return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode, 'sim', true, 'has_sim', coalesce(has_sim, false), 'has_code', coalesce(has_code, false),
                              'expires_at', a.expires_at, 'now', now());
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

-- The landing page treats a coding test as hands-on too.
create or replace function public.test_preview(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', t.title, 'duration_minutes', coalesce(t.duration_minutes, (t.settings ->> 'minutes')::int), 'track', t.track, 'level', t.level,
    'pass_mark', t.pass_mark, 'max_attempts', t.max_attempts, 'difficulty', public._test_difficulty(t.id), 'sim', (t.settings ? 'sim' or t.settings ? 'code'),
    'code', t.settings ? 'code',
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

revoke all on function public._pack_parts(jsonb, text[]), public._pack_skills(jsonb), public._pack_range(jsonb) from public, anon, authenticated;
revoke all on function public.create_test_from_pack(text, jsonb, text) from public, anon;
grant execute on function public.create_test_from_pack(text, jsonb, text) to authenticated;
