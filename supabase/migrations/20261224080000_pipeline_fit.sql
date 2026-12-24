-- Ranked by fit to the job's skills (no test scores). Same shape as before, plus 'fit'.
-- The recruiter's pipeline: everyone who applied to any of their jobs, in one list.
-- Stages are the ones already on job_applications: new, shortlisted, rejected (shown as "Declined").
create or replace function public.my_applicants(p_job uuid default null, p_stage text default 'new') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); counts jsonb; rows jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_stage not in ('new', 'shortlisted', 'rejected') then raise exception 'bad stage'; end if;
  select jsonb_build_object(
           'new', count(*) filter (where a.stage = 'new'),
           'shortlisted', count(*) filter (where a.stage = 'shortlisted'),
           'rejected', count(*) filter (where a.stage = 'rejected'))
    into counts
    from public.job_applications a join public.jobs j on j.id = a.job_id
   where j.owner_id = uid and (p_job is null or j.id = p_job);

  select coalesce(jsonb_agg(x.o order by x.hits desc, x.at desc), '[]'::jsonb) into rows from (
    select jsonb_build_object(
             'id', a.id, 'job_id', j.id, 'job_title', j.title, 'guarded', j.test_id is not null,
             'name', a.name, 'email', a.email, 'phone', a.phone, 'link', a.link, 'note', a.note,
             'percent', a.percent, 'result', (select t.result from public.test_attempts t where t.id = a.attempt_id),
             'stage', a.stage, 'created_at', a.created_at,
             'profile', case when r.user_id is not null then a.user_id end,
             'track', public._ans1(r.answers, 'track'), 'level', public._ans1(r.answers, 'level'),
             'place', nullif(public._ans1(r.answers, 'place'), ''),
             'skills', to_jsonb((select coalesce(array_agg(s), '{}') from (
                 select distinct s from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s <> '' limit 6) q)),
             'has_cv', cv.user_id is not null,
             'fit', case when cardinality(j.skills) = 0 then null when f.hits::numeric / cardinality(j.skills) >= 0.75 then 'strong' when f.hits::numeric / cardinality(j.skills) >= 0.5 then 'good' else 'partial' end) as o,
           f.hits as hits, a.created_at as at
      from public.job_applications a
      join public.jobs j on j.id = a.job_id and j.owner_id = uid
      left join public.account_roles r on r.user_id = a.user_id and r.role = 'seeker' and r.visible
      left join public.cv_profiles cv on cv.user_id = a.user_id
      cross join lateral (select count(*) as hits from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s = any (j.skills)) f
     where a.stage = p_stage and (p_job is null or j.id = p_job)
     limit 200) x;
  return jsonb_build_object('counts', counts, 'rows', rows);
end; $$;
revoke all on function public.my_applicants(uuid, text) from public, anon;
grant execute on function public.my_applicants(uuid, text) to authenticated;
