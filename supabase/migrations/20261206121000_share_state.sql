-- Can this finished attempt be shared, and has it been already?
create or replace function public.share_state(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts; s public.shares; ok boolean;
begin
  if uid is null then return null; end if;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found or a.status <> 'submitted' or a.percent is null then return jsonb_build_object('eligible', false, 'share', null); end if;
  if a.test_id is not null then
    select (t.listed and t.status = 'published' and t.slug is not null) into ok from public.tests t where t.id = a.test_id;
  else
    select (tpl.status = 'published' and tpl.mode = 'practice') into ok from public.test_templates tpl where tpl.id = a.template_id;
  end if;
  select * into s from public.shares where attempt_id = p_attempt;
  return jsonb_build_object('eligible', coalesce(ok, false), 'share', case when found then public._share_info(s) end);
end $$;
revoke all on function public.share_state(uuid) from public, anon;
grant execute on function public.share_state(uuid) to authenticated;
