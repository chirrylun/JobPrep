-- 1) Bulk question import, used by Admin → Import. Admins only; all rows or none.
create or replace function public.admin_import_questions(p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  n int := 0;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 500 then
    raise exception 'send between 1 and 500 questions';
  end if;
  for r in select value from jsonb_array_elements(p_rows)
  loop
    insert into public.question_bank (kind, track, level, difficulty, topics, scenario, prompt, body, explanation, status, created_by)
    values (
      r ->> 'kind', r ->> 'track', r ->> 'level', coalesce((r ->> 'difficulty')::smallint, 2),
      coalesce(array(select jsonb_array_elements_text(coalesce(r -> 'topics', '[]'::jsonb))), '{}'),
      coalesce(r ->> 'scenario', ''), r ->> 'prompt', r -> 'body', coalesce(r ->> 'explanation', ''),
      coalesce(r ->> 'status', 'draft'), (select auth.uid())
    );
    n := n + 1;
  end loop;
  return n;
end; $$;
revoke all on function public.admin_import_questions(jsonb) from public, anon;
grant execute on function public.admin_import_questions(jsonb) to authenticated;

-- 2) Trigger and logging functions are never called from the app. Take them off the public API.
revoke all on function public.trg_roles_activity()     from public, anon, authenticated;
revoke all on function public.trg_cv_activity()        from public, anon, authenticated;
revoke all on function public.trg_portfolio_activity() from public, anon, authenticated;
revoke all on function public.trg_tests_activity()     from public, anon, authenticated;
revoke all on function public.log_activity(uuid, text, text, jsonb) from public, anon, authenticated;

-- 3) Remove an unused early draft of onboarding storage (empty, replaced by onboarding_responses).
drop function if exists public.save_onboarding_progress(uuid, text, integer, jsonb, boolean);
drop table if exists public.onboarding_sessions;
drop table if exists public.profiles;
drop function if exists public.touch_updated_at();
