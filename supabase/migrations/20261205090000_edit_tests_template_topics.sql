-- Editing recruiter tests, and skills (topics) on the template list.

-- Templates now say which skills they cover, so people can filter by skill.
create or replace function public.available_tests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'description', t.description, 'mode', t.mode, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'pass_mark', t.pass_mark,
    'questions', (select coalesce(sum((s ->> 'count')::int), 0)
                    from jsonb_array_elements(t.blueprint -> 'sections') sec, jsonb_array_elements(sec -> 'slots') s
                   where s ->> 'kind' <> 'code'),
    'topics', coalesce(nullif(
        (select array_agg(distinct x) from jsonb_array_elements(t.blueprint -> 'sections') sec,
                jsonb_array_elements(sec -> 'slots') s, jsonb_array_elements_text(coalesce(s -> 'topics', '[]'::jsonb)) x), null),
      (select array_agg(g.topic) from (
          select u as topic from public.question_bank q, unnest(q.topics) u
           where q.status = 'published' and q.track = t.track and q.level = t.level and q.kind <> 'code'
           group by u order by count(*) desc, u limit 6) g),
      '{}'::text[]),
    'ready', exists (select 1 from public.question_bank q where q.status = 'published' and q.track = t.track and q.level = t.level and q.kind <> 'code')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.test_templates t
  where t.status = 'published' and (select auth.uid()) is not null;
$$;
revoke all on function public.available_tests() from public, anon;
grant execute on function public.available_tests() to authenticated;

-- Turn a recruiter's own question into a stored copy.
create or replace function public._custom_snapshot(p_track text, p_level text, c jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v_prompt text; v_scenario text; v_expl text; bad int; n_right int; opts jsonb;
begin
  if jsonb_typeof(c) <> 'object' or jsonb_typeof(c -> 'options') <> 'array' then raise exception 'bad question'; end if;
  v_prompt := trim(coalesce(c ->> 'prompt', '')); v_scenario := trim(coalesce(c ->> 'scenario', '')); v_expl := trim(coalesce(c ->> 'explanation', ''));
  if char_length(v_prompt) not between 1 and 2000 or char_length(v_scenario) > 1500 or char_length(v_expl) > 2000 then raise exception 'bad question'; end if;
  if jsonb_array_length(c -> 'options') not between 2 and 6 then raise exception 'bad question'; end if;
  select count(*) filter (where char_length(trim(coalesce(o ->> 'text', ''))) not between 1 and 300),
         count(*) filter (where coalesce((o ->> 'correct')::boolean, false))
    into bad, n_right from jsonb_array_elements(c -> 'options') o;
  if bad > 0 or n_right < 1 then raise exception 'bad question'; end if;
  select jsonb_agg(jsonb_build_object('id', chr(96 + o.n::int), 'text', trim(o.v ->> 'text'),
           'correct', coalesce((o.v ->> 'correct')::boolean, false), 'why', left(trim(coalesce(o.v ->> 'why', '')), 400)) order by o.n)
    into opts from jsonb_array_elements(c -> 'options') with ordinality as o(v, n);
  return jsonb_build_object('id', gen_random_uuid(), 'kind', 'mcq', 'track', p_track, 'level', p_level, 'difficulty', 2, 'topics', '[]'::jsonb,
    'scenario', v_scenario, 'prompt', v_prompt, 'explanation', v_expl, 'version', 1, 'custom', true,
    'body', jsonb_build_object('options', opts, 'shuffle', true));
end; $$;
revoke all on function public._custom_snapshot(text, text, jsonb) from public, anon, authenticated;

-- Settings can change any time. Questions only change before anyone has started.
create or replace function public.update_recruiter_test(p_test uuid, p_title text, p_duration integer, p_pass_mark integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if char_length(trim(coalesce(p_title, ''))) not between 1 and 120 then raise exception 'bad title'; end if;
  if p_duration is not null and p_duration not between 5 and 240 then raise exception 'bad time'; end if;
  if p_pass_mark is null or p_pass_mark not between 0 and 100 then raise exception 'bad pass mark'; end if;
  update public.tests set title = trim(p_title), duration_minutes = p_duration, pass_mark = p_pass_mark, updated_at = now()
   where id = p_test and owner_id = (select auth.uid()) and slug is not null;
  if not found then raise exception 'not found'; end if;
end; $$;
revoke all on function public.update_recruiter_test(uuid, text, integer, integer) from public, anon;
grant execute on function public.update_recruiter_test(uuid, text, integer, integer) to authenticated;

-- The owner's view of a test: settings, questions with answers, and whether questions are locked.
create or replace function public.recruiter_test(p_test uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.tests%rowtype;
begin
  select * into t from public.tests where id = p_test and owner_id = (select auth.uid()) and slug is not null;
  if not found then raise exception 'not found'; end if;
  return jsonb_build_object('id', t.id, 'title', t.title, 'slug', t.slug, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'pass_mark', t.pass_mark,
    'locked', exists (select 1 from public.test_attempts a where a.test_id = t.id),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'position', i.position,
        'prompt', i.snapshot ->> 'prompt', 'scenario', i.snapshot ->> 'scenario', 'difficulty', i.snapshot -> 'difficulty',
        'topics', coalesce(i.snapshot -> 'topics', '[]'::jsonb), 'custom', coalesce((i.snapshot ->> 'custom')::boolean, false),
        'options', coalesce(i.snapshot -> 'body' -> 'options', '[]'::jsonb)) order by i.position)
      from public.test_items i where i.test_id = t.id), '[]'::jsonb));
end; $$;
revoke all on function public.recruiter_test(uuid) from public, anon;
grant execute on function public.recruiter_test(uuid) to authenticated;

create or replace function public._editable_test(p_test uuid) returns public.tests
language plpgsql security definer set search_path = '' as $$
declare t public.tests%rowtype;
begin
  select * into t from public.tests where id = p_test and owner_id = (select auth.uid()) and slug is not null;
  if not found then raise exception 'not found'; end if;
  if exists (select 1 from public.test_attempts a where a.test_id = t.id) then raise exception 'locked'; end if;
  return t;
end; $$;
revoke all on function public._editable_test(uuid) from public, anon, authenticated;

create or replace function public.remove_test_item(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.test_items%rowtype; t public.tests;
begin
  select * into i from public.test_items where id = p_item;
  if not found then raise exception 'not found'; end if;
  t := public._editable_test(i.test_id);
  if (select count(*) from public.test_items where test_id = t.id) <= 1 then raise exception 'last question'; end if;
  delete from public.test_items where id = i.id;
  update public.test_items set position = -position where test_id = t.id and position > i.position;
  update public.test_items set position = -position - 1 where test_id = t.id and position < 0;
  update public.tests set updated_at = now() where id = t.id;
end; $$;
revoke all on function public.remove_test_item(uuid) from public, anon;
grant execute on function public.remove_test_item(uuid) to authenticated;

-- Swap one of our questions for a different one at the same level; or rewrite one of your own.
create or replace function public.replace_test_item(p_item uuid, p_custom jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.test_items%rowtype; t public.tests; q public.question_bank%rowtype; snap jsonb;
begin
  select * into i from public.test_items where id = p_item;
  if not found then raise exception 'not found'; end if;
  t := public._editable_test(i.test_id);
  if p_custom is not null then
    snap := public._custom_snapshot(t.track, t.level, p_custom);
    update public.test_items set snapshot = snap, question_id = null where id = i.id;
  else
    select * into q from public.question_bank qb
     where qb.status = 'published' and qb.kind = 'mcq' and qb.track = t.track and qb.level = t.level
       and not exists (select 1 from public.test_items x where x.test_id = t.id and x.question_id = qb.id)
     order by (qb.topics && coalesce(array(select jsonb_array_elements_text(coalesce(i.snapshot -> 'topics', '[]'::jsonb))), '{}')) desc, random() limit 1;
    if not found then raise exception 'no other questions'; end if;
    update public.test_items set question_id = q.id,
      snapshot = to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status' where id = i.id;
  end if;
  update public.tests set updated_at = now() where id = t.id;
end; $$;
revoke all on function public.replace_test_item(uuid, jsonb) from public, anon;
grant execute on function public.replace_test_item(uuid, jsonb) to authenticated;

-- Add a question: your own (p_custom) or a random one of ours (optionally for given topics).
create or replace function public.add_test_item(p_test uuid, p_custom jsonb default null, p_topics text[] default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare t public.tests; q public.question_bank%rowtype; snap jsonb; n int; qid uuid;
begin
  t := public._editable_test(p_test);
  select count(*) into n from public.test_items where test_id = t.id;
  if n >= 40 then raise exception 'bad count'; end if;
  if p_custom is not null then
    snap := public._custom_snapshot(t.track, t.level, p_custom);
  else
    select * into q from public.question_bank qb
     where qb.status = 'published' and qb.kind = 'mcq' and qb.track = t.track and qb.level = t.level
       and (cardinality(coalesce(p_topics, '{}')) = 0 or qb.topics && p_topics)
       and not exists (select 1 from public.test_items x where x.test_id = t.id and x.question_id = qb.id)
     order by random() limit 1;
    if not found then raise exception 'no other questions'; end if;
    snap := to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status'; qid := q.id;
  end if;
  insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
  values (t.id, n + 1, '', '', qid, snap, 1);
  update public.tests set updated_at = now() where id = t.id;
end; $$;
revoke all on function public.add_test_item(uuid, jsonb, text[]) from public, anon;
grant execute on function public.add_test_item(uuid, jsonb, text[]) to authenticated;
