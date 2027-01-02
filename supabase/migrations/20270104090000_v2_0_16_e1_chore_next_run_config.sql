-- V2.0.16 E1: Chore Wheel configuration edits apply from the NEXT run.
--
-- Until now every row / column edit was live: chore_cycle_progress read the live structure, so
-- archiving a chore (or adding one) silently changed what the ACTIVE run needed. Worst case, the
-- last unfinished required chore was removed and the run became "complete" (auto-closed as
-- Completed) although nobody did the work.
--
-- Model: the moment a run opens, the cells it requires are frozen in chore_cycle_requirements
-- (one row per chore x person-column, with the chore's required flag and rule as they were).
-- Progress, completion, ticking and the closing snapshot all read that frozen set. The live
-- structure is now only the template for the NEXT run. Run-less edits (a brand-new board whose run
-- opened empty, or a chore list still being set up) are the one exception: until the FIRST check is
-- recorded on a run, structure edits re-freeze it, otherwise a new board could never be set up.
--
-- Forward-only and additive. Existing open runs are backfilled from the live structure at apply
-- time (so nothing changes for them). Closed runs are untouched (their snapshots are immutable).
-- Public RPC signatures are unchanged (chore_cell_set keeps its ACL via CREATE OR REPLACE).
-- Rollback: application rollback / disable; the table is additive and safe to leave in place.
begin;

create table public.chore_cycle_requirements (
  cycle_id uuid not null,
  board_id uuid not null,
  organization_id uuid not null,
  -- Plain identifiers: a later archive of the chore or person never edits the frozen run.
  row_id uuid not null,
  column_id uuid not null,
  is_required boolean not null,
  requirement_mode text not null check (requirement_mode in ('all_columns', 'selected_columns', 'any_one')),
  primary key (cycle_id, row_id, column_id),
  constraint chore_cycle_requirements_cycle_fk
    foreign key (cycle_id, board_id) references public.chore_cycles (id, board_id) on delete cascade,
  constraint chore_cycle_requirements_board_fk
    foreign key (board_id, organization_id) references public.chore_boards (id, organization_id) on delete cascade
);
create index chore_cycle_requirements_board_idx on public.chore_cycle_requirements (board_id, organization_id);

alter table public.chore_cycle_requirements enable row level security;
revoke all on table public.chore_cycle_requirements from public, anon, authenticated;
grant select on table public.chore_cycle_requirements to authenticated;
create policy chore_cycle_requirements_select on public.chore_cycle_requirements for select to authenticated
  using (private.chore_board_visible(board_id));

-- Freezes the LIVE structure into one run. Idempotent per run (primary key).
create function private.chore_cycle_freeze_requirements(p_cycle_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare cy public.chore_cycles;
begin
  select * into cy from public.chore_cycles where id = p_cycle_id;
  if not found then return; end if;
  insert into public.chore_cycle_requirements (cycle_id, board_id, organization_id, row_id, column_id,
    is_required, requirement_mode)
  select cy.id, cy.board_id, cy.organization_id, r.id, c.id, r.is_required, r.requirement_mode
  from public.chore_rows r
  join public.chore_columns c on c.board_id = r.board_id and c.archived_at is null and c.is_active
  where r.board_id = cy.board_id and r.archived_at is null and r.is_active
    and (r.requirement_mode <> 'selected_columns'
         or exists (select 1 from public.chore_row_columns rc where rc.row_id = r.id and rc.column_id = c.id))
  on conflict do nothing;
end;
$$;
revoke all on function private.chore_cycle_freeze_requirements(uuid) from public, anon, authenticated;

create function private.chore_cycles_freeze_on_open()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'open' then
    perform private.chore_cycle_freeze_requirements(new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.chore_cycles_freeze_on_open() from public, anon, authenticated;
create trigger chore_cycles_freeze_on_open after insert on public.chore_cycles
  for each row execute function private.chore_cycles_freeze_on_open();

-- A run that opened with no required work and has recorded nothing adopts template edits;
-- any other run keeps what it froze. Called from the structure-edit trigger (board lock held).
create function private.chore_cycle_refreeze_if_pristine(p_board_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_cycle uuid;
begin
  select id into v_cycle from public.chore_cycles where board_id = p_board_id and status = 'open' for update;
  if v_cycle is null then return; end if;
  -- Pristine = nothing was ever recorded on this run (structure_version_start is set by the first
  -- check; the completion test also covers a tick that was later unticked).
  if (select structure_version_start from public.chore_cycles where id = v_cycle) is not null then
    return;
  end if;
  if exists (select 1 from public.chore_completions cp where cp.cycle_id = v_cycle) then
    return;
  end if;
  delete from public.chore_cycle_requirements where cycle_id = v_cycle;
  perform private.chore_cycle_freeze_requirements(v_cycle);
end;
$$;
revoke all on function private.chore_cycle_refreeze_if_pristine(uuid) from public, anon, authenticated;

create or replace function private.chore_structure_bump()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_board uuid := coalesce(new.board_id, old.board_id);
begin
  -- Cascading deletes (board / organization removal) run at trigger depth > 1.
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  update public.chore_boards set structure_version = structure_version + 1 where id = v_board;
  perform private.chore_cycle_refreeze_if_pristine(v_board);
  return null;
end;
$$;

-- Existing open runs keep exactly what they are counted against today.
insert into public.chore_cycle_requirements (cycle_id, board_id, organization_id, row_id, column_id,
  is_required, requirement_mode)
select cy.id, cy.board_id, cy.organization_id, r.id, c.id, r.is_required, r.requirement_mode
from public.chore_cycles cy
join public.chore_rows r on r.board_id = cy.board_id and r.archived_at is null and r.is_active
join public.chore_columns c on c.board_id = cy.board_id and c.archived_at is null and c.is_active
where cy.status = 'open'
  and (r.requirement_mode <> 'selected_columns'
       or exists (select 1 from public.chore_row_columns rc where rc.row_id = r.id and rc.column_id = c.id))
on conflict do nothing;
-- A completion already recorded against a cell the live structure no longer lists (archived after
-- the tick) must stay visible to its run.
insert into public.chore_cycle_requirements (cycle_id, board_id, organization_id, row_id, column_id,
  is_required, requirement_mode)
select cp.cycle_id, cp.board_id, cp.organization_id, cp.row_id, cp.column_id, r.is_required, r.requirement_mode
from public.chore_completions cp
join public.chore_cycles cy on cy.id = cp.cycle_id and cy.status = 'open'
join public.chore_rows r on r.id = cp.row_id
on conflict do nothing;

-- Progress over the FROZEN set. Same counting rules as before (all columns = every frozen column of
-- the chore; selected = the frozen selected columns; any one = a single check satisfied by any
-- frozen column; optional chores never count toward the required total).
create or replace function private.chore_cycle_progress(p_board_id uuid, p_cycle_id uuid)
returns table (required_total integer, required_done integer, optional_total integer, optional_done integer)
language sql stable security definer set search_path = '' as $$
  with per_row as (
    select q.row_id, q.is_required, q.requirement_mode as mode, count(*)::integer as cols, count(cp.id)::integer as done
    from public.chore_cycle_requirements q
    left join public.chore_completions cp
      on cp.cycle_id = q.cycle_id and cp.row_id = q.row_id and cp.column_id = q.column_id
    where q.cycle_id = p_cycle_id and q.board_id = p_board_id
    group by q.row_id, q.is_required, q.requirement_mode
  ), counted as (
    select is_required,
      case when mode = 'any_one' then 1 else cols end as total,
      case when mode = 'any_one' then (case when done > 0 then 1 else 0 end) else done end as done
    from per_row
  )
  select coalesce(sum(total) filter (where is_required), 0)::integer,
         coalesce(sum(done) filter (where is_required), 0)::integer,
         coalesce(sum(total) filter (where not is_required), 0)::integer,
         coalesce(sum(done) filter (where not is_required), 0)::integer
  from counted;
$$;

create or replace function private.chore_finish_cycle(
  p_board public.chore_boards, p_cycle_id uuid, p_status text, p_trigger text,
  p_by uuid, p_by_kind text, p_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  cy public.chore_cycles;
  pr record;
  v_name text;
  v_period date;
  v_date date;
  v_changed boolean;
begin
  select * into cy from public.chore_cycles where id = p_cycle_id and board_id = p_board.id for update;
  if not found then
    raise exception 'That run does not exist or you cannot use it.' using errcode = '42501';
  end if;
  if cy.status <> 'open' then
    return false;
  end if;
  select * into pr from private.chore_cycle_progress(p_board.id, cy.id);
  v_period := private.chore_period_start(p_board.recurrence_intent, cy.business_date);
  v_date := coalesce(v_period, private.chore_local_date(p_board.location_id));
  v_changed := cy.structure_version_start is not null
    and cy.structure_version_start <> p_board.structure_version;
  if p_by_kind = 'user' then
    select display_name into v_name from public.profiles where id = p_by;
  end if;

  insert into public.chore_cycle_snapshots (cycle_id, board_id, organization_id, location_id, board_name,
    sequence, final_status, outcome, close_trigger, business_date, period_key, recurrence_intent,
    reset_intent, staff_access, manager_override, structure_version, structure_changed,
    required_total, required_done, optional_total, optional_done, opened_at, opened_by_kind,
    closed_at, closed_by, closed_by_kind, closed_by_name, note)
  values (cy.id, p_board.id, p_board.organization_id, p_board.location_id, p_board.name,
    cy.sequence, p_status, case when p_status = 'completed' then 'completed' else 'not_completed' end,
    p_trigger, v_date, cy.period_key, p_board.recurrence_intent, p_board.reset_intent,
    p_board.staff_access, p_board.manager_override, p_board.structure_version, v_changed,
    pr.required_total, pr.required_done, pr.optional_total, pr.optional_done, cy.opened_at,
    cy.opened_by_kind, now(), case when p_by_kind = 'user' then p_by end, p_by_kind, v_name,
    nullif(trim(coalesce(p_note, '')), ''));

  -- E1: the snapshot records what THIS run was held to (its frozen requirement set), with the
  -- chore / person names as they read now. Anything the run required is kept even if it has
  -- since been archived (was_live = false).
  insert into public.chore_cycle_snapshot_rows (cycle_id, row_id, board_id, organization_id, title,
    instructions, is_required, requirement_mode, sort_order, selected_column_ids, was_live)
  select cy.id, r.id, p_board.id, p_board.organization_id, r.title, r.instructions, f.is_required,
    f.requirement_mode, r.sort_order,
    case when f.requirement_mode = 'selected_columns' then f.column_ids else '{}'::uuid[] end,
    (r.is_active and r.archived_at is null)
  from (select q.row_id, bool_or(q.is_required) as is_required, min(q.requirement_mode) as requirement_mode,
               array_agg(q.column_id order by q.column_id) as column_ids
        from public.chore_cycle_requirements q where q.cycle_id = cy.id group by q.row_id) f
  join public.chore_rows r on r.id = f.row_id;
  insert into public.chore_cycle_snapshot_columns (cycle_id, column_id, board_id, organization_id, label,
    profile_id, profile_name, sort_order, was_live)
  select cy.id, c.id, p_board.id, p_board.organization_id, c.label, c.profile_id,
    (select pf.display_name from public.profiles pf where pf.id = c.profile_id),
    c.sort_order, (c.is_active and c.archived_at is null)
  from public.chore_columns c
  where c.board_id = p_board.id
    and exists (select 1 from public.chore_cycle_requirements q where q.cycle_id = cy.id and q.column_id = c.id);
  insert into public.chore_cycle_snapshot_cells (cycle_id, row_id, column_id, board_id, organization_id,
    completed_by, completed_by_name, completed_at, entered_as)
  select cy.id, cp.row_id, cp.column_id, p_board.id, p_board.organization_id,
    cp.completed_by, cp.completed_by_name, cp.completed_at, cp.entered_as
  from public.chore_completions cp where cp.cycle_id = cy.id;

  update public.chore_cycles set status = p_status, closed_at = now(),
    closed_by = case when p_by_kind = 'user' then p_by end, closed_by_kind = p_by_kind,
    close_trigger = p_trigger, close_note = nullif(trim(coalesce(p_note, '')), '')
  where id = cy.id;

  if p_by_kind = 'user' then
    perform private.chore_emit(p_board, cy.id, null, null, 'cycle_closed', jsonb_build_object(
      'status', p_status, 'trigger', p_trigger, 'note', p_note, 'sequence', cy.sequence,
      'required_total', pr.required_total, 'required_done', pr.required_done));
  else
    perform private.chore_emit_system(p_board, cy.id, 'cycle_closed', jsonb_build_object(
      'status', p_status, 'trigger', p_trigger, 'sequence', cy.sequence,
      'required_total', pr.required_total, 'required_done', pr.required_done));
  end if;
  return true;
end;
$$;
revoke all on function private.chore_finish_cycle(public.chore_boards, uuid, text, text, uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Tick / untick against the run's FROZEN set
-- ---------------------------------------------------------------------
-- Same signature, authority and closing behaviour as 20261123090000; the only change is that a
-- cell must belong to the run's frozen requirements (a chore or person added after the run opened
-- starts with the NEXT run), and a chore / person archived since the run opened stays tickable for
-- management until the run ends (a retired person cannot tick their own column any more).
create or replace function public.chore_cell_set(
  p_board_id uuid, p_row_id uuid, p_column_id uuid, p_done boolean, p_expected_cycle_id uuid default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.chore_boards;
  cy public.chore_cycles;
  w public.chore_rows;
  c public.chore_columns;
  q public.chore_cycle_requirements;
  v_actor uuid := (select auth.uid());
  v_done boolean := coalesce(p_done, false);
  v_cycle uuid;
  v_as text;
  v_name text;
  v_other record;
  v_count integer;
  v_prev uuid;
  v_col_live boolean;
begin
  b := private.chore_board_authorize(p_board_id, false, 'share', true);

  v_cycle := private.chore_open_cycle(b.id);
  if v_cycle is null then
    raise exception 'This board is between runs. The next run has not started yet.' using errcode = '22023';
  end if;
  select * into cy from public.chore_cycles where id = v_cycle for update;
  if cy.status <> 'open' or (p_expected_cycle_id is not null and p_expected_cycle_id <> cy.id) then
    raise exception 'This run has already ended. Reload to see the current run.' using errcode = 'P0001';
  end if;
  if private.chore_run_period_ended(b, cy) then
    raise exception 'This run has already ended for its day. Reload to see the current run, then check it again.' using errcode = 'P0001';
  end if;

  select * into q from public.chore_cycle_requirements
  where cycle_id = cy.id and row_id = p_row_id and column_id = p_column_id;
  if q.cycle_id is null then
    -- Both the chore and the person belong to this run but the chore does not apply to that
    -- person (selected-people rule): say so, as before. Otherwise it was added after the run began.
    if exists (select 1 from public.chore_cycle_requirements r where r.cycle_id = cy.id and r.row_id = p_row_id)
       and exists (select 1 from public.chore_cycle_requirements r where r.cycle_id = cy.id and r.column_id = p_column_id) then
      raise exception 'That chore does not apply to this column.' using errcode = '22023';
    end if;
    raise exception 'That chore or person starts with the next run.' using errcode = '22023';
  end if;
  select * into w from public.chore_rows where id = p_row_id and board_id = b.id for update;
  select * into c from public.chore_columns where id = p_column_id and board_id = b.id;
  if w.id is null or c.id is null then
    raise exception 'That chore or column is not available.' using errcode = '22023';
  end if;
  v_col_live := c.archived_at is null and c.is_active;

  if v_col_live and c.profile_id = v_actor then
    v_as := 'self';
  elsif v_col_live and c.profile_id is null
        and private.tasks_workforce_eligible(b.organization_id, b.location_id, v_actor) then
    v_as := 'position';
  elsif v_col_live and b.staff_access = 'any_workforce'
        and private.tasks_workforce_eligible(b.organization_id, b.location_id, v_actor) then
    v_as := 'shared';
  elsif private.tasks_is_manager(b.organization_id, b.location_id) then
    v_as := 'manager_correction';
  else
    raise exception 'You can only update your own column on this board.' using errcode = '42501';
  end if;

  if v_done then
    if q.requirement_mode = 'any_one' then
      select cp.column_id, cp.completed_by_name into v_other
      from public.chore_completions cp
      where cp.cycle_id = cy.id and cp.row_id = w.id and cp.column_id <> c.id limit 1;
      if found then
        raise exception 'This chore is already done by %.', v_other.completed_by_name using errcode = '22023';
      end if;
    end if;
    select p.display_name into v_name from public.profiles p where p.id = v_actor;
    insert into public.chore_completions (board_id, organization_id, cycle_id, row_id, column_id,
      completed_by, completed_by_name, entered_as)
    values (b.id, b.organization_id, cy.id, w.id, c.id, v_actor, coalesce(v_name, 'Unknown'), v_as)
    on conflict (cycle_id, row_id, column_id) do nothing;
    get diagnostics v_count = row_count;
    if v_count = 0 then
      return 'unchanged';
    end if;
    perform private.chore_emit(b, cy.id, w.id, c.id, 'cell_checked',
      jsonb_build_object('entered_as', v_as, 'assigned_profile_id', c.profile_id,
        'row_title', w.title, 'column_label', c.label));
    if cy.structure_version_start is null then
      update public.chore_cycles set structure_version_start = b.structure_version where id = cy.id;
    end if;
    if b.reset_intent = 'automatic_after_completion'
       and private.chore_cycle_is_complete(b.id, cy.id) then
      if private.chore_finish_cycle(b, cy.id, 'completed', 'automatic', null, 'system', null) then
        if b.recurrence_intent = 'continuous' then
          perform private.chore_start_run(b, 'system', null, null);
        end if;
        return 'checked_closed';
      end if;
    end if;
    return 'checked';
  end if;

  delete from public.chore_completions
  where cycle_id = cy.id and row_id = w.id and column_id = c.id
  returning completed_by into v_prev;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    return 'unchanged';
  end if;
  perform private.chore_emit(b, cy.id, w.id, c.id, 'cell_unchecked',
    jsonb_build_object('entered_as', v_as, 'assigned_profile_id', c.profile_id,
      'previous_completed_by', v_prev,
      'corrected', v_prev is distinct from v_actor, 'row_title', w.title, 'column_label', c.label));
  return 'unchecked';
end;
$$;

commit;
