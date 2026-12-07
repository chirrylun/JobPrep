-- How many people have taken tests, and how many times (repeat takes included).
-- A test counts as taken once it is no longer in progress (submitted, or the time ran out).

create or replace function public.admin_test_totals() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return (
    select jsonb_build_object(
      'takers',  count(distinct a.user_id),
      'takes',   count(*),
      'repeats', count(*) - count(distinct (a.user_id, coalesce(a.test_id, a.template_id))),
      'takers_7d', count(distinct a.user_id) filter (where coalesce(a.submitted_at, a.started_at) > now() - interval '7 days'),
      'takes_7d',  count(*) filter (where coalesce(a.submitted_at, a.started_at) > now() - interval '7 days'))
      from public.test_attempts a
     where a.status <> 'in_progress');
end; $$;
revoke all on function public.admin_test_totals() from public, anon;
grant execute on function public.admin_test_totals() to authenticated;

create or replace function public.admin_test_counts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return coalesce((
    select jsonb_object_agg(x.test_id, jsonb_build_object('takers', x.takers, 'takes', x.takes))
      from (select a.test_id, count(distinct a.user_id) takers, count(*) takes
              from public.test_attempts a
             where a.test_id is not null and a.status <> 'in_progress'
             group by a.test_id) x), '{}'::jsonb);
end; $$;
revoke all on function public.admin_test_counts() from public, anon;
grant execute on function public.admin_test_counts() to authenticated;
