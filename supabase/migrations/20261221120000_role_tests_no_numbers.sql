-- Ready-made role tests: no numbers to enter. The recruiter never sets a target, and applicants no longer type
-- sales figures or head counts (those are asked in the interview). Experience is confirmed with yes/no instead.
update public.role_packs set items =
  '[{"kind":"confirm","competency":"sales_record","prompt":"I have 2 or more years of B2B sales experience (selling to businesses).","must_have":true,"must_text":"2 or more years of B2B sales experience"}]'::jsonb
  || (select coalesce(jsonb_agg(e order by o), '[]'::jsonb) from jsonb_array_elements(items) with ordinality t(e, o) where e ->> 'kind' <> 'number')
 where slug = 'sales-lead-automotive';

update public.role_packs set items =
  '[{"kind":"confirm","competency":"leadership","prompt":"I have 5 or more years as a General Manager or in senior sales leadership.","must_have":true,"must_text":"5 or more years as a General Manager or sales head"}]'::jsonb
  || (select coalesce(jsonb_agg(e order by o), '[]'::jsonb) from jsonb_array_elements(items) with ordinality t(e, o) where e ->> 'kind' <> 'number')
 where slug = 'general-manager-automotive';

-- Recruiters are never asked for the numbers; the defaults are used.
create or replace function public.role_packs_list() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', p.slug, 'name', p.name, 'area', p.area, 'aliases', p.aliases,
           'variables', '[]'::jsonb, 'minutes', p.duration_minutes) order by p.area, p.name), '[]'::jsonb)
    from public.role_packs p where p.status = 'published' and (select auth.uid()) is not null
$$;
