-- Share a result, or challenge someone to beat it.
-- A share belongs to one finished attempt. The public page and the picture only ever show the first name (or whatever
-- the person typed), the score and the test title. Real tests can only be shared when the recruiter has listed them.

create table if not exists public.shares (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,
  user_id      uuid not null references auth.users (id) on delete cascade,
  attempt_id   uuid not null unique references public.test_attempts (id) on delete cascade,
  display_name text not null default '',
  percent      smallint not null check (percent between 0 and 100),
  created_at   timestamptz not null default now()
);
create index if not exists shares_user_idx on public.shares (user_id);
alter table public.shares enable row level security;
revoke all on table public.shares from anon, authenticated;

create table if not exists public.share_plays (
  share_id   uuid not null references public.shares (id) on delete cascade,
  attempt_id uuid not null unique references public.test_attempts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (share_id, attempt_id)
);
alter table public.share_plays enable row level security;
revoke all on table public.share_plays from anon, authenticated;

create or replace function public._share_info(s public.shares) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a public.test_attempts; t public.tests; tpl public.test_templates; open boolean := false; diff int; q int := 0;
        slug text; company text; plays int; beaten int;
begin
  select * into a from public.test_attempts where id = s.attempt_id;
  if a.test_id is not null then
    select * into t from public.tests where id = a.test_id;
    open := coalesce(t.listed and t.status = 'published' and t.slug is not null, false);
    diff := public._test_difficulty(a.test_id);
    slug := t.slug;
    select count(*) into q from public.test_items i where i.test_id = a.test_id and i.snapshot ->> 'kind' <> 'code';
    select nullif(trim(coalesce(r.answers ->> 'company', '')), '') into company from public.account_roles r where r.user_id = t.owner_id and r.role = 'recruiter';
  else
    select * into tpl from public.test_templates where id = a.template_id;
    open := coalesce(tpl.status = 'published' and tpl.mode = 'practice', false);
    diff := public._template_difficulty(tpl.blueprint, tpl.track, tpl.level);
    select coalesce(sum((sl ->> 'count')::int), 0) into q
      from jsonb_array_elements(coalesce(tpl.blueprint -> 'sections', '[]'::jsonb)) sec, jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb)) sl;
  end if;
  select count(*), count(*) filter (where pa.status = 'submitted' and pa.percent > s.percent) into plays, beaten
    from public.share_plays p join public.test_attempts pa on pa.id = p.attempt_id where p.share_id = s.id;
  return jsonb_build_object('code', s.code, 'name', s.display_name, 'percent', s.percent, 'title', a.title, 'mode', a.mode,
    'track', a.track, 'level', a.level, 'minutes', a.duration_minutes, 'difficulty', diff, 'questions', q, 'company', company,
    'slug', slug, 'template_id', case when a.test_id is null then a.template_id end, 'open', open, 'plays', plays, 'beaten', beaten);
end $$;
revoke all on function public._share_info(public.shares) from public, anon, authenticated;

-- Anyone with the code can see the card (this is what the landing page and the picture are drawn from).
create or replace function public.share_preview(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.shares;
begin
  select * into s from public.shares where code = lower(p_code);
  if not found then return null; end if;
  return public._share_info(s);
end $$;
revoke all on function public.share_preview(text) from public;
grant execute on function public.share_preview(text) to anon, authenticated;

-- Make (or update) the share for one of my finished attempts.
create or replace function public.create_share(p_attempt uuid, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); a public.test_attempts; s public.shares; nm text; c text; tries int := 0; ok boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then raise exception 'not your attempt'; end if;
  if a.status <> 'submitted' or a.percent is null then raise exception 'finish the test first'; end if;
  if a.test_id is not null then
    select (t.listed and t.status = 'published' and t.slug is not null) into ok from public.tests t where t.id = a.test_id;
  else
    select (tpl.status = 'published' and tpl.mode = 'practice') into ok from public.test_templates tpl where tpl.id = a.template_id;
  end if;
  if not coalesce(ok, false) then raise exception 'not shareable'; end if;

  nm := left(trim(regexp_replace(coalesce(p_name, ''), '[\r\n\t<>]+', ' ', 'g')), 24);
  select * into s from public.shares where attempt_id = p_attempt;
  if found then
    update public.shares set display_name = nm where id = s.id returning * into s;
  else
    loop
      c := substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      begin
        insert into public.shares (code, user_id, attempt_id, display_name, percent) values (c, uid, p_attempt, nm, a.percent) returning * into s;
        exit;
      exception when unique_violation then
        tries := tries + 1;
        if tries > 5 then raise; end if;
      end;
    end loop;
  end if;
  return public._share_info(s);
end $$;
revoke all on function public.create_share(uuid, text) from public, anon;
grant execute on function public.create_share(uuid, text) to authenticated;

-- The share I already made for an attempt, with how many people took it and how many beat me.
create or replace function public.get_share(p_attempt uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.shares;
begin
  select * into s from public.shares where attempt_id = p_attempt and user_id = (select auth.uid());
  if not found then return null; end if;
  return public._share_info(s);
end $$;
revoke all on function public.get_share(uuid) from public, anon;
grant execute on function public.get_share(uuid) to authenticated;

-- Someone started the same test from a share link.
create or replace function public.join_challenge(p_code text, p_attempt uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); s public.shares; sa public.test_attempts; a public.test_attempts;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into s from public.shares where code = lower(p_code);
  if not found or s.user_id = uid then return; end if;
  select * into sa from public.test_attempts where id = s.attempt_id;
  select * into a from public.test_attempts where id = p_attempt and user_id = uid;
  if not found then return; end if;
  if (sa.test_id is not null and a.test_id is distinct from sa.test_id)
     or (sa.test_id is null and (a.test_id is not null or a.template_id is distinct from sa.template_id)) then return; end if;
  insert into public.share_plays (share_id, attempt_id) values (s.id, p_attempt) on conflict do nothing;
end $$;
revoke all on function public.join_challenge(text, uuid) from public, anon;
grant execute on function public.join_challenge(text, uuid) to authenticated;

-- Was this attempt a challenge? Gives the person to compare against.
create or replace function public.attempt_challenge(p_attempt uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', s.code, 'name', s.display_name, 'percent', s.percent)
  from public.share_plays p
  join public.shares s on s.id = p.share_id
  join public.test_attempts a on a.id = p.attempt_id and a.user_id = (select auth.uid())
  where p.attempt_id = p_attempt
$$;
revoke all on function public.attempt_challenge(uuid) from public, anon;
grant execute on function public.attempt_challenge(uuid) to authenticated;
