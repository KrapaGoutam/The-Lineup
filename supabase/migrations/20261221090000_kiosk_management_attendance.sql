-- V2.0.14 Phase 2. Guarded attendance reads and writes for the kiosk management session,
-- plus an atomic PIN-attempt reservation. No tables, columns or policies change, and the
-- existing attendance functions are not modified.

-- Resolves the verified management session through the Phase 1 guard (device, expiry,
-- live role, manager toggle and workspace) and returns only server-derived scope.
create function private.kiosk_attendance_scope(p_token_hash text, p_device_hash text, p_command text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_state jsonb;
  v_profile uuid;
  v_loc public.locations%rowtype;
  v_mode_ok boolean;
  v_module_ok boolean;
begin
  if p_command not in ('status', 'continue') then return null; end if;
  v_state := public.kiosk_management_command(p_token_hash, p_device_hash, p_command);
  if v_state is null then return null; end if;
  select profile_id into v_profile from public.kiosk_management_sessions where token_hash = p_token_hash;
  select * into v_loc from public.locations where id = (v_state ->> 'locationId')::uuid;
  if v_profile is null or v_loc.id is null then return null; end if;
  v_mode_ok := v_loc.attendance_mode = 'internal_the_lineup' and v_loc.active and v_loc.archived_at is null;
  v_module_ok := private.location_module_allows(v_loc.id, 'attendance');
  return jsonb_build_object(
    'profileId', v_profile,
    'authority', v_state ->> 'authority',
    'locationId', v_loc.id,
    'organizationId', v_loc.organization_id,
    'timeZone', v_loc.time_zone,
    'available', v_mode_ok and v_module_ok,
    'reason', case when not v_mode_ok then 'not_internal' when not v_module_ok then 'module_disabled' end
  );
end;
$$;
revoke all on function private.kiosk_attendance_scope(text, text, text) from public, anon, authenticated;

-- Read: sessions overlapping the requested service-date window (plus any still-open
-- session) for the ACTIVE workspace only.
create function public.kiosk_management_attendance_read(
  p_token_hash text, p_device_hash text, p_from date, p_to date, p_interactive boolean default true
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_scope jsonb;
  v_loc uuid;
  v_org uuid;
  v_tz text;
  v_sessions jsonb;
  v_total integer;
  v_employees jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Invalid attendance range' using errcode = '22023';
  end if;
  v_scope := private.kiosk_attendance_scope(p_token_hash, p_device_hash, case when coalesce(p_interactive, true) then 'continue' else 'status' end);
  if v_scope is null then return null; end if;
  v_loc := (v_scope ->> 'locationId')::uuid;
  v_org := (v_scope ->> 'organizationId')::uuid;
  v_tz := v_scope ->> 'timeZone';
  if not (v_scope ->> 'available')::boolean then
    return jsonb_build_object('available', false, 'reason', v_scope ->> 'reason',
      'authority', v_scope ->> 'authority', 'locationId', v_loc, 'timeZone', v_tz);
  end if;

  with q as (
    select s.*,
      row_number() over (order by s.service_date desc, s.clock_in_at desc, s.session_id desc) as rn
    from public.attendance_session_summaries s
    where s.location_id = v_loc
      and (s.status in ('active', 'on_break') or s.service_date between p_from - 2 and p_to)
  )
  select count(*)::integer,
    coalesce(jsonb_agg(jsonb_build_object(
      'id', q.session_id, 'profileId', q.profile_id, 'name', p.display_name,
      'serviceDate', q.service_date, 'status', q.status,
      'clockInAt', q.clock_in_at, 'clockOutAt', q.clock_out_at,
      'grossSeconds', q.gross_elapsed_seconds, 'breakSeconds', q.total_break_seconds,
      'paidBreakSeconds', q.paid_break_seconds, 'unpaidBreakSeconds', q.unpaid_break_seconds,
      'unclassifiedBreakSeconds', q.unclassified_break_seconds, 'openBreakCount', q.open_break_count,
      'netPayableSeconds', q.net_payable_seconds, 'version', q.version, 'correctionCount', q.correction_count,
      'payrollFrozen', private.payroll_month_frozen(q.organization_id, q.profile_id, q.service_date, q.service_date),
      'breaks', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'start', b.start_time, 'end', b.end_time,
          'seconds', b.duration_seconds, 'classification', b.pay_classification) order by b.start_time, b.id), '[]'::jsonb)
        from public.attendance_breaks b where b.session_id = q.session_id)
    ) order by q.rn) filter (where q.rn <= 3000), '[]'::jsonb)
  into v_total, v_sessions
  from q join public.profiles p on p.id = q.profile_id;

  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name) order by p.display_name, p.id), '[]'::jsonb)
  into v_employees
  from public.location_memberships lm
  join public.memberships m on m.profile_id = lm.profile_id and m.organization_id = v_org and m.active
  join public.profiles p on p.id = lm.profile_id
  where lm.location_id = v_loc and lm.active;

  return jsonb_build_object(
    'available', true, 'authority', v_scope ->> 'authority', 'locationId', v_loc, 'timeZone', v_tz,
    'now', now(), 'today', (now() at time zone v_tz)::date, 'from', p_from, 'to', p_to,
    'sessions', v_sessions, 'truncated', coalesce(v_total, 0) > 3000, 'employees', v_employees);
end;
$$;
revoke all on function public.kiosk_management_attendance_read(text, text, date, date, boolean) from public, anon, authenticated;
grant execute on function public.kiosk_management_attendance_read(text, text, date, date, boolean) to service_role;

-- Write: add | update | void | clock_out. One transaction: every item succeeds or none does.
-- The actor is ONLY the profile bound to the verified session. The existing attendance
-- functions run as that actor so their overlap, version, break, idempotency and audit rules
-- apply unchanged. Payroll-period months are refused for add/update/void.
create function public.kiosk_management_attendance_write(
  p_token_hash text, p_device_hash text, p_operation text, p_items jsonb, p_reason text, p_batch_key text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_scope jsonb;
  v_actor uuid;
  v_loc uuid;
  v_org uuid;
  v_tz text;
  v_reason text := nullif(trim(p_reason), '');
  v_key text := nullif(trim(p_batch_key), '');
  v_now timestamptz := clock_timestamp();
  v_limit integer;
  v_count integer;
  v_row record;
  v_item jsonb;
  v_s public.attendance_sessions%rowtype;
  v_res jsonb;
  v_results jsonb := '[]'::jsonb;
  v_item_key text;
  v_in timestamptz;
  v_out timestamptz;
  v_seen uuid[] := '{}';
  v_sid uuid;
  v_device uuid;
  v_prev_claims text;
  v_prev_sub text;
begin
  if p_operation is null or p_operation not in ('add', 'update', 'void', 'clock_out') then
    raise exception 'Unsupported operation' using errcode = '22023';
  end if;
  v_limit := case when p_operation = 'clock_out' then 200 else 50 end;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Items must be an array' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_items);
  if v_count < 1 or v_count > v_limit then
    raise exception 'A request must contain 1 to % items', v_limit using errcode = '22023';
  end if;
  if v_key is null or length(v_key) not between 8 and 100 then
    raise exception 'A batch key of 8 to 100 characters is required' using errcode = '22023';
  end if;
  if p_operation <> 'clock_out' and (v_reason is null or length(v_reason) not between 3 and 500) then
    raise exception 'A reason of 3 to 500 characters is required' using errcode = '22023';
  end if;
  if v_reason is not null and length(v_reason) > 500 then
    raise exception 'Notes are too long' using errcode = '22023';
  end if;

  v_scope := private.kiosk_attendance_scope(p_token_hash, p_device_hash, 'continue');
  if v_scope is null then return null; end if;
  if not (v_scope ->> 'available')::boolean then
    raise exception 'Attendance is not available in this workspace' using errcode = '55000';
  end if;
  v_actor := (v_scope ->> 'profileId')::uuid;
  v_loc := (v_scope ->> 'locationId')::uuid;
  v_org := (v_scope ->> 'organizationId')::uuid;
  v_tz := v_scope ->> 'timeZone';
  select device_id into v_device from public.kiosk_management_sessions where token_hash = p_token_hash;

  v_prev_claims := coalesce(current_setting('request.jwt.claims', true), '');
  v_prev_sub := coalesce(current_setting('request.jwt.claim.sub', true), '');
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_actor::text, true);

  -- Deterministic employee order so concurrent batches cannot deadlock.
  for v_row in
    select e.ord::integer as ord, e.item,
      coalesce((e.item ->> 'profileId')::uuid,
        (select s.profile_id from public.attendance_sessions s
         where s.id = (e.item ->> 'sessionId')::uuid and s.location_id = v_loc)) as pid
    from jsonb_array_elements(p_items) with ordinality as e(item, ord)
    order by 3, 1
  loop
    begin
      v_item := v_row.item;
      v_item_key := v_key || ':' || v_row.ord;
      if v_row.pid is null then
        raise exception 'Record is not in this workspace' using errcode = '42501';
      end if;
      if p_operation = 'add' then
        v_res := public.attendance_manual_entry(
          v_loc, v_row.pid, (v_item ->> 'serviceDate')::date,
          (v_item ->> 'clockInAt')::timestamptz, nullif(v_item ->> 'clockOutAt', '')::timestamptz,
          v_reason, v_item_key);
      else
        v_sid := (v_item ->> 'sessionId')::uuid;
        if v_sid = any(v_seen) then
          raise exception 'The same record appears twice in this request' using errcode = '22023';
        end if;
        v_seen := v_seen || v_sid;
        perform pg_advisory_xact_lock(hashtextextended('attendance:' || v_org::text || ':' || v_row.pid::text, 0));
        select * into v_s from public.attendance_sessions where id = v_sid and location_id = v_loc for update;
        if p_operation in ('update', 'void') then
          v_in := coalesce(nullif(v_item ->> 'clockInAt', '')::timestamptz, v_s.clock_in_at);
          v_out := coalesce(nullif(v_item ->> 'clockOutAt', '')::timestamptz, v_s.clock_out_at);
          if private.payroll_month_frozen(v_org, v_s.profile_id,
              least(v_s.service_date, (v_in at time zone v_tz)::date),
              greatest(v_s.service_date, (coalesce(v_out, v_in) at time zone v_tz)::date)) then
            raise exception 'PERIOD_FROZEN: a payroll period already exists for this employee and month' using errcode = '55000';
          end if;
          if p_operation = 'void' then
            v_res := public.attendance_correct_session(v_sid, (v_item ->> 'expectedVersion')::integer, v_reason,
              null, null, '[]'::jsonb, true, v_item_key);
          else
            v_res := public.attendance_correct_session(v_sid, (v_item ->> 'expectedVersion')::integer, v_reason,
              nullif(v_item ->> 'clockInAt', '')::timestamptz, nullif(v_item ->> 'clockOutAt', '')::timestamptz,
              coalesce(v_item -> 'breaks', '[]'::jsonb), false, v_item_key);
          end if;
        else
          if not exists (select 1 from public.attendance_events e
              where e.organization_id = v_org and e.actor_profile_id = v_actor and e.idempotency_key = v_item_key) then
            if v_s.version <> (v_item ->> 'expectedVersion')::integer then
              raise exception 'This attendance record was changed by someone else. Reload and try again.' using errcode = 'P0004';
            end if;
            if v_s.status not in ('active', 'on_break') then
              raise exception 'This employee is not clocked in' using errcode = '55000';
            end if;
            if v_s.service_date < (v_now at time zone v_tz)::date and v_now - v_s.clock_in_at > interval '16 hours' then
              raise exception 'OVERDUE: this shift needs an explicit end time. Use Edit.' using errcode = '55000';
            end if;
          end if;
          v_res := public.attendance_clock_out(v_loc, v_row.pid, v_item_key, v_reason);
        end if;
      end if;
      v_results := v_results || jsonb_build_array(v_res || jsonb_build_object('index', v_row.ord));
    exception
      -- P0004 (stale record) is assert_failure, which WHEN OTHERS does not catch.
      when assert_failure then
        raise exception 'ROW:%:%', v_row.ord, sqlerrm using errcode = sqlstate;
      when others then
        raise exception 'ROW:%:%', v_row.ord, sqlerrm using errcode = sqlstate;
    end;
  end loop;

  perform set_config('request.jwt.claims', v_prev_claims, true);
  perform set_config('request.jwt.claim.sub', v_prev_sub, true);

  insert into public.audit_events(organization_id, location_id, actor_profile_id, action, entity_type, entity_id, before_state, after_state)
  values (v_org, v_loc, v_actor, 'kiosk_attendance_' || p_operation, 'attendance_batch', v_key, '{}'::jsonb,
    jsonb_build_object('operation', p_operation, 'count', v_count, 'deviceId', v_device));

  return jsonb_build_object('operation', p_operation, 'count', v_count, 'results', v_results);
end;
$$;
revoke all on function public.kiosk_management_attendance_write(text, text, text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.kiosk_management_attendance_write(text, text, text, jsonb, text, text) to service_role;

-- Atomic PIN-attempt reservation. The count and the insert happen under one per-organization
-- lock, so concurrent guesses cannot all pass the threshold check. Windows and limits are
-- supplied by the application so the existing rate-limit constants stay the single source.
-- A reserved row is a failed attempt until the application marks it succeeded.
create function public.kiosk_pin_attempt_reserve(
  p_organization_id uuid, p_fingerprint text, p_fingerprint_window_start timestamptz,
  p_org_window_start timestamptz, p_recent_success_cutoff timestamptz,
  p_fingerprint_limit integer, p_org_limit integer
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_fp integer;
  v_org integer;
  v_recent boolean;
  v_id bigint;
  v_org_from timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('kiosk-pin:' || p_organization_id::text, 0));
  select count(*) into v_fp from public.passcode_login_attempts
  where organization_id = p_organization_id and fingerprint = p_fingerprint and not succeeded
    and attempted_at >= p_fingerprint_window_start;
  if v_fp >= p_fingerprint_limit then return jsonb_build_object('locked', 'device'); end if;
  select exists (select 1 from public.passcode_login_attempts
    where organization_id = p_organization_id and fingerprint = p_fingerprint and succeeded
      and attempted_at >= p_recent_success_cutoff) into v_recent;
  -- A manager's lockout reset only counts attempts made after it (same rule as the application helper).
  select greatest(p_org_window_start, coalesce(max(cleared_at), p_org_window_start)) into v_org_from
  from public.passcode_lockout_resets where organization_id = p_organization_id;
  select count(*) into v_org from public.passcode_login_attempts
  where organization_id = p_organization_id and not succeeded and attempted_at >= v_org_from;
  if not v_recent and v_org >= p_org_limit then return jsonb_build_object('locked', 'organization'); end if;
  insert into public.passcode_login_attempts(organization_id, fingerprint, succeeded)
  values (p_organization_id, p_fingerprint, false) returning id into v_id;
  return jsonb_build_object('locked', null, 'attemptId', v_id);
end;
$$;
revoke all on function public.kiosk_pin_attempt_reserve(uuid, text, timestamptz, timestamptz, timestamptz, integer, integer) from public, anon, authenticated;
grant execute on function public.kiosk_pin_attempt_reserve(uuid, text, timestamptz, timestamptz, timestamptz, integer, integer) to service_role;
