-- Coding parts for role tests: a part is a small set of problems (JavaScript functions or SQL queries)
-- that are run and marked on the server. People never read these tables directly: the API does, with its own key.

create table if not exists public.code_parts (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  version integer not null default 1,
  title text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  -- A list of problems in the shape the code runner reads. Includes hidden checks and reference answers.
  problems jsonb not null check (jsonb_typeof(problems) = 'array' and jsonb_array_length(problems) between 1 and 6),
  -- The skills this part can check, as skill ids (for example "writing_apis").
  skills text[] not null default '{}',
  check_report jsonb,
  created_at timestamptz not null default now(),
  unique (slug, version)
);
alter table public.code_parts enable row level security;

create table if not exists public.code_attempts (
  id uuid primary key default gen_random_uuid(),
  test_attempt_id uuid not null references public.test_attempts(id) on delete cascade,
  user_id uuid not null,
  module integer not null default 0,
  problem_index integer not null,
  code text not null default '',
  runs integer not null default 0,
  last_run_at timestamptz,
  submitted boolean not null default false,
  score integer,
  result jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (test_attempt_id, module, problem_index)
);
alter table public.code_attempts enable row level security;
create index if not exists code_attempts_user_idx on public.code_attempts (user_id);
