-- Templates that could not be filled made short tests.
-- A slot asked for, say, 10 questions at difficulty 3 on some topics, and the bank had only 5 of them, so
-- candidates got 5. Now each slot fills in order of fit: the asked topics and difficulty first, then the same
-- topics at the nearest difficulty, then the nearest difficulty on any topic of that role and level.
-- Same role and level always. A slot is only short when the bank has too few questions for that role and level.

create or replace function public._pick_items(p_template uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tpl public.test_templates%rowtype;
  sec jsonb; slot jsonb; q record;
  pos int := 0; used uuid[] := '{}'; out jsonb := '[]'::jsonb;
  v_topics text[]; v_diff smallint;
begin
  select * into tpl from public.test_templates where id = p_template and status = 'published';
  if not found then raise exception 'test not found'; end if;
  for sec in select value from jsonb_array_elements(coalesce(tpl.blueprint -> 'sections', '[]'::jsonb)) loop
    for slot in select value from jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb)) loop
      continue when slot ->> 'kind' = 'code';
      v_topics := array(select jsonb_array_elements_text(coalesce(slot -> 'topics', '[]'::jsonb)));
      v_diff := nullif(slot ->> 'difficulty', '')::smallint;
      for q in
        select qb.* from public.question_bank qb
         where qb.status = 'published' and qb.kind = slot ->> 'kind' and qb.track = tpl.track and qb.level = tpl.level
           and not (qb.id = any (used))
         order by (cardinality(v_topics) > 0 and not (qb.topics && v_topics)),
                  coalesce(abs(qb.difficulty - v_diff), 0),
                  random()
         limit least(greatest(coalesce((slot ->> 'count')::int, 1), 0), 20)
      loop
        pos := pos + 1; used := used || q.id;
        out := out || jsonb_build_object(
          'position', pos, 'section_title', coalesce(sec ->> 'title', ''), 'section_scenario', coalesce(sec ->> 'scenario', ''),
          'question_id', q.id, 'snapshot', to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status',
          'points', coalesce((slot ->> 'points')::smallint, 1));
      end loop;
    end loop;
  end loop;
  return out;
end; $$;
revoke all on function public._pick_items(uuid) from public, anon, authenticated;

create or replace function public.generate_test(p_template_id uuid, p_title text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid         uuid := (select auth.uid());
  tpl         public.test_templates%rowtype;
  v_test      uuid;
  sec         jsonb;
  slot        jsonb;
  q           record;
  s_idx       int := 0;
  pos         int := 0;
  need        int;
  got         int;
  used        uuid[] := '{}';
  shortfalls  jsonb := '[]'::jsonb;
  v_topics    text[];
  v_diff      smallint;
begin
  if uid is null or not (select public.is_admin()) then
    raise exception 'not allowed';
  end if;

  select * into tpl from public.test_templates where id = p_template_id;
  if not found then
    raise exception 'template not found';
  end if;

  insert into public.tests (template_id, owner_id, title, mode, track, level, duration_minutes, pass_mark)
  values (
    tpl.id, uid, coalesce(nullif(trim(p_title), ''), tpl.name),
    tpl.mode, tpl.track, tpl.level, tpl.duration_minutes, tpl.pass_mark
  )
  returning id into v_test;

  for sec in select value from jsonb_array_elements(coalesce(tpl.blueprint -> 'sections', '[]'::jsonb))
  loop
    s_idx := s_idx + 1;

    for slot in select value from jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb))
    loop
      need := least(greatest(coalesce((slot ->> 'count')::int, 1), 0), 20);
      got := 0;
      v_topics := array(select jsonb_array_elements_text(coalesce(slot -> 'topics', '[]'::jsonb)));
      v_diff := nullif(slot ->> 'difficulty', '')::smallint;

      for q in
        select qb.*
          from public.question_bank qb
         where qb.status = 'published'
           and qb.kind = slot ->> 'kind'
           and qb.track = tpl.track
           and qb.level = tpl.level
           and not (qb.id = any (used))
         order by (cardinality(v_topics) > 0 and not (qb.topics && v_topics)),
                  coalesce(abs(qb.difficulty - v_diff), 0),
                  random()
         limit need
      loop
        pos := pos + 1;
        got := got + 1;
        used := used || q.id;

        insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
        values (
          v_test, pos,
          coalesce(sec ->> 'title', ''),
          coalesce(sec ->> 'scenario', ''),
          q.id,
          to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status',
          coalesce((slot ->> 'points')::smallint, 1)
        );
      end loop;

      if got < need then
        shortfalls := shortfalls || jsonb_build_object(
          'section', s_idx, 'kind', slot ->> 'kind', 'wanted', need, 'found', got
        );
      end if;
    end loop;
  end loop;

  update public.tests
     set settings = jsonb_build_object('shortfalls', shortfalls)
   where id = v_test;

  return v_test;
end;
$$;

revoke all on function public.generate_test(uuid, text) from public, anon;
grant execute on function public.generate_test(uuid, text) to authenticated;
