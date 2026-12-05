-- Recruiters should not learn how big our question bank is.
-- bank_summary: whether a role and level has questions, and its topic names (no counts).
-- bank_count: the largest test size the builder offers (5, 10, 15 or 20) that the bank can fill, or 0.
create or replace function public.bank_summary(p_track text, p_level text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ready', exists (select 1 from public.question_bank q
                      where q.status = 'published' and q.kind = 'mcq' and q.track = p_track and q.level = p_level),
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object('topic', x.t) order by x.c desc, x.t)
        from (select u.t, count(*) c
                from public.question_bank b, unnest(b.topics) as u(t)
               where b.status = 'published' and b.kind = 'mcq' and b.track = p_track and b.level = p_level
               group by u.t order by count(*) desc, u.t limit 24) x
    ), '[]'::jsonb))
  where (select auth.uid()) is not null;
$$;

create or replace function public.bank_count(p_track text, p_level text, p_topics text[] default '{}') returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(max(s), 0)::int
    from unnest(array[5, 10, 15, 20]) s
   where s <= (select count(*) from public.question_bank q
                where q.status = 'published' and q.kind = 'mcq' and q.track = p_track and q.level = p_level
                  and (coalesce(cardinality(p_topics), 0) = 0 or q.topics && p_topics))
     and (select auth.uid()) is not null;
$$;
