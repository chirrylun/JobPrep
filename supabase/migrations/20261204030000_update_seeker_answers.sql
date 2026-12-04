-- Lets a job seeker edit the answers they gave when signing up (the job they
-- want, level, skills, place and so on) from their profile.
--
-- Only these keys can change, and only on the caller's own seeker profile.
-- "path" (how they came in) and "visible" (use set_visibility instead) are not
-- editable here. Values must be a short string or a short list of strings.

create or replace function public.update_seeker_answers(p_answers jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  allowed text[] := array['name','track','level','status','skills','role','goal','when','salary','work','place','time','link'];
  k text;
  v jsonb;
  clean jsonb := '{}'::jsonb;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or pg_column_size(p_answers) > 20000 then
    raise exception 'invalid answers';
  end if;

  for k, v in select key, value from jsonb_each(p_answers) loop
    if not (k = any (allowed)) then
      raise exception 'cannot edit %', k;
    end if;
    if jsonb_typeof(v) = 'string' then
      if char_length(v #>> '{}') > 200 then raise exception 'answer too long'; end if;
    elsif jsonb_typeof(v) = 'array' then
      if jsonb_array_length(v) > 30
         or exists (select 1 from jsonb_array_elements(v) e
                     where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') > 200) then
        raise exception 'invalid list';
      end if;
    else
      raise exception 'invalid answer';
    end if;
    clean := clean || jsonb_build_object(k, v);
  end loop;

  update public.account_roles
     set answers = answers || clean, updated_at = now()
   where user_id = uid and role = 'seeker';

  if not found then
    raise exception 'no job seeker profile';
  end if;
end;
$$;

revoke all on function public.update_seeker_answers(jsonb) from public, anon;
grant execute on function public.update_seeker_answers(jsonb) to authenticated;
