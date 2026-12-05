-- Recruiters can delete a test they posted. Candidates keep their own attempt history.
create or replace function public.delete_recruiter_test(p_test uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Candidates keep their own history: attempts stay, only the link to the test is cleared.
  delete from public.tests where id = p_test and owner_id = (select auth.uid()) and slug is not null;
  if not found then raise exception 'not found'; end if;
end; $$;
revoke all on function public.delete_recruiter_test(uuid) from public, anon;
grant execute on function public.delete_recruiter_test(uuid) to authenticated;
