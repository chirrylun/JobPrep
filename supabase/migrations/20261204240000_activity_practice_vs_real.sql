-- The calendar counts practice sessions. The history lists only real tests (from recruiters or timed ones).
create or replace function public._activity(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with a as (
    select coalesce(submitted_at, started_at) as at, title, mode, percent, passed, test_id
      from public.test_attempts where user_id = p_user and status <> 'in_progress'),
  pr as (select * from a where mode = 'practice'),
  rl as (select * from a where mode = 'real'),
  d as (select (at at time zone 'utc')::date as day, count(*) as n from pr where at > now() - interval '371 days' group by 1)
  select jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', day, 'n', n) order by day) from d), '[]'::jsonb),
    'total', (select count(*) from pr),
    'active_days', (select count(*) from d),
    'real_total', (select count(*) from rl),
    'tests', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'mode', mode, 'percent', percent, 'passed', passed, 'at', at, 'recruiter', test_id is not null) order by at desc)
                         from (select * from rl order by at desc limit 30) x), '[]'::jsonb))
$$;
revoke all on function public._activity(uuid) from public, anon, authenticated;
