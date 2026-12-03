-- When the answers have no "visible" key (people who chose "getting ready" are never
-- asked), the comparison is NULL, not false. Treat that as "not visible".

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
    coalesce(v_role = 'seeker' and r.answers ->> 'visible' = 'yes', false)
  )
  on conflict (user_id, role) do nothing;

  insert into public.account_settings (user_id, active_role)
  values (uid, v_role)
  on conflict (user_id) do update set active_role = excluded.active_role, updated_at = now();

  return v_role;
end;
$$;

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
    coalesce(p_role = 'seeker' and p_answers ->> 'visible' = 'yes', false)
  )
  on conflict (user_id, role) do nothing;

  insert into public.account_settings (user_id, active_role)
  values (uid, p_role)
  on conflict (user_id) do update set active_role = excluded.active_role, updated_at = now();
end;
$$;
