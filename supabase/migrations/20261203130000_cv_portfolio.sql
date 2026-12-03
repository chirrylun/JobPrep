-- CV details and portfolio projects.
--
-- The CV file itself is never stored. The browser reads the text, the API turns it into fields,
-- the person reviews them, and only the approved fields land in cv_profiles.
--
--   * cv_profiles       one row per job seeker: the approved CV details.
--   * portfolio_projects many rows per job seeker: the work they want to show.
--   * cv_scans          how many CV scans a person has used today (written by the API only).
--   * account_settings.plan  'free' or 'pro'. Free recruiters get a short teaser, not the whole CV.
--
-- People read and change their own rows. Recruiters never read these tables directly:
-- they call candidate_preview(), which decides how much to show.

-- An earlier, unfinished attempt (portfolio_works, cv_scan_log, recruiter_cv_preview, a cv_profiles without a headline) may exist
-- in a database that ran it. It held no data, so it is replaced by the design below.
drop function if exists public.recruiter_cv_preview(uuid);
drop table if exists public.portfolio_works;
drop table if exists public.cv_scan_log;
drop table if exists public.cv_profiles;

alter table public.account_settings
  add column if not exists plan text not null default 'free' check (plan in ('free', 'pro'));

create table if not exists public.cv_profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  headline     text not null default '' check (char_length(headline) <= 160),
  summary      text not null default '' check (char_length(summary) <= 1500),
  skills       text[] not null default '{}' check (cardinality(skills) <= 40),
  experience   jsonb not null default '[]'::jsonb check (jsonb_typeof(experience) = 'array' and jsonb_array_length(experience) <= 20),
  education    jsonb not null default '[]'::jsonb check (jsonb_typeof(education) = 'array' and jsonb_array_length(education) <= 10),
  links        jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 10),
  approved_at  timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.portfolio_projects (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 100),
  description  text not null default '' check (char_length(description) <= 600),
  url          text not null default '' check (char_length(url) <= 300),
  repo_url     text not null default '' check (char_length(repo_url) <= 300),
  tags         text[] not null default '{}' check (cardinality(tags) <= 10),
  created_at   timestamptz not null default now()
);
create index if not exists portfolio_projects_user_idx on public.portfolio_projects (user_id, created_at desc);

create table if not exists public.cv_scans (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null default (now() at time zone 'utc')::date,
  used     integer not null default 0,
  primary key (user_id, day)
);

alter table public.cv_profiles enable row level security;
alter table public.portfolio_projects enable row level security;
alter table public.cv_scans enable row level security;

create policy "Own CV details" on public.cv_profiles
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Own portfolio" on public.portfolio_projects
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- cv_scans has no policy on purpose: only the API (service role) touches it.

-- Counts one scan against today's limit. Returns false when the limit is used up.
create or replace function public.use_cv_scan(p_user uuid, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.cv_scans (user_id, day, used) values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set used = public.cv_scans.used + 1
  returning used into n;
  return n <= p_limit;
end;
$$;
revoke all on function public.use_cv_scan(uuid, integer) from public, anon, authenticated;
grant execute on function public.use_cv_scan(uuid, integer) to service_role;

-- What a recruiter sees about one visible job seeker.
-- Free plan: a headline, a short summary, the top few skills and counts, which is enough to want more.
-- Pro plan: everything the person approved.
create or replace function public.candidate_preview(p_candidate uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  plan_now text;
  cv public.cv_profiles;
  projects jsonb;
  shown boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then
    raise exception 'recruiters only';
  end if;
  select exists (select 1 from public.account_roles where user_id = p_candidate and role = 'seeker' and visible) into shown;
  if not shown then return null; end if;

  select coalesce((select plan from public.account_settings where user_id = uid), 'free') into plan_now;
  select * into cv from public.cv_profiles where user_id = p_candidate;
  select coalesce(jsonb_agg(jsonb_build_object('title', title, 'description', description, 'url', url, 'repo_url', repo_url, 'tags', to_jsonb(tags)) order by created_at desc), '[]'::jsonb)
    into projects from public.portfolio_projects where user_id = p_candidate;

  if plan_now = 'pro' then
    return jsonb_build_object('full', true, 'headline', cv.headline, 'summary', cv.summary, 'skills', to_jsonb(cv.skills),
      'experience', cv.experience, 'education', cv.education, 'links', cv.links, 'projects', projects);
  end if;

  return jsonb_build_object('full', false, 'headline', coalesce(cv.headline, ''),
    'summary', left(coalesce(cv.summary, ''), 140) || case when char_length(coalesce(cv.summary, '')) > 140 then '…' else '' end,
    'skills', to_jsonb(coalesce(cv.skills[1:4], '{}')),
    'hidden', jsonb_build_object('skills', greatest(coalesce(cardinality(cv.skills), 0) - 4, 0),
      'experience', coalesce(jsonb_array_length(cv.experience), 0), 'education', coalesce(jsonb_array_length(cv.education), 0),
      'projects', jsonb_array_length(projects)));
end;
$$;
revoke all on function public.candidate_preview(uuid) from public, anon;
grant execute on function public.candidate_preview(uuid) to authenticated;
