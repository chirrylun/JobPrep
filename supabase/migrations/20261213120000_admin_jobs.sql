-- Admin: how many jobs are posted, how many ask for a test, and how many applications they get.
create or replace function public.admin_job_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'jobs', (select count(*) from public.jobs),
    'jobs_7d', (select count(*) from public.jobs where created_at > now() - interval '7 days'),
    'open', (select count(*) from public.jobs where status = 'open'),
    'with_test', (select count(*) from public.jobs where guarded),
    'direct', (select count(*) from public.jobs where not guarded),
    'recruiters', (select count(distinct owner_id) from public.jobs),
    'applications', (select count(*) from public.job_applications),
    'applications_7d', (select count(*) from public.job_applications where created_at > now() - interval '7 days'),
    'applications_with_test', (select count(*) from public.job_applications a join public.jobs j on j.id = a.job_id where j.guarded),
    'applications_direct', (select count(*) from public.job_applications a join public.jobs j on j.id = a.job_id where not j.guarded),
    'shortlisted', (select count(*) from public.job_applications where stage = 'shortlisted'));
end $$;
revoke all on function public.admin_job_stats() from public, anon;
grant execute on function public.admin_job_stats() to authenticated;

create or replace function public.admin_jobs(p_page int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare total int; rows jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select count(*) into total from public.jobs;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) into rows from (
    select j.id, j.title, j.company, j.location, j.status, j.guarded, j.created_at, j.owner_id,
           coalesce(u.email, '') as owner,
           (select t.title from public.tests t where t.id = j.test_id) as test_title,
           (select count(*) from public.job_applications a where a.job_id = j.id) as applications,
           (select count(*) from public.job_applications a where a.job_id = j.id and a.stage = 'shortlisted') as shortlisted
      from public.jobs j left join auth.users u on u.id = j.owner_id
     order by j.created_at desc limit 25 offset greatest(p_page, 0) * 25) x;
  return jsonb_build_object('total', total, 'rows', rows);
end $$;
revoke all on function public.admin_jobs(int) from public, anon;
grant execute on function public.admin_jobs(int) to authenticated;
