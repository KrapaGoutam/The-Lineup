-- V2.0.16 FINANCE-01: atomic Payroll writes (additive; no data change).
--
-- Seven SECURITY DEFINER RPCs, each performing the domain write AND its required
-- audit_events row in ONE transaction, so an audit failure rolls the write back
-- (today the app writes the row, then the audit row, then tries to compensate).
-- Modelled on public.unconfirm_payroll_payment, which is left exactly as it is.
--
--   payroll_period_lock / payroll_period_unlock
--   payroll_payment_record / payroll_payment_edit_draft / payroll_payment_delete_draft
--   payroll_payment_confirm
--   payroll_adjustment_record
--
-- Rules carried over unchanged: integer cents; balance = gross - confirmed payments -
-- adjustments (not touched here); confirmed payments immutable (trigger); adjustments
-- append-only; authorization = private.payroll_can_manage_period + module switch (the
-- same checks the RLS policies use); the actor is auth.uid(), never an argument.
-- Every function authorizes before it reveals anything about the row.
--
-- Idempotency: payment_record and adjustment_record accept an optional client key.
-- The first call with a key does the work; a repeat by the same actor returns the
-- same row and writes nothing (no second row, no second audit event).
--
-- Rollout: functions first, then the application; the new path is OFF until the
-- server flag PAYROLL_ATOMIC_RPC=true. Rollback: switch the flag off (the legacy
-- path is untouched); functions and the key table may then stay (harmless) or be
-- dropped in a later migration once no key row is needed for audit.

create table if not exists public.payroll_operation_keys (
  key uuid primary key,
  actor_profile_id uuid not null,
  operation text not null check (operation in ('payment_record', 'adjustment_record')),
  entity_id bigint,
  created_at timestamptz not null default now()
);
alter table public.payroll_operation_keys enable row level security;
revoke all on table public.payroll_operation_keys from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- helpers (private)
-- ----------------------------------------------------------------------------
create or replace function private.payroll_rpc_user_error(p_message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_message using errcode = 'P0001', hint = 'payroll_user';
end;
$$;
revoke all on function private.payroll_rpc_user_error(text) from public, anon, authenticated;

-- Loads and locks a period, authorizes the caller, checks the module switch.
create or replace function private.payroll_rpc_period(
  p_period_id bigint,
  p_actor uuid,
  p_not_found text default 'That payroll period could not be found.'
)
returns public.payroll_periods
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period public.payroll_periods;
begin
  if p_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  -- Authorize first; "missing" and "not yours" answer the same way.
  if not coalesce(private.payroll_can_manage_period(p_period_id), false) then
    perform private.payroll_rpc_user_error(p_not_found);
  end if;
  select * into v_period from public.payroll_periods where id = p_period_id for update;
  if v_period.id is null then
    perform private.payroll_rpc_user_error(p_not_found);
  end if;
  if not private.payroll_period_module_allows(p_period_id) then
    perform private.payroll_rpc_user_error('Payroll is not enabled for this location.');
  end if;
  return v_period;
end;
$$;
revoke all on function private.payroll_rpc_period(bigint, uuid, text) from public, anon, authenticated;

create or replace function private.payroll_rpc_audit(
  p_period public.payroll_periods,
  p_actor uuid,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_before jsonb,
  p_after jsonb,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_events (
    organization_id, location_id, actor_profile_id, action, entity_type,
    entity_id, before_state, after_state, reason
  ) values (
    p_period.organization_id, p_period.location_id, p_actor, p_action, p_entity_type,
    p_entity_id, p_before, p_after, p_reason
  );
end;
$$;
revoke all on function private.payroll_rpc_audit(public.payroll_periods, uuid, text, text, text, jsonb, jsonb, text) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- lock / unlock
-- ----------------------------------------------------------------------------
create or replace function public.payroll_period_lock(p_period_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_period public.payroll_periods;
begin
  v_period := private.payroll_rpc_period(p_period_id, v_actor);
  if v_period.status = 'locked' then
    perform private.payroll_rpc_user_error('This payroll period is already locked.');
  end if;
  update public.payroll_periods
  set status = 'locked', locked_at = now(), locked_by = v_actor
  where id = p_period_id;
  perform private.payroll_rpc_audit(v_period, v_actor, 'payroll_period_locked', 'payroll_period',
    p_period_id::text, jsonb_build_object('status', 'draft'), jsonb_build_object('status', 'locked'), null);
end;
$$;

create or replace function public.payroll_period_unlock(p_period_id bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_period public.payroll_periods;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  v_period := private.payroll_rpc_period(p_period_id, v_actor);
  if length(v_reason) < 3 or length(v_reason) > 500 then
    perform private.payroll_rpc_user_error('A reason of 3 to 500 characters is required to unlock a period.');
  end if;
  if v_period.status <> 'locked' then
    perform private.payroll_rpc_user_error('This payroll period isn''t locked.');
  end if;
  update public.payroll_periods
  set status = 'draft', locked_at = null, locked_by = null
  where id = p_period_id;
  perform private.payroll_rpc_audit(v_period, v_actor, 'payroll_period_unlocked', 'payroll_period',
    p_period_id::text,
    jsonb_build_object('status', 'locked', 'locked_at', v_period.locked_at, 'locked_by', v_period.locked_by),
    jsonb_build_object('status', 'draft', 'reason', v_reason), v_reason);
end;
$$;

-- ----------------------------------------------------------------------------
-- payments
-- ----------------------------------------------------------------------------
create or replace function public.payroll_payment_record(
  p_period_id bigint,
  p_amount_cents integer,
  p_payment_date date,
  p_comment text default null,
  p_idempotency_key uuid default null
)
returns public.payroll_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_period public.payroll_periods;
  v_payment public.payroll_payments;
  v_key public.payroll_operation_keys;
  v_inserted boolean;
begin
  v_period := private.payroll_rpc_period(p_period_id, v_actor);
  if p_amount_cents is null or p_amount_cents <= 0 then
    perform private.payroll_rpc_user_error('Enter an amount greater than zero.');
  end if;
  if p_payment_date is null then
    perform private.payroll_rpc_user_error('Choose the date the payment was made.');
  end if;

  if p_idempotency_key is not null then
    insert into public.payroll_operation_keys (key, actor_profile_id, operation)
    values (p_idempotency_key, v_actor, 'payment_record')
    on conflict (key) do nothing;
    get diagnostics v_inserted = row_count;
    if not v_inserted then
      select * into v_key from public.payroll_operation_keys where key = p_idempotency_key;
      if v_key.actor_profile_id is distinct from v_actor or v_key.operation <> 'payment_record' then
        perform private.payroll_rpc_user_error('That request key was already used for a different operation.');
      end if;
      select * into v_payment from public.payroll_payments
      where id = v_key.entity_id and payroll_period_id = p_period_id;
      if v_payment.id is null then
        perform private.payroll_rpc_user_error('That request key was already used for a different operation.');
      end if;
      return v_payment; -- duplicate: same row back, nothing written
    end if;
  end if;

  insert into public.payroll_payments (
    organization_id, payroll_period_id, amount_cents, payment_date, comment, created_by
  ) values (
    v_period.organization_id, p_period_id, p_amount_cents, p_payment_date,
    nullif(trim(coalesce(p_comment, '')), ''), v_actor
  ) returning * into v_payment;

  if p_idempotency_key is not null then
    update public.payroll_operation_keys set entity_id = v_payment.id where key = p_idempotency_key;
  end if;

  perform private.payroll_rpc_audit(v_period, v_actor, 'payroll_payment_recorded', 'payroll_payment',
    v_payment.id::text, null,
    jsonb_build_object('amount_cents', v_payment.amount_cents, 'payment_date', v_payment.payment_date), null);
  return v_payment;
end;
$$;

create or replace function public.payroll_payment_edit_draft(
  p_payment_id bigint,
  p_amount_cents integer,
  p_payment_date date,
  p_comment text default null
)
returns public.payroll_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_old public.payroll_payments;
  v_period public.payroll_periods;
  v_new public.payroll_payments;
begin
  select * into v_old from public.payroll_payments where id = p_payment_id;
  if v_old.id is null then
    perform private.payroll_rpc_user_error('That payment could not be found.');
  end if;
  v_period := private.payroll_rpc_period(
    v_old.payroll_period_id, v_actor, 'That payment could not be found.'
  );
  select * into v_old from public.payroll_payments where id = p_payment_id for update;
  if v_old.status = 'confirmed' then
    perform private.payroll_rpc_user_error('This payment is confirmed and can no longer be edited. Record a manual adjustment instead.');
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    perform private.payroll_rpc_user_error('Enter an amount greater than zero.');
  end if;
  update public.payroll_payments
  set amount_cents = p_amount_cents, payment_date = p_payment_date,
      comment = nullif(trim(coalesce(p_comment, '')), ''), updated_at = now()
  where id = p_payment_id
  returning * into v_new;
  perform private.payroll_rpc_audit(v_period, v_actor, 'payroll_payment_edited', 'payroll_payment',
    p_payment_id::text,
    jsonb_build_object('amount_cents', v_old.amount_cents, 'payment_date', v_old.payment_date),
    jsonb_build_object('amount_cents', v_new.amount_cents, 'payment_date', v_new.payment_date), null);
  return v_new;
end;
$$;

create or replace function public.payroll_payment_delete_draft(p_payment_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_old public.payroll_payments;
  v_period public.payroll_periods;
begin
  select * into v_old from public.payroll_payments where id = p_payment_id;
  if v_old.id is null then
    perform private.payroll_rpc_user_error('That payment could not be found.');
  end if;
  v_period := private.payroll_rpc_period(
    v_old.payroll_period_id, v_actor, 'That payment could not be found.'
  );
  select * into v_old from public.payroll_payments where id = p_payment_id for update;
  if v_old.status = 'confirmed' then
    perform private.payroll_rpc_user_error('This payment is confirmed and can no longer be deleted. Record a manual adjustment instead.');
  end if;
  delete from public.payroll_payments where id = p_payment_id;
  perform private.payroll_rpc_audit(v_period, v_actor, 'payroll_payment_deleted', 'payroll_payment',
    p_payment_id::text,
    jsonb_build_object('amount_cents', v_old.amount_cents, 'payment_date', v_old.payment_date), null, null);
end;
$$;

create or replace function public.payroll_payment_confirm(p_payment_id bigint)
returns public.payroll_payments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_old public.payroll_payments;
  v_period public.payroll_periods;
  v_new public.payroll_payments;
begin
  select * into v_old from public.payroll_payments where id = p_payment_id;
  if v_old.id is null then
    perform private.payroll_rpc_user_error('That payment could not be found.');
  end if;
  v_period := private.payroll_rpc_period(
    v_old.payroll_period_id, v_actor, 'That payment could not be found.'
  );
  select * into v_old from public.payroll_payments where id = p_payment_id for update;
  if v_old.status = 'confirmed' then
    perform private.payroll_rpc_user_error('This payment is already confirmed.');
  end if;
  update public.payroll_payments
  set status = 'confirmed', confirmed_at = now(), confirmed_by = v_actor
  where id = p_payment_id
  returning * into v_new;
  -- Confirmation is irreversible by trigger; the audit row now shares its
  -- transaction, so a failed audit can no longer leave an unaudited confirmation.
  perform private.payroll_rpc_audit(v_period, v_actor, 'payroll_payment_confirmed', 'payroll_payment',
    p_payment_id::text, jsonb_build_object('status', 'draft'), jsonb_build_object('status', 'confirmed'), null);
  return v_new;
end;
$$;

-- ----------------------------------------------------------------------------
-- adjustments (append-only)
-- ----------------------------------------------------------------------------
create or replace function public.payroll_adjustment_record(
  p_period_id bigint,
  p_delta_cents integer,
  p_reason text,
  p_idempotency_key uuid default null
)
returns public.payroll_adjustments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_period public.payroll_periods;
  v_adj public.payroll_adjustments;
  v_key public.payroll_operation_keys;
  v_inserted boolean;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  v_period := private.payroll_rpc_period(p_period_id, v_actor);
  if p_delta_cents is null or p_delta_cents = 0 then
    perform private.payroll_rpc_user_error('An adjustment must be a nonzero amount.');
  end if;
  if length(v_reason) < 3 or length(v_reason) > 500 then
    perform private.payroll_rpc_user_error('Enter a reason (3 to 500 characters).');
  end if;

  if p_idempotency_key is not null then
    insert into public.payroll_operation_keys (key, actor_profile_id, operation)
    values (p_idempotency_key, v_actor, 'adjustment_record')
    on conflict (key) do nothing;
    get diagnostics v_inserted = row_count;
    if not v_inserted then
      select * into v_key from public.payroll_operation_keys where key = p_idempotency_key;
      if v_key.actor_profile_id is distinct from v_actor or v_key.operation <> 'adjustment_record' then
        perform private.payroll_rpc_user_error('That request key was already used for a different operation.');
      end if;
      select * into v_adj from public.payroll_adjustments
      where id = v_key.entity_id and payroll_period_id = p_period_id;
      if v_adj.id is null then
        perform private.payroll_rpc_user_error('That request key was already used for a different operation.');
      end if;
      return v_adj;
    end if;
  end if;

  insert into public.payroll_adjustments (organization_id, payroll_period_id, delta_cents, reason, created_by)
  values (v_period.organization_id, p_period_id, p_delta_cents, v_reason, v_actor)
  returning * into v_adj;

  if p_idempotency_key is not null then
    update public.payroll_operation_keys set entity_id = v_adj.id where key = p_idempotency_key;
  end if;

  perform private.payroll_rpc_audit(v_period, v_actor, 'payroll_adjustment_recorded', 'payroll_adjustment',
    v_adj.id::text, null,
    jsonb_build_object('delta_cents', v_adj.delta_cents, 'reason', v_adj.reason), v_reason);
  return v_adj;
end;
$$;

-- ----------------------------------------------------------------------------
-- grants
-- ----------------------------------------------------------------------------
revoke all on function public.payroll_period_lock(bigint) from public, anon;
revoke all on function public.payroll_period_unlock(bigint, text) from public, anon;
revoke all on function public.payroll_payment_record(bigint, integer, date, text, uuid) from public, anon;
revoke all on function public.payroll_payment_edit_draft(bigint, integer, date, text) from public, anon;
revoke all on function public.payroll_payment_delete_draft(bigint) from public, anon;
revoke all on function public.payroll_payment_confirm(bigint) from public, anon;
revoke all on function public.payroll_adjustment_record(bigint, integer, text, uuid) from public, anon;
grant execute on function public.payroll_period_lock(bigint) to authenticated;
grant execute on function public.payroll_period_unlock(bigint, text) to authenticated;
grant execute on function public.payroll_payment_record(bigint, integer, date, text, uuid) to authenticated;
grant execute on function public.payroll_payment_edit_draft(bigint, integer, date, text) to authenticated;
grant execute on function public.payroll_payment_delete_draft(bigint) to authenticated;
grant execute on function public.payroll_payment_confirm(bigint) to authenticated;
grant execute on function public.payroll_adjustment_record(bigint, integer, text, uuid) to authenticated;
