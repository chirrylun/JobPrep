-- Role tests are now built from simulation modules, and the recruiter sets the time.
-- A role template (role_packs) is: name, area, level, aliases, and a list of modules [{slug, weight}].
-- Each module is a published simulation scenario. The number of decisions comes from the minutes and each
-- module's own pace, so nobody has to write or count questions.

-- The earlier question-based ready-made tests (Sales Lead, General Manager and a draft) are removed so every
-- role test is created with the new structure. No test has been made from them, and practice templates are untouched.
delete from public.role_packs;
drop function if exists public.role_pack_preview(text, jsonb);
drop function if exists public.role_packs_list();
drop function if exists public.create_test_from_pack(text, jsonb, text);
drop function if exists public._pack_vars(public.role_packs, jsonb);
drop function if exists public._pack_tokens(jsonb);
drop function if exists public._pack_fill(text, jsonb);
drop function if exists public._naira(numeric);

alter table public.role_packs drop column if exists variables, drop column if exists scorecard, drop column if exists items,
  drop column if exists pass_mark, drop column if exists sim_slug;
alter table public.role_packs add column if not exists modules jsonb not null default '[]'::jsonb check (jsonb_typeof(modules) = 'array');
alter table public.role_packs alter column duration_minutes set default 15;

-- A role test has one simulation attempt per module.
alter table public.sim_attempts add column if not exists module int not null default 0 check (module >= 0);
drop index if exists public.sim_attempts_one_per_test_attempt;
create unique index if not exists sim_attempts_one_per_module on public.sim_attempts (test_attempt_id, module) where test_attempt_id is not null;

-- The shortest and longest sensible test for a set of modules, from each scenario's own limits. Minutes are never below 5.
create or replace function public._pack_range(p_modules jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'min', greatest(5, coalesce(ceil(sum((s.content -> 'length' ->> 'min')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60)), 5)),
    'max', least(240, greatest(5, coalesce(ceil(sum((s.content -> 'length' ->> 'max')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60)), 5))),
    'ready', jsonb_array_length(p_modules) > 0 and count(s.id) = jsonb_array_length(p_modules))
  from jsonb_array_elements(p_modules) m
  left join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on true
$$;

-- How many decisions in total for this many minutes. Same rule as the engine: each module gets its share of the
-- minutes by weight, and its decisions = minutes x 60 / seconds per decision, kept within the scenario's own limits.
create or replace function public._pack_decisions(p_modules jsonb, p_minutes numeric) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(least((s.content -> 'length' ->> 'max')::int, greatest((s.content -> 'length' ->> 'min')::int,
           round(p_minutes * (coalesce((m ->> 'weight')::numeric, 1) / nullif((select sum(coalesce((x ->> 'weight')::numeric, 1)) from jsonb_array_elements(p_modules) x), 0))
                 * 60 / (s.content -> 'length' ->> 'secondsPerDecision')::numeric)::int))), 0)::int
  from jsonb_array_elements(p_modules) m
  left join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on true
$$;

create or replace function public.role_packs_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'area', p.area, 'aliases', p.aliases,
           'variables', '[]'::jsonb, 'minutes', p.duration_minutes,
           'min_minutes', (public._pack_range(p.modules) ->> 'min')::int, 'max_minutes', (public._pack_range(p.modules) ->> 'max')::int, 'sim', true)
           order by p.area, p.name), '[]'::jsonb)
    from public.role_packs p
   where (select auth.uid()) is not null
     and ((p.status = 'published' and (public._pack_range(p.modules) ->> 'ready')::boolean) or (p.status = 'draft' and (select public.is_admin())))
$$;

create or replace function public.role_pack_preview(p_slug text, p_vars jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.role_packs; r jsonb; mins numeric;
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  select * into p from public.role_packs where slug = p_slug and (status = 'published' or (status = 'draft' and (select public.is_admin())));
  if not found then raise exception 'pack not found'; end if;
  r := public._pack_range(p.modules);
  mins := least((r ->> 'max')::numeric, greatest((r ->> 'min')::numeric, coalesce(nullif(p_vars ->> 'minutes', '')::numeric, p.duration_minutes)));
  return jsonb_build_object('slug', p.slug, 'name', p.name, 'minutes', mins, 'min_minutes', (r ->> 'min')::int, 'max_minutes', (r ->> 'max')::int,
    'decisions', public._pack_decisions(p.modules, mins), 'musts', '[]'::jsonb,
    'checks', coalesce((select jsonb_agg(k.label order by k.w desc) from (
        select sk ->> 'label' as label, sum(coalesce((sk ->> 'weight')::numeric, 1) * coalesce((m ->> 'weight')::numeric, 1)) as w
          from jsonb_array_elements(p.modules) m
          join lateral (select x.content from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on true
          cross join lateral jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk
         group by sk ->> 'id', sk ->> 'label') k), '[]'::jsonb));
end $$;

-- The recruiter picks the minutes. The test's own timer is the clock, and each module is pinned to the version
-- that is published today, so a later edit to a scenario never changes a test that is already out.
create or replace function public.create_test_from_pack(p_slug text, p_vars jsonb default '{}'::jsonb, p_title text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid()); p public.role_packs; r jsonb; mins int; mods jsonb;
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
  mins := round(least((r ->> 'max')::numeric, greatest((r ->> 'min')::numeric, coalesce(nullif(p_vars ->> 'minutes', '')::numeric, p.duration_minutes))))::int;
  select jsonb_agg(jsonb_build_object('slug', m ->> 'slug', 'version', s.version, 'weight', coalesce((m ->> 'weight')::numeric, 1)) order by o) into mods
    from jsonb_array_elements(p.modules) with ordinality as t(m, o)
    join lateral (select x.version from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on true;
  v_title := left(trim(coalesce(nullif(trim(p_title), ''), p.name)), 120);
  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
  values (uid, v_title, 'real', p.name, p.level, mins, 0, 'published', v_slug, false,
          jsonb_build_object('builder', true, 'pack', p.slug, 'sim', mods, 'minutes', mins, 'otherRole', false))
  returning id into v_test;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end $$;

-- Admin: manage role templates.
create or replace function public.admin_role_packs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'area', p.area, 'level', p.level, 'aliases', p.aliases,
           'modules', p.modules, 'minutes', p.duration_minutes, 'status', p.status,
           'min_minutes', (public._pack_range(p.modules) ->> 'min')::int, 'max_minutes', (public._pack_range(p.modules) ->> 'max')::int,
           'ready', (public._pack_range(p.modules) ->> 'ready')::boolean,
           'made', (select count(*) from public.tests t where t.settings ->> 'pack' = p.slug)) order by p.area, p.name) from public.role_packs p), '[]'::jsonb);
end $$;

create or replace function public.admin_save_role_pack(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_slug text := lower(trim(coalesce(p ->> 'slug', ''))); v_name text := trim(coalesce(p ->> 'name', ''));
  v_status text := coalesce(p ->> 'status', 'draft'); mods jsonb := coalesce(p -> 'modules', '[]'::jsonb);
  aliases text[]; r jsonb; mins int; m jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  if v_slug !~ '^[a-z][a-z0-9-]{1,59}$' then raise exception 'slug'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'name'; end if;
  if v_status not in ('draft', 'published') then raise exception 'status'; end if;
  if jsonb_typeof(mods) <> 'array' or jsonb_array_length(mods) > 4 then raise exception 'modules'; end if;
  for m in select value from jsonb_array_elements(mods) loop
    if coalesce(m ->> 'slug', '') !~ '^[a-z][a-z0-9_]{0,39}$' or coalesce((m ->> 'weight')::numeric, 1) <= 0 then raise exception 'modules'; end if;
  end loop;
  select coalesce(array_agg(left(trim(a), 60)) filter (where trim(a) <> ''), '{}') into aliases from jsonb_array_elements_text(coalesce(p -> 'aliases', '[]'::jsonb)) a;
  r := public._pack_range(mods);
  if v_status = 'published' and not (r ->> 'ready')::boolean then raise exception 'modules not published'; end if;
  mins := round(least((r ->> 'max')::numeric, greatest((r ->> 'min')::numeric, coalesce(nullif(p ->> 'minutes', '')::numeric, 15))))::int;
  insert into public.role_packs (slug, name, area, level, aliases, modules, duration_minutes, status)
  values (v_slug, v_name, left(trim(coalesce(nullif(p ->> 'area', ''), 'Other')), 40), coalesce(nullif(p ->> 'level', ''), 'mid'), aliases, mods, mins, v_status)
  on conflict (slug) do update set name = excluded.name, area = excluded.area, level = excluded.level, aliases = excluded.aliases,
    modules = excluded.modules, duration_minutes = excluded.duration_minutes, status = excluded.status;
  return jsonb_build_object('slug', v_slug, 'minutes', mins, 'min_minutes', (r ->> 'min')::int, 'max_minutes', (r ->> 'max')::int, 'ready', (r ->> 'ready')::boolean);
end $$;

create or replace function public.admin_delete_role_pack(p_slug text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  delete from public.role_packs where slug = p_slug;
end $$;

revoke all on function public._pack_range(jsonb), public._pack_decisions(jsonb, numeric) from public, anon, authenticated;
revoke all on function public.role_packs_list(), public.role_pack_preview(text, jsonb), public.create_test_from_pack(text, jsonb, text),
  public.admin_role_packs(), public.admin_save_role_pack(jsonb), public.admin_delete_role_pack(text) from public, anon;
grant execute on function public.role_packs_list(), public.role_pack_preview(text, jsonb), public.create_test_from_pack(text, jsonb, text),
  public.admin_role_packs(), public.admin_save_role_pack(jsonb), public.admin_delete_role_pack(text) to authenticated;
