-- "Can't find your role?": we keep the request with the person's email, thank them, and tell them when it is done.
alter table public.pack_requests add column if not exists status text not null default 'open' check (status in ('open', 'done'));
alter table public.pack_requests add column if not exists email text;
alter table public.pack_requests add column if not exists done_at timestamptz;

create or replace function public.request_role_pack(p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  r text := left(trim(regexp_replace(coalesce(p_role, ''), '[[:space:][:cntrl:]]+', ' ', 'g')), 80);
  v_id uuid;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if char_length(r) < 2 then raise exception 'bad role title'; end if;
  if exists (select 1 from public.pack_requests where user_id = uid and status = 'open' and lower(role) = lower(r)) then return; end if;
  if (select count(*) from public.pack_requests where user_id = uid and created_at > now() - interval '1 day') >= 10 then raise exception 'too many'; end if;
  insert into public.pack_requests (user_id, role, email) values (uid, r, (select u.email from auth.users u where u.id = uid)) returning id into v_id;
  insert into public.inbox_messages (user_id, kind, audience, title, body, link, source_key)
  values (uid, 'job_update', 'recruiter', 'We have your request for ' || r,
          'Thank you. A member of our team will reach out to you within 24 hours.', '/app/tests/new', 'rolereq:' || v_id);
end $$;

create or replace function public.admin_role_requests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by (x.status = 'done'), x.created_at desc) from (
    select q.id, q.role, q.status, q.created_at, q.done_at, q.user_id, coalesce(q.email, u.email, '') as email
      from public.pack_requests q
      left join auth.users u on u.id = q.user_id
     order by q.created_at desc limit 200) x), '[]'::jsonb);
end $$;

create or replace function public.admin_finish_role_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.pack_requests;
begin
  if not (select public.is_admin()) then raise exception 'not allowed'; end if;
  update public.pack_requests set status = 'done', done_at = now() where id = p_id and status = 'open' returning * into q;
  if not found then return; end if;
  insert into public.inbox_messages (user_id, kind, audience, title, body, link, source_key)
  values (q.user_id, 'job_update', 'recruiter', 'Your request for ' || q.role || ' has been completed',
          'A member of our team will reach out to you shortly.', '/app/tests/new', 'rolereq-done:' || q.id)
  on conflict (source_key) do nothing;
end $$;

revoke all on function public.request_role_pack(text), public.admin_role_requests(), public.admin_finish_role_request(uuid) from public, anon;
grant execute on function public.request_role_pack(text), public.admin_role_requests(), public.admin_finish_role_request(uuid) to authenticated;
