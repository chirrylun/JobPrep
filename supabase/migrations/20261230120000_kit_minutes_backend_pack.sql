-- A project's time follows the skills a recruiter picks: only the stages that can show a picked skill are in the test, so only their time counts.
-- Same formula as the admin page (a read stage 3 minutes plus one per call, review 4, write tests 8, fix and build 12), rounded up to 5.
create or replace function public._kit_minutes(c jsonb, sel text[]) returns int
language sql immutable set search_path = '' as $$
  select least(180, greatest(5, (ceil(coalesce(sum(case s ->> 'kind' when 'read' then 3 + jsonb_array_length(s -> 'items') when 'review' then 4 when 'test' then 8 else 12 end), 0) / 5.0) * 5)::int))
    from jsonb_array_elements(c -> 'stages') s
   where sel is null or (case s ->> 'kind'
           when 'read' then (select array_agg(i ->> 'skill') from jsonb_array_elements(s -> 'items') i)
           when 'review' then array[s ->> 'skill']
           when 'test' then array[s ->> 'skill']
           else (select array_agg(t ->> 'skill') from jsonb_array_elements(s -> 'tests') t) end) && sel
$$;
revoke all on function public._kit_minutes(jsonb, text[]) from public, anon, authenticated;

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
    select 'code', t.o, m ->> 'slug', c.version, c.title, sel.ids, public._kit_minutes(c.content, sel.ids)
      from jsonb_array_elements(p_modules) with ordinality as t(m, o)
      join lateral (select x.* from public.kits x where x.slug = m ->> 'slug' and x.status = 'published' order by x.version desc limit 1) c on (m ->> 'kind') = 'code'
      cross join lateral (select coalesce(
          (select array_agg(v) from jsonb_array_elements_text(case when jsonb_typeof(m -> 'skills') = 'array' and jsonb_array_length(m -> 'skills') > 0 then m -> 'skills' end) v),
          array(select z ->> 'id' from jsonb_array_elements(c.skills) z)) as ids) resp
      cross join lateral (select array(select x from unnest(resp.ids) x where p_skills is null or x = any (p_skills)) as ids) sel
  ) q
  where cardinality(q.sel) > 0
$$;


-- The first project role test.
insert into public.role_packs (slug, name, area, level, aliases, modules, duration_minutes, status)
values ('backend-developer', 'Backend developer', 'Software engineering', 'mid',
        array['backend', 'back end', 'api developer', 'node developer', 'server developer'],
        '[{"kind": "code", "slug": "backend_orders", "weight": 1}]'::jsonb, 55, 'published')
on conflict (slug) do nothing;
