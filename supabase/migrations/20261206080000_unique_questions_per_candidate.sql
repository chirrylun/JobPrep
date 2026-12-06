-- Every candidate gets their own questions.
-- A test made from our templates or our bank keeps its shape (how many questions, which topics and difficulty), but
-- each person's questions are drawn fresh from our bank, so passing answers around does not help.
-- The recruiter's own questions stay the same for everyone. Practice tests already draw fresh questions each time.

alter table public.tests add column if not exists per_candidate boolean not null default true;
-- Tests that people have already started keep their questions, so earlier scores stay comparable.
update public.tests set per_candidate = false where exists (select 1 from public.test_attempts a where a.test_id = tests.id);

create or replace function public._fill_attempt_items(p_attempt uuid, p_test uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tests%rowtype; it record; q public.question_bank%rowtype;
  used uuid[] := '{}'; prev uuid[]; snap jsonb; ours boolean;
begin
  select * into t from public.tests where id = p_test;
  -- Questions this person saw in earlier attempts at this test: avoided on a retake where possible.
  select coalesce(array_agg(distinct (ai.snapshot ->> 'id')::uuid), '{}') into prev
    from public.attempt_items ai join public.test_attempts a on a.id = ai.attempt_id
   where a.test_id = p_test and a.user_id = p_user and a.id <> p_attempt;

  for it in select * from public.test_items where test_id = p_test and snapshot ->> 'kind' <> 'code' order by position loop
    snap := it.snapshot;
    ours := it.question_id is not null and not coalesce((it.snapshot ->> 'custom')::boolean, false);
    if t.per_candidate and ours then
      select qb.* into q from public.question_bank qb
       where qb.status = 'published' and qb.kind = it.snapshot ->> 'kind' and qb.track = t.track and qb.level = t.level
         and (it.snapshot ->> 'difficulty' is null or qb.difficulty = (it.snapshot ->> 'difficulty')::smallint)
         and not (qb.id = any (used))
       order by (qb.id = any (prev)), (qb.topics && array(select jsonb_array_elements_text(coalesce(it.snapshot -> 'topics', '[]'::jsonb)))) desc, random()
       limit 1;
      if found then snap := to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status'; end if;
    end if;
    if snap ->> 'id' is not null and (snap ->> 'id') ~ '^[0-9a-f-]{36}$' then used := used || (snap ->> 'id')::uuid; end if;
    insert into public.attempt_items (attempt_id, position, section_title, section_scenario, snapshot, points)
    values (p_attempt, it.position, it.section_title, it.section_scenario, snap, it.points);
  end loop;
end; $$;
revoke all on function public._fill_attempt_items(uuid, uuid, uuid) from public, anon, authenticated;

drop function if exists public.start_attempt(uuid, text, text, text);
create or replace function public.start_attempt(
  p_template uuid default null, p_slug text default null, p_name text default null, p_email text default null,
  p_retake boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  guest boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  v_name text := left(trim(coalesce(p_name, '')), 60);
  v_email text := left(trim(coalesce(p_email, '')), 120);
  tpl public.test_templates%rowtype;
  t public.tests%rowtype;
  existing public.test_attempts%rowtype;
  v_id uuid; items jsonb; it jsonb; used int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if guest and p_slug is null then raise exception 'sign up first'; end if;
  if guest and v_name = '' then raise exception 'name needed'; end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := ''; end if;

  if p_slug is not null then
    select * into t from public.tests where slug = p_slug and status = 'published';
    if not found then raise exception 'test not found'; end if;
    if t.owner_id = uid then raise exception 'this is your own test'; end if;

    select count(*) into used from public.test_attempts where user_id = uid and test_id = t.id;
    select * into existing from public.test_attempts where user_id = uid and test_id = t.id order by started_at desc limit 1;
    if found then
      if existing.status = 'in_progress' and (existing.expires_at is null or existing.expires_at > now()) then return existing.id; end if;
      if used >= t.max_attempts then raise exception 'already taken'; end if;
      if not coalesce(p_retake, false) then raise exception 'confirm retake'; end if;
    end if;

    insert into public.test_attempts (user_id, template_id, test_id, title, mode, track, level, duration_minutes, pass_mark, expires_at, guest_name, guest_email)
    values (uid, t.template_id, t.id, t.title, t.mode, t.track, t.level, t.duration_minutes, t.pass_mark,
            case when t.duration_minutes is null then null else now() + make_interval(mins => t.duration_minutes) end,
            case when guest then v_name end, case when guest and v_email <> '' then v_email end)
    returning id into v_id;
    perform public._fill_attempt_items(v_id, t.id, uid);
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

  perform public.log_activity(uid, null, 'attempt_started', jsonb_build_object('title', coalesce(t.title, tpl.name), 'guest', guest, 'retake', coalesce(p_retake, false) and p_slug is not null and used > 0));
  return v_id;
end; $$;
revoke all on function public.start_attempt(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.start_attempt(uuid, text, text, text, boolean) to authenticated;
