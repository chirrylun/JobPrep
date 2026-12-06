-- Difficulty (1 to 3 stars) of a recruiter's test: the average of its questions, rounded.
create or replace function public._test_difficulty(p_test uuid) returns smallint
language sql stable security definer set search_path = '' as $$
  select greatest(1, least(3, round(avg((i.snapshot ->> 'difficulty')::numeric))))::smallint
  from public.test_items i where i.test_id = p_test and i.snapshot ->> 'kind' <> 'code' and (i.snapshot ->> 'difficulty') is not null
$$;
revoke all on function public._test_difficulty(uuid) from public, anon, authenticated;

create or replace function public.test_preview(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', t.title, 'duration_minutes', t.duration_minutes, 'track', t.track, 'level', t.level,
    'pass_mark', t.pass_mark, 'max_attempts', t.max_attempts, 'difficulty', public._test_difficulty(t.id),
    'company', nullif(trim(coalesce((select r.answers ->> 'company' from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter'), '')), ''),
    'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code'),
    'own', t.owner_id = (select auth.uid()),
    'attempts_used', (select count(*) from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())),
    'attempt', (select jsonb_build_object('id', a.id, 'status', a.status, 'percent', a.percent, 'passed', a.passed, 'submitted_at', a.submitted_at)
                  from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())
                 order by a.started_at desc limit 1))
  from public.tests t where t.slug = p_slug and t.status = 'published';
$$;
revoke all on function public.test_preview(text) from public;
grant execute on function public.test_preview(text) to anon, authenticated;

create or replace function public.public_tests(p_track text default null, p_limit int default 12) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by (x ->> 'created_at') desc), '[]'::jsonb) from (
    select jsonb_build_object('slug', t.slug, 'title', t.title, 'track', t.track, 'level', t.level,
      'duration_minutes', t.duration_minutes, 'created_at', t.created_at, 'max_attempts', t.max_attempts, 'difficulty', public._test_difficulty(t.id),
      'company', nullif(trim(coalesce((select r.answers ->> 'company' from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter'), '')), ''),
      'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code'),
      'attempts_used', (select count(*) from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())),
      'mine', (select jsonb_build_object('id', a.id, 'status', a.status, 'percent', a.percent, 'passed', a.passed)
                 from public.test_attempts a where a.test_id = t.id and a.user_id = (select auth.uid())
                order by a.started_at desc limit 1)) as x
    from public.tests t
    where t.listed and t.status = 'published' and t.slug is not null and (p_track is null or t.track = p_track)
    order by t.created_at desc
    limit least(greatest(coalesce(p_limit, 12), 1), 50)
  ) s;
$$;
revoke all on function public.public_tests(text, int) from public;
grant execute on function public.public_tests(text, int) to anon, authenticated;
