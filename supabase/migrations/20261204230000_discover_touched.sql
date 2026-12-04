-- Discover: mark job seekers who took one of my tests, and let me list only those.
drop function if exists public.discover_candidates(text, text, text[], int, int);
create or replace function public.discover_candidates(p_track text default '', p_level text default '', p_skills text[] default '{}', p_min int default 0, p_page int default 0, p_mine boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); total int; rows jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  with base as (
    select r.user_id, r.answers,
           public._ans1(r.answers, 'track') as track, public._ans1(r.answers, 'level') as level,
           array(select distinct s from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s <> '') as skills,
           (select max(a.percent) from public.test_attempts a where a.user_id = r.user_id and a.status = 'submitted' and a.mode = 'real') as best,
           (select count(*) from public.test_attempts a where a.user_id = r.user_id and a.status = 'submitted') as tests,
           array(select distinct t.title from public.test_attempts a join public.tests t on t.id = a.test_id
                  where a.user_id = r.user_id and t.owner_id = uid and a.status <> 'in_progress') as touched
      from public.account_roles r
      join auth.users u on u.id = r.user_id and not u.is_anonymous
      left join public.cv_profiles cv on cv.user_id = r.user_id
     where r.role = 'seeker' and r.visible and r.user_id <> uid),
  f as (
    select b.*, (select count(*) from unnest(b.skills) s where s = any (p_skills)) as hits from base b
     where (p_track = '' or b.track = p_track) and (p_level = '' or b.level = p_level)
       and (coalesce(cardinality(p_skills), 0) = 0 or b.skills && p_skills)
       and (p_min <= 0 or coalesce(b.best, 0) >= p_min)
       and (not p_mine or cardinality(b.touched) > 0))
  select (select count(*) from f), coalesce(jsonb_agg(jsonb_build_object(
      'id', s.user_id, 'name', coalesce(nullif(split_part(coalesce(s.answers ->> 'name', ''), ' ', 1), ''), 'Candidate'),
      'track', s.track, 'level', s.level, 'place', nullif(public._ans1(s.answers, 'place'), ''), 'role', nullif(public._ans1(s.answers, 'role'), ''),
      'skills', to_jsonb(s.skills[1:8]), 'more', greatest(cardinality(s.skills) - 8, 0), 'hits', s.hits, 'best', s.best, 'tests', s.tests,
      'touched', to_jsonb(s.touched)
    ) order by s.hits desc, s.best desc nulls last, s.tests desc), '[]'::jsonb)
    into total, rows from (select * from f order by hits desc, best desc nulls last, tests desc limit 18 offset greatest(p_page, 0) * 18) s;
  return jsonb_build_object('total', total, 'rows', rows);
end; $$;
revoke all on function public.discover_candidates(text, text, text[], int, int, boolean) from public, anon;
grant execute on function public.discover_candidates(text, text, text[], int, int, boolean) to authenticated;
