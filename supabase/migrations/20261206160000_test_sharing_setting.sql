-- Candidates can only share a recruiter's test (or challenge friends to it) when the recruiter allows it.
-- It is off by default. Practice tests can always be shared.

alter table public.tests add column if not exists allow_sharing boolean not null default false;

create or replace function public.set_test_sharing(p_test uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); t public.tests%rowtype;
begin
  select * into t from public.tests where id = p_test and (owner_id = uid or (select public.is_admin()));
  if not found then raise exception 'not found'; end if;
  update public.tests set allow_sharing = coalesce(p_on, false), updated_at = now() where id = p_test;
  perform public.log_activity(t.owner_id, 'recruiter', case when p_on then 'test_sharing_on' else 'test_sharing_off' end, jsonb_build_object('title', t.title));
end $$;
revoke all on function public.set_test_sharing(uuid, boolean) from public, anon;
grant execute on function public.set_test_sharing(uuid, boolean) to authenticated;

create or replace function public.my_launched_tests()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'slug', t.slug, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'created_at', t.created_at, 'listed', t.listed, 'max_attempts', t.max_attempts,
    'allow_sharing', t.allow_sharing,
    'taken', (select count(distinct a.user_id) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress'),
    'average', (select round(avg(a.percent)) from public.test_attempts a where a.test_id = t.id and a.status <> 'in_progress')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.tests t where t.owner_id = (select auth.uid()) and t.slug is not null and t.status <> 'archived';
$$;

create or replace function public._share_info(s public.shares) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.test_attempts; t public.tests; tpl public.test_templates; open boolean := false; diff int; q int := 0;
        slug text; company text; plays int; beaten int;
begin
  select * into a from public.test_attempts where id = s.attempt_id;
  if a.test_id is not null then
    select * into t from public.tests where id = a.test_id;
    open := coalesce(t.allow_sharing and t.status = 'published' and t.slug is not null, false);
    diff := public._test_difficulty(a.test_id);
    slug := t.slug;
    select count(*) into q from public.test_items i where i.test_id = a.test_id and i.snapshot ->> 'kind' <> 'code';
    select nullif(trim(coalesce(r.answers ->> 'company', '')), '') into company from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter';
  else
    select * into tpl from public.test_templates where id = a.template_id;
    open := coalesce(tpl.status = 'published' and tpl.mode = 'practice', false);
    diff := public._template_difficulty(tpl.blueprint, tpl.track, tpl.level);
    select coalesce(sum((sl ->> 'count')::int), 0) into q
      from jsonb_array_elements(coalesce(tpl.blueprint -> 'sections', '[]'::jsonb)) sec, jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb)) sl;
  end if;
  select count(*), count(*) filter (where pa.status = 'submitted' and pa.percent > s.percent) into plays, beaten
    from public.share_plays p join public.test_attempts pa on pa.id = p.attempt_id where p.share_id = s.id;
  return jsonb_build_object('code', s.code, 'name', s.display_name, 'percent', s.percent, 'title', a.title, 'mode', a.mode,
    'track', a.track, 'level', a.level, 'minutes', a.duration_minutes, 'difficulty', diff, 'questions', q, 'company', company,
    'slug', slug, 'template_id', case when a.test_id is null then a.template_id end, 'open', open, 'plays', plays, 'beaten', beaten);
end $$;
revoke all on function public._share_info(public.shares) from public, anon, authenticated;

create or replace function public.create_share(p_attempt uuid, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts; s public.shares; nm text; c text; tries int := 0; ok boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not your attempt'; end if;
  if a.status <> 'submitted' or a.percent is null then raise exception 'finish the test first'; end if;
  if a.test_id is not null then
    select (t.allow_sharing and t.status = 'published' and t.slug is not null) into ok from public.tests t where t.id = a.test_id;
  else
    select (tpl.status = 'published' and tpl.mode = 'practice') into ok from public.test_templates tpl where tpl.id = a.template_id;
  end if;
  if not coalesce(ok, false) then raise exception 'not shareable'; end if;

  nm := left(trim(regexp_replace(coalesce(p_name, ''), '[\r\n\t<>]+', ' ', 'g')), 24);
  select * into s from public.shares where attempt_id = p_attempt;
  if found then
    update public.shares set display_name = nm where id = s.id returning * into s;
  else
    loop
      c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      begin
        insert into public.shares (code, user_id, attempt_id, display_name, percent) values (c, uid, p_attempt, nm, a.percent) returning * into s;
        exit;
      exception when unique_violation then
        tries := tries + 1;
        if tries > 5 then raise; end if;
      end;
    end loop;
  end if;
  return public._share_info(s);
end $$;
revoke all on function public.create_share(uuid, text) from public, anon;
grant execute on function public.create_share(uuid, text) to authenticated;

create or replace function public.share_state(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts; s public.shares; ok boolean;
begin
  if uid is null then return null; end if;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found or a.status <> 'submitted' or a.percent is null then return jsonb_build_object('eligible', false, 'share', null); end if;
  if a.test_id is not null then
    select (t.allow_sharing and t.status = 'published' and t.slug is not null) into ok from public.tests t where t.id = a.test_id;
  else
    select (tpl.status = 'published' and tpl.mode = 'practice') into ok from public.test_templates tpl where tpl.id = a.template_id;
  end if;
  select * into s from public.shares where attempt_id = p_attempt;
  return jsonb_build_object('eligible', coalesce(ok, false), 'share', case when found then public._share_info(s) end);
end $$;
revoke all on function public.share_state(uuid) from public, anon;
grant execute on function public.share_state(uuid) to authenticated;
