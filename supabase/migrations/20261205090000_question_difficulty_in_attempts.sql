-- Send each question's difficulty (1-3) to the test screens so it can show as stars.
-- Edits the live definitions in place, so later changes to these functions are kept.
do $$
declare f record; def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('get_attempt', 'get_result', 'attempt_for_review')
  loop
    def := pg_get_functiondef(f.oid);
    if position('''difficulty'', (i.snapshot' in def) = 0 then
      def := replace(def, '''kind'', i.snapshot ->> ''kind'', ''prompt''',
                          '''kind'', i.snapshot ->> ''kind'', ''difficulty'', (i.snapshot ->> ''difficulty'')::int, ''prompt''');
      execute def;
    end if;
  end loop;
end $$;
