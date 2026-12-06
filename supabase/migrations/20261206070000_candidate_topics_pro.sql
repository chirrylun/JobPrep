-- Topic strengths on a candidate are a Pro feature for recruiters. Free recruiters only learn that there is something to see.
drop function if exists public.candidate_topics(uuid);
create function public.candidate_topics(p_candidate uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); pro boolean; stats jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if not exists (select 1 from public.account_roles where user_id = p_candidate and role = 'seeker' and visible) then
    return jsonb_build_object('full', true, 'topics', '[]'::jsonb);
  end if;
  pro := coalesce((select plan from public.account_settings where user_id = uid), 'free') = 'pro' or public.is_entitled(uid, 'recruiter');
  stats := public._topic_stats(p_candidate);
  if pro then return jsonb_build_object('full', true, 'topics', stats); end if;
  return jsonb_build_object('full', false, 'topics', '[]'::jsonb, 'count', jsonb_array_length(stats));
end $$;
revoke all on function public.candidate_topics(uuid) from public, anon;
grant execute on function public.candidate_topics(uuid) to authenticated;
