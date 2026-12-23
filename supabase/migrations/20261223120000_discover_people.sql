-- Discover without tests: who applied to my jobs, categories with counts, and a "has a CV" signal.
-- New functions, so the site that is live today keeps working until the new one is out.
create or replace function public.discover_people(p_track text default '', p_level text default '', p_skills text[] default '{}', p_page int default 0, p_applied boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); total int; rows jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  with base as (
    select r.user_id, r.answers,
           public._ans1(r.answers, 'track') as track, public._ans1(r.answers, 'level') as level,
           array(select distinct s from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s <> '') as skills,
           (cv.user_id is not null) as has_cv,
           array(select distinct j.title from public.job_applications a join public.jobs j on j.id = a.job_id
                  where a.user_id = r.user_id and j.owner_id = uid) as applied
      from public.account_roles r
      join auth.users u on u.id = r.user_id and not u.is_anonymous
      left join public.cv_profiles cv on cv.user_id = r.user_id
     where r.role = 'seeker' and r.visible and r.user_id <> uid),
  f as (
    select b.*, (select count(*) from unnest(b.skills) s where s = any (p_skills)) as hits from base b
     where (p_track = '' or b.track = p_track) and (p_level = '' or b.level = p_level)
       and (coalesce(cardinality(p_skills), 0) = 0 or b.skills && p_skills)
       and (not p_applied or cardinality(b.applied) > 0))
  select (select count(*) from f), coalesce(jsonb_agg(jsonb_build_object(
      'id', s.user_id, 'name', coalesce(nullif(split_part(coalesce(s.answers ->> 'name', ''), ' ', 1), ''), 'Candidate'),
      'track', s.track, 'level', s.level, 'place', nullif(public._ans1(s.answers, 'place'), ''), 'role', nullif(public._ans1(s.answers, 'role'), ''),
      'skills', to_jsonb(s.skills), 'hits', s.hits, 'has_cv', s.has_cv, 'applied', to_jsonb(s.applied)
    ) order by s.hits desc, s.has_cv desc, s.user_id), '[]'::jsonb)
    into total, rows from (select * from f order by hits desc, has_cv desc, user_id limit 18 offset greatest(p_page, 0) * 18) s;
  return jsonb_build_object('total', total, 'rows', rows);
end; $$;
revoke all on function public.discover_people(text, text, text[], int, boolean) from public, anon;
grant execute on function public.discover_people(text, text, text[], int, boolean) to authenticated;

-- Categories that have people, with counts, plus the most common skills (for the chosen category).
create or replace function public.discover_categories(p_track text default '') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  return jsonb_build_object(
    'tracks', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.track, 'n', t.n) order by t.n desc, t.track) from (
        select public._ans1(r.answers, 'track') as track, count(*) n
          from public.account_roles r join auth.users u on u.id = r.user_id and not u.is_anonymous
         where r.role = 'seeker' and r.visible and r.user_id <> uid and public._ans1(r.answers, 'track') <> ''
         group by 1) t), '[]'::jsonb),
    'skills', coalesce((
      select jsonb_agg(jsonb_build_object('name', s.skill, 'n', s.n) order by s.n desc, s.skill) from (
        select skill, count(*) n from (
          select distinct r.user_id, unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) as skill
            from public.account_roles r join auth.users u on u.id = r.user_id and not u.is_anonymous
            left join public.cv_profiles cv on cv.user_id = r.user_id
           where r.role = 'seeker' and r.visible and (p_track = '' or public._ans1(r.answers, 'track') = p_track)) d
         where skill <> '' group by skill order by n desc, skill limit 200) s), '[]'::jsonb));
end; $$;
revoke all on function public.discover_categories(text) from public, anon;
grant execute on function public.discover_categories(text) to authenticated;
