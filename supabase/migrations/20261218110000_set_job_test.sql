-- A recruiter can change the test on a job they posted, or remove it so anyone can apply.
-- People who already applied keep their application and score.
create or replace function public.set_job_test(p_job uuid, p_test uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'sign in first'; end if;
  if not exists (select 1 from public.jobs where id = p_job and owner_id = uid) then raise exception 'job not found'; end if;
  if p_test is not null and not exists (
       select 1 from public.tests t where t.id = p_test and t.owner_id = uid and t.slug is not null and t.status = 'published') then
    raise exception 'test not found';
  end if;
  update public.jobs set test_id = p_test, guarded = (p_test is not null) where id = p_job and owner_id = uid;
end; $$;
revoke all on function public.set_job_test(uuid, uuid) from public, anon;
grant execute on function public.set_job_test(uuid, uuid) to authenticated;
