-- Record what people do with their share links, and show it to admins.
create table if not exists public.share_events (
  id         uuid primary key default gen_random_uuid(),
  share_id   uuid not null references public.shares (id) on delete cascade,
  kind       text not null check (kind in ('challenge', 'result')),
  channel    text not null check (channel in ('create', 'native', 'copy', 'whatsapp', 'x', 'linkedin', 'image')),
  created_at timestamptz not null default now()
);
create index if not exists share_events_share_idx on public.share_events (share_id, created_at desc);
alter table public.share_events enable row level security;
revoke all on table public.share_events from anon, authenticated;

-- The owner of a share says what they just did with it.
create or replace function public.log_share_event(p_code text, p_kind text, p_channel text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.shares;
begin
  select * into s from public.shares where code = lower(p_code) and user_id = (select auth.uid());
  if not found then return; end if;
  if p_kind not in ('challenge', 'result') or p_channel not in ('create', 'native', 'copy', 'whatsapp', 'x', 'linkedin', 'image') then return; end if;
  insert into public.share_events (share_id, kind, channel) values (s.id, p_kind, p_channel);
end $$;
revoke all on function public.log_share_event(text, text, text) from public, anon;
grant execute on function public.log_share_event(text, text, text) to authenticated;

-- Admin: totals.
create or replace function public.admin_share_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select jsonb_build_object(
    'shares', (select count(*) from public.shares),
    'shares_7d', (select count(*) from public.shares where created_at > now() - interval '7 days'),
    'challenges', (select count(*) from public.share_events where channel = 'create' and kind = 'challenge'),
    'results', (select count(*) from public.share_events where channel = 'create' and kind = 'result'),
    'sent', (select count(*) from public.share_events where channel <> 'create'),
    'channels', coalesce((select jsonb_object_agg(channel, n) from (select channel, count(*) n from public.share_events where channel <> 'create' group by channel) c), '{}'::jsonb),
    'plays', (select count(*) from public.share_plays),
    'plays_guests', (select count(*) from public.share_plays p join public.test_attempts a on a.id = p.attempt_id where a.guest_name is not null),
    'finished', (select count(*) from public.share_plays p join public.test_attempts a on a.id = p.attempt_id where a.status = 'submitted'),
    'beaten', (select count(*) from public.share_plays p join public.shares s on s.id = p.share_id join public.test_attempts a on a.id = p.attempt_id where a.status = 'submitted' and a.percent > s.percent),
    'signed_up', (select count(*) from public.share_plays p join public.test_attempts a on a.id = p.attempt_id join auth.users u on u.id = a.user_id where a.guest_name is not null and not coalesce(u.is_anonymous, false))
  ) into r;
  return r;
end $$;
revoke all on function public.admin_share_stats() from public, anon;
grant execute on function public.admin_share_stats() to authenticated;

-- Admin: the list, newest first.
create or replace function public.admin_shares(p_page int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare total int; rows jsonb;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  select count(*) into total from public.shares;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) into rows from (
    select s.code, s.display_name as name, s.percent, s.created_at, a.title, a.mode, s.user_id,
           coalesce(u.email, a.guest_name, 'Guest') as sharer, coalesce(u.is_anonymous, false) as sharer_guest,
           (select count(*) from public.share_events e where e.share_id = s.id and e.channel = 'create' and e.kind = 'challenge') as challenged,
           (select count(*) from public.share_events e where e.share_id = s.id and e.channel = 'create' and e.kind = 'result') as shown,
           (select count(*) from public.share_events e where e.share_id = s.id and e.channel <> 'create') as sent,
           (select count(*) from public.share_plays p where p.share_id = s.id) as plays,
           (select count(*) from public.share_plays p join public.test_attempts pa on pa.id = p.attempt_id where p.share_id = s.id and pa.status = 'submitted' and pa.percent > s.percent) as beaten
      from public.shares s
      join public.test_attempts a on a.id = s.attempt_id
      left join auth.users u on u.id = s.user_id
     order by s.created_at desc limit 25 offset greatest(p_page, 0) * 25) x;
  return jsonb_build_object('total', total, 'rows', rows);
end $$;
revoke all on function public.admin_shares(int) from public, anon;
grant execute on function public.admin_shares(int) to authenticated;
