-- Jobs, seeker side: a list of the jobs a person applied to, and a message in their inbox when a recruiter acts on one.

alter table public.inbox_messages drop constraint if exists inbox_messages_kind_check;
alter table public.inbox_messages add constraint inbox_messages_kind_check
  check (kind in ('new_test', 'new_practice', 'profile_view', 'campaign', 'test_result', 'job_applicant', 'job_update'));

create or replace function public.my_applications() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select j.slug, j.title, j.company, j.location, j.status as job_status, a.stage, a.percent, a.created_at,
           (j.test_id is not null) as guarded
      from public.job_applications a join public.jobs j on j.id = a.job_id
     where a.user_id = (select auth.uid())
  ) x;
$$;
revoke all on function public.my_applications() from public, anon;
grant execute on function public.my_applications() to authenticated;

-- Moving someone to shortlisted or not a fit now tells them. Moving back to new says nothing.
create or replace function public.set_application_stage(p_application uuid, p_stage text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.job_applications; j public.jobs;
begin
  if p_stage not in ('new', 'shortlisted', 'rejected') then raise exception 'bad stage'; end if;
  select x.* into a from public.job_applications x
   where x.id = p_application and exists (select 1 from public.jobs jj where jj.id = x.job_id and jj.owner_id = (select auth.uid()));
  if not found then raise exception 'application not found'; end if;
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
