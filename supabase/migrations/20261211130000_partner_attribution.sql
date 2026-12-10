-- Partner attribution: who came through which partner, and the numbers that follow from it.
--
-- A recruiter who arrives through a partner's link is tied to that partner the first time only.
-- From then on the dashboard fills in by itself:
--   test created                 -> by a referred recruiter
--   candidate started / finished -> on a test owned by a referred recruiter
-- Counts only. No names or emails ever reach the partner.

create table if not exists public.affiliate_referrals (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists affiliate_referrals_affiliate on public.affiliate_referrals (affiliate_id);
alter table public.affiliate_referrals enable row level security; -- no policies: only the functions below touch it

/* The signed-in person arrived through a partner's link. First touch wins, and later links change nothing. */
create or replace function public.claim_partner_ref(p_slug text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a uuid;
begin
  if uid is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then return; end if;
  select id into a from public.affiliates where slug = lower(left(trim(coalesce(p_slug, '')), 40)) and status = 'active';
  if a is null then return; end if;
  insert into public.affiliate_referrals (user_id, affiliate_id) values (uid, a) on conflict (user_id) do nothing;
  if found then
    perform public.record_affiliate_event(a, 'recruiter_joined', uid);
  end if;
end; $$;
revoke all on function public.claim_partner_ref(text) from public, anon;
grant execute on function public.claim_partner_ref(text) to authenticated;

create or replace function public._referrer_of(p_user uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select affiliate_id from public.affiliate_referrals where user_id = p_user;
$$;
revoke all on function public._referrer_of(uuid) from public, anon, authenticated;

/* A referred recruiter made a test. */
create or replace function public._affiliate_on_test() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a uuid := public._referrer_of(new.owner_id);
begin
  if a is not null then perform public.record_affiliate_event(a, 'test_created', new.owner_id, new.id); end if;
  return new;
end; $$;
drop trigger if exists affiliate_on_test on public.tests;
create trigger affiliate_on_test after insert on public.tests for each row execute function public._affiliate_on_test();

/* Someone started, or finished, a test owned by a referred recruiter. */
create or replace function public._affiliate_on_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a uuid; owner uuid;
begin
  if new.test_id is null then return new; end if;
  select owner_id into owner from public.tests where id = new.test_id;
  a := public._referrer_of(owner);
  if a is null then return new; end if;
  if tg_op = 'INSERT' then
    perform public.record_affiliate_event(a, 'candidate_started', new.user_id, new.test_id, new.id);
  elsif old.status = 'in_progress' and new.status = 'submitted' then
    perform public.record_affiliate_event(a, 'candidate_completed', new.user_id, new.test_id, new.id, round(new.percent)::int);
    if new.passed then perform public.record_affiliate_event(a, 'candidate_passed', new.user_id, new.test_id, new.id, round(new.percent)::int); end if;
  end if;
  return new;
end; $$;
drop trigger if exists affiliate_on_attempt_insert on public.test_attempts;
create trigger affiliate_on_attempt_insert after insert on public.test_attempts for each row execute function public._affiliate_on_attempt();
drop trigger if exists affiliate_on_attempt_update on public.test_attempts;
create trigger affiliate_on_attempt_update after update of status on public.test_attempts for each row execute function public._affiliate_on_attempt();
revoke all on function public._affiliate_on_test(), public._affiliate_on_attempt() from public, anon, authenticated;
