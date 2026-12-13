-- Jobs: close the gaps found when checking posting end to end.
--  1. Deleting a test that a job uses silently turned the job into "anyone can apply". It is now refused.
--  2. A job that still says "test first" but has lost its test cannot be applied to.
--  3. The recruiter gets an inbox message when someone applies (one per job per day, kept up to date).

alter table public.inbox_messages drop constraint if exists inbox_messages_kind_check;
alter table public.inbox_messages add constraint inbox_messages_kind_check
  check (kind in ('new_test', 'new_practice', 'profile_view', 'campaign', 'test_result', 'job_applicant'));

create or replace function public.delete_recruiter_test(p_test uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.jobs j where j.test_id = p_test and j.owner_id = (select auth.uid())) then
    raise exception 'in use by a job';
  end if;
  delete from public.tests where id = p_test and owner_id = (select auth.uid()) and slug is not null;
  if not found then raise exception 'not found'; end if;
end; $$;
revoke all on function public.delete_recruiter_test(uuid) from public, anon;
grant execute on function public.delete_recruiter_test(uuid) to authenticated;

create or replace function public.apply_to_job(p_slug text, p_name text, p_email text, p_phone text, p_link text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  j public.jobs; a_id uuid; a_pct smallint; v_email text := lower(btrim(coalesce(p_email, '')));
  n int;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select * into j from public.jobs where slug = p_slug;
  if not found then raise exception 'job not found'; end if;
  if j.status <> 'open' then raise exception 'job closed'; end if;
  if j.owner_id = uid then raise exception 'own job'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then raise exception 'name needed'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 120 then raise exception 'bad email'; end if;
  if char_length(coalesce(p_link, '')) > 300 or char_length(coalesce(p_note, '')) > 2000 then raise exception 'too long'; end if;
  if exists (select 1 from public.job_applications x where x.job_id = j.id and (x.user_id = uid or lower(x.email) = v_email)) then
    raise exception 'already applied';
  end if;

  if j.guarded and j.test_id is null then raise exception 'test missing'; end if;
  if j.test_id is not null then
    select t.id, t.percent into a_id, a_pct from public.test_attempts t
     where t.user_id = uid and t.test_id = j.test_id and t.status = 'submitted' and t.passed is true
     order by t.percent desc nulls last limit 1;
    if a_id is null then raise exception 'test first'; end if;
  end if;

  insert into public.job_applications (job_id, user_id, name, email, phone, link, note, attempt_id, percent)
  values (j.id, uid, btrim(p_name), v_email, left(btrim(coalesce(p_phone, '')), 30), left(btrim(coalesce(p_link, '')), 300),
          left(btrim(coalesce(p_note, '')), 2000), a_id, a_pct);
  perform public.log_activity(uid, null, 'job_applied', jsonb_build_object('job', j.title, 'guarded', j.test_id is not null));

  select count(*) into n from public.job_applications where job_id = j.id and created_at >= date_trunc('day', now());
  insert into public.inbox_messages (user_id, kind, audience, title, body, link, source_key)
  values (j.owner_id, 'job_applicant', 'recruiter',
          n || case when n = 1 then ' new applicant for ' else ' new applicants for ' end || j.title,
          case when j.test_id is not null then 'They passed your test first.' else 'Open the job to read their applications.' end,
          '/app/jobs/' || j.id, 'job:' || j.id || ':' || to_char(now(), 'YYYY-MM-DD'))
  on conflict (source_key) do update
    set title = excluded.title, body = excluded.body, created_at = now(), read_at = null;
end; $$;
revoke all on function public.apply_to_job(text, text, text, text, text, text) from public, anon;
grant execute on function public.apply_to_job(text, text, text, text, text, text) to authenticated;
