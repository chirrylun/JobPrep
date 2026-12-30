-- A role test no longer takes every stage that touches a picked skill. It takes the fewest stages that give enough
-- evidence for each picked skill (6 checks or answers), shortest first, and only one stage from each "slot"
-- (stages that test the same thing in different words). Every project in a role's pool is considered together.
-- The chosen stage ids are saved with the test (settings.code[i].stages), so every candidate gets the same stages.

create or replace function public._kit_stage_meta(p_content jsonb)
returns table (stage_id text, ord int, minutes int, slot text, skill text, units int)
language sql immutable set search_path = '' as $$
  select s ->> 'id', t.o::int,
         coalesce((s ->> 'minutes')::int, case s ->> 'kind' when 'read' then 5 when 'review' then 4 when 'fix' then 10 when 'build' then 14 else 10 end),
         nullif(s ->> 'slot', ''), u.skill, u.n
    from jsonb_array_elements(p_content -> 'stages') with ordinality as t(s, o)
    cross join lateral (
      select e.sk as skill, count(*)::int as n from (
        select i ->> 'skill' as sk from jsonb_array_elements(case when s ->> 'kind' = 'read' then s -> 'items' else '[]'::jsonb end) i
        union all select s ->> 'skill' where s ->> 'kind' = 'review'
        union all select i ->> 'skill' from jsonb_array_elements(case when s ->> 'kind' in ('fix', 'build') then s -> 'tests' else '[]'::jsonb end) i
        union all select s ->> 'skill' from jsonb_array_elements(case when s ->> 'kind' = 'test' then s -> 'bugs' else '[]'::jsonb end) b
      ) e where e.sk is not null group by e.sk) u
$$;

create or replace function public._pack_pick(p_modules jsonb, p_skills text[])
returns table (slug text, stage_id text, minutes int, skills text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  need constant int := 6;
  cands jsonb; rem jsonb := '{}'::jsonb; best record; k record;
  taken text[] := '{}'; slots text[] := '{}';
begin
  select coalesce(jsonb_agg(jsonb_build_object('slug', x.slug, 'id', x.stage_id, 'o', x.ord, 'minutes', x.minutes, 'slot', x.slot, 'units', x.units)), '[]'::jsonb) into cands
    from (
      select c.slug, mt.stage_id, mt.ord, mt.minutes, mt.slot, jsonb_object_agg(mt.skill, mt.units) as units
        from jsonb_array_elements(p_modules) as m
        join lateral (select z.* from public.kits z where z.slug = m ->> 'slug' and z.status = 'published' order by z.version desc limit 1) c on (m ->> 'kind') = 'code'
        cross join lateral public._kit_stage_meta(c.content) mt
       where (p_skills is null or mt.skill = any (p_skills))
         and (jsonb_typeof(m -> 'skills') is distinct from 'array' or jsonb_array_length(m -> 'skills') = 0 or mt.skill in (select jsonb_array_elements_text(m -> 'skills')))
       group by c.slug, mt.stage_id, mt.ord, mt.minutes, mt.slot
    ) x;
  for k in select distinct e.key from jsonb_array_elements(cands) c, jsonb_each(c -> 'units') e loop
    rem := rem || jsonb_build_object(k.key, need);
  end loop;
  loop
    select c.s, c.i, c.mins, c.sl, c.u, c.gain into best from (
      select c ->> 'slug' as s, c ->> 'id' as i, (c ->> 'minutes')::int as mins, c ->> 'slot' as sl, c -> 'units' as u, (c ->> 'o')::int as o,
             (select coalesce(sum(least(e.value::int, greatest((rem ->> e.key)::int, 0))), 0) from jsonb_each_text(c -> 'units') e where rem ? e.key) as gain
        from jsonb_array_elements(cands) c
       where not ((c ->> 'slug') || ':' || (c ->> 'id')) = any (taken)
         and (c ->> 'slot' is null or not (c ->> 'slot') = any (slots))
    ) c where c.gain > 0 order by c.gain::numeric / greatest(c.mins, 1) desc, c.o limit 1;
    exit when not found or best.gain is null;
    taken := taken || (best.s || ':' || best.i);
    if best.sl is not null then slots := slots || best.sl; end if;
    for k in select e.key, e.value::int as n from jsonb_each_text(best.u) e loop
      rem := jsonb_set(rem, array[k.key], to_jsonb(greatest(coalesce((rem ->> k.key)::int, 0) - k.n, 0)));
    end loop;
    slug := best.s; stage_id := best.i; minutes := best.mins;
    skills := array(select e.key from jsonb_each_text(best.u) e);
    return next;
  end loop;
end $$;

create or replace function public._pack_parts(p_modules jsonb, p_skills text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', q.kind, 'slug', q.slug, 'version', q.version, 'title', q.title, 'skills', to_jsonb(q.sel), 'minutes', q.minutes, 'stages', q.stages)
           order by (q.kind = 'code'), q.o), '[]'::jsonb)
  from (
    select 'sim'::text as kind, t.o, m ->> 'slug' as slug, s.version, s.content ->> 'title' as title, sel.ids as sel,
           greatest(2, ceil(((s.content -> 'length' ->> 'reference')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60)
                            * cardinality(sel.ids)::numeric / greatest(cardinality(resp.ids), 1)))::int as minutes,
           null::jsonb as stages
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on (m ->> 'kind') is distinct from 'code'
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          array(select sk ->> 'id' from jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk)) as ids) resp
      cross join lateral (select array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as ids) sel
    union all
    select 'code', t.o, m ->> 'slug', c.version, c.title, pk.sk, pk.mins, pk.stages
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.kits x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) c on (m ->> 'kind') = 'code'
      cross join lateral (
        select coalesce(array(select distinct s2 from public._pack_pick(p_modules, p_skills) p2, unnest(p2.skills) s2 where p2.slug = c.slug), '{}') as sk,
               coalesce((select sum(p2.minutes) from public._pack_pick(p_modules, p_skills) p2 where p2.slug = c.slug), 0)::int as mins,
               coalesce((select jsonb_agg(p2.stage_id) from public._pack_pick(p_modules, p_skills) p2 where p2.slug = c.slug), '[]'::jsonb) as stages
      ) pk
  ) q
  where cardinality(q.sel) > 0
$$;

create or replace function public._pack_range(p_modules jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'min', greatest(5, ceil(coalesce(sum((s.content -> 'length' ->> 'min')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60), 0) + coalesce((select sum(p.minutes) from public._pack_pick(p_modules, null) p), 0))),
    'max', least(240, greatest(5, ceil(coalesce(sum((s.content -> 'length' ->> 'max')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60), 0) + coalesce((select sum(p.minutes) from public._pack_pick(p_modules, null) p), 0)))),
    'ready', jsonb_array_length(p_modules) > 0 and count(s.id) + count(c.id) = jsonb_array_length(p_modules))
  from jsonb_array_elements(p_modules) m
  left join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' and (m ->> 'kind') is distinct from 'code' order by x.version desc limit 1) s on true
  left join lateral (select x.* from public.kits x where x.slug = m ->> 'slug' and x.status = 'published' and (m ->> 'kind') = 'code' order by x.version desc limit 1) c on true
$$;
