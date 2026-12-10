-- A partner's website is required. It must be an https address, and its site is always one of the websites we are
-- allowed to send people back to.

create or replace function public._site_origin(p text) returns text
language sql immutable set search_path = '' as $$
  select lower(substring(btrim(coalesce(p, '')) from '^https://[^/?#[:space:]]+'));
$$;
revoke all on function public._site_origin(text) from public, anon, authenticated;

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
  if public._site_origin(site) is null or char_length(site) > 200 then raise exception 'Add your website. It should start with https://'; end if;
  if p_kind not in ('job_board', 'ats', 'community', 'other') then raise exception 'Pick what best describes you'; end if;
  if p_volume not in ('small', 'medium', 'large') then raise exception 'Pick a size'; end if;

  insert into public.affiliates (owner_id, status, approved_at, name, slug, website, contact_name, kind, volume, note, return_origins)
  values (uid, 'active', now(), nm, public._affiliate_slug(nm), site, left(btrim(coalesce(p_contact, '')), 80), p_kind, p_volume,
          left(btrim(coalesce(p_note, '')), 1000), public._clean_origins(coalesce(p_origins, '{}') || public._site_origin(site)))
  returning id, slug into a_id, a_slug;

  insert into public.affiliate_secrets (affiliate_id, secret) values (a_id, public._new_secret());
  insert into public.affiliate_messages (affiliate_id, from_admin, body)
  values (a_id, true, 'Welcome to JobsPrep. Your partner code is "' || a_slug || '" and your secret key is under Integration. Write to us here if you need anything.');
  return public.partner_me();
end $$;

create or replace function public.partner_update(p_name text, p_website text, p_contact text, p_origins text[], p_webhook text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare aid uuid := public._my_affiliate(); nm text := btrim(coalesce(p_name, '')); site text := btrim(coalesce(p_website, ''));
begin
  if aid is null then raise exception 'No partner account'; end if;
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'Add your company name'; end if;
  if public._site_origin(site) is null or char_length(site) > 200 then raise exception 'Add your website. It should start with https://'; end if;
  update public.affiliates set name = nm, website = site, contact_name = left(btrim(coalesce(p_contact, '')), 80),
    return_origins = public._clean_origins(coalesce(p_origins, '{}') || public._site_origin(site)),
    webhook_url = public._clean_webhook(p_webhook), updated_at = now()
  where id = aid;
  return public.partner_me();
end $$;

revoke all on function public.partner_apply(text, text, text, text, text, text[], text), public.partner_update(text, text, text, text[], text) from public, anon;
grant execute on function public.partner_apply(text, text, text, text, text, text[], text), public.partner_update(text, text, text, text[], text) to authenticated;
