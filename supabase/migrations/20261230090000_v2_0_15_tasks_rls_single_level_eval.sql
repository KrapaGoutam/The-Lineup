-- V2.0.15 Phase 2 (History bottleneck): evaluate the caller's Tasks authority once per
-- STATEMENT, not several times per ROW, in the Tasks row-level-security path.
--
-- Evidence (hosted DEV, 60 completed tasks, authenticated manager, EXPLAIN ANALYZE):
--   no RLS .............................................. 0.8 ms
--   RLS as shipped (tasks_select -> tasks_can_view/row) .. 333 ms  (the History feed query)
--   the same rows for PostgREST's exact-count probe ...... 280 ms
-- Per row the policy ran the live-session join (~0.5 ms, row-independent) and the level
-- calculation (~0.45 ms) several times: cost was linear in rows (~5 ms a row on DEV).
--
-- What changes (and what does not):
--   1. private.tasks_caller_levels() (new, SECURITY DEFINER, STABLE): for the caller's live
--      session, the Tasks level (private.tasks_profile_level, UNCHANGED) at each location the
--      caller could possibly hold a level at. A statement evaluates it once; the policy tests
--      membership in the resulting set, so the per-row work is a hash lookup.
--        candidates = active, non-archived locations where the caller has an Overall role OR
--        an active membership in the location's organization. Every other location has level 0
--        by construction (tasks_profile_level can only be > 0 through those two routes), so the
--        candidate filter cannot hide a location the old path would have shown.
--   2. public.tasks policy tasks_select now reads that set. Decision table is identical:
--        manager (level >= 2)           -> sees every task at the location
--        any access (level >= 1)        -> sees kind <> 'task', all_team / anyone tasks, and
--                                          tasks they are assigned to
--   3. private.tasks_is_manager / private.tasks_can_view (still used by task_events,
--      task_assignments, task_checklist_items and the write RPCs) compute the level once
--      instead of two or three times. Same decisions.
--
-- Unchanged on purpose: tasks_profile_level / tasks_live_session / tasks_workforce_eligible,
-- the RESTRICTIVE tasks_module_enforcement policy, the child-table policies, every grant and
-- every write path. No data, table or index is touched. Forward-only; CREATE OR REPLACE keeps
-- existing ACLs; ALTER POLICY keeps the policy name and role list.
--
-- Rollback (rehearsed): restore the previous bodies / policy expression:
--   alter policy tasks_select on public.tasks using (private.tasks_can_view(id));
--   -- private.tasks_is_manager / private.tasks_can_view: original bodies are reproduced as the
--   -- reference oracle at the top of supabase/tests/database/0100_*.test.sql.
--   drop function private.tasks_caller_levels();
--   drop function private.tasks_caller_assigned(uuid);
-- The decision-equivalence proof is supabase/tests/database/0100_*.test.sql.

begin;

create or replace function private.tasks_caller_levels()
returns table (organization_id uuid, location_id uuid, lvl integer)
language sql stable security definer set search_path = '' as $$
  select l.organization_id, l.id,
         private.tasks_profile_level(l.organization_id, l.id, (select auth.uid()))
  from public.locations l
  where private.tasks_live_session()
    and l.active and l.archived_at is null
    and (
      exists (select 1 from public.overall_roles r where r.profile_id = (select auth.uid()))
      or exists (
        select 1 from public.memberships m
        where m.organization_id = l.organization_id
          and m.profile_id = (select auth.uid())
          and m.active
      )
    );
$$;
revoke all on function private.tasks_caller_levels() from public, anon;
grant execute on function private.tasks_caller_levels() to authenticated;

-- The policy runs with the INVOKER's rights, and private.tasks_is_assignee is deliberately NOT
-- executable by clients (pgTAP 0026 asserts it). So the policy gets its own narrowly named
-- definer helper that answers only "is the CALLER assigned to this task" (a.profile_id =
-- auth.uid(), the caller's own data). private.tasks_is_assignee keeps its ACL unchanged.
create or replace function private.tasks_caller_assigned(p_task_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.task_assignments a
    where a.task_id = p_task_id and a.profile_id = (select auth.uid())
  );
$$;
revoke all on function private.tasks_caller_assigned(uuid) from public, anon;
grant execute on function private.tasks_caller_assigned(uuid) to authenticated;

create or replace function private.tasks_is_manager(p_organization_id uuid, p_location_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.tasks_live_session()
    and private.tasks_profile_level(p_organization_id, p_location_id, (select auth.uid())) >= 2;
$$;

create or replace function private.tasks_can_view(p_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tasks t
    cross join lateral (
      select case
        when private.tasks_live_session()
          then private.tasks_profile_level(t.organization_id, t.location_id, (select auth.uid()))
        else 0
      end as lvl
    ) l
    where t.id = p_task_id
      and l.lvl > 0
      and (
        l.lvl >= 2
        or t.kind <> 'task'
        or t.assignment_mode in ('all_team', 'anyone')
        or private.tasks_is_assignee(t.id)
      )
  );
$$;

alter policy tasks_select on public.tasks using (
  (organization_id, location_id) in (
    select c.organization_id, c.location_id from private.tasks_caller_levels() c where c.lvl >= 2
  )
  or (
    (organization_id, location_id) in (
      select c.organization_id, c.location_id from private.tasks_caller_levels() c where c.lvl >= 1
    )
    and (
      kind <> 'task'
      or assignment_mode in ('all_team', 'anyone')
      or private.tasks_caller_assigned(id)
    )
  )
);

commit;
