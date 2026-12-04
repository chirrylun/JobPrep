-- Practice history: a day-by-day count plus the score history, for seekers and (if visible) for recruiters.
create or replace function public._activity(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with a as (
    select coalesce(submitted_at, started_at) as at, title, mode, percent, passed, test_id
      from public.test_attempts where user_id = p_user and status <> 'in_progress'),
  d as (select (at at time zone 'utc')::date as day, count(*) as n from a where at > now() - interval '371 days' group by 1),
  s as (select distinct day from d order by day desc)
  select jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('d', day, 'n', n) order by day) from d), '[]'::jsonb),
    'total', (select count(*) from a),
    'active_days', (select count(*) from d),
    'tests', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'mode', mode, 'percent', percent, 'passed', passed, 'at', at, 'recruiter', test_id is not null) order by at desc)
                         from (select * from a order by at desc limit 30) x), '[]'::jsonb))
$$;
revoke all on function public._activity(uuid) from public, anon, authenticated;

create or replace function public.my_activity() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  return public._activity((select auth.uid()));
end; $$;
revoke all on function public.my_activity() from public, anon;
grant execute on function public.my_activity() to authenticated;

create or replace function public.candidate_activity(p_candidate uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if not exists (select 1 from public.account_roles where user_id = p_candidate and role = 'seeker' and visible) then return null; end if;
  return public._activity(p_candidate);
end; $$;
revoke all on function public.candidate_activity(uuid) from public, anon;
grant execute on function public.candidate_activity(uuid) to authenticated;
