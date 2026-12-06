-- Strongest and weakest topics, from the multiple-choice questions a person has answered in finished tests.
-- A question counts toward each of its topics. Written answers are read by people, so they are left out.
create or replace function public._topic_stats(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with items as (
    select i.snapshot, a.answers -> (i.position::text) -> 'selected' as sel
    from public.test_attempts a
    join public.attempt_items i on i.attempt_id = a.id
    where a.user_id = p_user and a.status = 'submitted' and i.snapshot ->> 'kind' = 'mcq'
  ), graded as (
    select it.snapshot,
           (select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from jsonb_array_elements_text(coalesce(it.sel, '[]'::jsonb)) x)
             = (select coalesce(jsonb_agg(o ->> 'id' order by o ->> 'id'), '[]'::jsonb)
                  from jsonb_array_elements(it.snapshot -> 'body' -> 'options') o where (o ->> 'correct')::boolean) as ok
    from items it
  ), per_topic as (
    select lower(t) as topic, count(*) as asked, count(*) filter (where ok) as right_n
    from graded g, jsonb_array_elements_text(coalesce(g.snapshot -> 'topics', '[]'::jsonb)) t
    group by lower(t)
  )
  select coalesce(jsonb_agg(jsonb_build_object('topic', topic, 'asked', asked, 'right', right_n, 'percent', round(100.0 * right_n / asked))
                            order by round(100.0 * right_n / asked) desc, asked desc, topic), '[]'::jsonb)
  from per_topic where asked >= 3
$$;
revoke all on function public._topic_stats(uuid) from public, anon, authenticated;

create or replace function public.my_topics() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  return public._topic_stats(uid);
end $$;
revoke all on function public.my_topics() from public, anon;
grant execute on function public.my_topics() to authenticated;

-- A recruiter sees the same for people who chose to be visible.
create or replace function public.candidate_topics(p_candidate uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then raise exception 'recruiters only'; end if;
  if not exists (select 1 from public.account_roles where user_id = p_candidate and role = 'seeker' and visible) then return '[]'::jsonb; end if;
  return public._topic_stats(p_candidate);
end $$;
revoke all on function public.candidate_topics(uuid) from public, anon;
grant execute on function public.candidate_topics(uuid) to authenticated;
