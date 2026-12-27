-- Free recruiter limits that lead to Pro without hiding the product.
--   Applicants: on the free plan the first 5 people to apply to each job are open in full. Later applicants
--               still show how well they fit (Strong, Good, Partial match, skills, level) but not who they are
--               or how to reach them, and cannot be shortlisted until the recruiter is on Pro.
--   Discover:   on the free plan a search shows the best 6 matches. The rest are counted ("12 more match,
--               4 are strong matches") but not listed. "Applied to my jobs" and "Saved" are never limited.
-- Pro and Business see everything. Both numbers live here, in one place each.
-- Same function signatures as before, so the site that is live today keeps working: it just shows the masked rows.

create or replace function public._free_applicant_limit() returns integer language sql immutable set search_path = '' as $$ select 5 $$;
create or replace function public._free_discover_limit() returns integer language sql immutable set search_path = '' as $$ select 6 $$;

-- Position of an application among everyone who applied to the same job, oldest first. 1 is the first applicant.
create or replace function public._applicant_rank(p_application uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*)::int from public.job_applications b
           where b.job_id = a.job_id and (b.created_at, b.id) <= (a.created_at, a.id))
    from public.job_applications a where a.id = p_application
$$;
revoke all on function public._applicant_rank(uuid) from public, anon, authenticated;

create or replace function public.my_applicants(p_job uuid default null, p_stage text default 'new') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); counts jsonb; rows jsonb; free boolean; lim int := public._free_applicant_limit(); n_locked int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if p_stage not in ('new', 'shortlisted', 'rejected') then raise exception 'bad stage'; end if;
  free := public._recruiter_tier(uid) = 'free';
  select jsonb_build_object(
           'new', count(*) filter (where a.stage = 'new'),
           'shortlisted', count(*) filter (where a.stage = 'shortlisted'),
           'rejected', count(*) filter (where a.stage = 'rejected'))
    into counts
    from public.job_applications a join public.jobs j on j.id = a.job_id
   where j.owner_id = uid and (p_job is null or j.id = p_job);
  select case when free then count(*) filter (where public._applicant_rank(a.id) > lim) else 0 end into n_locked
    from public.job_applications a join public.jobs j on j.id = a.job_id
   where j.owner_id = uid and (p_job is null or j.id = p_job);

  select coalesce(jsonb_agg(x.o order by x.hits desc, x.at desc), '[]'::jsonb) into rows from (
    select case when x0.locked then
             jsonb_build_object(
               'id', x0.id, 'job_id', x0.job_id, 'job_title', x0.job_title, 'guarded', x0.guarded, 'locked', true,
               'name', 'Applicant ' || x0.rn, 'email', '', 'phone', '', 'link', '', 'note', '', 'percent', null, 'result', null,
               'stage', x0.stage, 'created_at', x0.created_at, 'profile', null,
               'track', x0.track, 'level', x0.level, 'place', null, 'skills', x0.skills, 'has_cv', x0.has_cv, 'fit', x0.fit)
           else
             jsonb_build_object(
               'id', x0.id, 'job_id', x0.job_id, 'job_title', x0.job_title, 'guarded', x0.guarded, 'locked', false,
               'name', x0.name, 'email', x0.email, 'phone', x0.phone, 'link', x0.link, 'note', x0.note,
               'percent', x0.percent, 'result', x0.result, 'stage', x0.stage, 'created_at', x0.created_at, 'profile', x0.profile,
               'track', x0.track, 'level', x0.level, 'place', x0.place, 'skills', x0.skills, 'has_cv', x0.has_cv, 'fit', x0.fit)
           end as o, x0.hits, x0.created_at as at
      from (
        select a.id, j.id as job_id, j.title as job_title, j.test_id is not null as guarded,
               a.name, a.email, a.phone, a.link, a.note, a.percent,
               (select t.result from public.test_attempts t where t.id = a.attempt_id) as result,
               a.stage, a.created_at, case when r.user_id is not null then a.user_id end as profile,
               public._ans1(r.answers, 'track') as track, public._ans1(r.answers, 'level') as level,
               nullif(public._ans1(r.answers, 'place'), '') as place,
               to_jsonb((select coalesce(array_agg(s), '{}') from (
                   select distinct s from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s <> '' limit 6) q)) as skills,
               cv.user_id is not null as has_cv,
               case when cardinality(j.skills) = 0 then null when f.hits::numeric / cardinality(j.skills) >= 0.75 then 'strong' when f.hits::numeric / cardinality(j.skills) >= 0.5 then 'good' else 'partial' end as fit,
               f.hits as hits, public._applicant_rank(a.id) as rn,
               free and public._applicant_rank(a.id) > lim as locked
          from public.job_applications a
          join public.jobs j on j.id = a.job_id and j.owner_id = uid
          left join public.account_roles r on r.user_id = a.user_id and r.role = 'seeker' and r.visible
          left join public.cv_profiles cv on cv.user_id = a.user_id
          cross join lateral (select count(*) as hits from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s = any (j.skills)) f
         where a.stage = p_stage and (p_job is null or j.id = p_job)
         limit 200) x0) x;
  return jsonb_build_object('counts', counts, 'rows', rows, 'locked', n_locked, 'free', free, 'limit', lim);
end; $$;
revoke all on function public.my_applicants(uuid, text) from public, anon;
grant execute on function public.my_applicants(uuid, text) to authenticated;

-- The job page's own list of applicants follows the same rule.
create or replace function public.job_applicants(p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); j public.jobs; free boolean; lim int := public._free_applicant_limit();
begin
  select * into j from public.jobs where id = p_job and owner_id = uid;
  if not found then raise exception 'job not found'; end if;
  free := public._recruiter_tier(uid) = 'free';
  return jsonb_build_object(
    'free', free, 'limit', lim,
    'job', jsonb_build_object('id', j.id, 'slug', j.slug, 'title', j.title, 'company', j.company, 'status', j.status,
      'guarded', j.test_id is not null,
      'test_title', (select t.title from public.tests t where t.id = j.test_id),
      'pass_mark', (select t.pass_mark from public.tests t where t.id = j.test_id)),
    'rows', coalesce((
      select jsonb_agg(
               case when free and a.rn > lim then
                 jsonb_build_object('id', a.id, 'locked', true, 'name', 'Applicant ' || a.rn, 'email', '', 'phone', '', 'link', '', 'note', '',
                   'percent', null, 'result', null, 'stage', a.stage, 'created_at', a.created_at)
               else
                 jsonb_build_object('id', a.id, 'locked', false, 'name', a.name, 'email', a.email, 'phone', a.phone, 'link', a.link,
                   'note', a.note, 'percent', a.percent, 'result', (select r.result from public.test_attempts r where r.id = a.attempt_id), 'stage', a.stage, 'created_at', a.created_at)
               end
             order by (a.stage = 'rejected'), coalesce((select r.result ->> 'band' from public.test_attempts r where r.id = a.attempt_id) = 'Missing a must-have', false), a.percent desc nulls last, a.created_at desc)
        from (select b.*, public._applicant_rank(b.id) as rn from public.job_applications b where b.job_id = j.id) a), '[]'::jsonb));
end; $$;
revoke all on function public.job_applicants(uuid) from public, anon;
grant execute on function public.job_applicants(uuid) to authenticated;

-- A locked applicant cannot be shortlisted or declined (that would also message them) until the recruiter is on Pro.
create or replace function public.set_application_stage(p_application uuid, p_stage text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.job_applications; j public.jobs; uid uuid := (select auth.uid());
begin
  if p_stage not in ('new', 'shortlisted', 'rejected') then raise exception 'bad stage'; end if;
  select x.* into a from public.job_applications x
   where x.id = p_application and exists (select 1 from public.jobs jj where jj.id = x.job_id and jj.owner_id = uid);
  if not found then raise exception 'application not found'; end if;
  if public._recruiter_tier(uid) = 'free' and public._applicant_rank(a.id) > public._free_applicant_limit() then raise exception 'locked'; end if;
  update public.job_applications set stage = p_stage where id = a.id;
  if p_stage <> 'new' and a.stage is distinct from p_stage then
    select * into j from public.jobs where id = a.job_id;
    insert into public.inbox_messages (user_id, kind, audience, title, body, link, source_key)
    values (a.user_id, 'job_update', 'seeker',
            case p_stage when 'shortlisted' then 'You are shortlisted for ' || j.title
                         else 'Update on your application for ' || j.title end,
            case p_stage when 'shortlisted' then j.company || ' liked your application and may contact you at ' || a.email || '.'
                         else j.company || ' is not moving forward with your application this time. Keep practising and applying.' end,
            '/app/jobs', 'jobapp:' || a.id || ':' || p_stage)
    on conflict (source_key) do update set created_at = now(), read_at = null;
  end if;
end; $$;
revoke all on function public.set_application_stage(uuid, text) from public, anon;
grant execute on function public.set_application_stage(uuid, text) to authenticated;

-- Discover: the best matches are listed; on the free plan the rest are counted.
create or replace function public.discover_people(p_track text default '', p_level text default '', p_skills text[] default '{}', p_page int default 0, p_applied boolean default false, p_saved boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); total int; rows jsonb; limited boolean; per int; pg int; locked int := 0; locked_strong int := 0; picked int := coalesce(cardinality(p_skills), 0);
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  -- Your own applicants and your saved people are never limited.
  limited := public._recruiter_tier(uid) = 'free' and not p_applied and not p_saved;
  per := case when limited then public._free_discover_limit() else 18 end;
  pg := case when limited then 0 else greatest(p_page, 0) end;
  with base as (
    select r.user_id, r.answers,
           public._ans1(r.answers, 'track') as track, public._ans1(r.answers, 'level') as level,
           array(select distinct s from unnest(public._ansl(r.answers, 'skills') || coalesce(cv.skills, '{}')) s where s <> '') as skills,
           (cv.user_id is not null) as has_cv,
           array(select distinct j.title from public.job_applications a join public.jobs j on j.id = a.job_id
                  where a.user_id = r.user_id and j.owner_id = uid) as applied,
           exists (select 1 from public.saved_people sp where sp.recruiter_id = uid and sp.candidate_id = r.user_id) as saved
      from public.account_roles r
      join auth.users u on u.id = r.user_id and not u.is_anonymous
      left join public.cv_profiles cv on cv.user_id = r.user_id
     where r.role = 'seeker' and r.visible and r.user_id <> uid),
  f as (
    select b.*, (select count(*) from unnest(b.skills) s where s = any (p_skills)) as hits from base b
     where (p_track = '' or b.track = p_track) and (p_level = '' or b.level = p_level)
       and (coalesce(cardinality(p_skills), 0) = 0 or b.skills && p_skills)
       and (not p_applied or cardinality(b.applied) > 0) and (not p_saved or b.saved)),
  ranked as (select f.*, row_number() over (order by hits desc, has_cv desc, user_id) as rn from f)
  select (select count(*) from ranked),
         coalesce((select jsonb_agg(jsonb_build_object(
           'id', s.user_id, 'name', coalesce(nullif(split_part(coalesce(s.answers ->> 'name', ''), ' ', 1), ''), 'Candidate'),
           'track', s.track, 'level', s.level, 'place', nullif(public._ans1(s.answers, 'place'), ''), 'role', nullif(public._ans1(s.answers, 'role'), ''),
           'skills', to_jsonb(s.skills), 'hits', s.hits, 'has_cv', s.has_cv, 'applied', to_jsonb(s.applied), 'saved', s.saved
         ) order by s.rn) from ranked s where s.rn > pg * per and s.rn <= (pg + 1) * per), '[]'::jsonb),
         case when limited then (select count(*) from ranked where rn > per) else 0 end,
         case when limited and picked > 0 then (select count(*) from ranked where rn > per and hits::numeric / picked >= 0.75) else 0 end
    into total, rows, locked, locked_strong;
  return jsonb_build_object('total', total, 'rows', rows, 'locked', locked, 'locked_strong', locked_strong, 'limited', limited, 'limit', per);
end; $$;
revoke all on function public.discover_people(text, text, text[], int, boolean, boolean) from public, anon;
grant execute on function public.discover_people(text, text, text[], int, boolean, boolean) to authenticated;
