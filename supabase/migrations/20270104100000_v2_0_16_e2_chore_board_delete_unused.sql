-- V2.0.16 E2: permanently delete a chore board that was never used.
--
-- A board is UNUSED only while it carries no protected history: no finished run, no recorded or
-- removed check (chore_completions, cell_checked / cell_unchecked), no closed-run correction, no
-- snapshot, no close / correction event. The single open run that every board has from creation
-- (and its own "run opened" event) does not count as use. Used boards keep the Archive workflow.
--
-- Audit retention: chore_events stays append-only. No client can delete from it, the trigger is
-- untouched, and nothing here bypasses it. The ONLY deletion path is the one the schema already
-- allows: the FK cascade from public.chore_boards (trigger depth > 1), which only this
-- SECURITY DEFINER RPC can start. Before that cascade the RPC copies the board's configuration and
-- a digest of its event log into public.audit_events (an action no client can rewrite), so the
-- creation / configuration record outlives the board.
--
-- Eligibility is decided on the server inside the same transaction as the delete, with the board
-- row locked (ticks share-lock it, the sweep skips it), so a tick that commits first makes the
-- delete refuse and a delete that commits first makes the tick fail as "not found".
--
-- Forward-only, additive (two functions). Rollback = disable the UI control / stop calling it; a
-- deleted board is not recoverable except by re-creating it (its configuration is preserved in
-- audit_events.before_state).
begin;

-- Why a board is protected, as short codes (empty = unused). Shared by the read-only check and the
-- delete so the two can never disagree. The caller holds the board lock.
create function private.chore_board_protected_reasons(p_board_id uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare v text[] := '{}';
begin
  if exists (select 1 from public.chore_cycles c where c.board_id = p_board_id and c.status <> 'open') then
    v := v || 'finished_run'::text;
  end if;
  if exists (select 1 from public.chore_cycle_snapshots s where s.board_id = p_board_id) then
    v := v || 'run_snapshot'::text;
  end if;
  if exists (select 1 from public.chore_completions cp where cp.board_id = p_board_id) then
    v := v || 'completion'::text;
  end if;
  if exists (select 1 from public.chore_cycle_corrections k where k.board_id = p_board_id) then
    v := v || 'correction'::text;
  end if;
  if exists (select 1 from public.chore_events e where e.board_id = p_board_id
             and e.event_type in ('cell_checked', 'cell_unchecked', 'cycle_closed', 'cycle_corrected')) then
    v := v || 'activity_event'::text;
  end if;
  return v;
end;
$$;
revoke all on function private.chore_board_protected_reasons(uuid) from public, anon, authenticated;

-- Read-only answer for the UI: may this board be deleted right now?
create function public.chore_board_delete_check(p_board_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.chore_boards; v text[];
begin
  b := private.chore_board_authorize(p_board_id, true, 'share', false, true);
  v := private.chore_board_protected_reasons(b.id);
  return jsonb_build_object('deletable', cardinality(v) = 0, 'reasons', to_jsonb(v));
end;
$$;

create function public.chore_board_delete_unused(p_board_id uuid, p_reason text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.chore_boards;
  v_actor uuid := (select auth.uid());
  v_reasons text[];
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_before jsonb;
begin
  if v_reason is not null and length(v_reason) > 300 then
    raise exception 'The reason can be up to 300 characters.' using errcode = '22023';
  end if;
  -- Authorize first (manager of THIS location, board row locked FOR UPDATE).
  b := private.chore_board_authorize(p_board_id, true, 'update', false, true);
  -- Serialise with ticks and the sweep on the open run before judging it unused.
  perform 1 from public.chore_cycles where board_id = b.id for update;
  v_reasons := private.chore_board_protected_reasons(b.id);
  if cardinality(v_reasons) > 0 then
    raise exception 'This board has run history, so it cannot be deleted. Archive it instead.'
      using errcode = 'P0001', hint = 'chore_board_protected';
  end if;

  v_before := jsonb_build_object(
    'board', jsonb_build_object('id', b.id, 'name', b.name, 'description', b.description,
      'staff_access', b.staff_access, 'manager_override', b.manager_override,
      'recurrence_intent', b.recurrence_intent, 'reset_intent', b.reset_intent,
      'default_requirement_mode', b.default_requirement_mode, 'is_active', b.is_active,
      'archived', b.archived_at is not null, 'created_by', b.created_by, 'created_at', b.created_at),
    'columns', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label,
                  'profile_id', c.profile_id, 'archived', c.archived_at is not null) order by c.sort_order), '[]'::jsonb)
                from public.chore_columns c where c.board_id = b.id),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title,
                  'is_required', r.is_required, 'requirement_mode', r.requirement_mode,
                  'archived', r.archived_at is not null) order by r.sort_order), '[]'::jsonb)
             from public.chore_rows r where r.board_id = b.id),
    'event_count', (select count(*) from public.chore_events e where e.board_id = b.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('type', x.event_type, 'at', x.created_at,
                  'actor', x.actor_profile_id) order by x.id), '[]'::jsonb)
               from (select e.* from public.chore_events e where e.board_id = b.id order by e.id limit 200) x));

  -- The permanent record, in the same transaction as the delete.
  insert into public.audit_events (organization_id, location_id, actor_profile_id, action, entity_type,
    entity_id, before_state, after_state, reason)
  values (b.organization_id, b.location_id, v_actor, 'chore_board_deleted', 'chore_board', b.id::text,
    v_before, null, v_reason);

  -- Children (columns, rows, runs, the board's own events) go through the FK cascade.
  delete from public.chore_boards where id = b.id;
  return 'deleted';
end;
$$;

revoke all on function public.chore_board_delete_check(uuid) from public, anon;
revoke all on function public.chore_board_delete_unused(uuid, text) from public, anon;
grant execute on function public.chore_board_delete_check(uuid) to authenticated;
grant execute on function public.chore_board_delete_unused(uuid, text) to authenticated;

commit;
