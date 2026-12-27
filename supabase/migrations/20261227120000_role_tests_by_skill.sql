-- Role tests are built from the skills the recruiter picks. Each part of a role test says which skills it is responsible for
-- (modules: [{slug, weight, skills: [skill ids]}]; no skills listed = all the scenario measures). Picking skills decides which parts
-- are in the test, how long it is, and which skills are scored. The recruiter never sets the time.

-- The parts a set of chosen skills needs. p_skills null = every skill.
create or replace function public._pack_parts(p_modules jsonb, p_skills text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'slug', q.slug, 'version', q.version, 'title', q.title, 'skills', to_jsonb(q.sel),
           'minutes', greatest(2, ceil(q.ref_min * cardinality(q.sel)::numeric / greatest(cardinality(q.resp), 1)))::int) order by q.o), '[]'::jsonb)
  from (
    select t.o, m ->> 'slug' as slug, s.version, s.content ->> 'title' as title,
           (s.content -> 'length' ->> 'reference')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60 as ref_min,
           resp.ids as resp,
           array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as sel
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on true
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          array(select sk ->> 'id' from jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk)) as ids) resp
  ) q
  where cardinality(q.sel) > 0
$$;

-- Every skill a recruiter can pick for these parts, with its plain-words name.
create or replace function public._pack_skills(p_modules jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'label', k.label) order by k.o, k.id), '[]'::jsonb) from (
    select distinct on (sk ->> 'id') sk ->> 'id' as id, sk ->> 'label' as label, t.o
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.content from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on true
      cross join lateral jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk
     where jsonb_typeof(m -> 'skills') is distinct from 'array' or jsonb_array_length(m -> 'skills') = 0 or (sk ->> 'id') in (select jsonb_array_elements_text(m -> 'skills'))
     order by sk ->> 'id', t.o) k
$$;

create or replace function public._pick_skills(p_modules jsonb, p_vars jsonb) returns text[]
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(p_vars -> 'skills') = 'array' and jsonb_array_length(p_vars -> 'skills') > 0
         then array(select a from jsonb_array_elements_text(p_vars -> 'skills') a where a in (select c ->> 'id' from jsonb_array_elements(public._pack_skills(p_modules)) c))
         else array(select c ->> 'id' from jsonb_array_elements(public._pack_skills(p_modules)) c) end
$$;

drop function if exists public.role_packs_list();
create or replace function public.role_packs_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'area', p.area, 'aliases', p.aliases,
           'variables', '[]'::jsonb, 'sim', true, 'skills', public._pack_skills(p.modules),
           'minutes', (select coalesce(sum((x ->> 'minutes')::int), 5) from jsonb_array_elements(public._pack_parts(p.modules, null)) x),
           'min_minutes', (public._pack_range(p.modules) ->> 'min')::int, 'max_minutes', (public._pack_range(p.modules) ->> 'max')::int)
           order by p.area, p.name), '[]'::jsonb)
    from public.role_packs p
   where (select auth.uid()) is not null
     and ((p.status = 'published' and (public._pack_range(p.modules) ->> 'ready')::boolean) or (p.status = 'draft' and (select public.is_admin())))
$$;

create or replace function public.role_pack_preview(p_slug text, p_vars jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.role_packs; sel text[]; parts jsonb; labels jsonb; mins int;
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  select * into p from public.role_packs where slug = p_slug and (status = 'published' or (status = 'draft' and (select public.is_admin())));
  if not found then raise exception 'pack not found'; end if;
  sel := public._pick_skills(p.modules, p_vars);
  parts := public._pack_parts(p.modules, sel);
  select coalesce(sum((x ->> 'minutes')::int), 5) into mins from jsonb_array_elements(parts) x;
  mins := least(240, greatest(5, mins));
  select coalesce(jsonb_agg(c ->> 'label'), '[]'::jsonb) into labels from jsonb_array_elements(public._pack_skills(p.modules)) c where (c ->> 'id') = any (sel);
  return jsonb_build_object('slug', p.slug, 'name', p.name, 'minutes', mins, 'min_minutes', mins, 'max_minutes', mins,
    'decisions', 0, 'musts', '[]'::jsonb, 'checks', labels,
    'parts', (select coalesce(jsonb_agg(jsonb_build_object('title', x ->> 'title', 'minutes', (x ->> 'minutes')::int,
                'skills', (select coalesce(jsonb_agg(c ->> 'label'), '[]'::jsonb) from jsonb_array_elements(public._pack_skills(p.modules)) c
                            where (c ->> 'id') in (select jsonb_array_elements_text(x -> 'skills'))))), '[]'::jsonb) from jsonb_array_elements(parts) x));
end $$;

create or replace function public.create_test_from_pack(p_slug text, p_vars jsonb default '{}'::jsonb, p_title text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); p public.role_packs; r jsonb; mins int; mods jsonb; sel text[]; parts jsonb;
  v_test uuid; v_slug text; v_title text;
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
  select jsonb_agg(jsonb_build_object('slug', x ->> 'slug', 'version', (x ->> 'version')::int, 'weight', (x ->> 'minutes')::numeric, 'skills', x -> 'skills')) into mods from jsonb_array_elements(parts) x;
  select least(240, greatest(5, sum((x ->> 'minutes')::int))) into mins from jsonb_array_elements(parts) x;
  v_title := left(trim(coalesce(nullif(trim(p_title), ''), p.name)), 120);
  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
  values (uid, v_title, 'real', p.name, p.level, mins, 0, 'published', v_slug, false,
          jsonb_build_object('builder', true, 'pack', p.slug, 'sim', mods, 'skills', to_jsonb(sel), 'minutes', mins, 'otherRole', false))
  returning id into v_test;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end $$;

revoke all on function public._pack_parts(jsonb, text[]), public._pack_skills(jsonb), public._pick_skills(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.role_packs_list(), public.role_pack_preview(text, jsonb), public.create_test_from_pack(text, jsonb, text) from public, anon;
grant execute on function public.role_packs_list(), public.role_pack_preview(text, jsonb), public.create_test_from_pack(text, jsonb, text) to authenticated;
