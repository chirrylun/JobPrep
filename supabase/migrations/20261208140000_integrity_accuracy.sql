-- Tab-leave counts were too high: switching tabs fires two browser events and both were counted.
-- 1. The app now counts one departure once (see Take.tsx). This also makes the database ignore a second "blur" that
--    arrives within 2 seconds of the last one, so a cached older copy of the app cannot double count.
-- 2. Counts already saved are corrected: blurs less than 3 seconds apart are one departure. Only attempts whose full event
--    history was kept are touched, so nothing is guessed.

create or replace function public.log_integrity(p_attempt uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts%rowtype; k text; last_blur timestamptz;
begin
  if p_kind not in ('blur', 'paste', 'copy') then return; end if;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found or a.status <> 'in_progress' then return; end if;
  if p_kind = 'blur' then
    select max((e ->> 'at')::timestamptz) into last_blur from jsonb_array_elements(a.integrity -> 'events') e where e ->> 'kind' = 'blur';
    if last_blur is not null and now() - last_blur < interval '2 seconds' then return; end if;
  end if;
  k := case when p_kind = 'copy' then 'paste' else p_kind end;
  update public.test_attempts set integrity = jsonb_set(
    case when jsonb_array_length(integrity -> 'events') < 40
         then jsonb_set(integrity, '{events}', (integrity -> 'events') || jsonb_build_object('kind', p_kind, 'at', now()))
         else integrity end,
    array[k], to_jsonb(coalesce((integrity ->> k)::int, 0) + 1))
   where id = p_attempt;
end; $$;

with ev as (
  select a.id, x.ord, x.e ->> 'kind' as kind, (x.e ->> 'at')::timestamptz as at
    from public.test_attempts a, jsonb_array_elements(a.integrity -> 'events') with ordinality as x(e, ord)
   where coalesce((a.integrity ->> 'blur')::int, 0) > 0
     and jsonb_array_length(a.integrity -> 'events') = coalesce((a.integrity ->> 'blur')::int, 0) + coalesce((a.integrity ->> 'paste')::int, 0)),
b as (select id, at, lag(at) over (partition by id order by ord) as prev from ev where kind = 'blur'),
d as (select id, count(*) filter (where prev is null or at - prev > interval '3 seconds') as n from b group by id)
update public.test_attempts a set integrity = jsonb_set(a.integrity, '{blur}', to_jsonb(d.n::int))
  from d where a.id = d.id and d.n <> coalesce((a.integrity ->> 'blur')::int, 0);
