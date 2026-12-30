-- Four levels across the platform: entry, junior, mid, senior. "lead" is folded into "senior".
-- Project stages get a level, and a role's test takes the stages at the job's level first, then the level next to it.

-- 1. The data
alter table public.jobs drop constraint if exists jobs_level_check;
alter table public.tests drop constraint if exists tests_level_check;
alter table public.test_templates drop constraint if exists test_templates_level_check;
alter table public.question_bank drop constraint if exists question_bank_level_check;
update public.jobs set level = 'senior' where level = 'lead';
update public.tests set level = 'senior' where level = 'lead';
update public.test_templates set level = 'senior' where level = 'lead';
update public.question_bank set level = 'senior' where level = 'lead';
update public.challenges set level = 'senior' where level = 'lead';
update public.broadcasts set level = 'senior' where level = 'lead';
update public.test_attempts set level = 'senior' where level = 'lead';
update public.role_packs set level = 'senior' where level = 'lead';
update public.onboarding_responses set answers = jsonb_set(answers, '{level}', '"senior"') where answers ->> 'level' = 'lead';
alter table public.jobs add constraint jobs_level_check check (level in ('entry', 'junior', 'mid', 'senior'));
alter table public.tests add constraint tests_level_check check (level in ('entry', 'junior', 'mid', 'senior'));
alter table public.test_templates add constraint test_templates_level_check check (level in ('entry', 'junior', 'mid', 'senior'));
alter table public.question_bank add constraint question_bank_level_check check (level in ('entry', 'junior', 'mid', 'senior'));

-- 2. Functions that still named "lead"
do $$ declare f oid; d text; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('create_recruiter_test', '_outbox_inbox_row') loop
    d := pg_get_functiondef(f);
    d := replace(d, ', ''lead'')', ')');
    d := replace(d, 'when ''lead'' then ''Lead'' ', '');
    execute d;
  end loop;
end $$;

-- 3. The levels of the Backend project's stages
update public.kits k set content = jsonb_set(k.content, '{stages}', (
  select jsonb_agg(s || jsonb_build_object('level', case s ->> 'id'
      when 'read_summary' then 'entry' when 'review_paginate' then 'junior' when 'fix_total' then 'junior'
      when 'build_limiter' then 'mid' when 'test_split' then 'mid' else 'senior' end) order by o)
  from jsonb_array_elements(k.content -> 'stages') with ordinality t(s, o)))
 where k.slug = 'backend_orders';

-- 4. Stage picking by level
create or replace function public._level_rank(p text) returns int language sql immutable set search_path = '' as $$
  select array_position(array['entry', 'junior', 'mid', 'senior'], p)
$$;

drop function if exists public._kit_stage_meta(jsonb);
create or replace function public._kit_stage_meta(p_content jsonb)
returns table (stage_id text, ord int, minutes int, slot text, level text, skill text, units int)
language sql immutable set search_path = '' as $$
  select s ->> 'id', t.o::int,
         coalesce((s ->> 'minutes')::int, case s ->> 'kind' when 'read' then 5 when 'review' then 4 when 'fix' then 10 when 'build' then 14 else 10 end),
         nullif(s ->> 'slot', ''), nullif(s ->> 'level', ''), u.skill, u.n
    from jsonb_array_elements(p_content -> 'stages') with ordinality as t(s, o)
    cross join lateral (
      select e.sk as skill, count(*)::int as n from (
        select i ->> 'skill' as sk from jsonb_array_elements(case when s ->> 'kind' = 'read' then s -> 'items' else '[]'::jsonb end) i
        union all select s ->> 'skill' where s ->> 'kind' = 'review'
        union all select i ->> 'skill' from jsonb_array_elements(case when s ->> 'kind' in ('fix', 'build') then s -> 'tests' else '[]'::jsonb end) i
        union all select s ->> 'skill' from jsonb_array_elements(case when s ->> 'kind' = 'test' then s -> 'bugs' else '[]'::jsonb end) b
      ) e where e.sk is not null group by e.sk) u
$$;

drop function if exists public._pack_pick(jsonb, text[]);
create or replace function public._pack_pick(p_modules jsonb, p_skills text[], p_level text default null)
returns table (slug text, stage_id text, minutes int, skills text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  need constant int := 6;
  cands jsonb; rem jsonb := '{}'::jsonb; best record; k record; pass int;
  taken text[] := '{}'; slots text[] := '{}';
begin
  select coalesce(jsonb_agg(jsonb_build_object('slug', x.slug, 'id', x.stage_id, 'o', x.ord, 'minutes', x.minutes, 'slot', x.slot, 'units', x.units, 'd', x.d)), '[]'::jsonb) into cands
    from (
      select c.slug, mt.stage_id, mt.ord, mt.minutes, mt.slot, jsonb_object_agg(mt.skill, mt.units) as units,
             case when p_level is null or mt.level is null then 0 else abs(public._level_rank(mt.level) - public._level_rank(p_level)) end as d
        from jsonb_array_elements(p_modules) as m
        join lateral (select z.* from public.kits z where z.slug = m ->> 'slug' and z.status = 'published' order by z.version desc limit 1) c on (m ->> 'kind') = 'code'
        cross join lateral public._kit_stage_meta(c.content) mt
       where (p_skills is null or mt.skill = any (p_skills))
         and (jsonb_typeof(m -> 'skills') is distinct from 'array' or jsonb_array_length(m -> 'skills') = 0 or mt.skill in (select jsonb_array_elements_text(m -> 'skills')))
       group by c.slug, mt.stage_id, mt.ord, mt.minutes, mt.slot, mt.level
    ) x
   where x.d <= 1;
  for k in select distinct e.key from jsonb_array_elements(cands) c, jsonb_each(c -> 'units') e loop
    rem := rem || jsonb_build_object(k.key, need);
  end loop;
  -- Stages at the job's own level are used first. The level next to it only fills what is still missing.
  for pass in 0..1 loop
    loop
      select c.s, c.i, c.mins, c.sl, c.u, c.gain into best from (
        select c ->> 'slug' as s, c ->> 'id' as i, (c ->> 'minutes')::int as mins, c ->> 'slot' as sl, c -> 'units' as u, (c ->> 'o')::int as o,
               (select coalesce(sum(least(e.value::int, greatest((rem ->> e.key)::int, 0))), 0) from jsonb_each_text(c -> 'units') e where rem ? e.key) as gain
          from jsonb_array_elements(cands) c
         where (c ->> 'd')::int = pass
           and not ((c ->> 'slug') || ':' || (c ->> 'id')) = any (taken)
           and (c ->> 'slot' is null or not (c ->> 'slot') = any (slots))
      ) c where c.gain > 0 order by c.gain::numeric / greatest(c.mins, 1) desc, c.o limit 1;
      exit when not found or best.gain is null;
      taken := taken || (best.s || ':' || best.i);
      if best.sl is not null then slots := slots || best.sl; end if;
      for k in select e.key, e.value::int as n from jsonb_each_text(best.u) e loop
        rem := jsonb_set(rem, array[k.key], to_jsonb(greatest(coalesce((rem ->> k.key)::int, 0) - k.n, 0)));
      end loop;
      slug := best.s; stage_id := best.i; minutes := best.mins;
      skills := array(select e.key from jsonb_each_text(best.u) e);
      return next;
    end loop;
  end loop;
end $$;

drop function if exists public._pack_parts(jsonb, text[]);
create or replace function public._pack_parts(p_modules jsonb, p_skills text[], p_level text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', q.kind, 'slug', q.slug, 'version', q.version, 'title', q.title, 'skills', to_jsonb(q.sel), 'minutes', q.minutes, 'stages', q.stages)
           order by (q.kind = 'code'), q.o), '[]'::jsonb)
  from (
    select 'sim'::text as kind, t.o, m ->> 'slug' as slug, s.version, s.content ->> 'title' as title, sel.ids as sel,
           greatest(2, ceil(((s.content -> 'length' ->> 'reference')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60)
                            * cardinality(sel.ids)::numeric / greatest(cardinality(resp.ids), 1)))::int as minutes,
           null::jsonb as stages
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on (m ->> 'kind') is distinct from 'code'
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          array(select sk ->> 'id' from jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk)) as ids) resp
      cross join lateral (select array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as ids) sel
    union all
    select 'code', t.o, m ->> 'slug', c.version, c.title, pk.sk, pk.mins, pk.stages
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.kits x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) c on (m ->> 'kind') = 'code'
      cross join lateral (
        select coalesce(array(select distinct s2 from public._pack_pick(p_modules, p_skills, p_level) p2, unnest(p2.skills) s2 where p2.slug = c.slug), '{}') as sk,
               coalesce((select sum(p2.minutes) from public._pack_pick(p_modules, p_skills, p_level) p2 where p2.slug = c.slug), 0)::int as mins,
               coalesce((select jsonb_agg(p2.stage_id) from public._pack_pick(p_modules, p_skills, p_level) p2 where p2.slug = c.slug), '[]'::jsonb) as stages
      ) pk
  ) q
  where cardinality(q.sel) > 0
$$;

-- 5. The recruiter's preview and the test itself take the job's level from p_vars ->> 'level'
create or replace function public._vars_level(p_vars jsonb, p_default text) returns text
language sql immutable set search_path = '' as $$
  select case when p_vars ->> 'level' in ('entry', 'junior', 'mid', 'senior') then p_vars ->> 'level' else p_default end
$$;

create or replace function public.role_pack_preview(p_slug text, p_vars jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.role_packs; sel text[]; parts jsonb; labels jsonb; mins int; lvl text; covered text[]; missing jsonb;
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  select * into p from public.role_packs where slug = p_slug and (status = 'published' or (status = 'draft' and (select public.is_admin())));
  if not found then raise exception 'pack not found'; end if;
  lvl := public._vars_level(p_vars, p.level);
  sel := public._pick_skills(p.modules, p_vars);
  parts := public._pack_parts(p.modules, sel, lvl);
  covered := array(select distinct v from jsonb_array_elements(parts) x, jsonb_array_elements_text(x -> 'skills') v);
  select coalesce(sum((x ->> 'minutes')::int), 5) into mins from jsonb_array_elements(parts) x;
  mins := least(240, greatest(5, mins));
  select coalesce(jsonb_agg(c ->> 'label'), '[]'::jsonb) into labels from jsonb_array_elements(public._pack_skills(p.modules)) c where (c ->> 'id') = any (covered);
  select coalesce(jsonb_agg(c ->> 'label'), '[]'::jsonb) into missing from jsonb_array_elements(public._pack_skills(p.modules)) c where (c ->> 'id') = any (sel) and not (c ->> 'id') = any (covered);
  return jsonb_build_object('slug', p.slug, 'name', p.name, 'level', lvl, 'minutes', mins, 'min_minutes', mins, 'max_minutes', mins,
    'decisions', 0, 'musts', '[]'::jsonb, 'checks', labels, 'uncovered', missing,
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('title', x ->> 'title', 'minutes', (x ->> 'minutes')::int,
                'skills', (select coalesce(jsonb_agg(c ->> 'label'), '[]'::jsonb) from jsonb_array_elements(public._pack_skills(p.modules)) c
                            where (c ->> 'id') in (select jsonb_array_elements_text(x -> 'skills'))))), '[]'::jsonb) from jsonb_array_elements(parts) x));
end $$;

create or replace function public.create_test_from_pack(p_slug text, p_vars jsonb default '{}'::jsonb, p_title text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); p public.role_packs; r jsonb; mins int; sims jsonb; codes jsonb; sel text[]; parts jsonb; lvl text;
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
  lvl := public._vars_level(p_vars, p.level);
  sel := public._pick_skills(p.modules, p_vars);
  if cardinality(sel) = 0 then raise exception 'pick skills'; end if;
  parts := public._pack_parts(p.modules, sel, lvl);
  if jsonb_array_length(parts) = 0 then raise exception 'no stages at level'; end if;
  select jsonb_agg(jsonb_build_object('slug', x ->> 'slug', 'version', (x ->> 'version')::int, 'weight', (x ->> 'minutes')::numeric, 'skills', x -> 'skills')) into sims
    from jsonb_array_elements(parts) x where x ->> 'kind' = 'sim';
  select jsonb_agg(jsonb_build_object('slug', x ->> 'slug', 'version', (x ->> 'version')::int, 'weight', (x ->> 'minutes')::numeric, 'skills', x -> 'skills', 'stages', x -> 'stages')) into codes
    from jsonb_array_elements(parts) x where x ->> 'kind' = 'code';
  select least(240, greatest(5, sum((x ->> 'minutes')::int))) into mins from jsonb_array_elements(parts) x;
  v_title := left(trim(coalesce(nullif(trim(p_title), ''), p.name)), 120);
  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  settings := jsonb_build_object('builder', true, 'pack', p.slug, 'level', lvl, 'skills', to_jsonb(sel), 'minutes', mins, 'otherRole', false);
  if sims is not null then settings := settings || jsonb_build_object('sim', sims); end if;
  if codes is not null then settings := settings || jsonb_build_object('code', codes); end if;
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
  values (uid, v_title, 'real', p.name, lvl, mins, 0, 'published', v_slug, false, settings)
  returning id into v_test;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end $$;

revoke all on function public.role_pack_preview(text, jsonb), public.create_test_from_pack(text, jsonb, text) from public, anon;
