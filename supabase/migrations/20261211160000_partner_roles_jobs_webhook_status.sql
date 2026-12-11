-- Partner extras: category to role mapping, a jobs table for the dashboard, and webhook status with a test ping.

create table if not exists public.affiliate_roles (
  id           uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  category     text not null check (char_length(btrim(category)) between 1 and 80),
  track        text not null default '' check (track in ('', 'frontend', 'backend', 'data-analyst')),
  level        text not null default '' check (level in ('', 'entry', 'junior', 'mid', 'senior', 'lead')),
  created_at   timestamptz not null default now()
);
create unique index if not exists affiliate_roles_category on public.affiliate_roles (affiliate_id, lower(btrim(category)));
alter table public.affiliate_roles enable row level security;

create or replace function public.partner_roles() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate();
begin
  if aid is null then raise exception 'No partner account'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('category', category, 'track', track, 'level', level) order by category)
                   from public.affiliate_roles where affiliate_id = aid), '[]'::jsonb);
end; $$;

/* Replaces the whole list. Rows with no category are ignored. */
create or replace function public.partner_set_roles(p_roles jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); r jsonb;
begin
  if aid is null then raise exception 'No partner account'; end if;
  if jsonb_typeof(coalesce(p_roles, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_roles, '[]'::jsonb)) > 200 then raise exception 'Too many categories'; end if;
  delete from public.affiliate_roles where affiliate_id = aid;
  for r in select value from jsonb_array_elements(coalesce(p_roles, '[]'::jsonb)) loop
    if btrim(coalesce(r ->> 'category', '')) = '' then continue; end if;
    insert into public.affiliate_roles (affiliate_id, category, track, level)
    values (aid, left(btrim(r ->> 'category'), 80), coalesce(r ->> 'track', ''), coalesce(r ->> 'level', ''))
    on conflict (affiliate_id, lower(btrim(category))) do update set track = excluded.track, level = excluded.level;
  end loop;
  return public.partner_roles();
end; $$;

/* The launch check now also says which role and level the partner mapped the job's category to. */
create or replace function public.partner_launch_check(
  p_slug text, p_job_ref text, p_title text, p_category text, p_email text, p_return text, p_ts bigint, p_sig text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid; r jsonb; m record;
begin
  a := public._verify_partner(p_slug, public._launch_msg(p_slug, p_job_ref, p_title, p_category, p_email, p_return, p_ts), p_sig, p_ts);
  if not public._origin_allowed(a, p_return) then raise exception 'This link is not valid'; end if;
  select track, level into m from public.affiliate_roles where affiliate_id = a and lower(btrim(category)) = lower(btrim(coalesce(p_category, '')));
  select jsonb_build_object('partner', name, 'slug', slug, 'job_ref', p_job_ref, 'title', p_title, 'category', p_category, 'email', p_email,
                            'return_url', p_return, 'track', coalesce(m.track, ''), 'level', coalesce(m.level, ''))
    into r from public.affiliates where id = a;
  return r;
end; $$;

/* Jobs that use a JobsPrep test, with counts. Never names or emails. */
create or replace function public.partner_jobs() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate();
begin
  if aid is null then raise exception 'No partner account'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(j)::jsonb order by j.created_at desc) from (
      select aj.job_ref, aj.job_title, aj.created_at, (aj.test_id is not null) as has_test,
             count(x.attempt_id) as started,
             count(*) filter (where a.status = 'submitted') as completed,
             count(*) filter (where a.passed) as passed
      from public.affiliate_jobs aj
      left join public.affiliate_attempts x on x.affiliate_id = aj.affiliate_id and x.job_ref = aj.job_ref
      left join public.test_attempts a on a.id = x.attempt_id
      where aj.affiliate_id = aid
      group by aj.id order by aj.created_at desc limit 100
    ) j), '[]'::jsonb);
end; $$;

/* A test message can be queued without a real applicant, so the attempt link becomes optional. */
alter table public.affiliate_webhooks alter column attempt_id drop not null;

create or replace function public.partner_webhook_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); last_row record;
begin
  if aid is null then raise exception 'No partner account'; end if;
  select payload ->> 'event' as event, delivered_at, tries, last_error, created_at into last_row
    from public.affiliate_webhooks where affiliate_id = aid order by created_at desc limit 1;
  return jsonb_build_object(
    'delivered', (select count(*) from public.affiliate_webhooks where affiliate_id = aid and delivered_at is not null),
    'waiting',   (select count(*) from public.affiliate_webhooks where affiliate_id = aid and delivered_at is null and tries < 8),
    'failed',    (select count(*) from public.affiliate_webhooks where affiliate_id = aid and delivered_at is null and tries >= 8),
    'last', case when last_row.created_at is null then null else jsonb_build_object(
      'event', last_row.event, 'at', last_row.created_at, 'ok', last_row.delivered_at is not null, 'tries', last_row.tries, 'error', last_row.last_error) end);
end; $$;

create or replace function public.partner_send_test_webhook() returns void
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); a public.affiliates%rowtype;
begin
  if aid is null then raise exception 'No partner account'; end if;
  select * into a from public.affiliates where id = aid;
  if a.status <> 'active' then raise exception 'Your account is paused'; end if;
  if coalesce(a.webhook_url, '') = '' then raise exception 'Add your webhook address first'; end if;
  if exists (select 1 from public.affiliate_webhooks where affiliate_id = aid and payload ->> 'event' = 'ping' and created_at > now() - interval '15 seconds') then
    raise exception 'Wait a few seconds before sending another';
  end if;
  insert into public.affiliate_webhooks (affiliate_id, payload)
  values (aid, jsonb_build_object('v', 1, 'event', 'ping', 'partner', a.slug, 'sent_at', now()));
end; $$;

revoke all on function public.partner_roles(), public.partner_set_roles(jsonb), public.partner_jobs(), public.partner_webhook_status(), public.partner_send_test_webhook() from public, anon;
grant execute on function public.partner_roles(), public.partner_set_roles(jsonb), public.partner_jobs(), public.partner_webhook_status(), public.partner_send_test_webhook() to authenticated;
revoke all on function public.partner_launch_check(text, text, text, text, text, text, bigint, text) from public;
grant execute on function public.partner_launch_check(text, text, text, text, text, text, bigint, text) to anon, authenticated;
