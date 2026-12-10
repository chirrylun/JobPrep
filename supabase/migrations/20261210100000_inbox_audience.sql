-- The inbox is different for job seekers and recruiters.
-- Seekers: new tests, practice sets, profile views. Recruiters: new results on their tests. Campaigns can reach both.

alter table public.inbox_messages add column if not exists audience text check (audience in ('seeker', 'recruiter'));
update public.inbox_messages set audience = 'seeker' where audience is null and kind in ('new_test', 'new_practice', 'profile_view');
alter table public.inbox_messages drop constraint if exists inbox_messages_kind_check;
alter table public.inbox_messages add constraint inbox_messages_kind_check
  check (kind in ('new_test', 'new_practice', 'profile_view', 'campaign', 'test_result'));

create or replace function public._outbox_inbox_row(o public.notification_outbox) returns void
language plpgsql security definer set search_path = '' as $$
declare t text; b text; l text; lvl text;
begin
  lvl := case o.payload->>'level' when 'entry' then 'Entry' when 'junior' then 'Junior' when 'mid' then 'Mid-level' when 'senior' then 'Senior' when 'lead' then 'Lead' else o.payload->>'level' end;
  if o.kind = 'new_test' then
    t := 'New test: ' || coalesce(nullif(o.payload->>'title', ''), 'a test for you');
    b := concat_ws(' · ', nullif(o.payload->>'track', ''), nullif(lvl, ''));
    l := case when coalesce(o.payload->>'slug', '') <> '' then '/t/' || (o.payload->>'slug') else '/app' end;
  elsif o.kind = 'new_practice' then
    t := 'New practice: ' || coalesce(nullif(o.payload->>'title', ''), 'a practice set');
    b := concat_ws(' · ', nullif(o.payload->>'track', ''), nullif(lvl, ''));
    l := '/app/practise';
  elsif (o.payload->>'pro')::boolean is true then
    t := coalesce(nullif(o.payload->>'name', ''), 'A recruiter') || ' viewed your profile';
    b := nullif('From ' || coalesce(o.payload->>'company', ''), 'From ');
    l := '/app/profile#views';
  else
    t := 'A recruiter viewed your profile';
    b := 'With Pro you can see who it was and which company they are with.';
    l := '/app/billing';
  end if;
  insert into public.inbox_messages (user_id, kind, audience, title, body, link, source_key, created_at)
  values (o.user_id, o.kind, 'seeker', t, b, l, 'outbox:' || o.id, o.created_at)
  on conflict (source_key) do nothing;
end $$;
revoke all on function public._outbox_inbox_row(public.notification_outbox) from public, anon, authenticated;

-- Recruiters: one message per test per day, kept up to date as more people finish -----------------------------------------
create or replace function public._attempt_to_inbox() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.tests; n int; top int;
begin
  if new.status <> 'submitted' or old.status = 'submitted' or new.test_id is null then return new; end if;
  select * into t from public.tests where id = new.test_id;
  if not found or t.owner_id = new.user_id then return new; end if;
  select count(*), max(percent) into n, top from public.test_attempts
   where test_id = new.test_id and status = 'submitted' and submitted_at >= date_trunc('day', now());
  insert into public.inbox_messages (user_id, kind, audience, title, body, link, source_key)
  values (t.owner_id, 'test_result', 'recruiter',
          n || case when n = 1 then ' new result on ' else ' new results on ' end || t.title,
          'Top score today: ' || coalesce(top, 0) || '%', '/app/tests/' || t.id,
          'result:' || t.id || ':' || to_char(now(), 'YYYY-MM-DD'))
  on conflict (source_key) do update
    set title = excluded.title, body = excluded.body, created_at = now(), read_at = null;
  return new;
end $$;
revoke all on function public._attempt_to_inbox() from public, anon, authenticated;
drop trigger if exists test_attempts_inbox on public.test_attempts;
create trigger test_attempts_inbox after update of status on public.test_attempts
  for each row execute function public._attempt_to_inbox();

-- The app asks for the role it is showing ---------------------------------------------------------------------------------
drop function if exists public.my_unread_count();
drop function if exists public.my_inbox(int);
drop function if exists public.mark_inbox_read(uuid[]);

create or replace function public.my_unread_count(p_audience text default null) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.inbox_messages
  where user_id = (select auth.uid()) and read_at is null and (p_audience is null or audience is null or audience = p_audience)
$$;

create or replace function public.my_inbox(p_limit int default 50, p_audience text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unread', public.my_unread_count(p_audience),
    'items', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.created_at desc) from (
        select id, kind, title, body, link, blocks, created_at, read_at
        from public.inbox_messages
        where user_id = (select auth.uid()) and (p_audience is null or audience is null or audience = p_audience)
        order by created_at desc limit greatest(1, least(coalesce(p_limit, 50), 100))) m), '[]'::jsonb))
$$;

create or replace function public.mark_inbox_read(p_ids uuid[] default null, p_audience text default null) returns void
language sql security definer set search_path = '' as $$
  update public.inbox_messages set read_at = now()
  where user_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any (p_ids))
    and (p_audience is null or audience is null or audience = p_audience)
$$;
revoke all on function public.my_unread_count(text), public.my_inbox(int, text), public.mark_inbox_read(uuid[], text) from public, anon;
grant execute on function public.my_unread_count(text), public.my_inbox(int, text), public.mark_inbox_read(uuid[], text) to authenticated;
