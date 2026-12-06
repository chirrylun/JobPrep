-- The free recruiter plan allows 3 tests (was 1). One number, used by launch_test and create_recruiter_test.
create or replace function public._free_test_limit() returns integer
language sql immutable set search_path = '' as $$ select 3 $$;

-- Older databases still have the limit written as a plain 1 inside the two functions. Point them at the setting.
do $$
declare f record; def text;
begin
  for f in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname in ('launch_test', 'create_recruiter_test') loop
    def := pg_get_functiondef(f.oid);
    if def like '%>= 1 then%' then
      execute replace(def, '>= 1 then', '>= public._free_test_limit() then');
    end if;
  end loop;
end $$;
