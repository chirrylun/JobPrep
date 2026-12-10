-- Partners (affiliates), like i'llTip.
--
-- A partner signs up, tells us about their company, and waits for approval. When we approve, they get a partner code
-- and a secret key. They have an inbox to talk to us, and a dashboard with how many recruiters and candidates came
-- through them. Nothing here is visible to job seekers or recruiters.
--
--   * affiliates          one row per partner company (owned by one signed-in user)
--   * affiliate_secrets   the shared secret. No policies, so the browser can never read it directly.
--   * affiliate_messages  one conversation per partner, between the partner and us
--   * affiliate_events    what happened through a partner (recruiter joined, test created, candidate started...)
--
-- All reads and writes go through the functions below, which check who is calling.

create table if not exists public.affiliates (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null unique references auth.users (id) on delete cascade,
  status         text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  name           text not null check (char_length(name) between 2 and 80),
  slug           text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  website        text not null default '' check (char_length(website) <= 200),
  contact_name   text not null default '' check (char_length(contact_name) <= 80),
  kind           text not null default 'other' check (kind in ('job_board', 'ats', 'community', 'other')),
  volume         text not null default 'small' check (volume in ('small', 'medium', 'large')),
  note           text not null default '' check (char_length(note) <= 1000),
  return_origins text[] not null default '{}',
  webhook_url    text not null default '' check (char_length(webhook_url) <= 300),
  created_at     timestamptz not null default now(),
  approved_at    timestamptz,
  updated_at     timestamptz not null default now()
);

create table if not exists public.affiliate_secrets (
  affiliate_id uuid primary key references public.affiliates (id) on delete cascade,
  secret       text not null,
  created_at   timestamptz not null default now()
);

create table if not exists public.affiliate_messages (
  id           uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  from_admin   boolean not null,
  body         text not null check (char_length(body) between 1 and 4000),
  sent_by      uuid references auth.users (id) on delete set null,
  -- When the OTHER side read it: for a message from us, the partner read it; for a message from them, we read it.
  read_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists affiliate_messages_thread on public.affiliate_messages (affiliate_id, created_at);

create table if not exists public.affiliate_events (
  id           bigint generated always as identity primary key,
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  kind         text not null check (kind in ('recruiter_joined', 'test_created', 'candidate_started', 'candidate_completed', 'candidate_passed')),
  user_id      uuid,
  test_id      uuid,
  attempt_id   uuid,
  score        integer check (score between 0 and 100),
  external_ref text,
  created_at   timestamptz not null default now()
);
create index if not exists affiliate_events_recent on public.affiliate_events (affiliate_id, created_at desc);
-- Recording the same thing twice does nothing.
create unique index if not exists affiliate_events_recruiter on public.affiliate_events (affiliate_id, user_id) where kind = 'recruiter_joined';
create unique index if not exists affiliate_events_test on public.affiliate_events (affiliate_id, test_id, kind) where test_id is not null and kind = 'test_created';
create unique index if not exists affiliate_events_attempt on public.affiliate_events (affiliate_id, attempt_id, kind) where attempt_id is not null;

alter table public.affiliates enable row level security;
alter table public.affiliate_secrets enable row level security;
alter table public.affiliate_messages enable row level security;
alter table public.affiliate_events enable row level security;
revoke all on public.affiliates, public.affiliate_secrets, public.affiliate_messages, public.affiliate_events from anon, authenticated;

/* ---------- helpers (not callable from the browser) ---------- */

create or replace function public._my_affiliate() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.affiliates where owner_id = (select auth.uid());
$$;

create or replace function public._clean_origins(p text[]) returns text[]
language plpgsql immutable set search_path = '' as $$
declare o text; res text[] := '{}';
begin
  foreach o in array coalesce(p, '{}') loop
    o := regexp_replace(lower(btrim(o)), '/+$', '');
    if o = '' then continue; end if;
    if o !~ '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$' then
      raise exception 'Use a web address like https://www.example.com, with nothing after the domain';
    end if;
    if not (o = any (res)) then res := res || o; end if;
  end loop;
  if coalesce(array_length(res, 1), 0) > 5 then raise exception 'You can add up to 5 return addresses'; end if;
  return res;
end $$;

create or replace function public._clean_webhook(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare w text := btrim(coalesce(p, ''));
begin
  if w = '' then return ''; end if;
  if w !~* '^https://[^\s]+$' or char_length(w) > 300 then raise exception 'The webhook address must start with https://'; end if;
  return w;
end $$;

create or replace function public._affiliate_slug(p_name text) returns text
language plpgsql set search_path = '' as $$
declare base text; s text; n int := 0;
begin
  base := btrim(regexp_replace(regexp_replace(lower(btrim(coalesce(p_name, ''))), '[''’]', '', 'g'), '[^a-z0-9]+', '-', 'g'), '-');
  base := btrim(left(base, 30), '-');
  if char_length(base) < 3 then base := 'partner'; end if;
  s := base;
  while exists (select 1 from public.affiliates where slug = s) loop n := n + 1; s := base || '-' || n; end loop;
  return s;
end $$;

create or replace function public._new_secret() returns text
language sql volatile set search_path = '' as $$
  select 'jps_live_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;

/* One partner's numbers. Counts only: no names, no emails. */
create or replace function public._affiliate_stats(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'recruiters', (select count(distinct e.user_id) from public.affiliate_events e where e.affiliate_id = p_id and e.kind = 'recruiter_joined'),
    'tests',      (select count(*) from public.affiliate_events e where e.affiliate_id = p_id and e.kind = 'test_created'),
    'started',    (select count(*) from public.affiliate_events e where e.affiliate_id = p_id and e.kind = 'candidate_started'),
    'completed',  (select count(*) from public.affiliate_events e where e.affiliate_id = p_id and e.kind = 'candidate_completed'),
    'passed',     (select count(*) from public.affiliate_events e where e.affiliate_id = p_id and e.kind = 'candidate_passed'),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', to_char(g.d, 'YYYY-MM-DD'),
        'recruiters', (select count(*) from public.affiliate_events e where e.affiliate_id = p_id and e.kind = 'recruiter_joined' and e.created_at::date = g.d::date),
        'candidates', (select count(*) from public.affiliate_events e where e.affiliate_id = p_id and e.kind = 'candidate_started' and e.created_at::date = g.d::date)
      ) order by g.d), '[]'::jsonb)
      from generate_series(current_date - 29, current_date, interval '1 day') as g(d)
    ),
    'recent', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'score', r.score, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
      from (select kind, score, created_at from public.affiliate_events where affiliate_id = p_id order by created_at desc limit 8) r
    )
  );
$$;

/* ---------- for the partner ---------- */

create or replace function public.partner_me() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r jsonb;
begin
  if uid is null then return null; end if;
  select jsonb_build_object(
    'id', a.id, 'status', a.status, 'name', a.name, 'slug', a.slug, 'website', a.website, 'contact_name', a.contact_name,
    'kind', a.kind, 'volume', a.volume, 'return_origins', a.return_origins, 'webhook_url', a.webhook_url,
    'created_at', a.created_at, 'approved_at', a.approved_at,
    'email', (select u.email from auth.users u where u.id = a.owner_id),
    'unread', (select count(*) from public.affiliate_messages m where m.affiliate_id = a.id and m.from_admin and m.read_at is null)
  ) into r from public.affiliates a where a.owner_id = uid;
  return r;
end $$;

create or replace function public.partner_apply(
  p_name text, p_website text, p_contact text, p_kind text, p_volume text, p_origins text[], p_note text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  nm text := btrim(coalesce(p_name, ''));
  site text := btrim(coalesce(p_website, ''));
  a_id uuid;
begin
  if uid is null or exists (select 1 from auth.users u where u.id = uid and u.is_anonymous) then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.affiliates where owner_id = uid) then raise exception 'You have already applied'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'Add your company name'; end if;
  if site <> '' and (site !~* '^https?://[^\s]+$' or char_length(site) > 200) then raise exception 'Your website should start with https://'; end if;
  if p_kind not in ('job_board', 'ats', 'community', 'other') then raise exception 'Pick what best describes you'; end if;
  if p_volume not in ('small', 'medium', 'large') then raise exception 'Pick a size'; end if;

  insert into public.affiliates (owner_id, name, slug, website, contact_name, kind, volume, note, return_origins)
  values (uid, nm, public._affiliate_slug(nm), site, left(btrim(coalesce(p_contact, '')), 80), p_kind, p_volume,
          left(btrim(coalesce(p_note, '')), 1000), public._clean_origins(p_origins))
  returning id into a_id;

  insert into public.affiliate_messages (affiliate_id, from_admin, body)
  values (a_id, true, 'Thanks for applying. We are reviewing your details and will reply here, usually within a day. Once you are approved, your partner code and secret key appear under Integration.');
  return public.partner_me();
end $$;

create or replace function public.partner_update(p_name text, p_website text, p_contact text, p_origins text[], p_webhook text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); nm text := btrim(coalesce(p_name, '')); site text := btrim(coalesce(p_website, ''));
begin
  if aid is null then raise exception 'No partner account'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'Add your company name'; end if;
  if site <> '' and (site !~* '^https?://[^\s]+$' or char_length(site) > 200) then raise exception 'Your website should start with https://'; end if;
  update public.affiliates set name = nm, website = site, contact_name = left(btrim(coalesce(p_contact, '')), 80),
    return_origins = public._clean_origins(p_origins), webhook_url = public._clean_webhook(p_webhook), updated_at = now()
  where id = aid;
  return public.partner_me();
end $$;

create or replace function public.partner_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate();
begin
  if aid is null then raise exception 'No partner account'; end if;
  return public._affiliate_stats(aid);
end $$;

/* The secret is only ever given to an approved partner. */
create or replace function public.partner_secret() returns text
language plpgsql stable security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); s text;
begin
  if aid is null or not exists (select 1 from public.affiliates where id = aid and status = 'active') then return null; end if;
  select secret into s from public.affiliate_secrets where affiliate_id = aid;
  return s;
end $$;

create or replace function public.partner_roll_secret() returns text
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); s text := public._new_secret();
begin
  if aid is null or not exists (select 1 from public.affiliates where id = aid and status = 'active') then raise exception 'Your account is not active'; end if;
  insert into public.affiliate_secrets (affiliate_id, secret) values (aid, s)
  on conflict (affiliate_id) do update set secret = excluded.secret, created_at = now();
  return s;
end $$;

create or replace function public.partner_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate();
begin
  if aid is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from_admin', m.from_admin, 'body', m.body, 'created_at', m.created_at, 'read_at', m.read_at) order by m.created_at)
                   from (select * from public.affiliate_messages where affiliate_id = aid order by created_at desc limit 200) m), '[]'::jsonb);
end $$;

create or replace function public.partner_send(p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); b text := btrim(coalesce(p_body, ''));
begin
  if aid is null then raise exception 'No partner account'; end if;
  if b = '' or char_length(b) > 4000 then raise exception 'Write a message of up to 4000 characters'; end if;
  if (select count(*) from public.affiliate_messages where affiliate_id = aid and not from_admin and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'That is a lot of messages. Please wait a little.';
  end if;
  insert into public.affiliate_messages (affiliate_id, from_admin, body, sent_by) values (aid, false, b, (select auth.uid()));
end $$;

create or replace function public.partner_mark_read() returns void
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate();
begin
  if aid is null then return; end if;
  update public.affiliate_messages set read_at = now() where affiliate_id = aid and from_admin and read_at is null;
end $$;

/* ---------- for us (admin) ---------- */

create or replace function public.admin_affiliates() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'name', a.name, 'slug', a.slug, 'status', a.status, 'kind', a.kind, 'volume', a.volume,
      'contact_name', a.contact_name, 'website', a.website, 'created_at', a.created_at, 'approved_at', a.approved_at,
      'email', (select u.email from auth.users u where u.id = a.owner_id),
      'recruiters', (select count(distinct e.user_id) from public.affiliate_events e where e.affiliate_id = a.id and e.kind = 'recruiter_joined'),
      'candidates', (select count(*) from public.affiliate_events e where e.affiliate_id = a.id and e.kind = 'candidate_started'),
      'unread', (select count(*) from public.affiliate_messages m where m.affiliate_id = a.id and not m.from_admin and m.read_at is null),
      'last_message_at', (select max(m.created_at) from public.affiliate_messages m where m.affiliate_id = a.id)
    ) order by (a.status = 'pending') desc, a.created_at desc)
    from public.affiliates a
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_affiliate_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.affiliates;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select * into a from public.affiliates where id = p_id;
  if not found then raise exception 'Partner not found'; end if;
  return jsonb_build_object(
    'id', a.id, 'name', a.name, 'slug', a.slug, 'status', a.status, 'kind', a.kind, 'volume', a.volume, 'note', a.note,
    'contact_name', a.contact_name, 'website', a.website, 'return_origins', a.return_origins, 'webhook_url', a.webhook_url,
    'created_at', a.created_at, 'approved_at', a.approved_at,
    'email', (select u.email from auth.users u where u.id = a.owner_id),
    'has_secret', exists (select 1 from public.affiliate_secrets s where s.affiliate_id = a.id),
    'stats', public._affiliate_stats(a.id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'from_admin', m.from_admin, 'body', m.body, 'created_at', m.created_at, 'read_at', m.read_at) order by m.created_at)
                          from (select * from public.affiliate_messages where affiliate_id = a.id order by created_at desc limit 200) m), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_set_affiliate_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.affiliates;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  if p_status not in ('pending', 'active', 'suspended') then raise exception 'Unknown status'; end if;
  select * into a from public.affiliates where id = p_id;
  if not found then raise exception 'Partner not found'; end if;
  if p_status = 'active' then
    insert into public.affiliate_secrets (affiliate_id, secret) values (a.id, public._new_secret()) on conflict (affiliate_id) do nothing;
    if a.approved_at is null then
      insert into public.affiliate_messages (affiliate_id, from_admin, body, sent_by) values (a.id, true,
        'You are approved. Your partner code is "' || a.slug || '". Open Integration to see your secret key and add your return addresses.', (select auth.uid()));
    end if;
    update public.affiliates set status = 'active', approved_at = coalesce(approved_at, now()), updated_at = now() where id = a.id;
  else
    update public.affiliates set status = p_status, updated_at = now() where id = a.id;
  end if;
end $$;

create or replace function public.admin_send_affiliate_message(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare b text := btrim(coalesce(p_body, ''));
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  if b = '' or char_length(b) > 4000 then raise exception 'Write a message of up to 4000 characters'; end if;
  if not exists (select 1 from public.affiliates where id = p_id) then raise exception 'Partner not found'; end if;
  insert into public.affiliate_messages (affiliate_id, from_admin, body, sent_by) values (p_id, true, b, (select auth.uid()));
end $$;

create or replace function public.admin_mark_affiliate_read(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  update public.affiliate_messages set read_at = now() where affiliate_id = p_id and not from_admin and read_at is null;
end $$;

/* ---------- for our server only: record something that happened through a partner ---------- */

create or replace function public.record_affiliate_event(
  p_affiliate uuid, p_kind text, p_user uuid default null, p_test uuid default null, p_attempt uuid default null,
  p_score integer default null, p_ref text default null
) returns void
language sql security definer set search_path = '' as $$
  insert into public.affiliate_events (affiliate_id, kind, user_id, test_id, attempt_id, score, external_ref)
  select p_affiliate, p_kind, p_user, p_test, p_attempt, p_score, left(p_ref, 120)
  where exists (select 1 from public.affiliates where id = p_affiliate and status = 'active')
  on conflict do nothing;
$$;

/* ---------- who can call what ---------- */

revoke all on function public._my_affiliate(), public._clean_origins(text[]), public._clean_webhook(text), public._affiliate_slug(text),
  public._new_secret(), public._affiliate_stats(uuid) from public, anon, authenticated;

revoke all on function public.partner_me(), public.partner_apply(text, text, text, text, text, text[], text),
  public.partner_update(text, text, text, text[], text), public.partner_stats(), public.partner_secret(), public.partner_roll_secret(),
  public.partner_inbox(), public.partner_send(text), public.partner_mark_read(),
  public.admin_affiliates(), public.admin_affiliate_detail(uuid), public.admin_set_affiliate_status(uuid, text),
  public.admin_send_affiliate_message(uuid, text), public.admin_mark_affiliate_read(uuid) from public, anon;
grant execute on function public.partner_me(), public.partner_apply(text, text, text, text, text, text[], text),
  public.partner_update(text, text, text, text[], text), public.partner_stats(), public.partner_secret(), public.partner_roll_secret(),
  public.partner_inbox(), public.partner_send(text), public.partner_mark_read(),
  public.admin_affiliates(), public.admin_affiliate_detail(uuid), public.admin_set_affiliate_status(uuid, text),
  public.admin_send_affiliate_message(uuid, text), public.admin_mark_affiliate_read(uuid) to authenticated;

revoke all on function public.record_affiliate_event(uuid, text, uuid, uuid, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.record_affiliate_event(uuid, text, uuid, uuid, uuid, integer, text) to service_role;
