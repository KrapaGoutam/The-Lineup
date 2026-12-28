begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

select has_index('public', 'tasks', 'tasks_active_register_idx', 'active-register index exists');
select has_index('public', 'tasks', 'tasks_completed_history_idx', 'completed-history index exists');
select has_index('public', 'audit_events', 'audit_events_entity_idx', 'audit entity index exists');

select ok((select i.indisvalid and i.indisready from pg_index i join pg_class c on c.oid = i.indexrelid
           where c.relname = 'tasks_active_register_idx'), 'active-register index is valid');
select ok((select i.indisvalid and i.indisready from pg_index i join pg_class c on c.oid = i.indexrelid
           where c.relname = 'tasks_completed_history_idx'), 'completed-history index is valid');
select ok((select i.indisvalid and i.indisready from pg_index i join pg_class c on c.oid = i.indexrelid
           where c.relname = 'audit_events_entity_idx'), 'audit entity index is valid');

-- The migration is purely additive: RLS stays on and the tables keep their policies.
select ok((select relrowsecurity from pg_class where oid = 'public.tasks'::regclass), 'tasks still has RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.audit_events'::regclass), 'audit_events still has RLS enabled');

select * from finish();
rollback;
