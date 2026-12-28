-- V2.0.15 Phase 1: two read-path indexes, each tied to a query that exists today and each
-- shown (in an isolated rehearsal on a restore of hosted DEV) to be CHOSEN by the planner.
--
-- Additive and forward-only: no table, column, policy, grant or function changes, so RLS and
-- every existing caller are untouched. IF NOT EXISTS makes a re-run a no-op. Rollback is
-- DROP INDEX for the two names below; nothing depends on them.
--
-- Deliberately NOT included: an index for the Tasks active register (org + location +
-- kind = 'task' + archived_at IS NULL ORDER BY created_at DESC). Plan inspection on DEV-sized
-- data kept choosing the existing tasks_org_location_status_due_idx, so there is no measured
-- benefit yet. Revisit when a location's task count makes the sort measurable.

-- 1. tasks_completed_history_idx
--    Query: task-history-data.ts / task-history-feed-data.ts -- org + location +
--    status = 'completed' + completed_at IS NOT NULL, ORDER BY completed_at DESC, id DESC.
--    No index on completed_at existed anywhere. The planner uses this index (index-only scan,
--    no sort) in the rehearsal.
create index if not exists tasks_completed_history_idx
  on public.tasks (organization_id, location_id, completed_at desc, id desc)
  where status = 'completed' and completed_at is not null;

-- 2. audit_events_entity_idx
--    Query: tips_get_range (20261119120000_editable_tips.sql) looks up the legacy
--    finalize / reopen events of each tip pool by organization + entity_type + entity_id.
--    The only indexes were (organization_id, created_at) and (location_id, created_at), so each
--    lookup scanned that organisation's audit history. The planner uses this index in the
--    rehearsal.
create index if not exists audit_events_entity_idx
  on public.audit_events (organization_id, entity_type, entity_id);
