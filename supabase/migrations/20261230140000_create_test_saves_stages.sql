-- A project part keeps the exact stages chosen for it, so every candidate gets the same ones.
create or replace function public.create_test_from_pack(p_slug text, p_vars jsonb default '{}'::jsonb, p_title text default null)
returns jsonb language plpgsql security definer set search_path to '' as $function$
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
  select jsonb_agg(jsonb_build_object('slug', x ->> 'slug', 'version', (x ->> 'version')::int, 'weight', (x ->> 'minutes')::numeric, 'skills', x -> 'skills', 'stages', x -> 'stages')) into codes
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
end $function$;
