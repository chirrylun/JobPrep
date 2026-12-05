-- Admin: guest tests show up in the numbers and in the activity feed.
--
--  * Overview now counts finished tests by guests and by members, and "Latest activity" includes what guests do with tests
--    (started, finished, score). Guests are shown by the name they gave, or "Guest". Their sign-in noise stays out.
--  * admin_guest_activity(guest) lists one guest's tests so the Guests page can open their history.

create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'users',          (select count(*) from auth.users where not is_anonymous),
    'new_7d',         (select count(*) from auth.users where not is_anonymous and created_at > now() - interval '7 days'),
    'active_7d',      (select count(distinct user_id) from (
                         select id as user_id from auth.users where not is_anonymous and last_sign_in_at > now() - interval '7 days'
                         union select e.user_id from public.activity_events e join auth.users eu on eu.id = e.user_id
                                where not eu.is_anonymous and e.created_at > now() - interval '7 days') a),
    'seekers',        (select count(*) from public.account_roles where role = 'seeker'),
    'recruiters',     (select count(*) from public.account_roles where role = 'recruiter'),
    'both',           (select count(*) from (select user_id from public.account_roles group by user_id having count(*) = 2) b),
    'no_role',        (select count(*) from auth.users u where not u.is_anonymous and not exists (select 1 from public.account_roles r where r.user_id = u.id)),
    'visible',        (select count(*) from public.account_roles where role = 'seeker' and visible),
    'onboarding_started',   (select count(*) from public.onboarding_responses),
    'onboarding_finished',  (select count(*) from public.onboarding_responses where completed),
    'cvs',            (select count(*) from public.cv_profiles),
    'portfolio_items',(select count(*) from public.portfolio_projects),
    'tests_created',  (select count(*) from public.tests where owner_id not in (select user_id from public.app_admins)),
    'questions',      (select count(*) from public.question_bank where status = 'published'),
    'questions_total',(select count(*) from public.question_bank),
    'templates',      (select count(*) from public.test_templates),
    -- Guests are kept in guest_records even after their temporary account is cleaned up.
    'guests',         (select count(*) from public.guest_records),
    'guest_tests',    (select coalesce(sum(tests), 0) from public.guest_records),
    'guests_7d',      (select count(*) from public.guest_records where first_seen > now() - interval '7 days'),
    'guest_tests_7d', (select count(*) from public.test_attempts a join auth.users gu on gu.id = a.user_id
                        where gu.is_anonymous and a.status <> 'in_progress' and coalesce(a.submitted_at, a.started_at) > now() - interval '7 days'),
    'member_tests',   (select count(*) from public.test_attempts a join auth.users mu on mu.id = a.user_id
                        where not mu.is_anonymous and a.status <> 'in_progress'),
    'signups', coalesce((
      select jsonb_agg(jsonb_build_object('day', d::date, 'n', coalesce(s.n, 0)) order by d)
        from generate_series((now() - interval '13 days')::date, now()::date, interval '1 day') d
        left join (select created_at::date as day, count(*) as n from auth.users
                    where not is_anonymous and created_at > now() - interval '15 days' group by 1) s on s.day = d::date
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x order by x.created_at desc) from (
        select e.id, e.user_id,
               case when u.is_anonymous then coalesce(nullif(g.name, ''), 'Guest') else u.email end as email,
               u.is_anonymous as guest, e.role, e.kind, e.meta, e.created_at
          from public.activity_events e
          join auth.users u on u.id = e.user_id
          left join public.guest_records g on g.guest_id = u.id
         where not u.is_anonymous or e.kind in ('attempt_started', 'attempt_submitted')
         order by e.created_at desc limit 25
      ) x), '[]'::jsonb)
  );
end; $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- One guest's tests, newest first. Tests moved to an account after sign-up are no longer listed here: follow the account link.
create or replace function public.admin_guest_activity(p_guest uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return jsonb_build_object('attempts', coalesce((
    select jsonb_agg(to_jsonb(r) order by r.started_at desc) from (
      select a.id, a.title, a.mode, a.status, a.percent, a.passed, a.started_at, a.submitted_at,
             (select o.email from public.tests t join auth.users o on o.id = t.owner_id where t.id = a.test_id) as sent_by
        from public.test_attempts a
       where a.user_id = p_guest
       order by a.started_at desc limit 50) r), '[]'::jsonb));
end; $$;
revoke all on function public.admin_guest_activity(uuid) from public, anon;
grant execute on function public.admin_guest_activity(uuid) to authenticated;
