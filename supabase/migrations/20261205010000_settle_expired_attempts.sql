-- A timed test that ran out of time was only scored when the person opened it again, so scores,
-- the calendar and the stats could lag behind. Listing attempts or activity now settles them first.
create or replace function public._settle_expired(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.test_attempts
            where user_id = p_user and status = 'in_progress' and expires_at is not null and expires_at + interval '15 seconds' <= now()
  loop
    perform public._finish_attempt(r.id);
  end loop;
end; $$;
revoke all on function public._settle_expired(uuid) from public, anon, authenticated;

create or replace function public.my_attempts() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); out jsonb;
begin
  if uid is null then return '[]'::jsonb; end if;
  perform public._settle_expired(uid);
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'mode', a.mode, 'status', a.status, 'percent', a.percent,
    'passed', a.passed, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
    'template_id', a.template_id, 'test_id', a.test_id, 'track', a.track, 'level', a.level) order by a.started_at desc), '[]'::jsonb)
    into out from public.test_attempts a where a.user_id = uid;
  return out;
end; $$;
revoke all on function public.my_attempts() from public, anon;
grant execute on function public.my_attempts() to authenticated;

create or replace function public.my_activity() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not signed in'; end if;
  perform public._settle_expired((select auth.uid()));
  return public._activity((select auth.uid()));
end; $$;
revoke all on function public.my_activity() from public, anon;
grant execute on function public.my_activity() to authenticated;
