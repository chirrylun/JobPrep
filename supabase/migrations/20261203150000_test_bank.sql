-- Test infrastructure, phase 1: admins, question bank, templates, generated tests.
--
-- How it works:
--   * question_bank holds every question. Its "body" is type-specific:
--       mcq     -> { options: [{ id, text, correct, why }], shuffle }
--       code    -> { language, runner, instructions, starter, tests: [{ name, code, hidden }] }
--       written -> { keyPoints: [{ point, weight }], redFlags, modelAnswer }
--   * test_templates are recipes: role, level, practise or real, time limit,
--     pass mark, and a blueprint of sections. Each section has a scenario and
--     slots ("3 multiple choice questions, difficulty 2, topics: hooks").
--   * generate_test() fills the slots from published questions and makes a test.
--     Every question is COPIED into test_items, so editing the bank later never
--     changes a test someone is already taking.
--   * Answers (correct options, hidden tests, model answers) live in these tables.
--     Candidates get no access here. Phase 2 adds server functions that serve a
--     test to a candidate with the answers removed.
--   * Only people listed in app_admins can write to the bank and templates.

create table if not exists public.app_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

alter table public.app_admins enable row level security;

-- People can see whether THEY are an admin. Nobody can add admins from the app:
-- add them in the Supabase SQL editor.
create policy "Read own admin row"
  on public.app_admins
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_admins where user_id = (select auth.uid()));
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Questions ------------------------------------------------------------------

create table if not exists public.question_bank (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('mcq', 'code', 'written')),
  track        text not null check (track in ('frontend', 'backend')),
  level        text not null check (level in ('entry', 'junior', 'mid', 'senior', 'lead')),
  difficulty   smallint not null default 2 check (difficulty between 1 and 3),
  topics       text[] not null default '{}' check (cardinality(topics) <= 8),
  scenario     text not null default '' check (char_length(scenario) <= 1500),
  prompt       text not null check (char_length(prompt) between 1 and 2000),
  body         jsonb not null check (jsonb_typeof(body) = 'object' and pg_column_size(body) <= 30000),
  explanation  text not null default '' check (char_length(explanation) <= 2000),
  status       text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  version      int not null default 1,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists question_bank_pick_idx
  on public.question_bank (status, kind, track, level);
create index if not exists question_bank_topics_idx
  on public.question_bank using gin (topics);

alter table public.question_bank enable row level security;

create policy "Admins manage questions"
  on public.question_bank
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Keep the update time fresh, and bump the version when the content changes.
create or replace function public.touch_question()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if (new.prompt, new.scenario, new.body, new.explanation)
     is distinct from (old.prompt, old.scenario, old.body, old.explanation) then
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

create trigger question_bank_touch
  before update on public.question_bank
  for each row execute function public.touch_question();

-- Templates ------------------------------------------------------------------

create table if not exists public.test_templates (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 1 and 100),
  description       text not null default '' check (char_length(description) <= 500),
  mode              text not null check (mode in ('practice', 'real')),
  track             text not null check (track in ('frontend', 'backend')),
  level             text not null check (level in ('entry', 'junior', 'mid', 'senior', 'lead')),
  duration_minutes  smallint check (duration_minutes between 5 and 240),
  pass_mark         smallint not null default 60 check (pass_mark between 0 and 100),
  -- { sections: [{ title, scenario, slots: [{ kind, count, difficulty?, topics?, points? }] }] }
  blueprint         jsonb not null check (jsonb_typeof(blueprint) = 'object' and pg_column_size(blueprint) <= 30000),
  status            text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by        uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table public.test_templates enable row level security;

create policy "Admins manage templates"
  on public.test_templates
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Recruiters will start from published templates. A blueprint holds no answers.
create policy "Read published templates"
  on public.test_templates
  for select
  to authenticated
  using (status = 'published');

-- Tests ----------------------------------------------------------------------

create table if not exists public.tests (
  id                uuid primary key default gen_random_uuid(),
  template_id       uuid references public.test_templates (id) on delete set null,
  owner_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 120),
  mode              text not null check (mode in ('practice', 'real')),
  track             text not null check (track in ('frontend', 'backend')),
  level             text not null check (level in ('entry', 'junior', 'mid', 'senior', 'lead')),
  duration_minutes  smallint check (duration_minutes between 5 and 240),
  pass_mark         smallint not null default 60 check (pass_mark between 0 and 100),
  -- { shortfalls: [{ section, kind, wanted, found }], ... }
  settings          jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  status            text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  slug              text unique,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists tests_owner_idx on public.tests (owner_id, created_at desc);

create table if not exists public.test_items (
  id                uuid primary key default gen_random_uuid(),
  test_id           uuid not null references public.tests (id) on delete cascade,
  position          int not null,
  section_title     text not null default '',
  section_scenario  text not null default '',
  question_id       uuid references public.question_bank (id) on delete set null,
  -- A full copy of the question when the test was made. Includes the answers.
  snapshot          jsonb not null,
  points            smallint not null default 1 check (points between 0 and 100),
  unique (test_id, position)
);

create index if not exists test_items_test_idx on public.test_items (test_id, position);

alter table public.tests enable row level security;
alter table public.test_items enable row level security;

create policy "Owners and admins manage tests"
  on public.tests
  for all
  to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()))
  with check (owner_id = (select auth.uid()));

create policy "Owners and admins manage test items"
  on public.test_items
  for all
  to authenticated
  using (
    exists (
      select 1 from public.tests t
       where t.id = test_id
         and (t.owner_id = (select auth.uid()) or (select public.is_admin()))
    )
  )
  with check (
    exists (
      select 1 from public.tests t
       where t.id = test_id
         and t.owner_id = (select auth.uid())
    )
  );

-- Generate a test from a template ----------------------------------------------
-- Picks random published questions that match each slot (same role and level as
-- the template), never uses a question twice, and records any slot that could
-- not be filled in tests.settings.shortfalls. Admin only for now.

create or replace function public.generate_test(p_template_id uuid, p_title text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid         uuid := (select auth.uid());
  tpl         public.test_templates%rowtype;
  v_test      uuid;
  sec         jsonb;
  slot        jsonb;
  q           record;
  s_idx       int := 0;
  pos         int := 0;
  need        int;
  got         int;
  used        uuid[] := '{}';
  shortfalls  jsonb := '[]'::jsonb;
begin
  if uid is null or not (select public.is_admin()) then
    raise exception 'not allowed';
  end if;

  select * into tpl from public.test_templates where id = p_template_id;
  if not found then
    raise exception 'template not found';
  end if;

  insert into public.tests (template_id, owner_id, title, mode, track, level, duration_minutes, pass_mark)
  values (
    tpl.id, uid, coalesce(nullif(trim(p_title), ''), tpl.name),
    tpl.mode, tpl.track, tpl.level, tpl.duration_minutes, tpl.pass_mark
  )
  returning id into v_test;

  for sec in select value from jsonb_array_elements(coalesce(tpl.blueprint -> 'sections', '[]'::jsonb))
  loop
    s_idx := s_idx + 1;

    for slot in select value from jsonb_array_elements(coalesce(sec -> 'slots', '[]'::jsonb))
    loop
      need := least(greatest(coalesce((slot ->> 'count')::int, 1), 0), 20);
      got := 0;

      for q in
        select qb.*
          from public.question_bank qb
         where qb.status = 'published'
           and qb.kind = slot ->> 'kind'
           and qb.track = tpl.track
           and qb.level = tpl.level
           and (slot ->> 'difficulty' is null or qb.difficulty = (slot ->> 'difficulty')::smallint)
           and (
             coalesce(jsonb_array_length(slot -> 'topics'), 0) = 0
             or qb.topics && array(select jsonb_array_elements_text(slot -> 'topics'))
           )
           and not (qb.id = any (used))
         order by random()
         limit need
      loop
        pos := pos + 1;
        got := got + 1;
        used := used || q.id;

        insert into public.test_items (test_id, position, section_title, section_scenario, question_id, snapshot, points)
        values (
          v_test, pos,
          coalesce(sec ->> 'title', ''),
          coalesce(sec ->> 'scenario', ''),
          q.id,
          to_jsonb(q) - 'created_by' - 'created_at' - 'updated_at' - 'status',
          coalesce((slot ->> 'points')::smallint, 1)
        );
      end loop;

      if got < need then
        shortfalls := shortfalls || jsonb_build_object(
          'section', s_idx, 'kind', slot ->> 'kind', 'wanted', need, 'found', got
        );
      end if;
    end loop;
  end loop;

  update public.tests
     set settings = jsonb_build_object('shortfalls', shortfalls)
   where id = v_test;

  return v_test;
end;
$$;

revoke all on function public.generate_test(uuid, text) from public, anon;
grant execute on function public.generate_test(uuid, text) to authenticated;
