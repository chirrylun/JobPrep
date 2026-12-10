-- Partner launch links, the pass check, and result webhooks.
--
-- Everything a partner sends us is signed with their secret key (HMAC-SHA256, hex), so nobody can change a job
-- title, an email, a return address or an applicant id on the way. Signed text is the fields joined with newlines:
--   launch (recruiter setup):  launch \n slug \n job_ref \n job_title \n category \n email \n return_url \n ts
--   apply (applicant test):    apply  \n slug \n job_ref \n applicant \n return_url \n ts
-- ts is unix seconds and must be within 2 hours of now. return_url must be on one of the partner's allowed websites.
-- What we send back is a token: base64url(json) + "." + hex hmac of that base64url text, using the same secret.

create table if not exists public.affiliate_jobs (
  id           uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  job_ref      text not null check (char_length(job_ref) between 1 and 120),
  job_title    text not null default '' check (char_length(job_title) <= 200),
  test_id      uuid references public.tests (id) on delete set null,
  owner_id     uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (affiliate_id, job_ref)
);
create index if not exists affiliate_jobs_test on public.affiliate_jobs (test_id);

create table if not exists public.affiliate_attempts (
  attempt_id   uuid primary key references public.test_attempts (id) on delete cascade,
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  job_ref      text not null,
  applicant    text not null check (char_length(applicant) between 1 and 120),
  return_url   text not null,
  created_at   timestamptz not null default now()
);

create table if not exists public.affiliate_webhooks (
  id           bigint generated always as identity primary key,
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  attempt_id   uuid not null unique references public.test_attempts (id) on delete cascade,
  payload      jsonb not null,
  tries        int not null default 0,
  next_at      timestamptz not null default now(),
  delivered_at timestamptz,
  last_error   text,
  created_at   timestamptz not null default now()
);
create index if not exists affiliate_webhooks_due on public.affiliate_webhooks (next_at) where delivered_at is null;

alter table public.affiliate_jobs enable row level security;
alter table public.affiliate_attempts enable row level security;
alter table public.affiliate_webhooks enable row level security;

/* ---------- signing helpers (never callable from the browser) ---------- */

create or replace function public._hmac_hex(p_secret text, p_msg text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.hmac(convert_to(p_msg, 'utf8'), convert_to(p_secret, 'utf8'), 'sha256'), 'hex');
$$;

/* Returns the partner's id when the signature is right and the time is fresh. Otherwise one plain error. */
create or replace function public._verify_partner(p_slug text, p_msg text, p_sig text, p_ts bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.affiliates%rowtype; s text;
begin
  select * into a from public.affiliates where slug = lower(left(btrim(coalesce(p_slug, '')), 40)) and status = 'active';
  if a.id is null then raise exception 'This link is not valid'; end if;
  select secret into s from public.affiliate_secrets where affiliate_id = a.id;
  if s is null or abs(extract(epoch from now()) - coalesce(p_ts, 0)) > 7200
     or lower(coalesce(p_sig, '')) <> public._hmac_hex(s, p_msg) then
    raise exception 'This link is not valid or has expired';
  end if;
  return a.id;
end; $$;

create or replace function public._origin_allowed(p_affiliate uuid, p_url text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public._site_origin(p_url) = any (return_origins), false) from public.affiliates where id = p_affiliate;
$$;

create or replace function public._launch_msg(p_slug text, p_job text, p_title text, p_cat text, p_email text, p_return text, p_ts bigint) returns text
language sql immutable set search_path = '' as $$
  select concat_ws(E'\n', 'launch', lower(btrim(p_slug)), coalesce(p_job, ''), coalesce(p_title, ''), coalesce(p_cat, ''), coalesce(p_email, ''), coalesce(p_return, ''), p_ts::text);
$$;
create or replace function public._apply_msg(p_slug text, p_job text, p_applicant text, p_return text, p_ts bigint) returns text
language sql immutable set search_path = '' as $$
  select concat_ws(E'\n', 'apply', lower(btrim(p_slug)), coalesce(p_job, ''), coalesce(p_applicant, ''), coalesce(p_return, ''), p_ts::text);
$$;
revoke all on function public._hmac_hex(text, text), public._verify_partner(text, text, text, bigint), public._origin_allowed(uuid, text),
  public._launch_msg(text, text, text, text, text, text, bigint), public._apply_msg(text, text, text, text, bigint) from public, anon, authenticated;

/* ---------- recruiter setup ---------- */

/* The setup popup calls this first, before anyone signs in. It says who is asking and what the job is. */
create or replace function public.partner_launch_check(
  p_slug text, p_job_ref text, p_title text, p_category text, p_email text, p_return text, p_ts bigint, p_sig text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a uuid; r jsonb;
begin
  a := public._verify_partner(p_slug, public._launch_msg(p_slug, p_job_ref, p_title, p_category, p_email, p_return, p_ts), p_sig, p_ts);
  if not public._origin_allowed(a, p_return) then raise exception 'This link is not valid'; end if;
  select jsonb_build_object('partner', name, 'slug', slug, 'job_ref', p_job_ref, 'title', p_title, 'category', p_category, 'email', p_email, 'return_url', p_return)
    into r from public.affiliates where id = a;
  return r;
end; $$;

/* After the recruiter has made a test, tie it to the partner's job. Also counts the recruiter as coming from the partner. */
create or replace function public.partner_link_job(
  p_slug text, p_job_ref text, p_title text, p_category text, p_email text, p_return text, p_ts bigint, p_sig text, p_test uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a uuid; t public.tests%rowtype;
begin
  if uid is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then raise exception 'Sign in first'; end if;
  a := public._verify_partner(p_slug, public._launch_msg(p_slug, p_job_ref, p_title, p_category, p_email, p_return, p_ts), p_sig, p_ts);
  if not public._origin_allowed(a, p_return) then raise exception 'This link is not valid'; end if;
  select * into t from public.tests where id = p_test and owner_id = uid;
  if t.id is null then raise exception 'Test not found'; end if;
  insert into public.affiliate_jobs (affiliate_id, job_ref, job_title, test_id, owner_id)
  values (a, left(p_job_ref, 120), left(coalesce(p_title, ''), 200), t.id, uid)
  on conflict (affiliate_id, job_ref) do update set test_id = excluded.test_id, owner_id = excluded.owner_id, job_title = excluded.job_title;
  insert into public.affiliate_referrals (user_id, affiliate_id) values (uid, a) on conflict (user_id) do nothing;
  if found then perform public.record_affiliate_event(a, 'recruiter_joined', uid); end if;
  perform public.record_affiliate_event(a, 'test_created', uid, t.id);
  return jsonb_build_object('slug', t.slug, 'test', t.id, 'title', t.title);
end; $$;

/* ---------- applicant ---------- */

/* The applicant came from the partner's job page. Tie this attempt to that job and applicant. */
create or replace function public.partner_bind_attempt(
  p_attempt uuid, p_slug text, p_job_ref text, p_applicant text, p_return text, p_ts bigint, p_sig text
) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a uuid; at public.test_attempts%rowtype;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  a := public._verify_partner(p_slug, public._apply_msg(p_slug, p_job_ref, p_applicant, p_return, p_ts), p_sig, p_ts);
  if not public._origin_allowed(a, p_return) then raise exception 'This link is not valid'; end if;
  select * into at from public.test_attempts where id = p_attempt and user_id = uid;
  if at.id is null then raise exception 'Test not found'; end if;
  if not exists (select 1 from public.affiliate_jobs j where j.affiliate_id = a and j.job_ref = p_job_ref and j.test_id = at.test_id) then
    raise exception 'This test is not for that job';
  end if;
  insert into public.affiliate_attempts (attempt_id, affiliate_id, job_ref, applicant, return_url)
  values (p_attempt, a, p_job_ref, left(p_applicant, 120), p_return) on conflict do nothing;
end; $$;

create or replace function public._result_payload(p_attempt uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'v', 1, 'event', 'test.completed', 'partner', af.slug, 'job', x.job_ref, 'applicant', x.applicant, 'attempt', a.id,
    'passed', a.passed, 'score', round(a.percent)::int, 'review_pending', a.passed is null,
    'finished_at', a.submitted_at)
  from public.affiliate_attempts x
  join public.test_attempts a on a.id = x.attempt_id
  join public.affiliates af on af.id = x.affiliate_id
  where x.attempt_id = p_attempt and a.status = 'submitted';
$$;

/* What the finished applicant carries back to the partner's job page: where to go and a signed result. */
create or replace function public.partner_result(p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); x public.affiliate_attempts%rowtype; pay jsonb; b64 text; s text; nm text;
begin
  select x2.* into x from public.affiliate_attempts x2 join public.test_attempts a on a.id = x2.attempt_id where x2.attempt_id = p_attempt and a.user_id = uid;
  if x.attempt_id is null then return null; end if;
  pay := public._result_payload(p_attempt);
  if pay is null then return null; end if;
  select secret into s from public.affiliate_secrets where affiliate_id = x.affiliate_id;
  select name into nm from public.affiliates where id = x.affiliate_id;
  pay := pay || jsonb_build_object('iat', extract(epoch from now())::bigint, 'exp', (extract(epoch from now()) + 86400)::bigint);
  b64 := translate(encode(convert_to(pay::text, 'utf8'), 'base64'), '+/=' || E'\n', '-_');
  return jsonb_build_object('partner', nm, 'return_url', x.return_url, 'passed', pay -> 'passed', 'score', pay -> 'score',
                            'token', b64 || '.' || public._hmac_hex(s, b64));
end; $$;

/* ---------- result webhooks: queued here, sent by our server ---------- */

create or replace function public._affiliate_queue_webhook() returns trigger
language plpgsql security definer set search_path = '' as $$
declare x public.affiliate_attempts%rowtype; pay jsonb;
begin
  if not (old.status = 'in_progress' and new.status = 'submitted') then return new; end if;
  select * into x from public.affiliate_attempts where attempt_id = new.id;
  if x.attempt_id is null then return new; end if;
  if not exists (select 1 from public.affiliates where id = x.affiliate_id and webhook_url <> '') then return new; end if;
  pay := public._result_payload(new.id);
  if pay is not null then
    insert into public.affiliate_webhooks (affiliate_id, attempt_id, payload) values (x.affiliate_id, new.id, pay) on conflict do nothing;
  end if;
  return new;
end; $$;
drop trigger if exists affiliate_queue_webhook on public.test_attempts;
create trigger affiliate_queue_webhook after update of status on public.test_attempts for each row execute function public._affiliate_queue_webhook();

/* Our server takes a few due deliveries at a time. They are held for 5 minutes so two workers never send the same one. */
create or replace function public.claim_partner_webhooks(p_limit int default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  with due as (
    select w.id from public.affiliate_webhooks w
    where w.delivered_at is null and w.tries < 8 and w.next_at <= now()
    order by w.next_at limit greatest(1, least(p_limit, 50)) for update skip locked
  ), held as (
    update public.affiliate_webhooks w set next_at = now() + interval '5 minutes' from due where w.id = due.id returning w.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'payload', h.payload, 'url', af.webhook_url, 'secret', s.secret)), '[]'::jsonb)
    into r
  from held h join public.affiliates af on af.id = h.affiliate_id join public.affiliate_secrets s on s.affiliate_id = h.affiliate_id
  where af.webhook_url <> '' and af.status = 'active';
  return r;
end; $$;

create or replace function public.finish_partner_webhook(p_id bigint, p_ok boolean, p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update public.affiliate_webhooks set
    delivered_at = case when p_ok then now() end,
    tries = tries + case when p_ok then 0 else 1 end,
    last_error = case when p_ok then null else left(p_error, 300) end,
    next_at = now() + make_interval(mins => power(2, least(tries + 1, 10))::int)
  where id = p_id;
$$;

/* ---------- who can call what ---------- */
revoke all on function public.partner_launch_check(text, text, text, text, text, text, bigint, text) from public;
grant execute on function public.partner_launch_check(text, text, text, text, text, text, bigint, text) to anon, authenticated;
revoke all on function public.partner_link_job(text, text, text, text, text, text, bigint, text, uuid),
  public.partner_bind_attempt(uuid, text, text, text, text, bigint, text), public.partner_result(uuid) from public, anon;
grant execute on function public.partner_link_job(text, text, text, text, text, text, bigint, text, uuid),
  public.partner_bind_attempt(uuid, text, text, text, text, bigint, text), public.partner_result(uuid) to authenticated;
revoke all on function public._result_payload(uuid), public._affiliate_queue_webhook() from public, anon, authenticated;
revoke all on function public.claim_partner_webhooks(int), public.finish_partner_webhook(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.claim_partner_webhooks(int), public.finish_partner_webhook(bigint, boolean, text) to service_role;
