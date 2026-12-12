-- Recruiters can hire for roles outside Frontend / Backend / Data analyst.
-- They choose "Other", type the role title, and write their own questions.
-- The typed title is stored in tests.track, so every screen that shows the role shows the title.

alter table public.tests drop constraint if exists tests_track_check;
alter table public.tests add constraint tests_track_check check (char_length(track) between 1 and 60);

drop function if exists public.create_recruiter_test(text, text, text, integer, integer, jsonb, jsonb, boolean);

create or replace function public.create_recruiter_test(
  p_title text, p_track text, p_level text, p_duration integer, p_pass_mark integer, p_slots jsonb,
  p_custom jsonb default '[]'::jsonb, p_listed boolean default false, p_other_role text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  slot jsonb; q record; c record;
  want int := 0; got int := 0; pos int := 0; need int;
  used uuid[] := '{}';
  v_topics text[] := '{}';
  v_test uuid; v_slug text;
  items jsonb := '[]'::jsonb; it jsonb;
  n_custom int; opts jsonb; n_opts int; bad int; n_right int; v_prompt text; v_scenario text; v_expl text;
  v_other boolean := p_other_role is not null;
  v_track text := p_track;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then
    raise exception 'recruiters only';
  end if;
  if public._recruiter_tier(uid) <> 'business'
     and (select count(*) from public.tests where owner_id = uid and slug is not null and status <> 'archived') >= public._test_limit(uid) then
    raise exception '%', case when public._recruiter_tier(uid) = 'free' then 'free limit' else 'pro limit' end;
  end if;
  if char_length(trim(coalesce(p_title, ''))) not between 1 and 120 then raise exception 'bad title'; end if;
  if v_other then
    v_track := trim(regexp_replace(p_other_role, '[[:space:][:cntrl:]]+', ' ', 'g'));
    if char_length(v_track) not between 2 and 60 then raise exception 'bad role title'; end if;
    if lower(v_track) in ('frontend', 'backend', 'data-analyst', 'other') then raise exception 'bad role title'; end if;
    if jsonb_array_length(coalesce(p_slots, '[]'::jsonb)) > 0 then raise exception 'own questions only'; end if;
  elsif p_track not in ('frontend', 'backend', 'data-analyst') then
    raise exception 'bad role';
  end if;
  if p_level not in ('entry', 'junior', 'mid', 'senior', 'lead') then raise exception 'bad role'; end if;
  if p_duration is not null and p_duration not between 5 and 240 then raise exception 'bad time'; end if;
  if p_pass_mark not between 0 and 100 then raise exception 'bad pass mark'; end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) > 6 then raise exception 'bad slots'; end if;
  if jsonb_typeof(coalesce(p_custom, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_custom, '[]'::jsonb)) > 40 then raise exception 'bad questions'; end if;
  n_custom := jsonb_array_length(coalesce(p_custom, '[]'::jsonb));
  if v_other and n_custom < 1 then raise exception 'own questions only'; end if;

  for slot in select value from jsonb_array_elements(p_slots) loop
    want := want + least(greatest(coalesce((slot ->> 'count')::int, 0), 0), 40);
  end loop;
  if want + n_custom not between 1 and 40 then raise exception 'bad count'; end if;

  for c in select value as v from jsonb_array_elements(coalesce(p_custom, '[]'::jsonb)) loop
    if jsonb_typeof(c.v) <> 'object' or jsonb_typeof(c.v -> 'options') <> 'array' then raise exception 'bad question'; end if;
    v_prompt := trim(coalesce(c.v ->> 'prompt', ''));
    v_scenario := trim(coalesce(c.v ->> 'scenario', ''));
    v_expl := trim(coalesce(c.v ->> 'explanation', ''));
    if char_length(v_prompt) not between 1 and 2000 or char_length(v_scenario) > 1500 or char_length(v_expl) > 2000 then raise exception 'bad question'; end if;
    n_opts := jsonb_array_length(c.v -> 'options');
    if n_opts not between 2 and 6 then raise exception 'bad question'; end if;
    select count(*) filter (where char_length(trim(coalesce(o ->> 'text', ''))) not between 1 and 300),
           count(*) filter (where coalesce((o ->> 'correct')::boolean, false))
      into bad, n_right from jsonb_array_elements(c.v -> 'options') o;
    if bad > 0 or n_right < 1 then raise exception 'bad question'; end if;
    select jsonb_agg(jsonb_build_object('id', chr(96 + o.n::int), 'text', trim(o.v ->> 'text'),
             'correct', coalesce((o.v ->> 'correct')::boolean, false), 'why', left(trim(coalesce(o.v ->> 'why', '')), 400)) order by o.n)
      into opts from jsonb_array_elements(c.v -> 'options') with ordinality as o(v, n);
    pos := pos + 1;
    items := items || jsonb_build_object('position', pos, 'question_id', null, 'snapshot', jsonb_build_object(
      'id', gen_random_uuid(), 'kind', 'mcq', 'track', v_track, 'level', p_level, 'difficulty', 2, 'topics', '[]'::jsonb,
      'scenario', v_scenario, 'prompt', v_prompt, 'explanation', v_expl, 'version', 1, 'custom', true,
      'body', jsonb_build_object('options', opts, 'shuffle', true)));
  end loop;

  for slot in select value from jsonb_array_elements(p_slots) loop
    v_topics := array(select jsonb_array_elements_text(coalesce(slot -> 'topics', '[]'::jsonb)));
    need := least(greatest(coalesce((slot ->> 'count')::int, 0), 0), 40);
    for q in
      select qb.* from public.question_bank qb
       where qb.status = 'published' and qb.kind = 'mcq' and qb.track = v_track and qb.level = p_level
         and (slot ->> 'difficulty' is null or qb.difficulty = (slot ->> 'difficulty')::smallint)
         and (cardinality(v_topics) = 0 or qb.topics && v_topics)
         and not (qb.id = any (used))
       order by random() limit need
    loop
      pos := pos + 1; got := got + 1; used := used || q.id;
      items := items || jsonb_build_object('position', pos, 'question_id', q.id,
        'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status');
    end loop;
  end loop;

  if got < want then
    for q in
      select qb.* from public.question_bank qb
       where qb.status = 'published' and qb.kind = 'mcq' and qb.track = v_track and qb.level = p_level
         and (cardinality(v_topics) = 0 or qb.topics && v_topics)
         and not (qb.id = any (used))
       order by random() limit want - got
    loop
      pos := pos + 1; got := got + 1; used := used || q.id;
      items := items || jsonb_build_object('position', pos, 'question_id', q.id,
        'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status');
    end loop;
  end if;

  if pos = 0 then raise exception 'no questions yet'; end if;
  if got < want then raise exception 'not enough questions'; end if;

  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
  insert into public.tests (owner_id, title, mode, track, level, duration_minutes, pass_mark, status, slug, listed, settings)
  values (uid, trim(p_title), 'real', v_track, p_level, p_duration, p_pass_mark, 'published', v_slug, coalesce(p_listed, false),
          jsonb_build_object('builder', true, 'slots', p_slots, 'custom', n_custom, 'otherRole', v_other))
  returning id into v_test;
  for it in select value from jsonb_array_elements(items) loop
    insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
    values (v_test, (it ->> 'position')::int, '', '', (it ->> 'question_id')::uuid, it -> 'snapshot', 1);
  end loop;
  return jsonb_build_object('id', v_test, 'slug', v_slug);
end; $$;
revoke all on function public.create_recruiter_test(text, text, text, integer, integer, jsonb, jsonb, boolean, text) from public, anon;
grant execute on function public.create_recruiter_test(text, text, text, integer, integer, jsonb, jsonb, boolean, text) to authenticated;
