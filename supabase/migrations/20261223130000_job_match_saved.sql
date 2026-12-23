-- Jobs carry a category and key skills; recruiters can save people; Discover can filter to saved.
alter table public.jobs add column if not exists track text not null default '';
alter table public.jobs add column if not exists skills text[] not null default '{}';

create table if not exists public.saved_people (
  recruiter_id uuid not null references auth.users (id) on delete cascade,
  candidate_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (recruiter_id, candidate_id)
);
alter table public.saved_people enable row level security;
revoke all on table public.saved_people from anon, authenticated;

create or replace function public.save_person(p_candidate uuid, p_saved boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if p_saved then insert into public.saved_people (recruiter_id, candidate_id) values (uid, p_candidate) on conflict do nothing;
  else delete from public.saved_people where recruiter_id = uid and candidate_id = p_candidate; end if;
end; $$;
revoke all on function public.save_person(uuid, boolean) from public, anon;
grant execute on function public.save_person(uuid, boolean) to authenticated;

-- Set the category and key skills of a job I own (also used for jobs posted before this existed).
create or replace function public.set_job_match(p_job uuid, p_track text, p_skills text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.jobs set track = left(btrim(coalesce(p_track, '')), 40),
         skills = coalesce((select array_agg(left(btrim(s), 60)) from unnest(p_skills[1:12]) s where btrim(s) <> ''), '{}')
   where id = p_job and owner_id = (select auth.uid());
end; $$;
revoke all on function public.set_job_match(uuid, text, text[]) from public, anon;
grant execute on function public.set_job_match(uuid, text, text[]) to authenticated;

drop function if exists public.create_job(text, text, text, text, text, text, text, text, uuid);
create or replace function public.create_job(
  p_title text, p_company text, p_location text, p_work_mode text, p_job_type text, p_level text,
  p_salary text, p_description text, p_test uuid, p_track text default '', p_skills text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_slug text; v_id uuid;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then
    raise exception 'recruiters only';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 120 then raise exception 'bad title'; end if;
  if char_length(btrim(coalesce(p_company, ''))) not between 1 and 80 then raise exception 'bad company'; end if;
  if char_length(btrim(coalesce(p_description, ''))) not between 20 and 8000 then raise exception 'bad description'; end if;
  if p_test is not null and not exists (
       select 1 from public.tests t where t.id = p_test and t.owner_id = uid and t.slug is not null and t.status = 'published') then
    raise exception 'test not found';
  end if;

  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.jobs (owner_id, slug, title, company, location, work_mode, job_type, level, salary, description, test_id, guarded, track, skills)
  values (uid, v_slug, btrim(p_title), btrim(p_company), left(btrim(coalesce(p_location, '')), 80),
          coalesce(p_work_mode, 'onsite'), coalesce(p_job_type, 'full-time'), coalesce(p_level, 'junior'),
          left(btrim(coalesce(p_salary, '')), 60), btrim(p_description), p_test, p_test is not null,
          left(btrim(coalesce(p_track, '')), 40), coalesce((select array_agg(left(btrim(s), 60)) from unnest(p_skills[1:12]) s where btrim(s) <> ''), '{}'))
  returning id into v_id;
  perform public.log_activity(uid, 'recruiter', 'job_posted', jsonb_build_object('title', btrim(p_title), 'guarded', p_test is not null));
  return jsonb_build_object('id', v_id, 'slug', v_slug);
end; $$;
revoke all on function public.create_job(text, text, text, text, text, text, text, text, uuid, text, text[]) from public, anon;
grant execute on function public.create_job(text, text, text, text, text, text, text, text, uuid, text, text[]) to authenticated;


create or replace function public.my_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select j.id, j.slug, j.title, j.company, j.location, j.work_mode, j.job_type, j.level, j.track, j.skills, j.status, j.created_at,
           (j.test_id is not null) as guarded,
           (select t.title from public.tests t where t.id = j.test_id) as test_title,
           (select t.pass_mark from public.tests t where t.id = j.test_id) as pass_mark,
           (select count(*) from public.job_applications a where a.job_id = j.id) as applicants,
           (select count(*) from public.job_applications a where a.job_id = j.id and a.stage = 'new') as new_applicants
      from public.jobs j where j.owner_id = (select auth.uid())
  ) x;
$$;

drop function if exists public.discover_people(text, text, text[], int, boolean);
create or replace function public.discover_people(p_track text default '', p_level text default '', p_skills text[] default '{}', p_page int default 0, p_applied boolean default false, p_saved boolean default false) returns jsonb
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
       and (not p_applied or cardinality(b.applied) > 0) and (not p_saved or b.saved))
  select (select count(*) from f), coalesce(jsonb_agg(jsonb_build_object(
      'id', s.user_id, 'name', coalesce(nullif(split_part(coalesce(s.answers ->> 'name', ''), ' ', 1), ''), 'Candidate'),
      'track', s.track, 'level', s.level, 'place', nullif(public._ans1(s.answers, 'place'), ''), 'role', nullif(public._ans1(s.answers, 'role'), ''),
      'skills', to_jsonb(s.skills), 'hits', s.hits, 'has_cv', s.has_cv, 'applied', to_jsonb(s.applied), 'saved', s.saved
    ) order by s.hits desc, s.has_cv desc, s.user_id), '[]'::jsonb)
    into total, rows from (select * from f order by hits desc, has_cv desc, user_id limit 18 offset greatest(p_page, 0) * 18) s;
  return jsonb_build_object('total', total, 'rows', rows);
end; $$;
revoke all on function public.discover_people(text, text, text[], int, boolean, boolean) from public, anon;
grant execute on function public.discover_people(text, text, text[], int, boolean, boolean) to authenticated;

