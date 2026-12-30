-- Simulation roles are paused. Recruiters see only roles built from hands-on tests. Nothing is deleted: set status back to 'published' to bring one back.
update public.role_packs p set status = 'hidden'
 where status = 'published'
   and not exists (select 1 from jsonb_array_elements(p.modules) m where m ->> 'kind' = 'code');
