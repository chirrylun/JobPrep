-- Difficulty of a template, worked out from the questions its slots draw on (1 easy, 2 medium, 3 hard).
-- A slot with a set difficulty counts as that. A slot with "any difficulty" counts as the average of the matching published questions.
create or replace function public._template_difficulty(p_blueprint jsonb, p_track text, p_level text) returns smallint
language sql stable security definer set search_path = '' as $$
  with slots as (
    select (s ->> 'count')::int as n, nullif(s ->> 'difficulty', '')::numeric as d, s ->> 'kind' as kind,
           array(select jsonb_array_elements_text(coalesce(s -> 'topics', '[]'::jsonb))) as topics
      from jsonb_array_elements(coalesce(p_blueprint -> 'sections', '[]'::jsonb)) sec,
           jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb)) s),
  v as (
    select s.n, coalesce(s.d, (
             select avg(q.difficulty) from public.question_bank q
              where q.status = 'published' and q.kind = s.kind and q.track = p_track and q.level = p_level
                and (cardinality(s.topics) = 0 or q.topics && s.topics))) as dv
      from slots s where s.n > 0),
  a as (select sum(n * dv) / nullif(sum(n), 0) as avg from v where dv is not null)
  select (case when avg is null then null when avg < 1.67 then 1 when avg < 2.34 then 2 else 3 end)::smallint from a
$$;
revoke all on function public._template_difficulty(jsonb, text, text) from public, anon, authenticated;

create or replace function public.available_tests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'description', t.description, 'mode', t.mode, 'track', t.track, 'level', t.level,
    'duration_minutes', t.duration_minutes, 'pass_mark', t.pass_mark,
    'difficulty', public._template_difficulty(t.blueprint, t.track, t.level),
    'questions', (select coalesce(sum((s ->> 'count')::int), 0)
                    from jsonb_array_elements(t.blueprint -> 'sections') sec, jsonb_array_elements(sec -> 'slots') s
                   where s ->> 'kind' <> 'code'),
    'topics', coalesce(nullif(
        (select array_agg(distinct x) from jsonb_array_elements(t.blueprint -> 'sections') sec,
                jsonb_array_elements(sec -> 'slots') s, jsonb_array_elements_text(coalesce(s -> 'topics', '[]'::jsonb)) x), null),
      (select array_agg(g.topic) from (
          select u as topic from public.question_bank q, unnest(q.topics) u
           where q.status = 'published' and q.track = t.track and q.level = t.level and q.kind <> 'code'
           group by u order by count(*) desc, u limit 6) g),
      '{}'::text[]),
    'ready', exists (select 1 from public.question_bank q where q.status = 'published' and q.track = t.track and q.level = t.level and q.kind <> 'code')
  ) order by t.created_at desc), '[]'::jsonb)
  from public.test_templates t
  where t.status = 'published' and (select auth.uid()) is not null;
$$;
revoke all on function public.available_tests() from public, anon;
grant execute on function public.available_tests() to authenticated;

-- Admin: the difficulty of every template, by id.
create or replace function public.admin_template_difficulties() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_object_agg(t.id, public._template_difficulty(t.blueprint, t.track, t.level)) from public.test_templates t), '{}'::jsonb);
end; $$;
revoke all on function public.admin_template_difficulties() from public, anon;
grant execute on function public.admin_template_difficulties() to authenticated;
