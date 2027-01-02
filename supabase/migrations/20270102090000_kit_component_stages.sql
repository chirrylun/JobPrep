-- React component stages count towards role packs like fix and build stages: their checks carry the skills, and the time defaults to 14 minutes.
create or replace function public._kit_stage_meta(p_content jsonb)
returns table (stage_id text, ord int, minutes int, slot text, level text, skill text, units int)
language sql immutable set search_path = '' as $$
  select s ->> 'id', t.o::int,
         coalesce((s ->> 'minutes')::int, case s ->> 'kind' when 'read' then 5 when 'review' then 4 when 'fix' then 10 when 'build' then 14 when 'component' then 14 else 10 end),
         nullif(s ->> 'slot', ''), nullif(s ->> 'level', ''), u.skill, u.n
    from jsonb_array_elements(p_content -> 'stages') with ordinality as t(s, o)
    cross join lateral (
      select e.sk as skill, count(*)::int as n from (
        select i ->> 'skill' as sk from jsonb_array_elements(case when s ->> 'kind' = 'read' then s -> 'items' else '[]'::jsonb end) i
        union all select s ->> 'skill' where s ->> 'kind' = 'review'
        union all select i ->> 'skill' from jsonb_array_elements(case when s ->> 'kind' in ('fix', 'build', 'component') then s -> 'tests' else '[]'::jsonb end) i
        union all select s ->> 'skill' from jsonb_array_elements(case when s ->> 'kind' = 'test' then s -> 'bugs' else '[]'::jsonb end) b
      ) e where e.sk is not null group by e.sk) u
$$;
