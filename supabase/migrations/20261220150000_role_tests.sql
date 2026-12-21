-- Ready-made tests for a role (scorecard tests): Sales Lead and General Manager.
create table if not exists public.role_packs (
  slug text primary key,
  name text not null,
  area text not null,
  level text not null default 'mid',
  aliases text[] not null default '{}',
  variables jsonb not null default '[]'::jsonb,
  scorecard jsonb not null,
  items jsonb not null,
  duration_minutes int not null default 25,
  pass_mark int not null default 70,
  status text not null default 'published',
  created_at timestamptz not null default now()
);
alter table public.role_packs enable row level security;
create table if not exists public.pack_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (char_length(role) between 2 and 80),
  created_at timestamptz not null default now()
);
alter table public.pack_requests enable row level security;
alter table public.test_attempts add column if not exists result jsonb;

create or replace function public._naira(n numeric) returns text language sql immutable set search_path = '' as $$
  select case when n >= 1000000 then '₦' || regexp_replace(to_char(n / 1000000, 'FM999999990.9'), '\.0?$', '') || 'M'
              when n >= 1000 then '₦' || regexp_replace(to_char(n / 1000, 'FM999999990.9'), '\.0?$', '') || 'K'
              else '₦' || n::text end
$$;

-- Values the placeholders in a role's wording stand for.
create or replace function public._pack_tokens(p_vars jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'weekly', public._naira((p_vars ->> 'weekly')::numeric),
    'monthly', public._naira((p_vars ->> 'weekly')::numeric * 4),
    'w20', public._naira(round((p_vars ->> 'weekly')::numeric * 0.2)),
    'third', public._naira(round((p_vars ->> 'weekly')::numeric / 3)),
    'mdiv3', public._naira(round((p_vars ->> 'weekly')::numeric * 4 / 3)),
    'mdiv5', public._naira(round((p_vars ->> 'weekly')::numeric * 4 / 5)),
    'team', coalesce(p_vars ->> 'team', '2'))
$$;

create or replace function public._pack_fill(t text, tokens jsonb) returns text language plpgsql immutable set search_path = '' as $$
declare k text; v text;
begin
  if t is null then return null; end if;
  for k, v in select * from jsonb_each_text(tokens) loop t := replace(t, '{' || k || '}', v); end loop;
  return t;
end $$;

-- Checks the numbers a recruiter typed, and fills in anything left out with our default.
create or replace function public._pack_vars(p public.role_packs, p_vars jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare v jsonb; res jsonb := '{}'::jsonb; x numeric;
begin
  for v in select value from jsonb_array_elements(p.variables) loop
    x := null;
    begin x := (p_vars ->> (v ->> 'key'))::numeric; exception when others then x := null; end;
    if x is null or x < (v ->> 'min')::numeric or x > (v ->> 'max')::numeric then x := (v ->> 'default')::numeric; end if;
    res := res || jsonb_build_object(v ->> 'key', x);
  end loop;
  return res;
end $$;

create or replace function public.role_packs_list() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'area', p.area, 'aliases', p.aliases,
           'variables', p.variables, 'minutes', p.duration_minutes) order by p.area, p.name), '[]'::jsonb)
    from public.role_packs p where p.status = 'published' and (select auth.uid()) is not null
$$;

-- The role details a recruiter sees before publishing: the must-haves in plain sentences, and what we check.
create or replace function public.role_pack_preview(p_slug text, p_vars jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.role_packs; vars jsonb; tok jsonb;
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  select * into p from public.role_packs where slug = p_slug and status = 'published';
  if not found then raise exception 'pack not found'; end if;
  vars := public._pack_vars(p, coalesce(p_vars, '{}'::jsonb)); tok := public._pack_tokens(vars);
  return jsonb_build_object('slug', p.slug, 'name', p.name, 'minutes', p.duration_minutes,
    'musts', (select coalesce(jsonb_agg(public._pack_fill(i ->> 'must_text', tok)), '[]'::jsonb)
                from jsonb_array_elements(p.items) i where (i ->> 'must_have')::boolean is true),
    'checks', (select coalesce(jsonb_agg(c ->> 'name' order by (c ->> 'weight')::int desc), '[]'::jsonb)
                from jsonb_array_elements(p.scorecard -> 'competencies') c));
end $$;

create or replace function public.request_role_pack(p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r text := left(trim(regexp_replace(coalesce(p_role, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 80);
begin
  if uid is null then raise exception 'not signed in'; end if;
  if char_length(r) < 2 then raise exception 'bad role title'; end if;
  if (select count(*) from public.pack_requests where user_id = uid and created_at > now() - interval '1 day') >= 10 then raise exception 'too many'; end if;
  insert into public.pack_requests (user_id, role) values (uid, r);
end $$;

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
  vars := public._pack_vars(p, coalesce(p_vars, '{}'::jsonb)); tok := public._pack_tokens(vars);
  v_title := left(trim(coalesce(nullif(trim(p_title), ''), p.name)), 120);
  sc := p.scorecard || jsonb_build_object('pack', p.slug);
  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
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

revoke all on function public.role_packs_list(), public.role_pack_preview(text, jsonb), public.request_role_pack(text), public.create_test_from_pack(text, jsonb, text) from public, anon;
grant execute on function public.role_packs_list(), public.role_pack_preview(text, jsonb), public.request_role_pack(text), public.create_test_from_pack(text, jsonb, text) to authenticated;
revoke all on function public._naira(numeric), public._pack_tokens(jsonb), public._pack_fill(text, jsonb), public._pack_vars(public.role_packs, jsonb) from public, anon, authenticated;

create or replace function public._finish_attempt(p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $function$
declare
  a public.test_attempts%rowtype;
  it record; ans jsonb; sel jsonb; right_ids jsonb;
  got numeric := 0; max numeric := 0; review boolean := false; pct int;
  sc jsonb; ratio numeric; v numeric; vmin numeric; k text; c jsonb; opt_score numeric;
  cg jsonb := '{}'::jsonb; cm jsonb := '{}'::jsonb;
  missing jsonb := '[]'::jsonb; claims jsonb := '[]'::jsonb; comps jsonb := '[]'::jsonb;
  overall numeric := 0; wsum numeric := 0; r numeric; band text; res jsonb;
begin
  select * into a from public.test_attempts where id = p_attempt for update;
  if not found or a.status <> 'in_progress' then return; end if;
  select t.settings -> 'scorecard' into sc from public.tests t where t.id = a.test_id;

  if sc is null then
    for it in select * from public.attempt_items where attempt_id = p_attempt order by position loop
      ans := a.answers -> (it.position::text);
      if it.snapshot ->> 'kind' = 'mcq' then
        max := max + it.points;
        sel := coalesce(ans -> 'selected', '[]'::jsonb);
        select coalesce(jsonb_agg(o ->> 'id' order by o ->> 'id'), '[]'::jsonb) into right_ids
          from jsonb_array_elements(it.snapshot -> 'body' -> 'options') o where (o ->> 'correct')::boolean;
        if (select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from jsonb_array_elements_text(sel) x) = right_ids then got := got + it.points; end if;
      elsif it.snapshot ->> 'kind' = 'written' then
        review := true;
      end if;
    end loop;
    pct := case when max > 0 then round(100 * got / max) else 0 end;
    update public.test_attempts
       set status = 'submitted', submitted_at = now(), score = got, max_score = max, percent = pct,
           passed = (max > 0 and pct >= a.pass_mark), needs_review = review
     where id = p_attempt;
    perform public.log_activity(a.user_id, null, 'attempt_submitted', jsonb_build_object('title', a.title, 'percent', pct));
    return;
  end if;

  -- Scorecard tests: each question earns 0 to 1 of its points, grouped by competency and weighted.
  for it in select * from public.attempt_items where attempt_id = p_attempt order by position loop
    ans := a.answers -> (it.position::text);
    k := coalesce(it.snapshot ->> 'competency', 'other');
    ratio := 0;
    if it.snapshot ->> 'kind' = 'confirm' then
      ratio := case when ans ->> 'value' = 'true' then 1 else 0 end;
      if ratio = 0 and (it.snapshot ->> 'must_have')::boolean is true then missing := missing || to_jsonb(it.snapshot ->> 'must_text'); end if;
    elsif it.snapshot ->> 'kind' = 'number' then
      v := null;
      if coalesce(ans ->> 'value', '') ~ '^[0-9]{1,13}(\.[0-9]+)?$' then v := (ans ->> 'value')::numeric; end if;
      vmin := (it.snapshot -> 'body' ->> 'min')::numeric;
      ratio := case when v is null then 0 when coalesce(vmin, 0) <= 0 then 1 else least(1, v / vmin) end;
      if coalesce(v, 0) < coalesce(vmin, 0) * 0.8 and (it.snapshot ->> 'must_have')::boolean is true then missing := missing || to_jsonb(it.snapshot ->> 'must_text'); end if;
      claims := claims || jsonb_build_object('label', it.snapshot ->> 'label', 'value', v, 'needed', vmin, 'unit', it.snapshot -> 'body' ->> 'unit');
    elsif it.snapshot ->> 'kind' = 'mcq' then
      select coalesce(pg_catalog.max((o ->> 'score')::numeric), 0) into opt_score
        from jsonb_array_elements(it.snapshot -> 'body' -> 'options') o
       where (o ->> 'id') in (select jsonb_array_elements_text(coalesce(ans -> 'selected', '[]'::jsonb)));
      ratio := opt_score;
    end if;
    got := got + ratio * it.points; max := max + it.points;
    cg := jsonb_set(cg, array[k], to_jsonb(coalesce((cg ->> k)::numeric, 0) + ratio * it.points));
    cm := jsonb_set(cm, array[k], to_jsonb(coalesce((cm ->> k)::numeric, 0) + it.points));
  end loop;

  for c in select value from jsonb_array_elements(sc -> 'competencies') loop
    k := c ->> 'key';
    if coalesce((cm ->> k)::numeric, 0) > 0 then
      r := (cg ->> k)::numeric / (cm ->> k)::numeric;
      overall := overall + (c ->> 'weight')::numeric * r; wsum := wsum + (c ->> 'weight')::numeric;
      comps := comps || jsonb_build_object('key', k, 'name', c ->> 'name', 'weight', (c ->> 'weight')::numeric, 'ratio', round(r, 3));
    end if;
  end loop;
  overall := case when wsum > 0 then 100 * overall / wsum else 0 end;
  pct := round(overall);
  select b ->> 'label' into band from jsonb_array_elements(sc -> 'bands') b where (b ->> 'min')::numeric <= overall order by (b ->> 'min')::numeric desc limit 1;
  if jsonb_array_length(missing) > 0 then band := 'Missing a must-have'; end if;
  res := jsonb_build_object('band', coalesce(band, 'Weak match'), 'overall', round(overall, 1), 'competencies', comps, 'missing', missing, 'claims', claims);
  -- Everyone who finishes can go on to apply; the band tells the recruiter how to read them. Nobody is turned away by the test.
  update public.test_attempts
     set status = 'submitted', submitted_at = now(), score = round(overall, 1), max_score = 100, percent = pct, passed = true,
         needs_review = false, result = res
   where id = p_attempt;
  perform public.log_activity(a.user_id, null, 'attempt_submitted', jsonb_build_object('title', a.title, 'percent', pct));
end; $function$;
CREATE OR REPLACE FUNCTION public.get_attempt(p_attempt uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end; $function$
;
CREATE OR REPLACE FUNCTION public.get_result(p_attempt uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'pass_mark', a.pass_mark, 'pack', (a.result is not null), 'needs_review', a.needs_review, 'review', review);
end; $function$
;
CREATE OR REPLACE FUNCTION public.test_results(p_test uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := (select auth.uid()); pro boolean; rows jsonb; total int;
begin
  if not exists (select 1 from public.tests where id = p_test and owner_id = uid) then raise exception 'not found'; end if;
  pro := public._recruiter_pro(uid);
  select count(distinct user_id) into total from public.test_attempts where test_id = p_test and status <> 'in_progress';
  select coalesce(jsonb_agg(r order by coalesce((r -> 'result' ->> 'band') = 'Missing a must-have', false), (r ->> 'percent')::int desc nulls last, r ->> 'submitted_at'), '[]'::jsonb) into rows from (
    select jsonb_build_object('attempt', x.id, 'percent', x.percent, 'passed', x.passed, 'result', x.result, 'needs_review', x.needs_review,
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
end; $function$
;
CREATE OR REPLACE FUNCTION public.my_candidates(p_test uuid DEFAULT NULL::uuid, p_result text DEFAULT 'all'::text, p_min integer DEFAULT 0, p_sort text DEFAULT 'score'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := (select auth.uid()); pro boolean; rows jsonb; total int; shown int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  pro := public._recruiter_pro(uid);
  select count(*) into total from public.test_attempts a join public.tests t on t.id = a.test_id where t.owner_id = uid and a.status <> 'in_progress';
  with x as (
    select a.id, a.test_id, t.title as test_title, a.percent, a.passed, a.needs_review, a.result, a.submitted_at, a.user_id, a.guest_name, a.guest_email,
           coalesce((a.integrity ->> 'blur')::int, 0) as blur, coalesce((a.integrity ->> 'paste')::int, 0) as paste,
           row_number() over (partition by a.test_id order by a.submitted_at) as n
      from public.test_attempts a join public.tests t on t.id = a.test_id
     where t.owner_id = uid and a.status <> 'in_progress'),
  y as (
    select x.*, u.email, coalesce(u.is_anonymous, false) as guest, rr.answers as ans, coalesce(rr.visible, false) as visible
      from x join auth.users u on u.id = x.user_id
      left join public.account_roles rr on rr.user_id = x.user_id and rr.role = 'seeker'
     where (pro or x.n <= 5)
       and (p_test is null or x.test_id = p_test)
       and (p_min <= 0 or coalesce(x.percent, 0) >= p_min)
       and (p_result = 'all' or (p_result = 'passed' and x.passed) or (p_result = 'review' and x.needs_review)))
  select coalesce(jsonb_agg(jsonb_build_object(
      'attempt', y.id, 'test_id', y.test_id, 'test', y.test_title, 'percent', y.percent, 'passed', y.passed, 'result', y.result, 'needs_review', y.needs_review,
      'submitted_at', y.submitted_at, 'guest', y.guest, 'blur', y.blur, 'paste', y.paste,
      'name', coalesce(nullif(y.ans ->> 'name', ''), nullif(y.guest_name, ''), nullif(split_part(coalesce(y.email, ''), '@', 1), ''), 'Guest'),
      'email', coalesce(y.email, y.guest_email, ''),
      'profile', case when y.visible then y.user_id end,
      'track', public._ans1(y.ans, 'track'), 'level', public._ans1(y.ans, 'level'), 'place', nullif(public._ans1(y.ans, 'place'), '')
    ) order by case when p_sort = 'recent' then extract(epoch from y.submitted_at) else coalesce(y.percent, -1) end desc, y.submitted_at), '[]'::jsonb)
    into rows from (select * from y limit 300) y;
  shown := jsonb_array_length(rows);
  return jsonb_build_object('total', total, 'rows', rows, 'locked', case when pro then 0 else
    greatest(total - (select count(*) from public.test_attempts a join public.tests t on t.id = a.test_id
      where t.owner_id = uid and a.status <> 'in_progress'
        and (select count(*) from public.test_attempts b where b.test_id = a.test_id and b.status <> 'in_progress' and b.submitted_at <= a.submitted_at) <= 5), 0) end);
end; $function$
;
CREATE OR REPLACE FUNCTION public.job_applicants(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := (select auth.uid()); j public.jobs;
begin
  select * into j from public.jobs where id = p_job and owner_id = uid;
  if not found then raise exception 'job not found'; end if;
  return jsonb_build_object(
    'job', jsonb_build_object('id', j.id, 'slug', j.slug, 'title', j.title, 'company', j.company, 'status', j.status,
      'guarded', j.test_id is not null,
      'test_title', (select t.title from public.tests t where t.id = j.test_id),
      'pass_mark', (select t.pass_mark from public.tests t where t.id = j.test_id)),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'email', a.email, 'phone', a.phone, 'link', a.link,
               'note', a.note, 'percent', a.percent, 'result', (select r.result from public.test_attempts r where r.id = a.attempt_id), 'stage', a.stage, 'created_at', a.created_at)
             order by (a.stage = 'rejected'), coalesce((select r.result ->> 'band' from public.test_attempts r where r.id = a.attempt_id) = 'Missing a must-have', false), a.percent desc nulls last, a.created_at desc)
        from public.job_applications a where a.job_id = j.id), '[]'::jsonb));
end; $function$
;
insert into public.role_packs (slug,name,area,level,aliases,variables,scorecard,items,duration_minutes,pass_mark) values ('sales-lead-automotive','Sales Lead','Sales','mid','{"sales lead","sales executive","sales representative","sales rep","sales manager","business development","business development executive","field sales","sales officer","b2b sales","sales associate","sales"}'::text[],$j$[{"key": "weekly", "label": "Weekly sales target (₦)", "default": 5000000, "min": 100000, "max": 2000000000, "kind": "naira"}]$j$::jsonb,$j${"competencies": [{"key": "sales_record", "name": "Proven B2B sales record", "weight": 15}, {"key": "target", "name": "Ability to reach the weekly target", "weight": 20}, {"key": "market", "name": "Automotive and fleet knowledge", "weight": 10}, {"key": "network", "name": "Dealer and customer network", "weight": 10}, {"key": "prospecting", "name": "Finding new customers", "weight": 15}, {"key": "closing", "name": "Closing and negotiation", "weight": 10}, {"key": "field", "name": "Field sales discipline", "weight": 5}, {"key": "collections", "name": "Collections and cash discipline", "weight": 5}, {"key": "ownership", "name": "Ownership and resilience", "weight": 10}], "bands": [{"min": 85, "label": "Strong"}, {"min": 75, "label": "Consider"}, {"min": 70, "label": "Reserve"}, {"min": 0, "label": "Weak match"}]}$j$::jsonb,$j$[{"kind": "number", "competency": "sales_record", "label": "Years in B2B sales", "prompt": "How many years have you worked in B2B sales (selling to businesses)?", "unit": "years", "min": 2, "must_have": true, "must_text": "2 or more years of B2B sales experience"}, {"kind": "number", "competency": "target", "label": "Best weekly sales", "prompt": "What is the most you have personally sold in one week? Enter the amount in naira.", "unit": "₦", "min_from": "weekly", "factor": 1, "must_have": true, "must_text": "Has sold {weekly} or more in a week"}, {"kind": "number", "competency": "network", "label": "Buyers you can reach", "prompt": "About how many buyers (dealers, workshops, fleet owners) could you call this week and get a reply from?", "unit": "buyers", "min": 15}, {"kind": "confirm", "competency": "market", "prompt": "I have sold automotive, fleet, industrial, spare parts or FMCG products."}, {"kind": "confirm", "competency": "target", "prompt": "I have been given a sales target and I met it."}, {"kind": "confirm", "competency": "network", "prompt": "I already know dealers, mechanics, workshops, fleet operators, distributors or retailers I can sell to."}, {"kind": "confirm", "competency": "field", "prompt": "I am comfortable with field sales, visiting customers in person every day.", "must_have": true, "must_text": "Comfortable with daily field sales"}, {"kind": "confirm", "competency": "prospecting", "prompt": "I can find my own leads. I do not wait for the company to give me leads.", "must_have": true, "must_text": "Finds their own leads"}, {"kind": "confirm", "competency": "closing", "prompt": "I have closed deals with businesses and negotiated the price and terms myself.", "must_have": true, "must_text": "Has closed and negotiated business deals"}, {"kind": "confirm", "competency": "collections", "prompt": "I understand collections, and how a sale turns into cash in hand."}, {"kind": "confirm", "competency": "ownership", "prompt": "I am ready to be measured on my sales results every week."}, {"kind": "mcq", "competency": "target", "scenario": "It is Wednesday. Your target for the week is {weekly} and you have sold {w20} so far.", "prompt": "What do you do?", "options": [{"text": "List the buyers who can still close this week, call or visit them today and tomorrow, and agree a firm delivery date with each", "score": 1}, {"text": "Work harder on the same few customers and hope they order", "score": 0.5}, {"text": "Ask for the target to be reduced because the week started slowly", "score": 0.25}, {"text": "Wait for Friday, when the big orders usually come", "score": 0}]}, {"kind": "mcq", "competency": "target", "scenario": "Your target is {monthly} in a month.", "prompt": "Which plan is most realistic?", "options": [{"text": "Break it down to {weekly} a week, then work out the orders, the average order size and the visits needed to get there", "score": 1}, {"text": "Sell as much as you can and check at the end of the month", "score": 0.5}, {"text": "Aim for one big fleet deal to cover the whole month", "score": 0.25}, {"text": "Wait to see how the first two weeks go before planning", "score": 0}]}, {"kind": "mcq", "competency": "prospecting", "scenario": "You have no leads this morning and the company has not sent any.", "prompt": "What is your best first move?", "options": [{"text": "Pick one area, list 30 workshops, fleet owners and dealers in it, and visit them on a planned route today", "score": 1}, {"text": "Ask three past customers to introduce you to other buyers, then visit those buyers", "score": 0.75}, {"text": "Post on social media and wait for people to reply", "score": 0.5}, {"text": "Wait for the marketing team to send leads", "score": 0}]}, {"kind": "mcq", "competency": "closing", "scenario": "A fleet owner likes your offer but says another supplier is cheaper by ₦40,000 per order.", "prompt": "What do you do?", "options": [{"text": "Ask what else matters to him, like delivery time, credit and quality. Hold your price and add value, or give a small discount for a bigger or faster order", "score": 1}, {"text": "Say you will ask your manager and come back next week", "score": 0.5}, {"text": "Say your price is fixed and leave", "score": 0.25}, {"text": "Match the lower price straight away", "score": 0}]}, {"kind": "mcq", "competency": "collections", "scenario": "A customer took goods worth ₦800,000 and is two weeks late with payment. He promises to pay \"this week\" again.", "prompt": "What do you do?", "options": [{"text": "Visit him, agree a payment date in writing, and hold new orders until he makes part-payment", "score": 1}, {"text": "Call him every day until he pays", "score": 0.5}, {"text": "Keep supplying so he stays happy with you", "score": 0.25}, {"text": "Leave it to the accounts team, because your job is only to sell", "score": 0}]}, {"kind": "mcq", "competency": "market", "scenario": "You want customers who will order again every month.", "prompt": "Which customer is most likely to do that?", "options": [{"text": "A company running 20 delivery vehicles", "score": 1}, {"text": "A roadside parts seller who buys when his stock finishes", "score": 0.5}, {"text": "A company that buys only when it opens a new office", "score": 0.25}, {"text": "A person buying for one private car", "score": 0}]}, {"kind": "mcq", "competency": "field", "scenario": "You planned 8 customer visits today. By 11am, the second customer is not available and traffic has used up your time.", "prompt": "What do you do?", "options": [{"text": "Phone ahead, re-plan the route to the nearest customers, give the missed customer a fixed time on another day, and still finish the day's visits", "score": 1}, {"text": "Visit only the easy ones and drop the rest", "score": 0.5}, {"text": "Cancel the rest of the day", "score": 0.25}, {"text": "Go home and start fresh tomorrow", "score": 0}]}, {"kind": "mcq", "competency": "ownership", "scenario": "You missed your target for two weeks in a row.", "prompt": "What do you do first?", "options": [{"text": "Check where deals were lost, fix the weak part (leads, follow-up or price), and tell your manager your plan", "score": 1}, {"text": "Keep going and hope next week is better", "score": 0.5}, {"text": "Ask the company for more leads", "score": 0.25}, {"text": "Explain to your manager that the market is slow", "score": 0}]}]$j$::jsonb,25,70) on conflict (slug) do update set name=excluded.name, area=excluded.area, level=excluded.level, aliases=excluded.aliases, variables=excluded.variables, scorecard=excluded.scorecard, items=excluded.items, duration_minutes=excluded.duration_minutes;
insert into public.role_packs (slug,name,area,level,aliases,variables,scorecard,items,duration_minutes,pass_mark) values ('general-manager-automotive','General Manager','Management','lead','{"general manager","gm","head of sales","sales director","country manager","regional manager","operations manager","business unit head","commercial manager","head of business","managing director","sales head"}'::text[],$j$[{"key": "weekly", "label": "Weekly sales target (₦)", "default": 30000000, "min": 500000, "max": 5000000000, "kind": "naira"}, {"key": "team", "label": "How many people will they manage?", "default": 2, "min": 1, "max": 50, "kind": "count"}]$j$::jsonb,$j${"competencies": [{"key": "leadership", "name": "Sales leadership and results", "weight": 20}, {"key": "target", "name": "Ability to reach the weekly target", "weight": 20}, {"key": "team", "name": "Team management", "weight": 10}, {"key": "market", "name": "Automotive market knowledge", "weight": 10}, {"key": "network", "name": "Dealer and customer network", "weight": 10}, {"key": "bizdev", "name": "Business development", "weight": 10}, {"key": "finance", "name": "Commercial and financial discipline", "weight": 5}, {"key": "execution", "name": "Execution and accountability", "weight": 5}, {"key": "problem", "name": "Problem solving", "weight": 5}, {"key": "integrity", "name": "Integrity and fit", "weight": 5}], "bands": [{"min": 85, "label": "Strong"}, {"min": 75, "label": "Consider"}, {"min": 70, "label": "Reserve"}, {"min": 0, "label": "Weak match"}]}$j$::jsonb,$j$[{"kind": "number", "competency": "leadership", "label": "Years as a GM or sales head", "prompt": "How many years have you worked as a General Manager or in a senior sales leadership role?", "unit": "years", "min": 5, "must_have": true, "must_text": "5 or more years as a General Manager or sales head"}, {"kind": "number", "competency": "target", "label": "Best weekly sales managed", "prompt": "What is the highest weekly sales figure you have managed or delivered? Enter the amount in naira.", "unit": "₦", "min_from": "weekly", "factor": 1, "must_have": true, "must_text": "Has handled {weekly} a week in sales"}, {"kind": "number", "competency": "team", "label": "People managed", "prompt": "How many salespeople have you managed at one time?", "unit": "people", "min_from": "team", "factor": 1, "must_have": true, "must_text": "Has managed a sales team"}, {"kind": "number", "competency": "network", "label": "Buyers you can reach", "prompt": "About how many dealers, workshops, fleet owners or distributors could you call this week and get a reply from?", "unit": "buyers", "min": 30}, {"kind": "confirm", "competency": "leadership", "prompt": "I have led a sales team and grown sales in a way I can show with numbers."}, {"kind": "confirm", "competency": "market", "prompt": "I know the Nigerian automotive market: who buys, who sells and how they pay."}, {"kind": "confirm", "competency": "network", "prompt": "I sell through dealers, distributors, retailers, workshops or direct to businesses."}, {"kind": "confirm", "competency": "team", "prompt": "I can recruit, train and manage salespeople."}, {"kind": "confirm", "competency": "team", "prompt": "I can set daily and weekly targets for each person on a sales team."}, {"kind": "confirm", "competency": "bizdev", "prompt": "I can build a steady pipeline of buyers, so sales are not left to luck."}, {"kind": "confirm", "competency": "execution", "prompt": "I can track conversion and how productive each salesperson is."}, {"kind": "confirm", "competency": "execution", "prompt": "I can prepare a weekly report for management."}, {"kind": "confirm", "competency": "finance", "prompt": "I can manage collections and credit."}, {"kind": "confirm", "competency": "integrity", "prompt": "I will take full ownership of the sales target.", "must_have": true, "must_text": "Takes full ownership of the target"}, {"kind": "mcq", "competency": "target", "scenario": "The company wants {monthly} in a month.", "prompt": "How much is that per week?", "options": [{"text": "{weekly}", "score": 1}, {"text": "{mdiv3}", "score": 0}, {"text": "{mdiv5}", "score": 0}]}, {"kind": "mcq", "competency": "target", "scenario": "Week 1 ends and your team has sold {third} against a weekly target of {weekly}.", "prompt": "What do you do?", "options": [{"text": "Find where the gap is: number of buyers, orders and average order size. Set daily call and visit targets for each person and review progress every day", "score": 1}, {"text": "Tell the team to push harder next week", "score": 0.5}, {"text": "Wait for Week 2 before doing anything", "score": 0.25}, {"text": "Ask management to reduce the target", "score": 0}]}, {"kind": "mcq", "competency": "team", "scenario": "You manage {team} salespeople. One has missed target three weeks in a row and the other is on target.", "prompt": "What do you do?", "options": [{"text": "Sit with him, look at his calls, visits and lost deals, agree a short improvement plan with weekly checks, then decide", "score": 1}, {"text": "Warn him and move some of his customers to the other salesperson", "score": 0.5}, {"text": "Do nothing, since the other one is covering", "score": 0.25}, {"text": "Dismiss him immediately", "score": 0}]}, {"kind": "mcq", "competency": "bizdev", "scenario": "To reach {weekly} a week, you must grow beyond your current dealers.", "prompt": "What is the best plan?", "options": [{"text": "Map the areas, workshops and fleet owners not yet served, share them between the team, and set weekly targets for new buyers", "score": 1}, {"text": "Ask your best dealers to introduce you to sub-dealers and workshops, and follow up in person", "score": 0.75}, {"text": "Advertise and wait for buyers to call", "score": 0.5}, {"text": "Give existing dealers a discount to buy more", "score": 0.25}]}, {"kind": "mcq", "competency": "finance", "scenario": "A dealer wants goods worth ₦6M on credit. His last invoice is 30 days overdue.", "prompt": "What do you do?", "options": [{"text": "Hold the new order until the old invoice is paid or part-paid, and agree a clear credit limit and payment date", "score": 1}, {"text": "Supply half and ask for payment later", "score": 0.5}, {"text": "Let the accountant decide without you", "score": 0.25}, {"text": "Supply it, because a big dealer must not be lost", "score": 0}]}, {"kind": "mcq", "competency": "integrity", "scenario": "A salesperson reports a sale, and you later find out the customer has not confirmed it. He says it will be confirmed next week.", "prompt": "What do you do?", "options": [{"text": "Remove it from this week's figures, explain the rule for counting sales to the whole team, and follow it up next week", "score": 1}, {"text": "Count it, but tell him not to repeat it", "score": 0.5}, {"text": "Keep quiet to protect the team's morale", "score": 0.25}, {"text": "Count it so the weekly report looks good", "score": 0}]}, {"kind": "mcq", "competency": "problem", "scenario": "Your two biggest dealers both say they will cut their orders by half next month because fuel and parts prices have risen.", "prompt": "What is your first step?", "options": [{"text": "Visit both, understand their numbers, offer terms that keep them buying, and open new buyers at the same time to cover the gap", "score": 1}, {"text": "Raise your prices to protect your margin", "score": 0.5}, {"text": "Accept it and reduce the target", "score": 0.25}, {"text": "Tell management that the market is the problem", "score": 0}]}, {"kind": "mcq", "competency": "execution", "scenario": "You send a weekly report to management.", "prompt": "What should it show?", "options": [{"text": "Sales against target, new buyers, orders in the pipeline, collections, and what is blocking the team", "score": 1}, {"text": "A list of customers visited", "score": 0.5}, {"text": "Only the total sales figure", "score": 0.25}, {"text": "Nothing until the end of the month", "score": 0}]}]$j$::jsonb,25,70) on conflict (slug) do update set name=excluded.name, area=excluded.area, level=excluded.level, aliases=excluded.aliases, variables=excluded.variables, scorecard=excluded.scorecard, items=excluded.items, duration_minutes=excluded.duration_minutes;
