-- Simulation screening: scenarios (versioned data), attempts, and an append-only log of every decision.
-- Only the API (service role) touches these tables. Browsers never read or write them directly,
-- so hidden rules, state and scoring cannot be reached from a phone.

create table if not exists public.sim_scenarios (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z][a-z0-9_]{0,39}$'),
  version int not null check (version >= 1),
  title text not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  content jsonb not null,
  check_report jsonb,
  created_at timestamptz not null default now(),
  unique (slug, version)
);
alter table public.sim_scenarios enable row level security;

create table if not exists public.sim_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scenario_id uuid not null references public.sim_scenarios(id),
  seed bigint not null,
  state jsonb not null,
  turn int not null default 0,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'expired')),
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  finished_at timestamptz,
  result jsonb,
  -- Set when the simulation is one step of a normal test, so ranking and results can read it.
  test_attempt_id uuid references public.test_attempts(id) on delete set null
);
alter table public.sim_attempts enable row level security;
create index if not exists sim_attempts_user_idx on public.sim_attempts (user_id, started_at desc);
create index if not exists sim_attempts_scenario_idx on public.sim_attempts (scenario_id);

create table if not exists public.sim_events (
  attempt_id uuid not null references public.sim_attempts(id) on delete cascade,
  seq int not null check (seq >= 0),
  action_id text not null,
  thing_id text,
  at timestamptz not null default now(),
  primary key (attempt_id, seq)
);
alter table public.sim_events enable row level security;

-- The log can only grow. Nobody, including the API, can edit or remove a decision once it is saved.
create or replace function public.sim_events_append_only() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.sim_attempts a where a.id = old.attempt_id) then
    return old; -- whole attempt removed with its account
  end if;
  raise exception 'sim_events is append-only';
end $$;
drop trigger if exists sim_events_no_change on public.sim_events;
create trigger sim_events_no_change before update or delete on public.sim_events
  for each row execute function public.sim_events_append_only();
