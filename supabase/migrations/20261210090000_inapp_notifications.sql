-- In-app inbox + an admin switch for sending notifications by email.
-- While email is off (the sending limit is used up), every notification and campaign goes to the person's JobsPrep inbox instead.
-- Turn email back on from Admin > Messages when sending is paid for. Inbox messages keep arriving either way.

-- The switch --------------------------------------------------------------------------------------------------------------
create table if not exists public.notification_settings (
  id            boolean primary key default true check (id),
  email_enabled boolean not null default false,
  updated_at    timestamptz not null default now()
);
insert into public.notification_settings (id) values (true) on conflict do nothing;
alter table public.notification_settings enable row level security;
revoke all on table public.notification_settings from anon, authenticated;

create or replace function public.email_delivery_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select email_enabled from public.notification_settings where id), false)
$$;
revoke all on function public.email_delivery_enabled() from public, anon, authenticated;
grant execute on function public.email_delivery_enabled() to service_role;

create or replace function public.admin_email_delivery() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'enabled', public.email_delivery_enabled(),
    'inbox_total', (select count(*) from public.inbox_messages),
    'inbox_unread', (select count(*) from public.inbox_messages where read_at is null),
    'waiting_for_email', (select count(*) from public.marketing_outbox where sent_at is null and attempts < 5));
end $$;

create or replace function public.admin_set_email_delivery(p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  update public.notification_settings set email_enabled = p_enabled, updated_at = now() where id;
end $$;
revoke all on function public.admin_email_delivery(), public.admin_set_email_delivery(boolean) from public, anon;
grant execute on function public.admin_email_delivery(), public.admin_set_email_delivery(boolean) to authenticated;

-- The inbox ---------------------------------------------------------------------------------------------------------------
create table if not exists public.inbox_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('new_test', 'new_practice', 'profile_view', 'campaign')),
  title      text not null,
  body       text,
  link       text,
  blocks     jsonb,
  source_key text not null unique,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists inbox_messages_user_idx on public.inbox_messages (user_id, created_at desc);
create index if not exists inbox_messages_unread_idx on public.inbox_messages (user_id) where read_at is null;
alter table public.inbox_messages enable row level security;
revoke all on table public.inbox_messages from anon, authenticated;

-- Every queued notification also lands in the inbox, whatever the email switch says -----------------------------------------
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
  insert into public.inbox_messages (user_id, kind, title, body, link, source_key, created_at)
  values (o.user_id, o.kind, t, b, l, 'outbox:' || o.id, o.created_at)
  on conflict (source_key) do nothing;
end $$;
revoke all on function public._outbox_inbox_row(public.notification_outbox) from public, anon, authenticated;

create or replace function public._outbox_to_inbox() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public._outbox_inbox_row(new);
  return new;
end $$;
revoke all on function public._outbox_to_inbox() from public, anon, authenticated;
drop trigger if exists notification_outbox_inbox on public.notification_outbox;
create trigger notification_outbox_inbox after insert on public.notification_outbox
  for each row execute function public._outbox_to_inbox();

-- Notifications that were waiting for email when sending stopped now show up in the inbox
do $$ declare o public.notification_outbox; begin
  for o in select * from public.notification_outbox where sent_at is null and attempts < 5 loop
    perform public._outbox_inbox_row(o);
  end loop;
end $$;

-- With email off, the worker marks waiting notifications as handled (they are already in the inbox) -----------------------
create or replace function public.route_notifications_to_inbox() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.notification_outbox set sent_at = now(), last_error = 'in-app only', locked_until = null where sent_at is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.route_notifications_to_inbox() from public, anon, authenticated;
grant execute on function public.route_notifications_to_inbox() to service_role;

-- Campaigns and automations: members get them in the inbox while email is off --------------------------------------------
drop function if exists public.claim_marketing(int);
create or replace function public.claim_marketing(p_limit int default 40, p_only_users boolean default false) returns setof public.marketing_outbox
language plpgsql security definer set search_path = '' as $$
begin
  update public.marketing_outbox o set attempts = 99, last_error = 'no longer applies', locked_until = null
  where o.sent_at is null and o.attempts < 5 and o.kind in ('broadcast', 'automation')
    and (
      (o.user_id is not null and exists (select 1 from public.notification_prefs p where p.user_id = o.user_id and not p.promos))
      or (o.user_id is null and exists (select 1 from public.newsletter_subscribers s where lower(s.email) = o.email and s.unsubscribed_at is not null))
      or (o.kind = 'automation' and o.ref = 'no_onboarding' and exists (select 1 from public.account_roles r where r.user_id = o.user_id))
      or (o.kind = 'automation' and o.ref = 'no_cv' and exists (select 1 from public.cv_profiles c where c.user_id = o.user_id)));
  return query
    update public.marketing_outbox o set attempts = attempts + 1, locked_until = now() + interval '10 minutes'
    where o.id in (
      select id from public.marketing_outbox
      where sent_at is null and attempts < 5 and (locked_until is null or locked_until < now())
        and (not p_only_users or user_id is not null)
      order by created_at limit p_limit for update skip locked)
    returning o.*;
end $$;
revoke all on function public.claim_marketing(int, boolean) from public, anon, authenticated;
grant execute on function public.claim_marketing(int, boolean) to service_role;

create or replace function public.deliver_marketing_inbox(p_user uuid, p_key text, p_title text, p_blocks jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.inbox_messages (user_id, kind, title, blocks, source_key)
  values (p_user, 'campaign', p_title, p_blocks, 'marketing:' || p_key)
  on conflict (source_key) do nothing
$$;
revoke all on function public.deliver_marketing_inbox(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.deliver_marketing_inbox(uuid, text, text, jsonb) to service_role;

-- What people call from the app -------------------------------------------------------------------------------------------
create or replace function public.my_unread_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.inbox_messages where user_id = (select auth.uid()) and read_at is null
$$;

create or replace function public.my_inbox(p_limit int default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unread', (select count(*) from public.inbox_messages where user_id = (select auth.uid()) and read_at is null),
    'items', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.created_at desc) from (
        select id, kind, title, body, link, blocks, created_at, read_at
        from public.inbox_messages where user_id = (select auth.uid())
        order by created_at desc limit greatest(1, least(coalesce(p_limit, 50), 100))) m), '[]'::jsonb))
$$;

create or replace function public.mark_inbox_read(p_ids uuid[] default null) returns void
language sql security definer set search_path = '' as $$
  update public.inbox_messages set read_at = now()
  where user_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any (p_ids))
$$;
revoke all on function public.my_unread_count(), public.my_inbox(int), public.mark_inbox_read(uuid[]) from public, anon;
grant execute on function public.my_unread_count(), public.my_inbox(int), public.mark_inbox_read(uuid[]) to authenticated;
