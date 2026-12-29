-- Project kits replace the earlier coding parts (the kits and kit_attempts tables already exist on the live project:
-- kits.skills is a list of {id, label}). The earlier code tables were empty, so nothing is carried over.
-- A role test's "code" module now points at a published kit. Everything else about role tests stays as it was.

drop table public.code_attempts;
drop table public.code_parts cascade;

create or replace function public._pack_parts(p_modules jsonb, p_skills text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', q.kind, 'slug', q.slug, 'version', q.version, 'title', q.title, 'skills', to_jsonb(q.sel), 'minutes', q.minutes)
           order by (q.kind = 'code'), q.o), '[]'::jsonb)
  from (
    select 'sim'::text as kind, t.o, m ->> 'slug' as slug, s.version, s.content ->> 'title' as title, sel.ids as sel,
           greatest(2, ceil(((s.content -> 'length' ->> 'reference')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60)
                            * cardinality(sel.ids)::numeric / greatest(cardinality(resp.ids), 1)))::int as minutes
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on (m ->> 'kind') is distinct from 'code'
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          array(select sk ->> 'id' from jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk)) as ids) resp
      cross join lateral (select array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as ids) sel
    union all
    select 'code', t.o, m ->> 'slug', c.version, c.title, sel.ids, c.minutes
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.kits x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) c on (m ->> 'kind') = 'code'
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          array(select z ->> 'id' from jsonb_array_elements(c.skills) z)) as ids) resp
      cross join lateral (select array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as ids) sel
  ) q
  where cardinality(q.sel) > 0
$$;

create or replace function public._pack_skills(p_modules jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'label', k.label) order by k.o, k.id), '[]'::jsonb) from (
    select distinct on (u.id) u.id, u.label, u.o from (
      select sk ->> 'id' as id, sk ->> 'label' as label, t.o
        from jsonb_array_elements(p_modules) with ordinality as t(m, o)
        join lateral (select x.content from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) s on (m ->> 'kind') is distinct from 'code'
        cross join lateral jsonb_array_elements(s.content -> 'scoring' -> 'skills') sk
       where jsonb_typeof(m -> 'skills') is distinct from 'array' or jsonb_array_length(m -> 'skills') = 0 or (sk ->> 'id') in (select jsonb_array_elements_text(m -> 'skills'))
      union all
      select z ->> 'id', coalesce(nullif(z ->> 'label', ''), z ->> 'id'), t.o + 100
        from jsonb_array_elements(p_modules) with ordinality as t(m, o)
        join lateral (select x.* from public.kits x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) c on (m ->> 'kind') = 'code'
        cross join lateral jsonb_array_elements(c.skills) z
       where jsonb_typeof(m -> 'skills') is distinct from 'array' or jsonb_array_length(m -> 'skills') = 0 or (z ->> 'id') in (select jsonb_array_elements_text(m -> 'skills'))
    ) u order by u.id, u.o) k
$$;

create or replace function public._pack_range(p_modules jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'min', greatest(5, ceil(coalesce(sum((s.content -> 'length' ->> 'min')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60), 0) + coalesce(sum(c.minutes), 0))),
    'max', least(240, greatest(5, ceil(coalesce(sum((s.content -> 'length' ->> 'max')::numeric * (s.content -> 'length' ->> 'secondsPerDecision')::numeric / 60), 0) + coalesce(sum(c.minutes), 0)))),
    'ready', jsonb_array_length(p_modules) > 0 and count(s.id) + count(c.id) = jsonb_array_length(p_modules))
  from jsonb_array_elements(p_modules) m
  left join lateral (select x.* from public.sim_scenarios x where x.slug = m ->> 'slug' and x.status = 'published' and (m ->> 'kind') is distinct from 'code' order by x.version desc limit 1) s on true
  left join lateral (select x.* from public.kits x where x.slug = m ->> 'slug' and x.status = 'published' and (m ->> 'kind') = 'code' order by x.version desc limit 1) c on true
$$;

