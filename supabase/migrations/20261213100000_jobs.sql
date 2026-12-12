-- Jobs posted on JobsPrep. A job can ask applicants to pass one of the recruiter's tests first.
-- Everything goes through security-definer functions. The tables have RLS on and no policies.

create table if not exists public.jobs (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  slug         text not null unique,
  title        text not null check (char_length(title) between 3 and 120),
  company      text not null check (char_length(company) between 1 and 80),
  location     text not null default '' check (char_length(location) <= 80),
  work_mode    text not null default 'onsite' check (work_mode in ('onsite', 'hybrid', 'remote')),
  job_type     text not null default 'full-time' check (job_type in ('full-time', 'part-time', 'contract', 'internship')),
  level        text not null default 'junior' check (level in ('entry', 'junior', 'mid', 'senior', 'lead')),
  salary       text not null default '' check (char_length(salary) <= 60),
  description  text not null check (char_length(description) between 20 and 8000),
  -- When set, people must pass this test before they can apply. Null means anyone can apply.
  test_id      uuid references public.tests (id) on delete set null,
  guarded      boolean not null default false,
  status       text not null default 'open' check (status in ('open', 'closed')),
  created_at   timestamptz not null default now()
);
create index if not exists jobs_owner_idx on public.jobs (owner_id, created_at desc);
create index if not exists jobs_open_idx on public.jobs (created_at desc) where status = 'open';

create table if not exists public.job_applications (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  email       text not null check (char_length(email) between 3 and 120),
  phone       text not null default '' check (char_length(phone) <= 30),
  link        text not null default '' check (char_length(link) <= 300),
  note        text not null default '' check (char_length(note) <= 2000),
  attempt_id  uuid references public.test_attempts (id) on delete set null,
  percent     smallint,
  stage       text not null default 'new' check (stage in ('new', 'shortlisted', 'rejected')),
  created_at  timestamptz not null default now()
);
create unique index if not exists job_applications_one_per_email on public.job_applications (job_id, lower(email));
create index if not exists job_applications_job_idx on public.job_applications (job_id, created_at desc);

alter table public.jobs enable row level security;
alter table public.job_applications enable row level security;
revoke all on table public.jobs, public.job_applications from anon, authenticated;

-- Create ---------------------------------------------------------------------

create or replace function public.create_job(
  p_title text, p_company text, p_location text, p_work_mode text, p_job_type text, p_level text,
  p_salary text, p_description text, p_test uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  v_slug text; v_id uuid;
begin
  if uid is null or not exists (select 1 from public.account_roles where user_id = uid and role = 'recruiter') then
    raise exception 'recruiters only';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 120 then raise exception 'bad title'; end if;
  if char_length(btrim(coalesce(p_company, ''))) not between 1 and 80 then raise exception 'bad company'; end if;
  if char_length(btrim(coalesce(p_description, ''))) not between 20 and 8000 then raise exception 'bad description'; end if;
  if p_test is not null and not exists (
       select 1 from public.tests t where t.id = p_test and t.owner_id = uid and t.slug is not null and t.status = 'published') then
    raise exception 'test not found';
  end if;

  v_slug := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  insert into public.jobs (owner_id, slug, title, company, location, work_mode, job_type, level, salary, description, test_id, guarded)
  values (uid, v_slug, btrim(p_title), btrim(p_company), left(btrim(coalesce(p_location, '')), 80),
          coalesce(p_work_mode, 'onsite'), coalesce(p_job_type, 'full-time'), coalesce(p_level, 'junior'),
          left(btrim(coalesce(p_salary, '')), 60), btrim(p_description), p_test, p_test is not null)
  returning id into v_id;
  perform public.log_activity(uid, 'recruiter', 'job_posted', jsonb_build_object('title', btrim(p_title), 'guarded', p_test is not null));
  return jsonb_build_object('id', v_id, 'slug', v_slug);
end; $$;
revoke all on function public.create_job(text, text, text, text, text, text, text, text, uuid) from public, anon;
grant execute on function public.create_job(text, text, text, text, text, text, text, text, uuid) to authenticated;

-- The recruiter's own jobs ---------------------------------------------------

create or replace function public.my_jobs() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select j.id, j.slug, j.title, j.company, j.location, j.work_mode, j.job_type, j.status, j.created_at,
           (j.test_id is not null) as guarded,
           (select t.title from public.tests t where t.id = j.test_id) as test_title,
           (select t.pass_mark from public.tests t where t.id = j.test_id) as pass_mark,
           (select count(*) from public.job_applications a where a.job_id = j.id) as applicants,
           (select count(*) from public.job_applications a where a.job_id = j.id and a.stage = 'new') as new_applicants
      from public.jobs j where j.owner_id = (select auth.uid())
  ) x;
$$;
revoke all on function public.my_jobs() from public, anon;
grant execute on function public.my_jobs() to authenticated;

create or replace function public.job_applicants(p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); j public.jobs;
begin
  select * into j from public.jobs where id = p_job and owner_id = uid;
  if not found then raise exception 'job not found'; end if;
  return jsonb_build_object(
    'job', jsonb_build_object('id', j.id, 'slug', j.slug, 'title', j.title, 'company', j.company, 'status', j.status,
      'guarded', j.test_id is not null,
      'test_title', (select t.title from public.tests t where t.id = j.test_id),
      'pass_mark', (select t.pass_mark from public.tests t where t.id = j.test_id)),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'email', a.email, 'phone', a.phone, 'link', a.link,
               'note', a.note, 'percent', a.percent, 'stage', a.stage, 'created_at', a.created_at)
             order by (a.stage = 'rejected'), a.percent desc nulls last, a.created_at desc)
        from public.job_applications a where a.job_id = j.id), '[]'::jsonb));
end; $$;
revoke all on function public.job_applicants(uuid) from public, anon;
grant execute on function public.job_applicants(uuid) to authenticated;

create or replace function public.set_job_status(p_job uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('open', 'closed') then raise exception 'bad status'; end if;
  update public.jobs set status = p_status where id = p_job and owner_id = (select auth.uid());
  if not found then raise exception 'job not found'; end if;
end; $$;
revoke all on function public.set_job_status(uuid, text) from public, anon;
grant execute on function public.set_job_status(uuid, text) to authenticated;

create or replace function public.set_application_stage(p_application uuid, p_stage text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_stage not in ('new', 'shortlisted', 'rejected') then raise exception 'bad stage'; end if;
  update public.job_applications a set stage = p_stage
   where a.id = p_application and exists (select 1 from public.jobs j where j.id = a.job_id and j.owner_id = (select auth.uid()));
  if not found then raise exception 'application not found'; end if;
end; $$;
revoke all on function public.set_application_stage(uuid, text) from public, anon;
grant execute on function public.set_application_stage(uuid, text) to authenticated;

create or replace function public.delete_job(p_job uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.jobs where id = p_job and owner_id = (select auth.uid());
  if not found then raise exception 'job not found'; end if;
end; $$;
revoke all on function public.delete_job(uuid) from public, anon;
grant execute on function public.delete_job(uuid) to authenticated;

-- What anyone can see ---------------------------------------------------------

create or replace function public.public_jobs(p_q text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select j.slug, j.title, j.company, j.location, j.work_mode, j.job_type, j.level, j.salary, j.created_at,
           (j.test_id is not null) as guarded
      from public.jobs j
     where j.status = 'open'
       and (nullif(btrim(coalesce(p_q, '')), '') is null
            or j.title ilike '%' || btrim(p_q) || '%' or j.company ilike '%' || btrim(p_q) || '%' or j.location ilike '%' || btrim(p_q) || '%')
     order by j.created_at desc limit 100
  ) x;
$$;
revoke all on function public.public_jobs(text) from public;
grant execute on function public.public_jobs(text) to anon, authenticated;

-- One job, with the test requirement and where the signed-in person stands on it.
create or replace function public.public_job(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  j public.jobs; t public.tests; applied boolean := false;
  b_id uuid; b_percent smallint; b_passed boolean;
begin
  select * into j from public.jobs where slug = p_slug;
  if not found then return null; end if;
  if j.test_id is not null then select * into t from public.tests where id = j.test_id; end if;
  if uid is not null then
    applied := exists (select 1 from public.job_applications a where a.job_id = j.id and a.user_id = uid);
    if t.id is not null then
      select a.id, a.percent, a.passed into b_id, b_percent, b_passed from public.test_attempts a
       where a.user_id = uid and a.test_id = t.id and a.status = 'submitted'
       order by a.passed desc nulls last, a.percent desc nulls last limit 1;
    end if;
  end if;
  return jsonb_build_object(
    'slug', j.slug, 'title', j.title, 'company', j.company, 'location', j.location, 'work_mode', j.work_mode,
    'job_type', j.job_type, 'level', j.level, 'salary', j.salary, 'description', j.description,
    'status', j.status, 'created_at', j.created_at, 'own', j.owner_id = uid, 'applied', applied,
    'test', case when t.id is null then null else jsonb_build_object(
      'slug', t.slug, 'title', t.title, 'duration_minutes', t.duration_minutes, 'pass_mark', t.pass_mark,
      'questions', (select count(*) from public.test_items i where i.test_id = t.id and i.snapshot ->> 'kind' <> 'code'),
      'max_attempts', t.max_attempts,
      'attempts_used', case when uid is null then 0 else (select count(*) from public.test_attempts a where a.test_id = t.id and a.user_id = uid) end,
      'best', case when b_id is null then null else jsonb_build_object('percent', b_percent, 'passed', coalesce(b_passed, false)) end) end);
end; $$;
revoke all on function public.public_job(text) from public;
grant execute on function public.public_job(text) to anon, authenticated;

-- Apply. A guarded job needs a passed attempt on its test by this same person.
create or replace function public.apply_to_job(p_slug text, p_name text, p_email text, p_phone text, p_link text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  j public.jobs; a_id uuid; a_pct smallint; v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if uid is null then raise exception 'sign in first'; end if;
  select * into j from public.jobs where slug = p_slug;
  if not found then raise exception 'job not found'; end if;
  if j.status <> 'open' then raise exception 'job closed'; end if;
  if j.owner_id = uid then raise exception 'own job'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 then raise exception 'name needed'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 120 then raise exception 'bad email'; end if;
  if char_length(coalesce(p_link, '')) > 300 or char_length(coalesce(p_note, '')) > 2000 then raise exception 'too long'; end if;
  if exists (select 1 from public.job_applications x where x.job_id = j.id and (x.user_id = uid or lower(x.email) = v_email)) then
    raise exception 'already applied';
  end if;

  if j.test_id is not null then
    select t.id, t.percent into a_id, a_pct from public.test_attempts t
     where t.user_id = uid and t.test_id = j.test_id and t.status = 'submitted' and t.passed is true
     order by t.percent desc nulls last limit 1;
    if a_id is null then raise exception 'test first'; end if;
  end if;

  insert into public.job_applications (job_id, user_id, name, email, phone, link, note, attempt_id, percent)
  values (j.id, uid, btrim(p_name), v_email, left(btrim(coalesce(p_phone, '')), 30), left(btrim(coalesce(p_link, '')), 300),
          left(btrim(coalesce(p_note, '')), 2000), a_id, a_pct);
  perform public.log_activity(uid, null, 'job_applied', jsonb_build_object('job', j.title, 'guarded', j.test_id is not null));
end; $$;
revoke all on function public.apply_to_job(text, text, text, text, text, text) from public, anon;
grant execute on function public.apply_to_job(text, text, text, text, text, text) to authenticated;
