-- Referrals.
--
-- Every account has a code. Someone who signs up with it (or from a link that carries it) is "referred".
--
--   Job seekers   When the referred person finishes their first test, BOTH get 1 week of Plus.
--   Recruiters    The referred recruiter gets 50% off their first month of Pro (one-month payment).
--                 The referrer gets 1 free month of Pro once the referred recruiter has paid for 2 months.
--
-- Rewards are time, not cash. Time is added as a "grant" that sits beside the subscription, so it never uses up the
-- free trial and never touches a card plan that Bachs bills. Someone paying by card keeps their credit until the
-- card plan ends. Each person can earn at most 180 days of referral time per plan.
--
-- Nothing here is writable from the browser. People use the functions at the bottom.

create table if not exists public.referral_codes (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  code        text not null unique check (code ~ '^[A-Z2-9]{8}$'),
  created_at  timestamptz not null default now()
);

create table if not exists public.referrals (
  referee_id          uuid primary key references auth.users (id) on delete cascade,
  referrer_id         uuid not null references auth.users (id) on delete cascade,
  code                text not null,
  created_at          timestamptz not null default now(),
  seeker_rewarded_at  timestamptz,
  paid_months         int not null default 0,
  recruiter_rewarded_at timestamptz,
  check (referee_id <> referrer_id)
);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id);

-- Time earned. applied_at is empty while the credit is waiting (for example behind a card plan).
create table if not exists public.referral_credits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('seeker', 'recruiter')),
  days        int not null check (days between 1 and 90),
  reason      text not null check (reason in ('seeker_welcome', 'seeker_activated', 'recruiter_paid')),
  referee_id  uuid,
  created_at  timestamptz not null default now(),
  applied_at  timestamptz
);
create index if not exists referral_credits_user_idx on public.referral_credits (user_id, role);

-- Time that is switched on: the paid plan, without a subscription row.
create table if not exists public.referral_grants (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('seeker', 'recruiter')),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  credit_id   uuid references public.referral_credits (id) on delete set null
);
create index if not exists referral_grants_user_idx on public.referral_grants (user_id, role, ends_at);

alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;
alter table public.referral_credits enable row level security;
alter table public.referral_grants enable row level security;
revoke all on table public.referral_codes, public.referrals, public.referral_credits, public.referral_grants from anon, authenticated;
-- No policies on purpose: people read and use referrals through the functions below.

-- ---- Entitlement: a subscription OR referral time ----

create or replace function public._sub_entitled(p_user uuid, p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subscriptions s
    where s.user_id = p_user and s.role = p_role
      and (
        (s.status = 'trialing' and coalesce(s.trial_ends_at, '-infinity') > now())
        or (s.status = 'active' and coalesce(s.current_period_end, 'infinity') > now())
        or (s.status = 'past_due' and coalesce(s.current_period_end, '-infinity') + interval '3 days' > now())
        or (s.status = 'canceled' and coalesce(s.current_period_end, '-infinity') > now())
      )
  );
$$;
revoke all on function public._sub_entitled(uuid, text) from public, anon, authenticated;
grant execute on function public._sub_entitled(uuid, text) to service_role;

create or replace function public.is_entitled(p_user uuid, p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public._sub_entitled(p_user, p_role)
      or exists (select 1 from public.referral_grants g
                  where g.user_id = p_user and g.role = p_role and g.starts_at <= now() and g.ends_at > now());
$$;
revoke all on function public.is_entitled(uuid, text) from public, anon, authenticated;
grant execute on function public.is_entitled(uuid, text) to service_role;

-- Referral time on its own is always Pro. Business only comes from a live Business subscription.
create or replace function public._recruiter_tier(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case greatest(
    case coalesce((select plan from public.account_settings where user_id = p_user), 'free')
      when 'business' then 2 when 'pro' then 1 else 0 end,
    case when public.is_entitled(p_user, 'recruiter')
      then case when public._sub_entitled(p_user, 'recruiter')
                 and coalesce((select tier from public.subscriptions where user_id = p_user and role = 'recruiter'), 'pro') = 'business'
                then 2 else 1 end
      else 0 end
  ) when 2 then 'business' when 1 then 'pro' else 'free' end
$$;
revoke all on function public._recruiter_tier(uuid) from public, anon, authenticated;

-- ---- Codes ----

create or replace function public._ref_clean(p_code text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function public._ref_code_for(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare c text; i int; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; bytes bytea;
begin
  select code into c from public.referral_codes where user_id = p_user;
  if c is not null then return c; end if;
  for attempt in 1..20 loop
    bytes := extensions.gen_random_bytes(8);
    c := '';
    for i in 0..7 loop c := c || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1); end loop;
    begin
      insert into public.referral_codes (user_id, code) values (p_user, c) on conflict (user_id) do nothing;
      select code into c from public.referral_codes where user_id = p_user;
      return c;
    exception when unique_violation then null;
    end;
  end loop;
  raise exception 'could not make a code';
end; $$;
revoke all on function public._ref_code_for(uuid) from public, anon, authenticated;

-- ---- Credits and grants ----

-- Switch on any credit that is waiting. A card plan is billed by Bachs, so its credit waits until the card plan ends.
create or replace function public._apply_credits(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare c record; start_at timestamptz;
begin
  if exists (select 1 from public.subscriptions s where s.user_id = p_user and s.role = p_role and s.source = 'card'
             and s.status in ('trialing', 'active', 'past_due')) then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || p_role, 11));
  for c in select * from public.referral_credits where user_id = p_user and role = p_role and applied_at is null order by created_at loop
    -- Start after anything they have already paid for or earned, so no day is lost.
    start_at := greatest(
      now(),
      coalesce((select max(ends_at) from public.referral_grants where user_id = p_user and role = p_role), now()),
      coalesce((select case when s.status in ('active', 'canceled') then s.current_period_end
                            when s.status = 'trialing' then s.trial_ends_at end
                  from public.subscriptions s where s.user_id = p_user and s.role = p_role), now()));
    insert into public.referral_grants (user_id, role, starts_at, ends_at, credit_id)
    values (p_user, p_role, start_at, start_at + make_interval(days => c.days), c.id);
    update public.referral_credits set applied_at = now() where id = c.id;
  end loop;
end; $$;
revoke all on function public._apply_credits(uuid, text) from public, anon, authenticated;

-- Give someone time. Earning stops at 180 days per plan. The welcome week for the referred person is not counted.
create or replace function public._grant_credit(p_user uuid, p_role text, p_days int, p_reason text, p_referee uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare earned int;
begin
  if p_reason <> 'seeker_welcome' then
    select coalesce(sum(days), 0) into earned from public.referral_credits
     where user_id = p_user and role = p_role and reason in ('seeker_activated', 'recruiter_paid');
    if earned + p_days > 180 then return false; end if;
  end if;
  insert into public.referral_credits (user_id, role, days, reason, referee_id) values (p_user, p_role, p_days, p_reason, p_referee);
  perform public._apply_credits(p_user, p_role);
  return true;
end; $$;
revoke all on function public._grant_credit(uuid, text, int, text, uuid) from public, anon, authenticated;

-- ---- Job seekers: the first finished test ----

create or replace function public._referral_on_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r public.referrals; confirmed boolean;
begin
  if new.user_id is null or old.status <> 'in_progress' or new.status <> 'submitted' then return new; end if;
  -- A real attempt, not a click through: at least a minute between start and finish.
  if new.submitted_at is null or new.started_at is null or new.submitted_at - new.started_at < interval '60 seconds' then return new; end if;
  select * into r from public.referrals where referee_id = new.user_id and seeker_rewarded_at is null for update;
  if not found then return new; end if;
  select email_confirmed_at is not null into confirmed from auth.users where id = new.user_id;
  if not coalesce(confirmed, false) then return new; end if;
  update public.referrals set seeker_rewarded_at = now() where referee_id = r.referee_id;
  perform public._grant_credit(r.referee_id, 'seeker', 7, 'seeker_welcome', r.referee_id);
  perform public._grant_credit(r.referrer_id, 'seeker', 7, 'seeker_activated', r.referee_id);
  return new;
end; $$;
drop trigger if exists referral_on_attempt on public.test_attempts;
create trigger referral_on_attempt after update of status on public.test_attempts for each row execute function public._referral_on_attempt();
revoke all on function public._referral_on_attempt() from public, anon, authenticated;

-- ---- Recruiters: payments ----

-- Called after a payment is recorded. The referred recruiter's first two paid months earn the referrer a free month of Pro.
create or replace function public._referral_on_payment(p_user uuid, p_role text, p_months int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.referrals;
begin
  if p_role <> 'recruiter' then return; end if;
  update public.referrals set paid_months = paid_months + p_months where referee_id = p_user returning * into r;
  if not found then return; end if;
  if r.paid_months >= 2 and r.recruiter_rewarded_at is null then
    update public.referrals set recruiter_rewarded_at = now() where referee_id = p_user;
    perform public._grant_credit(r.referrer_id, 'recruiter', 30, 'recruiter_paid', p_user);
  end if;
end; $$;
revoke all on function public._referral_on_payment(uuid, text, int) from public, anon, authenticated;

-- The referred recruiter's discount: 50% off the first one-month Pro payment. Service role only (the API prices the checkout).
create or replace function public.referral_discount(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select case when exists (
           select 1 from public.referrals r
            where r.referee_id = p_user and r.paid_months = 0
              and not exists (select 1 from public.subscriptions s where s.user_id = p_user and s.role = 'recruiter'))
         then 50 else 0 end
$$;
revoke all on function public.referral_discount(uuid) from public, anon, authenticated;
grant execute on function public.referral_discount(uuid) to service_role;

-- A payment now also counts toward a referral, and waiting credit is switched on. Same as before otherwise.
create or replace function public.grant_prepaid(p_user uuid, p_role text, p_months integer, p_checkout text, p_customer text, p_currency text default 'NGN', p_tier text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  cur public.subscriptions;
  base timestamptz;
  want text := case when p_role = 'recruiter' then coalesce(p_tier, 'business') else null end;
  final_tier text;
begin
  if p_role not in ('seeker', 'recruiter') or p_months not in (1, 3, 12) or p_currency not in ('NGN', 'USD', 'GBP')
     or (want is not null and want not in ('pro', 'business')) then raise exception 'bad plan'; end if;
  insert into public.billing_events (event_id, kind) values (p_checkout, 'prepaid') on conflict do nothing;
  if not found then return 'already-applied'; end if;

  select * into cur from public.subscriptions where user_id = p_user and role = p_role for update;
  base := greatest(now(), case when cur.status in ('active', 'canceled') then coalesce(cur.current_period_end, now()) else now() end);
  final_tier := case when want is not null and cur.tier = 'business' and public._sub_entitled(p_user, p_role) then 'business' else want end;

  insert into public.subscriptions (user_id, role, source, status, currency, current_period_end, bachs_customer_id, tier)
  values (p_user, p_role, 'prepaid', 'active', p_currency, base + make_interval(months => p_months), p_customer, final_tier)
  on conflict (user_id, role) do update set
    source = case when public.subscriptions.source = 'card' and public.subscriptions.status in ('trialing', 'active', 'past_due')
                  then public.subscriptions.source else 'prepaid' end,
    status = 'active',
    currency = case when public.subscriptions.source = 'card' and public.subscriptions.status in ('trialing', 'active', 'past_due')
                    then public.subscriptions.currency else p_currency end,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = false,
    bachs_customer_id = coalesce(excluded.bachs_customer_id, public.subscriptions.bachs_customer_id),
    tier = excluded.tier,
    updated_at = now();

  perform public._referral_on_payment(p_user, p_role, p_months);
  perform public._apply_credits(p_user, p_role);
  return 'applied';
end; $$;
revoke all on function public.grant_prepaid(uuid, text, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.grant_prepaid(uuid, text, integer, text, text, text, text) to service_role;

-- ---- What people use ----

-- Is this a real code? Used on the sign-up form, so it only ever says yes or no.
create or replace function public.referral_preview(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.referral_codes where code = public._ref_clean(p_code))
$$;
revoke all on function public.referral_preview(text) from public;
grant execute on function public.referral_preview(text) to anon, authenticated;

-- Use someone's code. Once per account, in the first 7 days, before any payment.
-- Returns: ok, invalid, self, already, late
create or replace function public.claim_referral(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); refr uuid; made timestamptz; c text := public._ref_clean(p_code);
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.referrals where referee_id = uid) then return 'already'; end if;
  select user_id into refr from public.referral_codes where code = c;
  if refr is null then return 'invalid'; end if;
  if refr = uid then return 'self'; end if;
  select created_at into made from auth.users where id = uid;
  if made is null or made < now() - interval '7 days'
     or exists (select 1 from public.subscriptions s where s.user_id = uid and s.source in ('card', 'prepaid')) then
    return 'late';
  end if;
  insert into public.referrals (referee_id, referrer_id, code) values (uid, refr, c) on conflict do nothing;
  return 'ok';
end; $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- The Refer and earn page. Makes the person's code the first time.
create or replace function public.my_referral() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); code text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  code := public._ref_code_for(uid);
  perform public._apply_credits(uid, 'seeker');
  perform public._apply_credits(uid, 'recruiter');
  return jsonb_build_object(
    'code', code,
    'invited', (select count(*) from public.referrals where referrer_id = uid),
    'seekers_active', (select count(*) from public.referrals where referrer_id = uid and seeker_rewarded_at is not null),
    'recruiters_paid', (select count(*) from public.referrals where referrer_id = uid and recruiter_rewarded_at is not null),
    'earned_days', jsonb_build_object(
      'seeker', (select coalesce(sum(days), 0) from public.referral_credits where user_id = uid and role = 'seeker' and reason = 'seeker_activated'),
      'recruiter', (select coalesce(sum(days), 0) from public.referral_credits where user_id = uid and role = 'recruiter' and reason = 'recruiter_paid')),
    'waiting_days', jsonb_build_object(
      'seeker', (select coalesce(sum(days), 0) from public.referral_credits where user_id = uid and role = 'seeker' and applied_at is null),
      'recruiter', (select coalesce(sum(days), 0) from public.referral_credits where user_id = uid and role = 'recruiter' and applied_at is null)),
    'active_until', jsonb_build_object(
      'seeker', (select max(ends_at) from public.referral_grants where user_id = uid and role = 'seeker' and ends_at > now()),
      'recruiter', (select max(ends_at) from public.referral_grants where user_id = uid and role = 'recruiter' and ends_at > now())),
    'referred', exists (select 1 from public.referrals where referee_id = uid),
    'welcome_pending', exists (select 1 from public.referrals where referee_id = uid and seeker_rewarded_at is null),
    'discount_percent', public.referral_discount(uid),
    'cap_days', 180
  );
end; $$;
revoke all on function public.my_referral() from public, anon;
grant execute on function public.my_referral() to authenticated;
