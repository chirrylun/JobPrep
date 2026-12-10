-- Signing up as a partner gives access straight away: an active account, a partner code and a secret key.
-- We can still pause a partner from the admin.

create or replace function public.partner_apply(
  p_name text, p_website text, p_contact text, p_kind text, p_volume text, p_origins text[], p_note text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  nm text := btrim(coalesce(p_name, ''));
  site text := btrim(coalesce(p_website, ''));
  a_id uuid;
  a_slug text;
begin
  if uid is null or exists (select 1 from auth.users u where u.id = uid and u.is_anonymous) then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.affiliates where owner_id = uid) then raise exception 'You already have a partner account'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'Add your company name'; end if;
  if site <> '' and (site !~* '^https?://[^\s]+$' or char_length(site) > 200) then raise exception 'Your website should start with https://'; end if;
  if p_kind not in ('job_board', 'ats', 'community', 'other') then raise exception 'Pick what best describes you'; end if;
  if p_volume not in ('small', 'medium', 'large') then raise exception 'Pick a size'; end if;

  insert into public.affiliates (owner_id, status, approved_at, name, slug, website, contact_name, kind, volume, note, return_origins)
  values (uid, 'active', now(), nm, public._affiliate_slug(nm), site, left(btrim(coalesce(p_contact, '')), 80), p_kind, p_volume,
          left(btrim(coalesce(p_note, '')), 1000), public._clean_origins(p_origins))
  returning id, slug into a_id, a_slug;

  insert into public.affiliate_secrets (affiliate_id, secret) values (a_id, public._new_secret());
  insert into public.affiliate_messages (affiliate_id, from_admin, body)
  values (a_id, true, 'Welcome to JobsPrep. Your partner code is "' || a_slug || '" and your secret key is under Integration. Write to us here if you need anything.');
  return public.partner_me();
end $$;

revoke all on function public.partner_apply(text, text, text, text, text, text[], text) from public, anon;
grant execute on function public.partner_apply(text, text, text, text, text, text[], text) to authenticated;

-- Anyone who applied before this change is let in too.
insert into public.affiliate_secrets (affiliate_id, secret)
select id, public._new_secret() from public.affiliates where status = 'pending' on conflict do nothing;
update public.affiliates set status = 'active', approved_at = coalesce(approved_at, now()) where status = 'pending';
