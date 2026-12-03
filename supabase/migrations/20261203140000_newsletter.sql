-- Newsletter sign-ups from the website footer.
--
-- Anyone can subscribe through subscribe_newsletter(). Nobody can read the list from the browser:
-- the table has row level security on and no policies, so only the service role (our own tools) sees it.
-- The function never says whether an email was already on the list, so it can't be used to check who is subscribed.

create table if not exists public.newsletter_subscribers (
  id               uuid primary key default gen_random_uuid(),
  email            text not null unique check (char_length(email) <= 254),
  source           text,
  subscribed_at    timestamptz not null default now(),
  unsubscribed_at  timestamptz
);

alter table public.newsletter_subscribers enable row level security;
revoke all on table public.newsletter_subscribers from anon, authenticated;

create or replace function public.subscribe_newsletter(p_email text, p_source text default 'footer')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if char_length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid email';
  end if;

  insert into public.newsletter_subscribers (email, source)
  values (v_email, left(coalesce(p_source, 'footer'), 40))
  on conflict (email) do update
    set unsubscribed_at = null,
        subscribed_at   = case when public.newsletter_subscribers.unsubscribed_at is null
                               then public.newsletter_subscribers.subscribed_at else now() end;
end;
$$;

revoke all on function public.subscribe_newsletter(text, text) from public;
grant execute on function public.subscribe_newsletter(text, text) to anon, authenticated;
