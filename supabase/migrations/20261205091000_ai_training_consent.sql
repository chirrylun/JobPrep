-- Recruiters who write their own questions can let JobPrep use them to train question generation.
-- Off unless they say yes. Stored per test, with when they agreed.
alter table public.tests add column if not exists ai_training boolean not null default false;
alter table public.tests add column if not exists ai_training_at timestamptz;

create or replace function public.set_test_ai_training(p_test uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); t public.tests%rowtype;
begin
  select * into t from public.tests where id = p_test and owner_id = uid;
  if not found then raise exception 'not found'; end if;
  update public.tests
     set ai_training = coalesce(p_ok, false),
         ai_training_at = case when coalesce(p_ok, false) then now() end,
         updated_at = now()
   where id = p_test;
  perform public.log_activity(uid, 'recruiter', case when p_ok then 'ai_training_on' else 'ai_training_off' end, jsonb_build_object('title', t.title));
end; $$;
revoke all on function public.set_test_ai_training(uuid, boolean) from public, anon;
grant execute on function public.set_test_ai_training(uuid, boolean) to authenticated;
