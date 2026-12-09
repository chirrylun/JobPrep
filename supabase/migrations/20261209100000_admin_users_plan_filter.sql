-- Admin users: filter by subscription, and show each person's plan.
--   paid   a paying subscription that is still in force (card or prepaid, including the grace days after a failed renewal,
--          and a cancelled one until the paid period ends), or a manual Pro override
--   trial  on a free trial that has not ended
--   ended  had a subscription once, none in force now
--   free   never subscribed
create or replace function public._plan_state(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when coalesce((select plan from public.account_settings where user_id = p_user), 'free') = 'pro'
      or exists (select 1 from public.subscriptions s
                  where s.user_id = p_user and s.source in ('card', 'prepaid') and s.status <> 'trialing' and (
                       (s.status = 'active' and coalesce(s.current_period_end, 'infinity') + case when s.source = 'card' then interval '1 day' else interval '0' end > now())
                    or (s.status = 'past_due' and coalesce(s.current_period_end, '-infinity') + interval '7 days' > now())
                    or (s.status = 'canceled' and coalesce(s.current_period_end, '-infinity') > now())))
      then 'paid'
    when exists (select 1 from public.subscriptions s
                  where s.user_id = p_user and (
                       (s.status = 'trialing' and coalesce(s.trial_ends_at, '-infinity') > now() - interval '1 day')
                    or (s.source = 'trial' and s.status = 'active' and coalesce(s.current_period_end, 'infinity') > now())))
      then 'trial'
    when exists (select 1 from public.subscriptions s where s.user_id = p_user) then 'ended'
    else 'free'
  end;
$$;
revoke all on function public._plan_state(uuid) from public, anon, authenticated;

-- Replaces the old four-argument version, so the app always calls this one.
drop function if exists public.admin_users(text, text, int, int);
create or replace function public.admin_users(p_search text default '', p_role text default '', p_limit int default 25, p_offset int default 0, p_plan text default '')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := '%' || lower(coalesce(trim(p_search), '')) || '%';
  lim int := least(greatest(coalesce(p_limit, 25), 1), 100);
  off int := greatest(coalesce(p_offset, 0), 0);
  total bigint;
  v_rows jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;

  select count(*) into total
    from auth.users u
   where not u.is_anonymous
     and (lower(coalesce(u.email, '')) like q
          or exists (select 1 from public.account_roles r where r.user_id = u.id and lower(coalesce(r.answers ->> 'name', '')) like q))
     and (coalesce(p_role, '') = ''
          or (p_role = 'none' and not exists (select 1 from public.account_roles r where r.user_id = u.id))
          or exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = p_role))
     and (coalesce(p_plan, '') = '' or public._plan_state(u.id) = p_plan);

  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc), '[]'::jsonb) into v_rows from (
    select u.id, u.email, u.created_at, u.last_sign_in_at,
           coalesce((select r.answers ->> 'name' from public.account_roles r where r.user_id = u.id order by r.created_at limit 1),
                    u.raw_user_meta_data ->> 'full_name', '') as name,
           coalesce(array(select jsonb_array_elements_text(u.raw_app_meta_data -> 'providers')), '{}') as providers,
           coalesce(array(select r.role from public.account_roles r where r.user_id = u.id order by r.role), '{}') as roles,
           (select s.active_role from public.account_settings s where s.user_id = u.id) as active_role,
           exists (select 1 from public.app_admins a where a.user_id = u.id) as is_admin,
           exists (select 1 from public.onboarding_responses o where o.user_id = u.id and o.completed) as onboarded,
           exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = 'seeker' and r.visible) as visible,
           exists (select 1 from public.cv_profiles c where c.user_id = u.id) as has_cv,
           (select count(*) from public.portfolio_projects p where p.user_id = u.id) as portfolio,
           (select count(*) from public.tests t where t.owner_id = u.id) as tests,
           public._plan_state(u.id) as plan,
           greatest(u.last_sign_in_at, (select max(e.created_at) from public.activity_events e where e.user_id = u.id)) as last_active
      from auth.users u
     where not u.is_anonymous
       and (lower(coalesce(u.email, '')) like q
            or exists (select 1 from public.account_roles r where r.user_id = u.id and lower(coalesce(r.answers ->> 'name', '')) like q))
       and (coalesce(p_role, '') = ''
            or (p_role = 'none' and not exists (select 1 from public.account_roles r where r.user_id = u.id))
            or exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = p_role))
       and (coalesce(p_plan, '') = '' or public._plan_state(u.id) = p_plan)
     order by u.created_at desc
     limit lim offset off
  ) f;

  return jsonb_build_object('total', total, 'rows', v_rows);
end; $$;

revoke all on function public.admin_users(text, text, int, int, text) from public, anon;
grant execute on function public.admin_users(text, text, int, int, text) to authenticated;
