-- Data analyst becomes the third role. Its value everywhere is 'data-analyst'.
--
-- Roles are stored as text and guarded by CHECK constraints, and a few functions check the
-- list too (for example create_recruiter_test says "bad role" for anything else).
-- Instead of retyping those, this finds every place that lists 'frontend' and 'backend' and adds
-- 'data-analyst' to the list. Running it twice changes nothing the second time.

-- 1. CHECK constraints such as: track in ('frontend', 'backend')
do $$
declare c record;
begin
  for c in
    select conrelid::regclass::text as tbl, conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where contype = 'c'
       and connamespace = 'public'::regnamespace
       and pg_get_constraintdef(oid) like '%''frontend''::text%'
       and pg_get_constraintdef(oid) like '%''backend''::text%'
       and pg_get_constraintdef(oid) not like '%data-analyst%'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
    execute format(
      'alter table %s add constraint %I %s', c.tbl, c.conname,
      regexp_replace(c.def, '''backend''::text\]', '''backend''::text, ''data-analyst''::text]')
    );
  end loop;
end $$;

-- 2. Functions that check the list, such as: p_track not in ('frontend', 'backend')
do $$
declare
  f record;
  def text;
  patched text;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind = 'f'
       and p.prosrc ~ '\(\s*''frontend''\s*,\s*''backend''\s*\)'
  loop
    def := pg_get_functiondef(f.sig);
    patched := regexp_replace(
      def, '\(\s*''frontend''\s*,\s*''backend''\s*\)',
      '(''frontend'', ''backend'', ''data-analyst'')', 'g'
    );
    if patched <> def then
      execute patched;
    end if;
  end loop;
end $$;

-- To check afterwards, run these two queries in the SQL editor. Both should return no rows.
--   select conrelid::regclass, conname from pg_constraint
--    where pg_get_constraintdef(oid) like '%backend%' and pg_get_constraintdef(oid) not like '%data-analyst%';
--   select p.oid::regprocedure from pg_proc p
--    where p.pronamespace = 'public'::regnamespace and p.prosrc like '%backend%' and p.prosrc not like '%data-analyst%';
