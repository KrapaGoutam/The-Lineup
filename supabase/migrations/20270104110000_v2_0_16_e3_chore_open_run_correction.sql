-- V2.0.16 E3: a manager corrects a cell of the CURRENT open run, with a mandatory reason.
--
-- Closed runs already have chore_cycle_correct (snapshot + append-only corrections); that path is
-- unchanged and a closed run stays immutable. This adds the missing sibling for the run that is
-- still open: chore_run_correct(board, expected run, chore, person, done, reason, request key).
--
-- Authority: the same location-scoped management resolver every Tasks management action uses
-- (private.chore_board_authorize(..., p_manager => true)); resolved from auth.uid() only. A
-- correction needs a reason of 3-300 characters and is attributable (who, when, why, before/after,
-- the ORIGINAL check's author and time) in the append-only public.chore_run_corrections.
--
-- History is preserved, never rewritten: the original cell_checked event stays; an undo removes only
-- the CURRENT-state completion row and appends events; a correction appends its own
-- 'cycle_corrected' event (scope 'open_run') and a chore_run_corrections row.
--
-- Rejections (nothing is written): not a manager here (42501); the run ended or is not the run
-- the caller was looking at (P0001, stale); a cell outside the run's frozen requirements (E1,
-- 22023); a cell already in the requested state (22023, duplicate); an any-one chore already done
-- by someone else (22023). A retry with the SAME request key returns 'duplicate' without writing.
-- Completion is recomputed from the frozen set. If the correction finishes the last required work
-- of an auto-reset board, the SYSTEM closes the run exactly as a tick does; a correction never
-- reopens a finished run.
--
-- Forward-only, additive (one table, one function). Rollback = stop calling it; the table is an
-- evidence record and is kept.
begin;

create table public.chore_run_corrections (
  id bigint generated always as identity primary key,
  cycle_id uuid not null,
  board_id uuid not null,
  organization_id uuid not null,
  row_id uuid not null,
  column_id uuid not null,
  done_before boolean not null,
  done_after boolean not null check (done_after is distinct from done_before),
  -- The ORIGINAL recorded check, copied so the correction reads on its own.
  before_completed_by_name text,
  before_completed_at timestamptz,
  reason text not null check (length(trim(reason)) between 3 and 300),
  corrected_by uuid not null references public.profiles (id),
  corrected_by_name text not null,
  request_key uuid,
  created_at timestamptz not null default now(),
  constraint chore_run_corrections_cycle_fk
    foreign key (cycle_id, board_id) references public.chore_cycles (id, board_id) on delete cascade,
  constraint chore_run_corrections_board_fk
    foreign key (board_id, organization_id) references public.chore_boards (id, organization_id) on delete cascade
);
create index chore_run_corrections_cell_idx on public.chore_run_corrections (cycle_id, row_id, column_id, id desc);
create index chore_run_corrections_board_idx on public.chore_run_corrections (board_id, organization_id);
create index chore_run_corrections_by_idx on public.chore_run_corrections (corrected_by);
create unique index chore_run_corrections_key_idx on public.chore_run_corrections (corrected_by, request_key)
  where request_key is not null;
create trigger chore_run_corrections_immutable before update or delete on public.chore_run_corrections
  for each row execute function private.chore_immutable();

alter table public.chore_run_corrections enable row level security;
revoke all on table public.chore_run_corrections from public, anon, authenticated;
grant select on table public.chore_run_corrections to authenticated;
create policy chore_run_corrections_select on public.chore_run_corrections for select to authenticated
  using (private.chore_board_manager(board_id));

create function public.chore_run_correct(
  p_board_id uuid, p_expected_cycle_id uuid, p_row_id uuid, p_column_id uuid,
  p_done boolean, p_reason text, p_request_key uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.chore_boards;
  cy public.chore_cycles;
  q public.chore_cycle_requirements;
  w public.chore_rows;
  c public.chore_columns;
  v_actor uuid := (select auth.uid());
  v_done boolean := coalesce(p_done, false);
  v_reason text := trim(coalesce(p_reason, ''));
  v_name text;
  v_prev public.chore_completions;
  v_other record;
  v_count integer;
begin
  -- Authorize first: a manager of THIS location only (same answer for "missing" and "not yours").
  b := private.chore_board_authorize(p_board_id, true, 'share', true);
  if p_expected_cycle_id is null then
    raise exception 'Reload to see the current run, then correct it.' using errcode = 'P0001';
  end if;
  if length(v_reason) not between 3 and 300 then
    raise exception 'Give a reason for the correction (3 to 300 characters).' using errcode = '22023';
  end if;

  -- Retry of an already-applied request: answer, write nothing.
  if p_request_key is not null and exists (
       select 1 from public.chore_run_corrections k
       where k.corrected_by = v_actor and k.request_key = p_request_key) then
    return 'duplicate';
  end if;

  -- The run row is locked BEFORE anything is judged, so corrections and ticks of one board serialise.
  select * into cy from public.chore_cycles
  where board_id = b.id and status = 'open' for update;
  -- Re-check the key now that the run is locked: a parallel copy of the same request that was
  -- queued behind us must answer 'duplicate', not trip over the state we just changed.
  if p_request_key is not null and exists (
       select 1 from public.chore_run_corrections k
       where k.corrected_by = v_actor and k.request_key = p_request_key) then
    return 'duplicate';
  end if;
  if not found or cy.id <> p_expected_cycle_id then
    raise exception 'This run has already ended. Reload to see the current run.' using errcode = 'P0001';
  end if;
  if private.chore_run_period_ended(b, cy) then
    raise exception 'This run has already ended for its day. Reload to see the current run.' using errcode = 'P0001';
  end if;

  select * into q from public.chore_cycle_requirements
  where cycle_id = cy.id and row_id = p_row_id and column_id = p_column_id;
  if q.cycle_id is null then
    if exists (select 1 from public.chore_cycle_requirements r where r.cycle_id = cy.id and r.row_id = p_row_id)
       and exists (select 1 from public.chore_cycle_requirements r where r.cycle_id = cy.id and r.column_id = p_column_id) then
      raise exception 'That chore does not apply to this column.' using errcode = '22023';
    end if;
    raise exception 'That chore or person is not part of this run. It starts with the next run.' using errcode = '22023';
  end if;
  select * into w from public.chore_rows where id = p_row_id and board_id = b.id;
  select * into c from public.chore_columns where id = p_column_id and board_id = b.id;
  if w.id is null or c.id is null then
    raise exception 'That chore or column is not available.' using errcode = '22023';
  end if;

  select * into v_prev from public.chore_completions
  where cycle_id = cy.id and row_id = w.id and column_id = c.id;
  if (v_prev.id is not null) = v_done then
    raise exception 'That cell is already %. Nothing to correct.',
      case when v_done then 'done' else 'not done' end using errcode = '22023';
  end if;

  select p.display_name into v_name from public.profiles p where p.id = v_actor;

  if v_done then
    if q.requirement_mode = 'any_one' then
      select cp.column_id, cp.completed_by_name into v_other
      from public.chore_completions cp
      where cp.cycle_id = cy.id and cp.row_id = w.id and cp.column_id <> c.id limit 1;
      if found then
        raise exception 'This chore is already done by %.', v_other.completed_by_name using errcode = '22023';
      end if;
    end if;
    insert into public.chore_completions (board_id, organization_id, cycle_id, row_id, column_id,
      completed_by, completed_by_name, entered_as)
    values (b.id, b.organization_id, cy.id, w.id, c.id, v_actor, coalesce(v_name, 'Unknown'), 'manager_correction');
    perform private.chore_emit(b, cy.id, w.id, c.id, 'cell_checked',
      jsonb_build_object('entered_as', 'manager_correction', 'assigned_profile_id', c.profile_id,
        'row_title', w.title, 'column_label', c.label, 'correction', true, 'reason', v_reason));
    if cy.structure_version_start is null then
      update public.chore_cycles set structure_version_start = b.structure_version where id = cy.id;
    end if;
  else
    delete from public.chore_completions where id = v_prev.id;
    perform private.chore_emit(b, cy.id, w.id, c.id, 'cell_unchecked',
      jsonb_build_object('entered_as', 'manager_correction', 'assigned_profile_id', c.profile_id,
        'previous_completed_by', v_prev.completed_by, 'corrected', true, 'correction', true,
        'reason', v_reason, 'row_title', w.title, 'column_label', c.label));
  end if;

  insert into public.chore_run_corrections (cycle_id, board_id, organization_id, row_id, column_id,
    done_before, done_after, before_completed_by_name, before_completed_at, reason, corrected_by,
    corrected_by_name, request_key)
  values (cy.id, b.id, b.organization_id, w.id, c.id, v_prev.id is not null, v_done,
    v_prev.completed_by_name, v_prev.completed_at, v_reason, v_actor, coalesce(v_name, 'Unknown'), p_request_key);
  perform private.chore_emit(b, cy.id, w.id, c.id, 'cycle_corrected', jsonb_build_object(
    'scope', 'open_run', 'from', v_prev.id is not null, 'to', v_done, 'reason', v_reason, 'sequence', cy.sequence));

  -- Completion is recomputed from the run's frozen requirements, exactly as a tick does.
  if v_done and b.reset_intent = 'automatic_after_completion'
     and private.chore_cycle_is_complete(b.id, cy.id) then
    if private.chore_finish_cycle(b, cy.id, 'completed', 'automatic', null, 'system', null) then
      if b.recurrence_intent = 'continuous' then
        perform private.chore_start_run(b, 'system', null, null);
      end if;
      return 'corrected_closed';
    end if;
  end if;
  return 'corrected';
end;
$$;

revoke all on function public.chore_run_correct(uuid, uuid, uuid, uuid, boolean, text, uuid) from public, anon;
grant execute on function public.chore_run_correct(uuid, uuid, uuid, uuid, boolean, text, uuid) to authenticated;

commit;
