-- Onboarding answers, saved while the person is still signed out.
--
-- How it works:
--   * The browser makes a random session_id (a uuid only that browser knows).
--   * It saves answers through save_onboarding(). Signed-out visitors can NOT
--     read or write this table directly, only call that function.
--   * After sign-up (email link or Google) the app calls claim_onboarding(),
--     which attaches the saved answers to the new account.
--   * Signed-in people can read their own row.

create table if not exists public.onboarding_responses (
  session_id  uuid primary key,
  user_id     uuid references auth.users (id) on delete set null,
  path        text check (path in ('hire', 'prepare', 'seen')),
  answers     jsonb not null default '{}'::jsonb,
  last_step   text,
  completed   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists onboarding_responses_user_id_idx
  on public.onboarding_responses (user_id);

alter table public.onboarding_responses enable row level security;

create policy "Read own onboarding answers"
  on public.onboarding_responses
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Save (or update) answers for a browser session. Ignored once the row is claimed.
create or replace function public.save_onboarding(
  p_session_id uuid,
  p_answers    jsonb,
  p_last_step  text,
  p_completed  boolean default false
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session_id is null
     or p_answers is null
     or jsonb_typeof(p_answers) <> 'object'
     or pg_column_size(p_answers) > 20000 then
    raise exception 'invalid onboarding payload';
  end if;

  insert into public.onboarding_responses as r (session_id, path, answers, last_step, completed)
  values (
    p_session_id,
    case when p_answers ->> 'path' in ('hire', 'prepare', 'seen') then p_answers ->> 'path' end,
    p_answers,
    left(p_last_step, 64),
    coalesce(p_completed, false)
  )
  on conflict (session_id) do update
    set path       = excluded.path,
        answers    = excluded.answers,
        last_step  = excluded.last_step,
        completed  = r.completed or excluded.completed,
        updated_at = now()
    where r.user_id is null;
end;
$$;

-- Attach a saved session to the account that just signed up.
create or replace function public.claim_onboarding(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in';
  end if;

  update public.onboarding_responses
     set user_id = (select auth.uid()), updated_at = now()
   where session_id = p_session_id
     and user_id is null;
end;
$$;

revoke all on function public.save_onboarding(uuid, jsonb, text, boolean) from public;
revoke all on function public.claim_onboarding(uuid) from public;
grant execute on function public.save_onboarding(uuid, jsonb, text, boolean) to anon, authenticated;
grant execute on function public.claim_onboarding(uuid) to authenticated;
