-- One account, two possible roles: job seeker and recruiter.
--
-- How it works:
--   * account_roles has one row per role a person has set up. Each row keeps
--     that role's onboarding answers, so nobody answers the same question twice.
--   * account_settings remembers which role the person is using right now.
--   * Signed-in people can READ their own rows. All writes go through the
--     functions below, which check the input.
--   * bootstrap_account() runs after sign-up. It turns the claimed onboarding
--     answers into the person's first role.
--   * add_role() runs the first time someone switches to their other role.

create table if not exists public.account_roles (
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('seeker', 'recruiter')),
  answers     jsonb not null default '{}'::jsonb,
  -- Only job seekers can be visible to recruiters.
  visible     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, role),
  constraint visible_only_for_seekers check (role = 'seeker' or visible = false)
);

create table if not exists public.account_settings (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  active_role  text check (active_role in ('seeker', 'recruiter')),
  updated_at   timestamptz not null default now()
);

alter table public.account_roles enable row level security;
alter table public.account_settings enable row level security;

create policy "Read own roles"
  on public.account_roles
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Read own settings"
  on public.account_settings
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Turn the claimed onboarding answers into the person's first role.
-- Safe to call again: if they already have a role, nothing changes.
-- Returns the active role, or null if there is nothing to set up yet.
create or replace function public.bootstrap_account()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid     uuid := (select auth.uid());
  r       record;
  v_role  text;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  select active_role into v_role from public.account_settings where user_id = uid;
  if v_role is not null
     and exists (select 1 from public.account_roles where user_id = uid and role = v_role) then
    return v_role;
  end if;

  -- Has roles but no (valid) active role: pick one.
  select role into v_role
    from public.account_roles
   where user_id = uid
   order by created_at
   limit 1;
  if v_role is not null then
    insert into public.account_settings (user_id, active_role)
    values (uid, v_role)
    on conflict (user_id) do update set active_role = excluded.active_role, updated_at = now();
    return v_role;
  end if;

  select path, answers into r
    from public.onboarding_responses
   where user_id = uid
     and path is not null
   order by updated_at desc
   limit 1;
  if not found then
    return null;
  end if;

  v_role := case when r.path = 'hire' then 'recruiter' else 'seeker' end;

  insert into public.account_roles (user_id, role, answers, visible)
  values (
    uid,
    v_role,
    r.answers,
    v_role = 'seeker' and r.answers ->> 'visible' = 'yes'
  )
  on conflict (user_id, role) do nothing;

  insert into public.account_settings (user_id, active_role)
  values (uid, v_role)
  on conflict (user_id) do update set active_role = excluded.active_role, updated_at = now();

  return v_role;
end;
$$;

-- The first time someone switches to their other role: save that role's
-- answers and make it the active one. If the role already exists, just switch.
create or replace function public.add_role(p_role text, p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if p_role is null or p_role not in ('seeker', 'recruiter') then
    raise exception 'invalid role';
  end if;
  if p_answers is null
     or jsonb_typeof(p_answers) <> 'object'
     or pg_column_size(p_answers) > 20000 then
    raise exception 'invalid answers';
  end if;

  insert into public.account_roles (user_id, role, answers, visible)
  values (
    uid,
    p_role,
    p_answers,
    p_role = 'seeker' and p_answers ->> 'visible' = 'yes'
  )
  on conflict (user_id, role) do nothing;

  insert into public.account_settings (user_id, active_role)
  values (uid, p_role)
  on conflict (user_id) do update set active_role = excluded.active_role, updated_at = now();
end;
$$;

-- Switch between roles the person already has.
create or replace function public.set_active_role(p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = p_role) then
    raise exception 'role not set up yet';
  end if;

  insert into public.account_settings (user_id, active_role)
  values (uid, p_role)
  on conflict (user_id) do update set active_role = excluded.active_role, updated_at = now();
end;
$$;

-- The "let recruiters see me" switch. Job seekers only.
create or replace function public.set_visibility(p_visible boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  update public.account_roles
     set visible = coalesce(p_visible, false), updated_at = now()
   where user_id = uid and role = 'seeker';

  if not found then
    raise exception 'no job seeker profile';
  end if;
end;
$$;

revoke all on function public.bootstrap_account() from public, anon;
revoke all on function public.add_role(text, jsonb) from public, anon;
revoke all on function public.set_active_role(text) from public, anon;
revoke all on function public.set_visibility(boolean) from public, anon;
grant execute on function public.bootstrap_account() to authenticated;
grant execute on function public.add_role(text, jsonb) to authenticated;
grant execute on function public.set_active_role(text) to authenticated;
grant execute on function public.set_visibility(boolean) to authenticated;
