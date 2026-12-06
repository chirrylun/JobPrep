-- Admin messaging: lifecycle automations (not onboarded, no CV), one-off campaigns and newsletter sends.
-- Everything is sent by the API worker from marketing_outbox. A global frequency cap stops anyone being over-emailed.

alter table public.notification_prefs add column if not exists promos boolean not null default true;
alter table public.newsletter_subscribers add column if not exists unsub_token uuid not null default gen_random_uuid();
create unique index if not exists newsletter_subscribers_unsub_token_idx on public.newsletter_subscribers (unsub_token);

-- Settings ---------------------------------------------------------------------------------------------------------------
create table if not exists public.marketing_settings (
  id         boolean primary key default true check (id),
  cap_days   int not null default 3 check (cap_days between 0 and 60),
  updated_at timestamptz not null default now()
);
insert into public.marketing_settings (id) values (true) on conflict do nothing;

-- Campaigns (one-off sends, newsletter included) ---------------------------------------------------------------------------
create table if not exists public.broadcasts (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 120),
  audience   text not null default 'newsletter' check (audience in ('newsletter', 'everyone', 'seekers', 'recruiters', 'not_onboarded', 'no_cv')),
  track      text,
  level      text,
  subject    text not null default '' check (char_length(subject) <= 150),
  preheader  text not null default '' check (char_length(preheader) <= 200),
  blocks     jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 40),
  ignore_cap boolean not null default false,
  status     text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  recipients int not null default 0,
  skipped    int not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at    timestamptz
);

-- Automations: a rule that sends by itself when someone fits ------------------------------------------------------------------
create table if not exists public.automations (
  key              text primary key check (key in ('no_onboarding', 'no_cv')),
  name             text not null,
  enabled          boolean not null default false,
  since            timestamptz,
  include_existing boolean not null default false,
  after_hours      int not null default 24 check (after_hours between 1 and 720),
  max_sends        int not null default 2 check (max_sends between 1 and 6),
  gap_days         int not null default 4 check (gap_days between 1 and 60),
  subject          text not null default '' check (char_length(subject) <= 150),
  preheader        text not null default '' check (char_length(preheader) <= 200),
  blocks           jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array' and jsonb_array_length(blocks) <= 40),
  updated_at       timestamptz not null default now()
);

insert into public.automations (key, name, after_hours, max_sends, gap_days, subject, preheader, blocks) values
('no_onboarding', 'Signed up, not onboarded', 24, 2, 4,
 'Finish setting up JobsPrep',
 'It takes about two minutes.',
 '[{"type":"heading","text":"You are one step away"},
   {"type":"text","text":"Hi {{first_name}},\n\nYou made your JobsPrep account but did not finish the short questions. It takes about two minutes, and it is how we point you to the right practice and tests."},
   {"type":"button","label":"Finish setting up","url":"{{app_url}}/app"}]'::jsonb),
('no_cv', 'Onboarded, no CV yet', 48, 2, 5,
 'Add your CV so recruiters can find you',
 'Skills and projects help you stand out.',
 '[{"type":"heading","text":"Show recruiters more than a score"},
   {"type":"text","text":"Hi {{first_name}},\n\nRecruiters can see your test score. If you add your CV, skills and projects too, they can see the work behind it.\n\nYou can upload a CV and we will fill in most of it for you."},
   {"type":"button","label":"Add my CV","url":"{{app_url}}/app/profile"}]'::jsonb)
on conflict (key) do nothing;

-- The queue ---------------------------------------------------------------------------------------------------------------
create table if not exists public.marketing_outbox (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('broadcast', 'automation', 'test')),
  ref           text,
  user_id       uuid references auth.users (id) on delete cascade,
  email         text not null,
  name          text,
  token         uuid not null,
  content       jsonb,
  dedupe_key    text not null unique,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz,
  attempts      smallint not null default 0,
  locked_until  timestamptz,
  last_error    text
);
create index if not exists marketing_outbox_pending_idx on public.marketing_outbox (created_at) where sent_at is null;
create index if not exists marketing_outbox_email_idx on public.marketing_outbox (email, created_at desc);
create index if not exists marketing_outbox_ref_idx on public.marketing_outbox (ref);

alter table public.marketing_settings enable row level security;
alter table public.broadcasts enable row level security;
alter table public.automations enable row level security;
alter table public.marketing_outbox enable row level security;
revoke all on table public.marketing_settings, public.broadcasts, public.automations, public.marketing_outbox from anon, authenticated;
grant select, insert, update, delete on table public.broadcasts to authenticated;
grant select, update on table public.automations to authenticated;
grant select, update on table public.marketing_settings to authenticated;
drop policy if exists broadcasts_admin on public.broadcasts;
create policy broadcasts_admin on public.broadcasts for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists automations_admin on public.automations;
create policy automations_admin on public.automations for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists marketing_settings_admin on public.marketing_settings;
create policy marketing_settings_admin on public.marketing_settings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Who a segment means ------------------------------------------------------------------------------------------------------
create or replace function public._audience(p_audience text, p_track text, p_level text)
returns table (user_id uuid, email text, name text, token uuid)
language sql stable security definer set search_path = '' as $$
  with members as (
    select u.id as uid, lower(u.email::text) as em,
           coalesce(nullif(public._ans1(sr.answers, 'name'), ''), nullif(public._ans1(rr.answers, 'name'), '')) as nm,
           p.unsub_token as tok,
           (sr.user_id is not null) as is_seeker, (rr.user_id is not null) as is_recruiter,
           (select count(*) from public.account_roles x where x.user_id = u.id) as roles,
           exists (select 1 from public.cv_profiles c where c.user_id = u.id) as has_cv,
           sr.answers as sans
    from auth.users u
    left join public.account_roles sr on sr.user_id = u.id and sr.role = 'seeker'
    left join public.account_roles rr on rr.user_id = u.id and rr.role = 'recruiter'
    left join public.notification_prefs p on p.user_id = u.id
    where not coalesce(u.is_anonymous, false) and u.email is not null and u.email_confirmed_at is not null
      and coalesce(p.promos, true)
  ),
  chosen as (
    select uid, em, nm, tok from members m
    where p_audience in ('everyone')
       or (p_audience = 'seekers' and is_seeker
           and (p_track is null or public._ans1(sans, 'track') = p_track)
           and (p_level is null or public._ans1(sans, 'level') = p_level))
       or (p_audience = 'recruiters' and is_recruiter)
       or (p_audience = 'not_onboarded' and roles = 0)
       or (p_audience = 'no_cv' and is_seeker and not has_cv)
  ),
  subs as (
    select null::uuid as uid, lower(s.email) as em, null::text as nm, s.unsub_token as tok
    from public.newsletter_subscribers s
    where s.unsubscribed_at is null and p_audience in ('newsletter', 'everyone')
  )
  select distinct on (em) uid, em, nm, tok
  from (select * from chosen union all select * from subs) a
  order by em, (uid is null)
$$;
revoke all on function public._audience(text, text, text) from public, anon, authenticated;
grant execute on function public._audience(text, text, text) to service_role;

-- Did we email them lately? Tests do not count. ------------------------------------------------------------------------------
create or replace function public._recently_emailed(p_email text, p_days int) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_days > 0 and exists (
    select 1 from public.marketing_outbox o
    where o.email = lower(p_email) and o.kind in ('broadcast', 'automation')
      and coalesce(o.sent_at, o.created_at) > now() - make_interval(days => p_days)
      and (o.sent_at is not null or o.attempts < 5))
$$;
revoke all on function public._recently_emailed(text, int) from public, anon, authenticated;
grant execute on function public._recently_emailed(text, int) to service_role;

create or replace function public._cap_days() returns int
language sql stable security definer set search_path = '' as $$ select cap_days from public.marketing_settings where id $$;
revoke all on function public._cap_days() from public, anon, authenticated;
grant execute on function public._cap_days() to service_role;

-- Automation: who fits right now ---------------------------------------------------------------------------------------------
create or replace function public._automation_candidates(p_key text, p_ignore_since boolean default false)
returns table (user_id uuid, email text, name text, token uuid, nth int)
language sql stable security definer set search_path = '' as $$
  with a as (select * from public.automations where key = p_key),
  base as (
    select au.user_id, au.email, au.name, au.token,
           case p_key
             when 'no_onboarding' then (select u.created_at from auth.users u where u.id = au.user_id)
             else (select min(r.created_at) from public.account_roles r where r.user_id = au.user_id and r.role = 'seeker') end as since_at,
           (select count(*) from public.marketing_outbox o where o.kind = 'automation' and o.ref = p_key and o.email = au.email)::int as done,
           (select max(coalesce(o.sent_at, o.created_at)) from public.marketing_outbox o where o.kind = 'automation' and o.ref = p_key and o.email = au.email) as last_at
    from public._audience(case p_key when 'no_onboarding' then 'not_onboarded' else 'no_cv' end, null, null) au
    where au.user_id is not null
  )
  select b.user_id, b.email, b.name, b.token, b.done + 1
  from base b, a
  where b.done < a.max_sends
    and b.since_at <= now() - make_interval(hours => a.after_hours)
    and (p_ignore_since or a.include_existing or (a.since is not null and b.since_at >= a.since))
    and (b.last_at is null or b.last_at <= now() - make_interval(days => a.gap_days))
    and not public._recently_emailed(b.email, (select cap_days from public.marketing_settings where id))
$$;
revoke all on function public._automation_candidates(text, boolean) from public, anon, authenticated;
grant execute on function public._automation_candidates(text, boolean) to service_role;

-- Worker: turn automations into outbox rows (called every minute) ------------------------------------------------------------
create or replace function public.enqueue_automations() returns int
language plpgsql security definer set search_path = '' as $$
declare a record; n int; total int := 0;
begin
  for a in select key from public.automations where enabled loop
    insert into public.notification_prefs (user_id)
      select c.user_id from (select * from public._automation_candidates(a.key) limit 100) c on conflict do nothing;
    insert into public.marketing_outbox (kind, ref, user_id, email, name, token, dedupe_key)
      select 'automation', a.key, c.user_id, c.email, c.name, coalesce(p.unsub_token, c.token), 'a:' || a.key || ':' || c.email || ':' || c.nth
      from (select * from public._automation_candidates(a.key) limit 100) c
      left join public.notification_prefs p on p.user_id = c.user_id
      on conflict do nothing;
    get diagnostics n = row_count; total := total + n;
  end loop;
  return total;
end $$;
revoke all on function public.enqueue_automations() from public, anon, authenticated;
grant execute on function public.enqueue_automations() to service_role;

-- Worker: take a batch. People who stopped fitting, or unsubscribed since, are dropped here. --------------------------------------
create or replace function public.claim_marketing(p_limit int default 40) returns setof public.marketing_outbox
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
      order by created_at limit p_limit for update skip locked)
    returning o.*;
end $$;
revoke all on function public.claim_marketing(int) from public, anon, authenticated;
grant execute on function public.claim_marketing(int) to service_role;

create or replace function public.finish_marketing(p_ids uuid[], p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.marketing_outbox
     set sent_at = case when p_error is null then now() end, last_error = p_error, locked_until = null
   where id = any (p_ids);
  update public.broadcasts b set status = 'sent', sent_at = now()
   where b.status = 'sending' and not exists (
     select 1 from public.marketing_outbox o where o.kind = 'broadcast' and o.ref = b.id::text and o.sent_at is null and o.attempts < 5);
end $$;
revoke all on function public.finish_marketing(uuid[], text) from public, anon, authenticated;
grant execute on function public.finish_marketing(uuid[], text) to service_role;

-- Unsubscribe from marketing mail (members and newsletter subscribers). Stops both, so one click means one click. ----------------
create or replace function public.unsubscribe_marketing(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid; em text; hit boolean := false;
begin
  update public.notification_prefs set promos = false, updated_at = now() where unsub_token = p_token returning user_id into uid;
  if found then
    hit := true;
    select lower(email::text) into em from auth.users where id = uid;
  else
    update public.newsletter_subscribers set unsubscribed_at = coalesce(unsubscribed_at, now()) where unsub_token = p_token returning lower(email) into em;
    hit := found;
    if hit then
      insert into public.notification_prefs (user_id, promos)
        select u.id, false from auth.users u where lower(u.email::text) = em
        on conflict (user_id) do update set promos = false, updated_at = now();
    end if;
  end if;
  if hit and em is not null then
    update public.newsletter_subscribers set unsubscribed_at = coalesce(unsubscribed_at, now()) where lower(email) = em;
  end if;
  return hit;
end $$;
revoke all on function public.unsubscribe_marketing(uuid) from public, anon, authenticated;
grant execute on function public.unsubscribe_marketing(uuid) to service_role;

-- Admin: how many people, and how many the cap would skip -------------------------------------------------------------------------
create or replace function public.admin_audience_count(p_audience text, p_track text default null, p_level text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cap int; total int; capped int;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select cap_days into cap from public.marketing_settings where id;
  select count(*), count(*) filter (where public._recently_emailed(a.email, cap)) into total, capped
    from public._audience(p_audience, nullif(p_track, ''), nullif(p_level, '')) a;
  return jsonb_build_object('total', total, 'capped', capped, 'cap_days', cap);
end $$;

-- Admin: send a draft campaign now -------------------------------------------------------------------------------------------
create or replace function public.admin_send_broadcast(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.broadcasts; cap int; made int; total int;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select * into b from public.broadcasts where id = p_id for update;
  if not found then raise exception 'no such campaign'; end if;
  if b.status <> 'draft' then raise exception 'already sent'; end if;
  if btrim(b.subject) = '' or jsonb_array_length(b.blocks) = 0 then raise exception 'add a subject and some content first'; end if;
  select cap_days into cap from public.marketing_settings where id;

  insert into public.notification_prefs (user_id)
    select a.user_id from public._audience(b.audience, b.track, b.level) a where a.user_id is not null on conflict do nothing;
  select count(*) into total from public._audience(b.audience, b.track, b.level);
  insert into public.marketing_outbox (kind, ref, user_id, email, name, token, dedupe_key)
    select 'broadcast', b.id::text, a.user_id, a.email, a.name, coalesce(p.unsub_token, a.token), 'b:' || b.id || ':' || a.email
    from public._audience(b.audience, b.track, b.level) a
    left join public.notification_prefs p on p.user_id = a.user_id
    where b.ignore_cap or not public._recently_emailed(a.email, cap)
    on conflict do nothing;
  get diagnostics made = row_count;
  update public.broadcasts set status = case when made = 0 then 'sent' else 'sending' end, recipients = made, skipped = total - made,
         sent_at = case when made = 0 then now() end where id = b.id;
  return jsonb_build_object('queued', made, 'skipped', total - made);
end $$;

-- Admin: a test copy to my own address ----------------------------------------------------------------------------------------
create or replace function public.admin_queue_test(p_subject text, p_preheader text, p_blocks jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare em text;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select lower(email::text) into em from auth.users where id = (select auth.uid());
  if em is null then raise exception 'your account has no email'; end if;
  insert into public.marketing_outbox (kind, user_id, email, name, token, content, dedupe_key)
  values ('test', (select auth.uid()), em, null, gen_random_uuid(),
          jsonb_build_object('subject', '[Test] ' || coalesce(p_subject, ''), 'preheader', coalesce(p_preheader, ''), 'blocks', coalesce(p_blocks, '[]'::jsonb)),
          'test:' || gen_random_uuid());
end $$;

-- Admin: the numbers for the Messages page ------------------------------------------------------------------------------------
create or replace function public.admin_messages_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'cap_days', (select cap_days from public.marketing_settings where id),
    'broadcasts', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'audience', b.audience, 'status', b.status, 'subject', b.subject,
               'recipients', b.recipients, 'skipped', b.skipped, 'created_at', b.created_at, 'sent_at', b.sent_at,
               'sent', (select count(*) from public.marketing_outbox o where o.kind = 'broadcast' and o.ref = b.id::text and o.sent_at is not null),
               'failed', (select count(*) from public.marketing_outbox o where o.kind = 'broadcast' and o.ref = b.id::text and o.sent_at is null and o.attempts >= 5 and o.last_error is distinct from 'no longer applies'))
             order by b.created_at desc)
      from public.broadcasts b), '[]'::jsonb),
    'automations', coalesce((
      select jsonb_agg(jsonb_build_object('key', a.key, 'name', a.name, 'enabled', a.enabled, 'include_existing', a.include_existing,
               'after_hours', a.after_hours, 'max_sends', a.max_sends, 'gap_days', a.gap_days, 'subject', a.subject, 'preheader', a.preheader,
               'blocks', a.blocks, 'since', a.since,
               'fits_now', (select count(*) from public._automation_candidates(a.key, true)),
               'fits_all', (select count(*) from public._audience(case a.key when 'no_onboarding' then 'not_onboarded' else 'no_cv' end, null, null)),
               'sent', (select count(*) from public.marketing_outbox o where o.kind = 'automation' and o.ref = a.key and o.sent_at is not null),
               'waiting', (select count(*) from public.marketing_outbox o where o.kind = 'automation' and o.ref = a.key and o.sent_at is null and o.attempts < 5))
             order by a.key)
      from public.automations a), '[]'::jsonb),
    'last_error', (select last_error from public.marketing_outbox where last_error is not null and last_error <> 'no longer applies' order by created_at desc limit 1));
end $$;

-- Turn an automation on or off. Turning on starts the clock, so only people who sign up from now on are included
-- unless "include existing" is ticked.
create or replace function public.admin_set_automation(p_key text, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  update public.automations set enabled = p_enabled, since = case when p_enabled and not enabled then now() else since end, updated_at = now() where key = p_key;
end $$;

revoke all on function public.admin_audience_count(text, text, text), public.admin_send_broadcast(uuid), public.admin_queue_test(text, text, jsonb),
  public.admin_messages_overview(), public.admin_set_automation(text, boolean) from public, anon;
grant execute on function public.admin_audience_count(text, text, text), public.admin_send_broadcast(uuid), public.admin_queue_test(text, text, jsonb),
  public.admin_messages_overview(), public.admin_set_automation(text, boolean) to authenticated;

-- Email images: admins upload, everyone can load them in an email ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('email-images', 'email-images', true, 2097152, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
drop policy if exists email_images_admin_insert on storage.objects;
create policy email_images_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'email-images' and (select public.is_admin()));
drop policy if exists email_images_admin_delete on storage.objects;
create policy email_images_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'email-images' and (select public.is_admin()));
