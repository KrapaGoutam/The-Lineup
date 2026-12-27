-- V2.0.14 Phase 3. Automatic clock-out for the Clock Kiosk management workspace.
--
-- Nothing here runs by itself. Three independent switches must ALL be on before a single
-- session can be closed automatically:
--   1. the pg_cron job is registered (private.kiosk_auto_clock_out_set_job(true); NOT done here),
--   2. the global switch (kiosk_auto_clock_out_control.enabled, default false), and
--   3. the per-location switch (kiosk_auto_clock_out_settings.enabled, default false).
--
-- Two independent times per weekday, both on the session's SERVICE DATE in the location's
-- time zone: the recorded fallback end time and the execution deadline. Sessions are closed
-- AT the fallback time (never at the run time) once the deadline has passed.

-- ---------------------------------------------------------------------------------------
-- 1. Dedicated, non-interactive system actor (audit attribution only).
--    Banned forever, no password, no membership, no role, no PIN: it cannot sign in and has
--    no authority anywhere. attendance_events.actor_profile_id keeps its NOT NULL invariant.
-- ---------------------------------------------------------------------------------------
insert into auth.users (id, email, banned_until)
values ('00000000-0000-4000-8000-00000000a0c0', 'system.auto-clock-out@system.invalid', 'infinity')
on conflict (id) do nothing;
insert into public.profiles (id, display_name)
values ('00000000-0000-4000-8000-00000000a0c0', 'Automatic clock-out')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------------------
-- 2. Tables. All access goes through guarded functions; no table grants to any API role.
-- ---------------------------------------------------------------------------------------
create table public.kiosk_auto_clock_out_control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  note text,
  updated_at timestamptz not null default now()
);
insert into public.kiosk_auto_clock_out_control (singleton, enabled) values (true, false);

create table public.kiosk_auto_clock_out_settings (
  location_id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  enabled boolean not null default false,
  enabled_at timestamptz,
  revision bigint not null default 0,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (location_id, organization_id) references public.locations(id, organization_id) on delete cascade,
  check (not enabled or enabled_at is not null)
);

-- Append-only schedule revisions. A revision is only in force for service dates on or after
-- effective_from, so a later edit can never rewrite how an earlier day is treated.
create table public.kiosk_auto_clock_out_schedule (
  location_id uuid not null references public.kiosk_auto_clock_out_settings(location_id) on delete cascade,
  revision bigint not null,
  weekday smallint not null check (weekday between 1 and 7),
  fallback_time time,
  deadline_time time not null default '23:59',
  effective_from date not null,
  created_at timestamptz not null default now(),
  primary key (location_id, revision, weekday),
  check (deadline_time < time '24:00:00'),
  check (fallback_time is null or fallback_time <= deadline_time)
);
create index kiosk_auto_clock_out_schedule_lookup_idx
  on public.kiosk_auto_clock_out_schedule (location_id, weekday, effective_from desc, revision desc);

create table public.kiosk_auto_clock_out_runs (
  id bigint generated always as identity primary key,
  trigger text not null check (trigger in ('cron', 'manual')),
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  examined integer not null default 0,
  closed integer not null default 0,
  exceptions integer not null default 0,
  retrying integer not null default 0,
  busy integer not null default 0
);

-- One row per session. outcome 'retrying' is the ONLY state the engine may revisit; 'closed'
-- and 'exception' are terminal for automation (a human resolves them in the review inbox).
create table public.kiosk_auto_clock_out_items (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  location_id uuid not null,
  profile_id uuid not null,
  session_id uuid not null unique,
  service_date date not null,
  outcome text not null check (outcome in ('retrying', 'closed', 'exception')),
  reason_code text,
  attempts integer not null default 0 check (attempts >= 0),
  last_error_code text,
  schedule_revision bigint,
  fallback_time time,
  deadline_time time,
  deadline_at timestamptz,
  recorded_out_at timestamptz,
  processed_at timestamptz,
  run_id bigint references public.kiosk_auto_clock_out_runs(id) on delete set null,
  review_state text check (review_state in ('open', 'confirmed', 'corrected', 'acknowledged')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or length(resolution_note) <= 500),
  corrected_clock_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, organization_id, location_id, profile_id)
    references public.attendance_sessions (id, organization_id, location_id, profile_id) on delete restrict,
  foreign key (location_id, organization_id)
    references public.locations (id, organization_id) on delete restrict,
  check ((outcome = 'retrying') = (review_state is null)),
  check (outcome <> 'closed' or recorded_out_at is not null),
  check (outcome <> 'exception' or reason_code is not null)
);
create index kiosk_auto_clock_out_items_review_idx
  on public.kiosk_auto_clock_out_items (location_id, review_state, service_date desc);
create index kiosk_auto_clock_out_items_service_idx
  on public.kiosk_auto_clock_out_items (location_id, service_date, outcome);

alter table public.kiosk_auto_clock_out_control enable row level security;
alter table public.kiosk_auto_clock_out_settings enable row level security;
alter table public.kiosk_auto_clock_out_schedule enable row level security;
alter table public.kiosk_auto_clock_out_runs enable row level security;
alter table public.kiosk_auto_clock_out_items enable row level security;
revoke all on public.kiosk_auto_clock_out_control, public.kiosk_auto_clock_out_settings,
  public.kiosk_auto_clock_out_schedule, public.kiosk_auto_clock_out_runs, public.kiosk_auto_clock_out_items
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- 3. Shared evaluator: the ONE place the eligibility rules live. The engine, the in-lock
--    re-check and the owner preview all call it, so the preview can never disagree.
-- ---------------------------------------------------------------------------------------
create function private.kiosk_auto_clock_out_evaluate(
  p_location uuid default null,
  p_session uuid default null,
  p_now timestamptz default clock_timestamp(),
  p_ignore_enablement boolean default false
)
returns table (
  session_id uuid, organization_id uuid, location_id uuid, profile_id uuid, service_date date,
  clock_in_at timestamptz, session_status public.attendance_session_status, session_version integer,
  time_zone text, schedule_revision bigint, fallback_time time, deadline_time time,
  deadline_at timestamptz, recorded_out_at timestamptz, due boolean,
  verdict text, reason_code text, item_outcome text, item_attempts integer
)
language sql stable security definer set search_path = '' as $$
  with base as (
    select s.id sid, s.organization_id oid, s.location_id lid, s.profile_id pid, s.service_date sd,
      s.clock_in_at cin, s.status st, s.version ver, l.time_zone tz,
      sch.revision rev, sch.fallback_time fb, sch.deadline_time dl,
      it.outcome item_outcome, coalesce(it.attempts, 0) item_attempts
    from public.attendance_sessions s
    join public.locations l on l.id = s.location_id and l.organization_id = s.organization_id
    join public.kiosk_auto_clock_out_settings cfg on cfg.location_id = l.id
    left join lateral (
      select x.revision, x.fallback_time, x.deadline_time
      from public.kiosk_auto_clock_out_schedule x
      where x.location_id = l.id and x.weekday = extract(isodow from s.service_date)::smallint
        and x.effective_from <= s.service_date
      order by x.effective_from desc, x.revision desc limit 1
    ) sch on true
    left join public.kiosk_auto_clock_out_items it on it.session_id = s.id
    where s.status in ('active', 'on_break')
      and (p_location is null or s.location_id = p_location)
      and (p_session is null or s.id = p_session)
      and l.attendance_mode = 'internal_the_lineup' and l.active and l.archived_at is null
      and private.location_module_allows(l.id, 'attendance')
      and (p_ignore_enablement or (cfg.enabled and s.clock_in_at >= cfg.enabled_at))
  ), timed as (
    select b.*, (b.sd + b.dl) at time zone b.tz as dl_at, (b.sd + b.fb) at time zone b.tz as out_at from base b
  ), judged as (
    select t.*,
      (t.dl_at is not null and p_now >= t.dl_at) as is_due,
      case
        when t.rev is null then 'skip'
        when t.fb is null then 'skip'
        when t.dl_at is not null and p_now - t.dl_at > interval '36 hours' then 'exception'
        when t.out_at > t.dl_at then 'exception'
        when t.out_at < t.cin then 'exception'
        when t.st = 'on_break' or exists (select 1 from public.attendance_breaks b where b.session_id = t.sid and b.end_time is null) then 'exception'
        when exists (select 1 from public.attendance_breaks b where b.session_id = t.sid
                     and (b.start_time > t.out_at or coalesce(b.end_time, b.start_time) > t.out_at)) then 'exception'
        when t.out_at - t.cin > interval '16 hours' then 'exception'
        when private.payroll_month_frozen(t.oid, t.pid, t.sd, (t.out_at at time zone t.tz)::date) then 'exception'
        else 'close'
      end as v,
      case
        when t.rev is null then 'NOT_EFFECTIVE'
        when t.fb is null then 'DAY_OFF'
        when t.dl_at is not null and p_now - t.dl_at > interval '36 hours' then 'STALE_BEYOND_CATCHUP'
        when t.out_at > t.dl_at then 'INVALID_SCHEDULE'
        when t.out_at < t.cin then 'FALLBACK_BEFORE_CLOCK_IN'
        when t.st = 'on_break' or exists (select 1 from public.attendance_breaks b where b.session_id = t.sid and b.end_time is null) then 'OPEN_BREAK'
        when exists (select 1 from public.attendance_breaks b where b.session_id = t.sid
                     and (b.start_time > t.out_at or coalesce(b.end_time, b.start_time) > t.out_at)) then 'BREAK_AFTER_FALLBACK'
        when t.out_at - t.cin > interval '16 hours' then 'IMPLAUSIBLE_DURATION'
        when private.payroll_month_frozen(t.oid, t.pid, t.sd, (t.out_at at time zone t.tz)::date) then 'PERIOD_FROZEN'
        else null
      end as r
    from timed t
  )
  select j.sid, j.oid, j.lid, j.pid, j.sd, j.cin, j.st, j.ver, j.tz, j.rev, j.fb, j.dl, j.dl_at, j.out_at,
    j.is_due, j.v, j.r, j.item_outcome, j.item_attempts
  from judged j;
$$;
revoke all on function private.kiosk_auto_clock_out_evaluate(uuid, uuid, timestamptz, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- 4. Per-session processor. Final authority: it takes the same per-employee lock as every
--    manual clock operation, locks the session row, re-reads global/location switches and
--    re-runs the shared evaluator, and only then writes. Failures are isolated by a
--    sub-transaction; the sub-transaction is rolled back and the attempt is counted.
-- ---------------------------------------------------------------------------------------
create function private.kiosk_auto_clock_out_process(p_session uuid, p_run bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare
  c_actor constant uuid := '00000000-0000-4000-8000-00000000a0c0';
  s public.attendance_sessions%rowtype;
  e record;
  v_gross integer;
  v_attempts integer;
  v_err text;
begin
  select * into s from public.attendance_sessions where id = p_session;
  if not found then return 'skipped'; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('attendance:' || s.organization_id::text || ':' || s.profile_id::text, 0)) then
    return 'busy';
  end if;
  begin
    if not coalesce((select enabled from public.kiosk_auto_clock_out_control where singleton), false) then return 'skipped'; end if;
    select * into s from public.attendance_sessions where id = p_session for update;
    if s.status not in ('active', 'on_break') then return 'skipped'; end if;
    select * into e from private.kiosk_auto_clock_out_evaluate(null, p_session, clock_timestamp(), false);
    if e.session_id is null or not e.due or e.verdict not in ('close', 'exception')
       or (e.item_outcome is not null and e.item_outcome <> 'retrying') then
      return 'skipped';
    end if;
    if e.verdict = 'exception' then
      insert into public.kiosk_auto_clock_out_items as i (organization_id, location_id, profile_id, session_id, service_date,
        outcome, reason_code, attempts, schedule_revision, fallback_time, deadline_time, deadline_at, recorded_out_at,
        processed_at, run_id, review_state)
      values (s.organization_id, s.location_id, s.profile_id, s.id, s.service_date, 'exception', e.reason_code, 0,
        e.schedule_revision, e.fallback_time, e.deadline_time, e.deadline_at, null, clock_timestamp(), p_run, 'open')
      on conflict (session_id) do update set outcome = 'exception', reason_code = excluded.reason_code,
        schedule_revision = excluded.schedule_revision, fallback_time = excluded.fallback_time,
        deadline_time = excluded.deadline_time, deadline_at = excluded.deadline_at, processed_at = excluded.processed_at,
        run_id = excluded.run_id, review_state = 'open', last_error_code = null, updated_at = now()
      where i.outcome = 'retrying';
      return 'exception';
    end if;

    v_gross := greatest(0, floor(extract(epoch from (e.recorded_out_at - s.clock_in_at)))::integer);
    update public.attendance_sessions
    set status = 'auto_clocked_out', clock_out_at = e.recorded_out_at, gross_elapsed_seconds = v_gross,
        updated_at = clock_timestamp(), updated_by = c_actor
    where id = s.id;
    insert into public.attendance_events (session_id, organization_id, location_id, profile_id, event_type, event_time,
      service_date, source, idempotency_key, actor_profile_id, metadata)
    values (s.id, s.organization_id, s.location_id, s.profile_id, 'clock_out', e.recorded_out_at, s.service_date,
      'system', 'auto:' || s.id::text, c_actor,
      jsonb_build_object('automatic', true, 'run_id', p_run, 'deadline_at', e.deadline_at,
        'processed_at', clock_timestamp(), 'schedule_revision', e.schedule_revision,
        'fallback_time', e.fallback_time, 'deadline_time', e.deadline_time));
    insert into public.kiosk_auto_clock_out_items as i (organization_id, location_id, profile_id, session_id, service_date,
      outcome, attempts, schedule_revision, fallback_time, deadline_time, deadline_at, recorded_out_at, processed_at, run_id, review_state)
    values (s.organization_id, s.location_id, s.profile_id, s.id, s.service_date, 'closed', 0, e.schedule_revision,
      e.fallback_time, e.deadline_time, e.deadline_at, e.recorded_out_at, clock_timestamp(), p_run, 'open')
    on conflict (session_id) do update set outcome = 'closed', reason_code = null, schedule_revision = excluded.schedule_revision,
      fallback_time = excluded.fallback_time, deadline_time = excluded.deadline_time, deadline_at = excluded.deadline_at,
      recorded_out_at = excluded.recorded_out_at, processed_at = excluded.processed_at, run_id = excluded.run_id,
      review_state = 'open', last_error_code = null, updated_at = now()
    where i.outcome = 'retrying';
    -- audit_events requires its actor to hold an organization membership or Overall role, which the
    -- system actor deliberately never has; the established invariant is kept and the row is written
    -- with a NULL actor. The attendance event above carries the system actor attribution.
    insert into public.audit_events (organization_id, location_id, actor_profile_id, action, entity_type, entity_id, before_state, after_state)
    values (s.organization_id, s.location_id, null, 'kiosk_auto_clock_out', 'attendance_session', s.id::text,
      jsonb_build_object('status', s.status),
      jsonb_build_object('actor', 'system', 'status', 'auto_clocked_out', 'clock_out_at', e.recorded_out_at, 'run_id', p_run));
    return 'closed';
  exception when others then
    get stacked diagnostics v_err = returned_sqlstate;
    select coalesce(attempts, 0) + 1 into v_attempts from public.kiosk_auto_clock_out_items where session_id = p_session;
    v_attempts := coalesce(v_attempts, 1);
    insert into public.kiosk_auto_clock_out_items as i (organization_id, location_id, profile_id, session_id, service_date,
      outcome, reason_code, attempts, last_error_code, processed_at, run_id, review_state)
    values (s.organization_id, s.location_id, s.profile_id, s.id, s.service_date,
      case when v_attempts >= 3 then 'exception' else 'retrying' end,
      case when v_attempts >= 3 then 'ENGINE_ERROR' end, v_attempts, v_err, clock_timestamp(), p_run,
      case when v_attempts >= 3 then 'open' end)
    on conflict (session_id) do update set attempts = excluded.attempts, last_error_code = excluded.last_error_code,
      outcome = excluded.outcome, reason_code = excluded.reason_code, review_state = excluded.review_state,
      processed_at = excluded.processed_at, run_id = excluded.run_id, updated_at = now()
    where i.outcome = 'retrying';
    return 'retrying';
  end;
end;
$$;
revoke all on function private.kiosk_auto_clock_out_process(uuid, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- 5. The scheduled run: single-flight, bounded, observable. Only the pg_cron job (postgres)
--    or an operator can call it. It returns immediately while the global switch is off.
-- ---------------------------------------------------------------------------------------
create function private.kiosk_auto_clock_out_run(p_trigger text default 'cron')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_run bigint;
  v_id uuid;
  v_res text;
  v_n integer := 0;
  v_closed integer := 0;
  v_exc integer := 0;
  v_retry integer := 0;
  v_busy integer := 0;
  v_stale integer := 0;
begin
  if p_trigger not in ('cron', 'manual') then raise exception 'Invalid trigger' using errcode = '22023'; end if;
  if not coalesce((select enabled from public.kiosk_auto_clock_out_control where singleton), false) then
    return jsonb_build_object('skipped', 'global_off');
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('kiosk-auto-clock-out:run', 0)) then
    return jsonb_build_object('skipped', 'busy');
  end if;
  select coalesce(array_agg(y.session_id order by y.deadline_at, y.session_id), '{}') into v_ids
  from (
    select x.session_id, x.deadline_at
    from (
      select ev.session_id, ev.deadline_at, ev.reason_code,
        row_number() over (partition by (ev.reason_code = 'STALE_BEYOND_CATCHUP') order by ev.deadline_at, ev.session_id) as grp_rank
      from private.kiosk_auto_clock_out_evaluate(null, null, clock_timestamp(), false) ev
      where ev.due and ev.verdict in ('close', 'exception') and (ev.item_outcome is null or ev.item_outcome = 'retrying')
    ) x
    where x.reason_code is distinct from 'STALE_BEYOND_CATCHUP' or x.grp_rank <= 25
    order by x.deadline_at, x.session_id
    limit 200
  ) y;
  if cardinality(v_ids) = 0 then return jsonb_build_object('examined', 0); end if;
  insert into public.kiosk_auto_clock_out_runs (trigger) values (p_trigger) returning id into v_run;
  foreach v_id in array v_ids loop
    v_n := v_n + 1;
    v_res := private.kiosk_auto_clock_out_process(v_id, v_run);
    if v_res = 'closed' then v_closed := v_closed + 1;
    elsif v_res = 'exception' then v_exc := v_exc + 1;
    elsif v_res = 'retrying' then v_retry := v_retry + 1;
    elsif v_res = 'busy' then v_busy := v_busy + 1;
    end if;
  end loop;
  update public.kiosk_auto_clock_out_runs
  set finished_at = clock_timestamp(), examined = v_n, closed = v_closed, exceptions = v_exc, retrying = v_retry, busy = v_busy
  where id = v_run;
  delete from public.kiosk_auto_clock_out_runs where started_at < now() - interval '90 days';
  return jsonb_build_object('runId', v_run, 'examined', v_n, 'closed', v_closed, 'exceptions', v_exc, 'retrying', v_retry, 'busy', v_busy);
end;
$$;
revoke all on function private.kiosk_auto_clock_out_run(text) from public, anon, authenticated;

-- Explicit activation / parking of the scheduled job. NOT called by this migration.
create function private.kiosk_auto_clock_out_set_job(p_active boolean)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'cron') then
    raise exception 'pg_cron is not installed' using errcode = '55000';
  end if;
  if p_active then
    if not exists (select 1 from cron.job where jobname = 'kiosk_auto_clock_out') then
      perform cron.schedule('kiosk_auto_clock_out', '*/5 * * * *', $cron$select private.kiosk_auto_clock_out_run('cron');$cron$);
      return 'registered';
    end if;
    return 'already_registered';
  end if;
  if exists (select 1 from cron.job where jobname = 'kiosk_auto_clock_out') then
    perform cron.unschedule('kiosk_auto_clock_out');
    return 'unregistered';
  end if;
  return 'not_registered';
end;
$$;
revoke all on function private.kiosk_auto_clock_out_set_job(boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------
-- 6. Settings: owner-only read/write, through the verified management session.
-- ---------------------------------------------------------------------------------------
create function public.kiosk_management_auto_settings_read(p_token_hash text, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_scope jsonb;
  v_loc uuid;
  v_tz text;
  cfg public.kiosk_auto_clock_out_settings%rowtype;
  v_sched jsonb;
  v_today date;
  v_job boolean := false;
begin
  v_scope := private.kiosk_attendance_scope(p_token_hash, p_device_hash, 'continue');
  if v_scope is null then return null; end if;
  if v_scope ->> 'authority' <> 'owner' then return jsonb_build_object('forbidden', true); end if;
  v_loc := (v_scope ->> 'locationId')::uuid;
  v_tz := v_scope ->> 'timeZone';
  v_today := (now() at time zone v_tz)::date;
  select * into cfg from public.kiosk_auto_clock_out_settings where location_id = v_loc;
  select coalesce(jsonb_agg(jsonb_build_object('weekday', d.wd, 'fallback', to_char(x.fallback_time, 'HH24:MI'),
      'deadline', to_char(coalesce(x.deadline_time, '23:59'::time), 'HH24:MI')) order by d.wd), '[]'::jsonb)
  into v_sched
  from generate_series(1, 7) d(wd)
  left join lateral (
    select y.fallback_time, y.deadline_time from public.kiosk_auto_clock_out_schedule y
    where y.location_id = v_loc and y.weekday = d.wd
    order by y.revision desc limit 1
  ) x on true;
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    select exists (select 1 from cron.job where jobname = 'kiosk_auto_clock_out') into v_job;
  end if;
  return jsonb_build_object(
    'available', (v_scope ->> 'available')::boolean, 'reason', v_scope ->> 'reason',
    'locationId', v_loc, 'timeZone', v_tz, 'today', v_today,
    'enabled', coalesce(cfg.enabled, false), 'enabledAt', cfg.enabled_at, 'revision', coalesce(cfg.revision, 0),
    'schedule', v_sched,
    'globalEnabled', coalesce((select enabled from public.kiosk_auto_clock_out_control where singleton), false),
    'jobRegistered', v_job,
    'openReviewCount', (select count(*) from public.kiosk_auto_clock_out_items where location_id = v_loc and review_state = 'open'));
end;
$$;
revoke all on function public.kiosk_management_auto_settings_read(text, text) from public, anon, authenticated;
grant execute on function public.kiosk_management_auto_settings_read(text, text) to service_role;

create function public.kiosk_management_auto_settings_write(
  p_token_hash text, p_device_hash text, p_enabled boolean, p_schedule jsonb, p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_scope jsonb;
  v_actor uuid;
  v_loc uuid;
  v_org uuid;
  v_tz text;
  cfg public.kiosk_auto_clock_out_settings%rowtype;
  v_rev bigint;
  v_today date;
  v_local_time time;
  v_cur_deadline time;
  v_new_deadline time;
  v_eff date;
  v_item jsonb;
  v_wd smallint;
  v_fb time;
  v_dl time;
  v_seen smallint[] := '{}';
  v_changed boolean := false;
  v_same boolean;
  v_any_fallback boolean;
  v_enabled boolean;
begin
  if p_enabled is null then raise exception 'enabled is required' using errcode = '22023'; end if;
  v_scope := private.kiosk_attendance_scope(p_token_hash, p_device_hash, 'continue');
  if v_scope is null then return null; end if;
  if v_scope ->> 'authority' <> 'owner' then return jsonb_build_object('forbidden', true); end if;
  if not (v_scope ->> 'available')::boolean then
    raise exception 'Attendance is not available in this workspace' using errcode = '55000';
  end if;
  v_actor := (v_scope ->> 'profileId')::uuid;
  v_loc := (v_scope ->> 'locationId')::uuid;
  v_org := (v_scope ->> 'organizationId')::uuid;
  v_tz := v_scope ->> 'timeZone';

  -- Serialise settings changes (and the first insert) for this location.
  perform 1 from public.locations where id = v_loc for update;
  select * into cfg from public.kiosk_auto_clock_out_settings where location_id = v_loc;
  if coalesce(cfg.revision, 0) is distinct from coalesce(p_expected_revision, 0) then
    raise exception 'These settings were changed by someone else. Reload and try again.' using errcode = 'P0004';
  end if;
  v_rev := coalesce(cfg.revision, 0) + 1;

  if p_schedule is not null then
    if jsonb_typeof(p_schedule) <> 'array' or jsonb_array_length(p_schedule) <> 7 then
      raise exception 'The schedule must contain exactly seven weekdays' using errcode = '22023';
    end if;
    for v_item in select * from jsonb_array_elements(p_schedule) loop
      begin
        v_wd := (v_item ->> 'weekday')::smallint;
        v_fb := nullif(v_item ->> 'fallback', '')::time;
        v_dl := coalesce(nullif(v_item ->> 'deadline', '')::time, '23:59'::time);
      exception when others then
        raise exception 'Invalid weekday or time in the schedule' using errcode = '22023';
      end;
      if v_wd is null or v_wd not between 1 and 7 or v_wd = any(v_seen) then
        raise exception 'Each weekday 1 to 7 must appear exactly once' using errcode = '22023';
      end if;
      if date_part('second', v_dl) <> 0 or (v_fb is not null and date_part('second', v_fb) <> 0) then
        raise exception 'Times are set to the minute' using errcode = '22023';
      end if;
      if v_dl >= time '24:00:00' or (v_fb is not null and v_fb >= time '24:00:00') then
        raise exception 'Times must be within one day (before 24:00)' using errcode = '22023';
      end if;
      if v_fb is not null and v_fb > v_dl then
        raise exception 'The recorded clock-out time cannot be later than the execution deadline' using errcode = '22023';
      end if;
      v_seen := v_seen || v_wd;
    end loop;
    select not exists (
      select 1 from jsonb_array_elements(p_schedule) i
      left join lateral (select y.fallback_time, y.deadline_time from public.kiosk_auto_clock_out_schedule y
        where y.location_id = v_loc and y.weekday = (i ->> 'weekday')::smallint order by y.revision desc limit 1) x on true
      where x.deadline_time is null
        or x.fallback_time is distinct from nullif(i ->> 'fallback', '')::time
        or x.deadline_time is distinct from coalesce(nullif(i ->> 'deadline', '')::time, '23:59'::time)
    ) into v_same;
    v_changed := not v_same;
    select bool_or(nullif(i ->> 'fallback', '') is not null) into v_any_fallback from jsonb_array_elements(p_schedule) i;
  else
    select exists (select 1 from public.kiosk_auto_clock_out_schedule where location_id = v_loc and fallback_time is not null) into v_any_fallback;
  end if;

  if p_enabled and not coalesce(v_any_fallback, false) then
    raise exception 'Set at least one recorded clock-out time before turning automatic clock-out on' using errcode = '22023';
  end if;
  if p_enabled and p_schedule is null and not exists (select 1 from public.kiosk_auto_clock_out_schedule where location_id = v_loc) then
    raise exception 'A schedule is required before turning automatic clock-out on' using errcode = '22023';
  end if;
  if cfg.location_id is not null and cfg.enabled = p_enabled and not v_changed then
    return jsonb_build_object('unchanged', true, 'revision', cfg.revision);
  end if;

  v_enabled := p_enabled;
  insert into public.kiosk_auto_clock_out_settings (location_id, organization_id, enabled, enabled_at, revision, updated_by, updated_at)
  values (v_loc, v_org, v_enabled, case when v_enabled then clock_timestamp() end, v_rev, v_actor, now())
  on conflict (location_id) do update set
    enabled = excluded.enabled,
    enabled_at = case when excluded.enabled and not public.kiosk_auto_clock_out_settings.enabled then clock_timestamp()
                      when excluded.enabled then public.kiosk_auto_clock_out_settings.enabled_at else null end,
    revision = excluded.revision, updated_by = excluded.updated_by, updated_at = now();

  if v_changed or (p_schedule is not null and cfg.location_id is null) then
    v_today := (now() at time zone v_tz)::date;
    v_local_time := (now() at time zone v_tz)::time;
    select x.deadline_time into v_cur_deadline from public.kiosk_auto_clock_out_schedule x
      where x.location_id = v_loc and x.weekday = extract(isodow from v_today)::smallint and x.effective_from <= v_today
      order by x.effective_from desc, x.revision desc limit 1;
    select coalesce(nullif(i ->> 'deadline', '')::time, '23:59'::time) into v_new_deadline
      from jsonb_array_elements(p_schedule) i where (i ->> 'weekday')::smallint = extract(isodow from v_today)::smallint;
    -- A revision may take effect today only while BOTH today's current and new deadlines are still
    -- ahead; otherwise lowering a deadline could retroactively close people who are still working.
    v_eff := case when v_local_time < least(coalesce(v_cur_deadline, v_new_deadline), v_new_deadline) then v_today else v_today + 1 end;
    insert into public.kiosk_auto_clock_out_schedule (location_id, revision, weekday, fallback_time, deadline_time, effective_from)
    select v_loc, v_rev, (i ->> 'weekday')::smallint, nullif(i ->> 'fallback', '')::time,
      coalesce(nullif(i ->> 'deadline', '')::time, '23:59'::time), v_eff
    from jsonb_array_elements(p_schedule) i;
  end if;

  insert into public.audit_events (organization_id, location_id, actor_profile_id, action, entity_type, entity_id, before_state, after_state)
  values (v_org, v_loc, v_actor, 'kiosk_auto_clock_out_settings_changed', 'kiosk_auto_clock_out_settings', v_loc::text,
    jsonb_build_object('enabled', coalesce(cfg.enabled, false), 'revision', coalesce(cfg.revision, 0)),
    jsonb_build_object('enabled', v_enabled, 'revision', v_rev, 'schedule_changed', v_changed));
  return jsonb_build_object('revision', v_rev, 'enabled', v_enabled, 'scheduleChanged', v_changed);
end;
$$;
revoke all on function public.kiosk_management_auto_settings_write(text, text, boolean, jsonb, bigint) from public, anon, authenticated;
grant execute on function public.kiosk_management_auto_settings_write(text, text, boolean, jsonb, bigint) to service_role;

-- ---------------------------------------------------------------------------------------
-- 7. Preview / dry run: owner only, read-only (no table is written; STABLE evaluator).
-- ---------------------------------------------------------------------------------------
create function public.kiosk_management_auto_preview(p_token_hash text, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_scope jsonb;
  v_loc uuid;
  cfg public.kiosk_auto_clock_out_settings%rowtype;
  v_rows jsonb;
begin
  v_scope := private.kiosk_attendance_scope(p_token_hash, p_device_hash, 'continue');
  if v_scope is null then return null; end if;
  if v_scope ->> 'authority' <> 'owner' then return jsonb_build_object('forbidden', true); end if;
  v_loc := (v_scope ->> 'locationId')::uuid;
  if not (v_scope ->> 'available')::boolean then
    return jsonb_build_object('available', false, 'reason', v_scope ->> 'reason');
  end if;
  select * into cfg from public.kiosk_auto_clock_out_settings where location_id = v_loc;
  if cfg.location_id is null then
    return jsonb_build_object('available', true, 'configured', false, 'enabled', false, 'rows', '[]'::jsonb, 'now', now());
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'sessionId', e.session_id, 'profileId', e.profile_id, 'name', p.display_name, 'serviceDate', e.service_date,
      'status', e.session_status, 'clockInAt', e.clock_in_at, 'fallback', to_char(e.fallback_time, 'HH24:MI'),
      'deadline', to_char(e.deadline_time, 'HH24:MI'), 'deadlineAt', e.deadline_at, 'proposedClockOutAt', e.recorded_out_at,
      'due', e.due, 'verdict', e.verdict, 'reason', e.reason_code, 'alreadyRouted', e.item_outcome
    ) order by e.deadline_at nulls last, p.display_name, e.session_id), '[]'::jsonb)
  into v_rows
  from private.kiosk_auto_clock_out_evaluate(v_loc, null, clock_timestamp(), not cfg.enabled) e
  join public.profiles p on p.id = e.profile_id;
  return jsonb_build_object('available', true, 'configured', true, 'enabled', cfg.enabled, 'enabledAt', cfg.enabled_at,
    'now', now(), 'rows', v_rows);
end;
$$;
revoke all on function public.kiosk_management_auto_preview(text, text) from public, anon, authenticated;
grant execute on function public.kiosk_management_auto_preview(text, text) to service_role;

-- ---------------------------------------------------------------------------------------
-- 8. Review inbox: owner and enabled manager (same authority as Phase 2 corrections).
-- ---------------------------------------------------------------------------------------
create function public.kiosk_management_auto_review_read(
  p_token_hash text, p_device_hash text, p_state text default 'open', p_interactive boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_scope jsonb;
  v_loc uuid;
  v_items jsonb;
  v_open integer;
begin
  if p_state not in ('open', 'resolved') then raise exception 'Invalid state' using errcode = '22023'; end if;
  v_scope := private.kiosk_attendance_scope(p_token_hash, p_device_hash, case when coalesce(p_interactive, true) then 'continue' else 'status' end);
  if v_scope is null then return null; end if;
  v_loc := (v_scope ->> 'locationId')::uuid;
  if not (v_scope ->> 'available')::boolean then
    return jsonb_build_object('available', false, 'reason', v_scope ->> 'reason', 'authority', v_scope ->> 'authority');
  end if;
  select count(*)::integer into v_open from public.kiosk_auto_clock_out_items where location_id = v_loc and review_state = 'open';
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'sessionId', i.session_id, 'profileId', i.profile_id, 'name', p.display_name, 'serviceDate', i.service_date,
      'outcome', i.outcome, 'reason', i.reason_code, 'reviewState', i.review_state,
      'deadlineAt', i.deadline_at, 'processedAt', i.processed_at, 'recordedClockOutAt', i.recorded_out_at,
      'fallback', to_char(i.fallback_time, 'HH24:MI'), 'deadline', to_char(i.deadline_time, 'HH24:MI'),
      'resolvedAt', i.resolved_at, 'resolvedBy', rp.display_name, 'resolutionNote', i.resolution_note,
      'correctedClockOutAt', i.corrected_clock_out_at,
      'sessionStatus', s.status, 'sessionVersion', s.version, 'clockInAt', s.clock_in_at, 'clockOutAt', s.clock_out_at,
      'payrollFrozen', private.payroll_month_frozen(i.organization_id, i.profile_id, i.service_date,
        coalesce((coalesce(s.clock_out_at, i.recorded_out_at) at time zone (v_scope ->> 'timeZone'))::date, i.service_date))
    ) order by i.processed_at desc nulls last, i.id desc), '[]'::jsonb)
  into v_items
  from (select * from public.kiosk_auto_clock_out_items it
        where it.location_id = v_loc and it.review_state is not null
          and ((p_state = 'open' and it.review_state = 'open') or (p_state = 'resolved' and it.review_state <> 'open'))
        order by it.processed_at desc nulls last, it.id desc limit 200) i
  join public.attendance_sessions s on s.id = i.session_id
  join public.profiles p on p.id = i.profile_id
  left join public.profiles rp on rp.id = i.resolved_by;
  return jsonb_build_object('available', true, 'authority', v_scope ->> 'authority', 'locationId', v_loc,
    'timeZone', v_scope ->> 'timeZone', 'openCount', v_open, 'items', v_items);
end;
$$;
revoke all on function public.kiosk_management_auto_review_read(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.kiosk_management_auto_review_read(text, text, text, boolean) to service_role;

-- Resolve: confirm | correct | acknowledge. One transaction, same employee lock as every
-- clock operation, payroll-period protection re-checked at resolution time.
create function public.kiosk_management_auto_review_resolve(
  p_token_hash text, p_device_hash text, p_item_id bigint, p_action text,
  p_expected_version integer, p_clock_out_at timestamptz, p_reason text, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_scope jsonb;
  v_actor uuid;
  v_loc uuid;
  v_org uuid;
  v_tz text;
  v_reason text := nullif(trim(p_reason), '');
  v_key text := nullif(trim(p_key), '');
  it public.kiosk_auto_clock_out_items%rowtype;
  s public.attendance_sessions%rowtype;
  v_prev_claims text;
  v_prev_sub text;
  v_new_state text;
  v_before_status public.attendance_session_status;
begin
  if p_action is null or p_action not in ('confirm', 'correct', 'acknowledge') then
    raise exception 'Unsupported action' using errcode = '22023';
  end if;
  if v_key is null or length(v_key) not between 8 and 100 then
    raise exception 'A key of 8 to 100 characters is required' using errcode = '22023';
  end if;
  if p_action <> 'confirm' and (v_reason is null or length(v_reason) not between 3 and 500) then
    raise exception 'A reason of 3 to 500 characters is required' using errcode = '22023';
  end if;
  if v_reason is not null and length(v_reason) > 500 then raise exception 'Notes are too long' using errcode = '22023'; end if;

  v_scope := private.kiosk_attendance_scope(p_token_hash, p_device_hash, 'continue');
  if v_scope is null then return null; end if;
  if not (v_scope ->> 'available')::boolean then
    raise exception 'Attendance is not available in this workspace' using errcode = '55000';
  end if;
  v_actor := (v_scope ->> 'profileId')::uuid;
  v_loc := (v_scope ->> 'locationId')::uuid;
  v_org := (v_scope ->> 'organizationId')::uuid;
  v_tz := v_scope ->> 'timeZone';

  select * into it from public.kiosk_auto_clock_out_items where id = p_item_id and location_id = v_loc;
  if not found then raise exception 'Record is not in this workspace' using errcode = '42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('attendance:' || it.organization_id::text || ':' || it.profile_id::text, 0));
  select * into it from public.kiosk_auto_clock_out_items where id = p_item_id for update;
  if it.review_state is distinct from 'open' then
    -- A retry of the call that already succeeded replays its result instead of failing.
    if it.resolved_by is not distinct from v_actor and (
         exists (select 1 from public.attendance_events e
                 where e.session_id = it.session_id and e.idempotency_key = 'autoreview:' || v_key)
         or (it.review_state = 'acknowledged' and p_action = 'acknowledge' and it.resolution_note is not distinct from v_reason)) then
      return jsonb_build_object('itemId', it.id, 'reviewState', it.review_state, 'replayed', true);
    end if;
    raise exception 'This item was already resolved' using errcode = '55000';
  end if;
  select * into s from public.attendance_sessions where id = it.session_id for update;

  if p_action = 'acknowledge' then
    -- Once a payroll period exists the close can no longer be confirmed or corrected here, so a
    -- person may acknowledge it (it stays unapproved for payroll and is settled in the web app).
    if it.outcome = 'closed' and s.status = 'auto_clocked_out'
       and not private.payroll_month_frozen(s.organization_id, s.profile_id,
         least(s.service_date, (s.clock_in_at at time zone v_tz)::date),
         greatest(s.service_date, (coalesce(s.clock_out_at, s.clock_in_at) at time zone v_tz)::date)) then
      raise exception 'Confirm or correct the automatic clock-out instead' using errcode = '55000';
    end if;
    v_new_state := 'acknowledged';
  else
    if it.outcome <> 'closed' or s.status <> 'auto_clocked_out' then
      raise exception 'Only an automatic clock-out can be confirmed or corrected here' using errcode = '55000';
    end if;
    if p_expected_version is null or s.version <> p_expected_version then
      raise exception 'This attendance record was changed by someone else. Reload and try again.' using errcode = 'P0004';
    end if;
    if private.payroll_month_frozen(s.organization_id, s.profile_id,
        least(s.service_date, (s.clock_in_at at time zone v_tz)::date),
        greatest(s.service_date, (coalesce(p_clock_out_at, s.clock_out_at) at time zone v_tz)::date)) then
      raise exception 'PERIOD_FROZEN: a payroll period already exists for this employee and month' using errcode = '55000';
    end if;
    v_before_status := s.status;
    if p_action = 'correct' then
      if p_clock_out_at is null then raise exception 'A corrected clock-out time is required' using errcode = '22023'; end if;
      v_prev_claims := coalesce(current_setting('request.jwt.claims', true), '');
      v_prev_sub := coalesce(current_setting('request.jwt.claim.sub', true), '');
      perform set_config('request.jwt.claims', jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', v_actor::text, true);
      perform public.attendance_correct_session(s.id, p_expected_version, v_reason, null, p_clock_out_at, '[]'::jsonb, false, v_key);
      perform set_config('request.jwt.claims', v_prev_claims, true);
      perform set_config('request.jwt.claim.sub', v_prev_sub, true);
      v_new_state := 'corrected';
    else
      v_new_state := 'confirmed';
    end if;
    -- A human has now verified the record: it becomes an ordinary completed session. The
    -- system clock-out event and this item keep the fact that automation closed it first.
    update public.attendance_sessions set status = 'completed', updated_at = clock_timestamp(), updated_by = v_actor
    where id = s.id;
    insert into public.attendance_events (session_id, organization_id, location_id, profile_id, event_type, event_time,
      service_date, source, idempotency_key, actor_profile_id, is_manager_correction, correction_reason, metadata)
    values (s.id, s.organization_id, s.location_id, s.profile_id, 'manager_edit', clock_timestamp(), s.service_date,
      'manager', 'autoreview:' || v_key, v_actor, true,
      coalesce(v_reason, 'Confirmed automatic clock-out'),
      jsonb_build_object('kind', 'auto_clock_out_review', 'action', p_action, 'item_id', it.id,
        'status_before', v_before_status, 'status_after', 'completed'));
  end if;

  update public.kiosk_auto_clock_out_items
  set review_state = v_new_state, resolved_by = v_actor, resolved_at = clock_timestamp(), resolution_note = v_reason,
      corrected_clock_out_at = case when p_action = 'correct' then p_clock_out_at end, updated_at = now()
  where id = it.id;
  insert into public.audit_events (organization_id, location_id, actor_profile_id, action, entity_type, entity_id, before_state, after_state)
  values (v_org, v_loc, v_actor, 'kiosk_auto_clock_out_review_' || p_action, 'kiosk_auto_clock_out_item', it.id::text,
    jsonb_build_object('review_state', 'open'), jsonb_build_object('review_state', v_new_state, 'session_id', it.session_id));
  return jsonb_build_object('itemId', it.id, 'reviewState', v_new_state);
end;
$$;
revoke all on function public.kiosk_management_auto_review_resolve(text, text, bigint, text, integer, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.kiosk_management_auto_review_resolve(text, text, bigint, text, integer, timestamptz, text, text) to service_role;

-- ---------------------------------------------------------------------------------------
-- 9. Attendance read (Phase 2 function, same signature): adds the persisted automatic
--    clock-out facts so every view counts them from the same source.
-- ---------------------------------------------------------------------------------------
create or replace function public.kiosk_management_attendance_read(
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
      'autoClosed', coalesce(ai.outcome = 'closed', false), 'autoReview', ai.review_state,
      'autoDeadlineAt', ai.deadline_at, 'autoProcessedAt', ai.processed_at,
      'breaks', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'start', b.start_time, 'end', b.end_time,
          'seconds', b.duration_seconds, 'classification', b.pay_classification) order by b.start_time, b.id), '[]'::jsonb)
        from public.attendance_breaks b where b.session_id = q.session_id)
    ) order by q.rn) filter (where q.rn <= 3000), '[]'::jsonb)
  into v_total, v_sessions
  from q join public.profiles p on p.id = q.profile_id
  left join public.kiosk_auto_clock_out_items ai on ai.session_id = q.session_id;

  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name) order by p.display_name, p.id), '[]'::jsonb)
  into v_employees
  from public.location_memberships lm
  join public.memberships m on m.profile_id = lm.profile_id and m.organization_id = v_org and m.active
  join public.profiles p on p.id = lm.profile_id
  where lm.location_id = v_loc and lm.active;

  return jsonb_build_object(
    'available', true, 'authority', v_scope ->> 'authority', 'locationId', v_loc, 'timeZone', v_tz,
    'now', now(), 'today', (now() at time zone v_tz)::date, 'from', p_from, 'to', p_to,
    'sessions', v_sessions, 'truncated', coalesce(v_total, 0) > 3000, 'employees', v_employees,
    'autoEnabled', coalesce((select enabled from public.kiosk_auto_clock_out_settings where location_id = v_loc), false));
end;
$$;
revoke all on function public.kiosk_management_attendance_read(text, text, date, date, boolean) from public, anon, authenticated;
grant execute on function public.kiosk_management_attendance_read(text, text, date, date, boolean) to service_role;
