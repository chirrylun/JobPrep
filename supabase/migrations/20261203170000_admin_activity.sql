-- Admin: activity tracking and user overview.
--
-- How it works:
--   * activity_events is an append-only log of what people do. Database triggers
--     write to it, so the app cannot forget to log and users cannot fake entries.
--   * Nobody can read activity_events directly. Admins read it through the
--     admin_* functions below, which all check is_admin() first.

create table if not exists public.activity_events (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text check (role in ('seeker', 'recruiter')),
  kind        text not null check (char_length(kind) between 1 and 60),
  meta        jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object'),
  created_at  timestamptz not null default now()
);

create index if not exists activity_events_user_idx on public.activity_events (user_id, created_at desc);
create index if not exists activity_events_recent_idx on public.activity_events (created_at desc);

alter table public.activity_events enable row level security;
-- No policies on purpose: only the admin functions (security definer) read this.

create or replace function public.log_activity(p_user uuid, p_role text, p_kind text, p_meta jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.activity_events (user_id, role, kind, meta) values (p_user, p_role, p_kind, coalesce(p_meta, '{}'::jsonb));
$$;
revoke all on function public.log_activity(uuid, text, text, jsonb) from public, anon, authenticated;

-- Triggers ---------------------------------------------------------------------

create or replace function public.trg_roles_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.user_id, new.role, 'role_added', jsonb_build_object('role', new.role));
  elsif new.visible is distinct from old.visible then
    perform public.log_activity(new.user_id, new.role, 'visibility_changed', jsonb_build_object('visible', new.visible));
  end if;
  return new;
end;
$$;
drop trigger if exists roles_activity on public.account_roles;
create trigger roles_activity after insert or update on public.account_roles
  for each row execute function public.trg_roles_activity();

create or replace function public.trg_cv_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(new.user_id, 'seeker', case when tg_op = 'INSERT' then 'cv_approved' else 'cv_updated' end, '{}'::jsonb);
  return new;
end;
$$;
drop trigger if exists cv_activity on public.cv_profiles;
create trigger cv_activity after insert or update on public.cv_profiles
  for each row execute function public.trg_cv_activity();

create or replace function public.trg_portfolio_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.user_id, 'seeker', 'portfolio_added', jsonb_build_object('title', new.title));
  else
    perform public.log_activity(old.user_id, 'seeker', 'portfolio_removed', jsonb_build_object('title', old.title));
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists portfolio_activity on public.portfolio_projects;
create trigger portfolio_activity after insert or delete on public.portfolio_projects
  for each row execute function public.trg_portfolio_activity();

create or replace function public.trg_tests_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.owner_id, 'recruiter', 'test_created', jsonb_build_object('title', new.title, 'mode', new.mode));
  elsif new.status is distinct from old.status then
    perform public.log_activity(new.owner_id, 'recruiter', 'test_' || new.status, jsonb_build_object('title', new.title));
  end if;
  return new;
end;
$$;
drop trigger if exists tests_activity on public.tests;
create trigger tests_activity after insert or update on public.tests
  for each row execute function public.trg_tests_activity();

-- Admin functions ----------------------------------------------------------------

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'users',          (select count(*) from auth.users),
    'new_7d',         (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'active_7d',      (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'seekers',        (select count(*) from public.account_roles where role = 'seeker'),
    'recruiters',     (select count(*) from public.account_roles where role = 'recruiter'),
    'both',           (select count(*) from (select user_id from public.account_roles group by user_id having count(*) = 2) b),
    'visible',        (select count(*) from public.account_roles where role = 'seeker' and visible),
    'cvs',            (select count(*) from public.cv_profiles),
    'portfolio_items',(select count(*) from public.portfolio_projects),
    'tests_created',  (select count(*) from public.tests where owner_id not in (select user_id from public.app_admins)),
    'questions',      (select count(*) from public.question_bank where status = 'published'),
    'recent', coalesce((
      select jsonb_agg(x) from (
        select e.id, e.user_id, u.email, e.role, e.kind, e.meta, e.created_at
          from public.activity_events e join auth.users u on u.id = e.user_id
         order by e.created_at desc limit 15
      ) x), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_users(p_search text default '', p_role text default '', p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  q text := '%' || lower(coalesce(trim(p_search), '')) || '%';
  lim int := least(greatest(coalesce(p_limit, 25), 1), 100);
  off int := greatest(coalesce(p_offset, 0), 0);
  total bigint;
  rows jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;

  select count(*) into total
    from auth.users u
   where lower(coalesce(u.email, '')) like q
     and (coalesce(p_role, '') = '' or exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = p_role));

  select coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) into rows from (
    select * from (
      select u.id, u.email, u.created_at, u.last_sign_in_at,
             coalesce(array(select jsonb_array_elements_text(u.raw_app_meta_data -> 'providers')), '{}') as providers,
             coalesce(array(select r.role from public.account_roles r where r.user_id = u.id order by r.role), '{}') as roles,
             (select s.active_role from public.account_settings s where s.user_id = u.id) as active_role,
             exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = 'seeker' and r.visible) as visible,
             exists (select 1 from public.cv_profiles c where c.user_id = u.id) as has_cv,
             (select count(*) from public.portfolio_projects p where p.user_id = u.id) as portfolio,
             (select count(*) from public.tests t where t.owner_id = u.id) as tests
        from auth.users u
       where lower(coalesce(u.email, '')) like q
         and (coalesce(p_role, '') = '' or exists (select 1 from public.account_roles r where r.user_id = u.id and r.role = p_role))
    ) y
    order by created_at desc
    limit lim offset off
  ) f;

  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

create or replace function public.admin_user_detail(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  u auth.users;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select * into u from auth.users where id = p_user;
  if not found then return null; end if;

  return jsonb_build_object(
    'id', u.id,
    'email', u.email,
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'providers', coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb),
    'active_role', (select s.active_role from public.account_settings s where s.user_id = u.id),
    'plan', (select s.plan from public.account_settings s where s.user_id = u.id),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('role', r.role, 'answers', r.answers, 'visible', r.visible, 'created_at', r.created_at) order by r.created_at)
                         from public.account_roles r where r.user_id = u.id), '[]'::jsonb),
    'cv', (select jsonb_build_object('headline', c.headline, 'skills', c.skills,
                  'experience', jsonb_array_length(c.experience), 'education', jsonb_array_length(c.education), 'approved_at', c.approved_at)
             from public.cv_profiles c where c.user_id = u.id),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('title', p.title, 'url', p.url, 'repo_url', p.repo_url, 'tags', p.tags, 'created_at', p.created_at) order by p.created_at desc)
                             from public.portfolio_projects p where p.user_id = u.id), '[]'::jsonb),
    'tests', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'mode', t.mode, 'status', t.status, 'created_at', t.created_at,
                                                             'questions', (select count(*) from public.test_items i where i.test_id = t.id)) order by t.created_at desc)
                         from public.tests t where t.owner_id = u.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'role', e.role, 'kind', e.kind, 'meta', e.meta, 'created_at', e.created_at) order by e.created_at desc)
                          from (select * from public.activity_events where user_id = u.id order by created_at desc limit 100) e), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_overview() from public, anon;
revoke all on function public.admin_users(text, text, int, int) from public, anon;
revoke all on function public.admin_user_detail(uuid) from public, anon;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_users(text, text, int, int) to authenticated;
grant execute on function public.admin_user_detail(uuid) to authenticated;
