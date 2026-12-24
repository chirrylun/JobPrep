-- A last day to apply. A daily job closes jobs after that day (midnight Lagos time).
alter table public.jobs add column if not exists closes_on date;

create or replace function public.set_job_closing(p_job uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.jobs set closes_on = p_date,
         status = case when p_date is null or p_date >= (now() at time zone 'Africa/Lagos')::date then status else 'closed' end
   where id = p_job and owner_id = (select auth.uid());
  if not found then raise exception 'job not found'; end if;
end; $$;
revoke all on function public.set_job_closing(uuid, date) from public, anon;
grant execute on function public.set_job_closing(uuid, date) to authenticated;

-- my_jobs also returns closes_on (see 20261223130000 for the rest of the function).
create or replace function public.my_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select j.id, j.slug, j.title, j.company, j.location, j.work_mode, j.job_type, j.level, j.track, j.skills, j.closes_on, j.status, j.created_at,
           (j.test_id is not null) as guarded,
           (select t.title from public.tests t where t.id = j.test_id) as test_title,
           (select t.pass_mark from public.tests t where t.id = j.test_id) as pass_mark,
           (select count(*) from public.job_applications a where a.job_id = j.id) as applicants,
           (select count(*) from public.job_applications a where a.job_id = j.id and a.stage = 'new') as new_applicants
      from public.jobs j where j.owner_id = (select auth.uid())
  ) x;
$$;

create extension if not exists pg_cron;
select cron.schedule('close-expired-jobs', '5 23 * * *',
  $$update public.jobs set status = 'closed' where status = 'open' and closes_on is not null and closes_on < (now() at time zone 'Africa/Lagos')::date$$);
