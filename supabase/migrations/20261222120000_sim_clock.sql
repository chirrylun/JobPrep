-- A simulation test runs on the test's own clock (test_attempts.expires_at, set when the seeker presses Start).
-- The browser needs that time to show a countdown. The API scores the run when the time is up, so the
-- generic expiry (which would score an empty question list as 0) is skipped for simulation tests.
create or replace function public.get_attempt(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; items jsonb; is_sim boolean;
begin
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not found'; end if;
  select t.settings ? 'sim' into is_sim from public.tests t where t.id = a.test_id;
  if not coalesce(is_sim, false) and a.status = 'in_progress' and a.expires_at is not null and a.expires_at + interval '15 seconds' <= now() then
    perform public._finish_attempt(a.id);
    select * into a from public.test_attempts where id = p_attempt;
  end if;
  if a.status <> 'in_progress' then
    return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode);
  end if;
  if coalesce(is_sim, false) then
    return jsonb_build_object('id', a.id, 'title', a.title, 'status', a.status, 'mode', a.mode, 'sim', true, 'expires_at', a.expires_at, 'now', now());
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
end; $function$;
revoke all on function public.get_attempt(uuid) from public, anon;
grant execute on function public.get_attempt(uuid) to authenticated;
