-- The Candidates list now carries how often each person left the test tab and pasted, the same signal the per-test
-- results already show. Counts are recorded while the test is taken (log_integrity); this only returns them.

create or replace function public.my_candidates(p_test uuid default null, p_result text default 'all', p_min int default 0, p_sort text default 'score') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); pro boolean; rows jsonb; total int; shown int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  pro := public._recruiter_pro(uid);
  select count(*) into total from public.test_attempts a join public.tests t on t.id = a.test_id where t.owner_id = uid and a.status <> 'in_progress';
  with x as (
    select a.id, a.test_id, t.title as test_title, a.percent, a.passed, a.needs_review, a.submitted_at, a.user_id, a.guest_name, a.guest_email,
           coalesce((a.integrity ->> 'blur')::int, 0) as blur, coalesce((a.integrity ->> 'paste')::int, 0) as paste,
           row_number() over (partition by a.test_id order by a.submitted_at) as n
      from public.test_attempts a join public.tests t on t.id = a.test_id
     where t.owner_id = uid and a.status <> 'in_progress'),
  y as (
    select x.*, u.email, coalesce(u.is_anonymous, false) as guest, rr.answers as ans, coalesce(rr.visible, false) as visible
      from x join auth.users u on u.id = x.user_id
      left join public.account_roles rr on rr.user_id = x.user_id and rr.role = 'seeker'
     where (pro or x.n <= 5)
       and (p_test is null or x.test_id = p_test)
       and (p_min <= 0 or coalesce(x.percent, 0) >= p_min)
       and (p_result = 'all' or (p_result = 'passed' and x.passed) or (p_result = 'review' and x.needs_review)))
  select coalesce(jsonb_agg(jsonb_build_object(
      'attempt', y.id, 'test_id', y.test_id, 'test', y.test_title, 'percent', y.percent, 'passed', y.passed, 'needs_review', y.needs_review,
      'submitted_at', y.submitted_at, 'guest', y.guest, 'blur', y.blur, 'paste', y.paste,
      'name', coalesce(nullif(y.ans ->> 'name', ''), nullif(y.guest_name, ''), nullif(split_part(coalesce(y.email, ''), '@', 1), ''), 'Guest'),
      'email', coalesce(y.email, y.guest_email, ''),
      'profile', case when y.visible then y.user_id end,
      'track', public._ans1(y.ans, 'track'), 'level', public._ans1(y.ans, 'level'), 'place', nullif(public._ans1(y.ans, 'place'), '')
    ) order by case when p_sort = 'recent' then extract(epoch from y.submitted_at) else coalesce(y.percent, -1) end desc, y.submitted_at), '[]'::jsonb)
    into rows from (select * from y limit 300) y;
  shown := jsonb_array_length(rows);
  return jsonb_build_object('total', total, 'rows', rows, 'locked', case when pro then 0 else
    greatest(total - (select count(*) from public.test_attempts a join public.tests t on t.id = a.test_id
      where t.owner_id = uid and a.status <> 'in_progress'
        and (select count(*) from public.test_attempts b where b.test_id = a.test_id and b.status <> 'in_progress' and b.submitted_at <= a.submitted_at) <= 5), 0) end);
end; $$;
