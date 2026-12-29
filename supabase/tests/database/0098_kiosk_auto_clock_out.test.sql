begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;
set local search_path = public, extensions;
select no_plan();

-- ---------------------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------------------
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-000009800' || lpad(n::text, 3, '0'))::uuid $$;
create function pg_temp.at(local text, tz text) returns timestamptz language sql immutable as $$ select local::timestamp at time zone tz $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'no error'; exception when assert_failure then return sqlstate || '|' || sqlerrm; when others then return sqlstate || '|' || sqlerrm; end $$;
create function pg_temp.like_(a text, pat text, d text) returns text language sql as $$ select ok(a like pat, d) $$;
create function pg_temp.sched(fb text, dl text default '23:59') returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('weekday', d, 'fallback', fb, 'deadline', dl) order by d) from generate_series(1, 7) d $$;
create function pg_temp.sched_sun(sun_fb text, sun_dl text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('weekday', d, 'fallback', case when d = 7 then sun_fb else '22:00' end,
    'deadline', case when d = 7 then sun_dl else '23:59' end) order by d) from generate_series(1, 7) d $$;
create function pg_temp.cfg(loc uuid, enabled boolean, rows jsonb, eff date default '2000-01-01') returns void language plpgsql as $$
begin
  insert into public.kiosk_auto_clock_out_settings(location_id, organization_id, enabled, enabled_at, revision)
  select loc, l.organization_id, enabled, case when enabled then now() - interval '400 days' end, 1 from public.locations l where l.id = loc
  on conflict (location_id) do update set enabled = excluded.enabled, enabled_at = excluded.enabled_at, revision = 1;
  delete from public.kiosk_auto_clock_out_schedule where location_id = loc;
  insert into public.kiosk_auto_clock_out_schedule(location_id, revision, weekday, fallback_time, deadline_time, effective_from)
  select loc, 1, (r ->> 'weekday')::smallint, nullif(r ->> 'fallback', '')::time, coalesce(nullif(r ->> 'deadline', '')::time, '23:59'::time), eff
  from jsonb_array_elements(rows) r;
end $$;
create temp table ids(name text primary key, id uuid);
create function pg_temp.hold(key text) returns text language plpgsql as $$
begin
  perform extensions.dblink_exec('k98_lock', 'begin');
  perform * from extensions.dblink('k98_lock', format('select pg_advisory_xact_lock(hashtextextended(%L, 0))::text', key)) as t(x text);
  return 'held';
end $$;
create function pg_temp.release() returns text language plpgsql as $$
begin perform extensions.dblink_exec('k98_lock', 'rollback'); return 'released'; end $$;
create function pg_temp.mk(nm text, n int, loc uuid, cin timestamptz, st text default 'active', cout timestamptz default null) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.attendance_sessions(organization_id, location_id, profile_id, service_date, status, clock_in_at, clock_out_at, gross_elapsed_seconds, created_by)
  select l.organization_id, l.id, pg_temp.u(n), (cin at time zone l.time_zone)::date, st::public.attendance_session_status, cin, cout,
    case when cout is not null then floor(extract(epoch from cout - cin))::int end, pg_temp.u(1)
  from public.locations l where l.id = loc returning id into v;
  insert into ids values (nm, v);
  return v;
end $$;
create function pg_temp.sid(nm text) returns uuid language sql as $$ select id from ids where name = nm $$;
create function pg_temp.ev(nm text, nowts timestamptz) returns text language sql as $$
  select e.verdict || '/' || coalesce(e.reason_code, '-') || '/' || e.due
  from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid(nm), nowts, false) e $$;

-- ---------------------------------------------------------------------------------------
-- fixtures
-- ---------------------------------------------------------------------------------------
insert into auth.users(id, email) select pg_temp.u(i), 'k98-u' || i || '@test.invalid' from generate_series(1, 10) i;
insert into auth.users(id, email) select pg_temp.u(i), 'k98-e' || i || '@test.invalid' from generate_series(101, 160) i;
insert into auth.users(id, email) values (pg_temp.u(301), 'k98-e301@test.invalid');
insert into auth.users(id, email) select pg_temp.u(i), 'k98-c' || i || '@test.invalid' from generate_series(501, 705) i;
insert into public.profiles(id, display_name) select id, split_part(email, '@', 1) from auth.users where email like 'k98-%@test.invalid';
insert into public.organizations(id, name, slug, created_by) values
 ('00000000-0000-4000-8000-0000098a0001', 'K98 A', 'k98-a', pg_temp.u(1)),
 ('00000000-0000-4000-8000-0000098a0002', 'K98 B', 'k98-b', pg_temp.u(10)),
 ('00000000-0000-4000-8000-0000098a0003', 'K98 C', 'k98-c', pg_temp.u(1));
insert into public.locations(id, organization_id, name, time_zone, attendance_mode) values
 ('00000000-0000-4000-8000-0000098b0001', '00000000-0000-4000-8000-0000098a0001', 'Chicago', 'America/Chicago', 'internal_the_lineup'),
 ('00000000-0000-4000-8000-0000098b0002', '00000000-0000-4000-8000-0000098a0001', 'Los Angeles', 'America/Los_Angeles', 'internal_the_lineup'),
 ('00000000-0000-4000-8000-0000098b0003', '00000000-0000-4000-8000-0000098a0001', 'Kolkata', 'Asia/Kolkata', 'internal_the_lineup'),
 ('00000000-0000-4000-8000-0000098b0004', '00000000-0000-4000-8000-0000098a0001', 'External', 'America/Chicago', 'external'),
 ('00000000-0000-4000-8000-0000098b0005', '00000000-0000-4000-8000-0000098a0001', 'LA spring', 'America/Los_Angeles', 'internal_the_lineup'),
 ('00000000-0000-4000-8000-0000098b0006', '00000000-0000-4000-8000-0000098a0001', 'LA fall', 'America/Los_Angeles', 'internal_the_lineup'),
 ('00000000-0000-4000-8000-0000098b0007', '00000000-0000-4000-8000-0000098a0002', 'Org B', 'America/Chicago', 'internal_the_lineup'),
 ('00000000-0000-4000-8000-0000098b0008', '00000000-0000-4000-8000-0000098a0003', 'Org C bulk', 'America/Chicago', 'internal_the_lineup');
insert into public.memberships(organization_id, profile_id, roles, active)
select '00000000-0000-4000-8000-0000098a0001', pg_temp.u(i), case i when 1 then '{owner}'::public.app_role[] when 3 then '{shift_manager}' else '{server}' end, true
from (select unnest(array[1, 2, 3]) i union all select generate_series(101, 160)) x;
insert into public.memberships(organization_id, profile_id, roles, active) values
 ('00000000-0000-4000-8000-0000098a0002', pg_temp.u(10), '{owner}', true),
 ('00000000-0000-4000-8000-0000098a0002', pg_temp.u(301), '{server}', true);
insert into public.memberships(organization_id, profile_id, roles, active)
select '00000000-0000-4000-8000-0000098a0003', pg_temp.u(i), '{server}', true from generate_series(501, 705) i;
insert into public.location_memberships(location_id, profile_id, role, active) values
 ('00000000-0000-4000-8000-0000098b0001', pg_temp.u(2), 'manager', true),
 ('00000000-0000-4000-8000-0000098b0001', pg_temp.u(3), 'assistant_manager', true);
insert into public.kiosk_devices(id, organization_id, location_id, name, device_token_hash, status) values
 ('00000000-0000-4000-8000-0000098d0001', '00000000-0000-4000-8000-0000098a0001', '00000000-0000-4000-8000-0000098b0001', 'Owner kiosk', repeat('a', 64), 'active'),
 ('00000000-0000-4000-8000-0000098d0002', '00000000-0000-4000-8000-0000098a0001', '00000000-0000-4000-8000-0000098b0001', 'Manager kiosk', repeat('b', 64), 'active'),
 ('00000000-0000-4000-8000-0000098d0003', '00000000-0000-4000-8000-0000098a0002', '00000000-0000-4000-8000-0000098b0007', 'Org B kiosk', repeat('c', 64), 'active');
insert into public.kiosk_management_settings(location_id, organization_id, allow_managers)
values ('00000000-0000-4000-8000-0000098b0001', '00000000-0000-4000-8000-0000098a0001', true);

-- ---------------------------------------------------------------------------------------
-- structure, grants, system actor, nothing active by default
-- ---------------------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.kiosk_auto_clock_out_items'::regclass), 'items table has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.kiosk_auto_clock_out_settings'::regclass), 'settings table has RLS');
select ok(not has_table_privilege('authenticated', 'public.kiosk_auto_clock_out_items', 'select'), 'authenticated cannot read items');
select ok(not has_table_privilege('service_role', 'public.kiosk_auto_clock_out_items', 'select'), 'service role has no direct table access');
select ok(not has_table_privilege('anon', 'public.kiosk_auto_clock_out_control', 'select'), 'anon cannot read the control row');
select ok(not has_function_privilege('anon', 'public.kiosk_management_auto_settings_write(text,text,boolean,jsonb,bigint)', 'execute'), 'anon cannot write settings');
select ok(not has_function_privilege('authenticated', 'public.kiosk_management_auto_settings_write(text,text,boolean,jsonb,bigint)', 'execute'), 'authenticated JWT cannot write settings');
select ok(not has_function_privilege('authenticated', 'public.kiosk_management_auto_review_resolve(text,text,bigint,text,integer,timestamptz,text,text)', 'execute'), 'authenticated JWT cannot resolve reviews');
select ok(not has_function_privilege('authenticated', 'public.kiosk_management_auto_preview(text,text)', 'execute'), 'authenticated JWT cannot preview');
select ok(not has_function_privilege('authenticated', 'public.kiosk_management_auto_review_read(text,text,text,boolean)', 'execute'), 'authenticated JWT cannot read reviews');
select ok(has_function_privilege('service_role', 'public.kiosk_management_auto_review_resolve(text,text,bigint,text,integer,timestamptz,text,text)', 'execute'), 'server may resolve');
select ok(not has_function_privilege('service_role', 'private.kiosk_auto_clock_out_run(text)', 'execute'), 'the engine is not callable by the API role');
select ok(not has_function_privilege('service_role', 'private.kiosk_auto_clock_out_process(uuid,bigint)', 'execute'), 'the processor is not callable by the API role');
select ok(not has_function_privilege('authenticated', 'private.kiosk_auto_clock_out_set_job(boolean)', 'execute'), 'job registration is private');
select is((select enabled from public.kiosk_auto_clock_out_control), false, 'global switch defaults off');
select is((select count(*)::int from public.kiosk_auto_clock_out_settings where location_id not in (select id from public.locations where name in ('Chicago','Los Angeles','Kolkata','External','LA spring','LA fall','Org B','Org C bulk'))), 0, 'no real workspace is enabled by the migration');
select is((select count(*)::int from cron.job where jobname = 'kiosk_auto_clock_out'), 0, 'the migration did not register the job');
select is((select banned_until::text from auth.users where id = '00000000-0000-4000-8000-00000000a0c0'), 'infinity', 'system actor is banned forever');
select is((select encrypted_password::text from auth.users where id = '00000000-0000-4000-8000-00000000a0c0'), null::text, 'system actor has no password');
select is((select count(*)::int from public.memberships where profile_id = '00000000-0000-4000-8000-00000000a0c0')
  + (select count(*)::int from public.location_memberships where profile_id = '00000000-0000-4000-8000-00000000a0c0')
  + (select count(*)::int from public.overall_roles where profile_id = '00000000-0000-4000-8000-00000000a0c0')
  + (select count(*)::int from public.personal_pin_accounts where profile_id = '00000000-0000-4000-8000-00000000a0c0'), 0, 'system actor has no membership, role or PIN');
select is(public.kiosk_management_role('00000000-0000-4000-8000-00000000a0c0', '00000000-0000-4000-8000-0000098b0001'), null, 'system actor has no kiosk management authority');

-- ---------------------------------------------------------------------------------------
-- management sessions
-- ---------------------------------------------------------------------------------------
select ok(public.kiosk_management_start(pg_temp.u(1), repeat('a', 64), repeat('1', 64)), 'owner session starts');
select ok(public.kiosk_management_start(pg_temp.u(2), repeat('b', 64), repeat('2', 64)), 'enabled manager session starts');
select ok(not public.kiosk_management_start(pg_temp.u(3), repeat('b', 64), repeat('3', 64)), 'assistant manager cannot start a session');
select ok(public.kiosk_management_start(pg_temp.u(10), repeat('c', 64), repeat('4', 64)), 'foreign owner session starts at their own branch');

-- ---------------------------------------------------------------------------------------
-- settings: authority, validation, revisions, effective dates
-- ---------------------------------------------------------------------------------------
select is(public.kiosk_management_auto_settings_read(repeat('9', 64), repeat('a', 64)), null::jsonb, 'unknown token reads nothing');
select is(public.kiosk_management_auto_settings_read(repeat('1', 64), repeat('b', 64)), null::jsonb, 'token from another device reads nothing');
select is(public.kiosk_management_auto_settings_read(repeat('2', 64), repeat('b', 64)), '{"forbidden": true}'::jsonb, 'manager cannot read owner settings');
select is(public.kiosk_management_auto_settings_write(repeat('2', 64), repeat('b', 64), true, pg_temp.sched('22:00'), 0), '{"forbidden": true}'::jsonb, 'manager cannot change settings');
select is(public.kiosk_management_auto_preview(repeat('2', 64), repeat('b', 64)), '{"forbidden": true}'::jsonb, 'manager cannot preview');
select is((select count(*)::int from public.kiosk_auto_clock_out_settings where location_id = '00000000-0000-4000-8000-0000098b0001'), 0, 'forbidden write left nothing behind');
select is(public.kiosk_management_auto_settings_read(repeat('1', 64), repeat('a', 64)) ->> 'enabled', 'false', 'owner reads disabled default');
select is(public.kiosk_management_auto_settings_read(repeat('1', 64), repeat('a', 64)) ->> 'globalEnabled', 'false', 'global switch is reported');
select is(public.kiosk_management_auto_settings_read(repeat('1', 64), repeat('a', 64)) ->> 'jobRegistered', 'false', 'job registration is reported');
select is(jsonb_array_length(public.kiosk_management_auto_settings_read(repeat('1', 64), repeat('a', 64)) -> 'schedule'), 7, 'default schedule lists seven weekdays');

select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,'[]'::jsonb,0)$$), '22023|%', 'schedule must have seven rows');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,pg_temp.sched('23:30','23:00'),0)$$), '22023|%', 'fallback later than deadline rejected');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,pg_temp.sched('25:00'),0)$$), '22023|%', 'invalid time rejected');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,pg_temp.sched('22:00','24:00'),0)$$), '22023|%', 'a deadline of 24:00 (next day) is rejected');
select pg_temp.like_(pg_temp.err($$insert into public.kiosk_auto_clock_out_schedule(location_id, revision, weekday, fallback_time, deadline_time, effective_from) values ('00000000-0000-4000-8000-0000098b0001', 99, 1, null, '24:00', '2000-01-01')$$), '23514|%', 'the table also refuses a next-day deadline');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,pg_temp.sched('22:00:30'),0)$$), '22023|%', 'seconds rejected');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,(select jsonb_agg(jsonb_build_object('weekday',1,'fallback','22:00','deadline','23:59')) from generate_series(1,7)),0)$$), '22023|%', 'duplicate weekdays rejected');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,pg_temp.sched(null),0)$$), '22023|%', 'cannot enable without any recorded time');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,null,0)$$), '22023|%', 'cannot enable without a schedule');
select is((select count(*)::int from public.kiosk_auto_clock_out_schedule where location_id = '00000000-0000-4000-8000-0000098b0001'), 0, 'rejected writes stored nothing');

select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), true, pg_temp.sched('22:00'), 0) ->> 'revision', '1', 'owner enables with a schedule');
select ok((select enabled_at is not null and enabled_at > now() - interval '1 minute' from public.kiosk_auto_clock_out_settings where location_id = '00000000-0000-4000-8000-0000098b0001'), 'enablement time is the actual enable instant');
select is((select count(*)::int from public.kiosk_auto_clock_out_schedule where location_id = '00000000-0000-4000-8000-0000098b0001' and revision = 1), 7, 'seven weekday rows stored');
select ok((select min(effective_from) between (now() at time zone 'America/Chicago')::date and (now() at time zone 'America/Chicago')::date + 1 from public.kiosk_auto_clock_out_schedule where location_id = '00000000-0000-4000-8000-0000098b0001'), 'first revision is effective today or tomorrow, never in the past');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,pg_temp.sched('22:00'),0)$$), 'P0004|%', 'stale revision rejected');
select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), true, pg_temp.sched('22:00'), 1) ->> 'unchanged', 'true', 'identical save is a no-op');
select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), false, null, 1) ->> 'revision', '2', 'toggle off bumps the revision');
select is((select enabled_at from public.kiosk_auto_clock_out_settings where location_id = '00000000-0000-4000-8000-0000098b0001'), null::timestamptz, 'disabling clears the enablement time');
select is((select count(*)::int from public.kiosk_auto_clock_out_schedule where location_id = '00000000-0000-4000-8000-0000098b0001'), 7, 'toggle did not add schedule rows');
select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), true, null, 2) ->> 'revision', '3', 're-enable without resending the schedule');
select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), true,
  (select jsonb_agg(jsonb_build_object('weekday', d, 'fallback', case when d = 5 then '23:00' else '22:00' end, 'deadline', '23:59') order by d) from generate_series(1, 7) d), 3) ->> 'scheduleChanged', 'true', 'schedule edit creates a new revision');
select is((select count(*)::int from public.kiosk_auto_clock_out_schedule where location_id = '00000000-0000-4000-8000-0000098b0001'), 14, 'history keeps the earlier revision');
select is((select (e ->> 'fallback') from jsonb_array_elements(public.kiosk_management_auto_settings_read(repeat('1', 64), repeat('a', 64)) -> 'schedule') e where e ->> 'weekday' = '5'), '23:00', 'read returns the newest values');
select is((select count(*)::int from public.audit_events where action = 'kiosk_auto_clock_out_settings_changed' and location_id = '00000000-0000-4000-8000-0000098b0001'), 4, 'each real change is audited once');
select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), true, pg_temp.sched('00:00', '00:00'), 4) ->> 'scheduleChanged', 'true', 'a schedule whose deadline has already passed today is accepted');
select is((select min(effective_from) from public.kiosk_auto_clock_out_schedule where location_id = '00000000-0000-4000-8000-0000098b0001' and revision = 5), (now() at time zone 'America/Chicago')::date + 1, 'a lowered deadline never takes effect retroactively today');

-- external workspace: owner switches to it
select ok(public.kiosk_management_command(repeat('1', 64), repeat('a', 64), 'switch', '00000000-0000-4000-8000-0000098b0004') is not null, 'owner switches to the external workspace');
select is(public.kiosk_management_auto_settings_read(repeat('1', 64), repeat('a', 64)) ->> 'available', 'false', 'external workspace reports unavailable');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_settings_write(repeat('1',64),repeat('a',64),true,pg_temp.sched('22:00'),0)$$), '55000|%', 'cannot enable on an external-attendance workspace');
select is(public.kiosk_management_auto_preview(repeat('1', 64), repeat('a', 64)) ->> 'available', 'false', 'preview reports unavailable');
select ok(public.kiosk_management_command(repeat('1', 64), repeat('a', 64), 'switch', '00000000-0000-4000-8000-0000098b0001') is not null, 'owner switches back');

-- baseline for the rest: clean uniform schedules, enabled well before every fixture session
select pg_temp.cfg('00000000-0000-4000-8000-0000098b0001', true, pg_temp.sched('22:00'));
update public.kiosk_auto_clock_out_settings set revision = 5 where location_id = '00000000-0000-4000-8000-0000098b0001';
select pg_temp.cfg('00000000-0000-4000-8000-0000098b0002', true,
  (select jsonb_agg(jsonb_build_object('weekday', d, 'fallback', case d when 3 then '20:00' when 4 then '21:00' when 7 then null else '22:00' end, 'deadline', '23:59') order by d) from generate_series(1, 7) d), '2026-06-01');
select pg_temp.cfg('00000000-0000-4000-8000-0000098b0003', true, pg_temp.sched('23:00'));
select pg_temp.cfg('00000000-0000-4000-8000-0000098b0005', true, pg_temp.sched_sun('02:30', '03:30'));
select pg_temp.cfg('00000000-0000-4000-8000-0000098b0006', true, pg_temp.sched_sun('01:30', '01:45'));
select pg_temp.cfg('00000000-0000-4000-8000-0000098b0007', false, pg_temp.sched('22:00'));
select pg_temp.cfg('00000000-0000-4000-8000-0000098b0008', true, pg_temp.sched('22:00'));
-- a later revision, effective far in the future, must never touch earlier service dates
insert into public.kiosk_auto_clock_out_schedule(location_id, revision, weekday, fallback_time, deadline_time, effective_from)
select '00000000-0000-4000-8000-0000098b0001', 2, d, '18:00', '23:59', '2099-01-01' from generate_series(1, 7) d;

-- ---------------------------------------------------------------------------------------
-- evaluator: time zones, service dates, DST, boundaries, exclusions (fixed instants)
-- ---------------------------------------------------------------------------------------
select pg_temp.mk('e1', 101, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 14:00', 'America/Chicago'));
select is(pg_temp.ev('e1', pg_temp.at('2026-06-10 23:00', 'America/Chicago')), 'close/-/false', 'before the deadline: nothing is due');
select is(pg_temp.ev('e1', pg_temp.at('2026-06-10 23:59', 'America/Chicago')), 'close/-/true', 'at the deadline: due');
select is(pg_temp.ev('e1', pg_temp.at('2026-06-11 00:03', 'America/Chicago')), 'close/-/true', 'a few minutes after the deadline: still due');
select is((select recorded_out_at from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e1'), pg_temp.at('2026-06-11 00:03', 'America/Chicago'), false)), pg_temp.at('2026-06-10 22:00', 'America/Chicago'), 'recorded time is the fallback, not the run time');
select is((select deadline_at from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e1'), pg_temp.at('2026-06-11 00:03', 'America/Chicago'), false)), pg_temp.at('2026-06-10 23:59', 'America/Chicago'), 'the intended deadline is reported');

select pg_temp.mk('e2', 102, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 14:00', 'America/Chicago'), 'completed', pg_temp.at('2026-06-10 22:45', 'America/Chicago'));
select is((select count(*)::int from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e2'), now(), false)), 0, 'a manual clock-out after the fallback is never a candidate');
select pg_temp.mk('e3', 103, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 14:00', 'America/Chicago'), 'voided');
select is((select count(*)::int from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e3'), now(), false)), 0, 'a voided session is never a candidate');

-- UTC date differs from local service date: Wednesday evening in Los Angeles is Thursday in UTC
select pg_temp.mk('e4', 104, '00000000-0000-4000-8000-0000098b0002', pg_temp.at('2026-06-10 17:00', 'America/Los_Angeles'));
select is((select service_date::text from public.attendance_sessions where id = pg_temp.sid('e4')), '2026-06-10', 'service date is the local date');
select is((select recorded_out_at from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e4'), '2026-06-11 07:00:00+00', false)), '2026-06-11 03:00:00+00'::timestamptz, 'weekday comes from the service date (Wednesday 20:00), not the UTC date');
select is(pg_temp.ev('e4', '2026-06-11 07:00:00+00'), 'close/-/true', 'due once the local deadline passed');
select pg_temp.mk('e5', 105, '00000000-0000-4000-8000-0000098b0002', pg_temp.at('2026-06-14 12:00', 'America/Los_Angeles'));
select is(pg_temp.ev('e5', '2026-06-15 20:00:00+00'), 'skip/DAY_OFF/true', 'a weekday with no recorded time is left alone');
select pg_temp.mk('e6', 106, '00000000-0000-4000-8000-0000098b0002', pg_temp.at('2026-05-20 12:00', 'America/Los_Angeles'));
select is(pg_temp.ev('e6', '2026-05-22 20:00:00+00'), 'skip/NOT_EFFECTIVE/false', 'a date before the first schedule revision is not covered');

-- another zone with a half-hour offset
select pg_temp.mk('e7', 107, '00000000-0000-4000-8000-0000098b0003', pg_temp.at('2026-06-10 18:00', 'Asia/Kolkata'));
select is((select recorded_out_at from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e7'), '2026-06-10 18:30:00+00', false)), '2026-06-10 17:30:00+00'::timestamptz, 'Kolkata 23:00 local is 17:30 UTC');
select is(pg_temp.ev('e7', '2026-06-10 18:30:00+00'), 'close/-/true', 'Kolkata session due after 23:59 local');
select is(pg_temp.ev('e7', '2026-06-10 18:00:00+00'), 'close/-/false', 'not due before 23:59 local');
select pg_temp.mk('e8', 108, '00000000-0000-4000-8000-0000098b0003', pg_temp.at('2026-06-10 23:30', 'Asia/Kolkata'));
select is(pg_temp.ev('e8', '2026-06-10 18:30:00+00'), 'exception/FALLBACK_BEFORE_CLOCK_IN/true', 'a clock-in after the fallback never gets an earlier end');

-- DST: nonexistent and ambiguous local times resolve deterministically
select pg_temp.mk('e9', 109, '00000000-0000-4000-8000-0000098b0005', pg_temp.at('2026-03-08 00:30', 'America/Los_Angeles'));
select is((select recorded_out_at from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e9'), '2026-03-08 11:00:00+00', false)), '2026-03-08 10:30:00+00'::timestamptz, 'spring-forward gap: 02:30 resolves forward to 03:30 PDT');
select is(pg_temp.ev('e9', '2026-03-08 11:00:00+00'), 'close/-/true', 'spring-forward day closes normally');
select pg_temp.mk('e10', 110, '00000000-0000-4000-8000-0000098b0006', pg_temp.at('2026-11-01 00:10', 'America/Los_Angeles'));
select is((select recorded_out_at from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e10'), '2026-11-01 10:00:00+00', false)), '2026-11-01 09:30:00+00'::timestamptz, 'fall-back overlap: 01:30 resolves to standard time');
select is(pg_temp.ev('e10', '2026-11-01 10:00:00+00'), 'close/-/true', 'fall-back day closes normally');

-- month, year and leap boundaries
select pg_temp.mk('e11', 111, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-12-31 20:00', 'America/Chicago'));
select is((select recorded_out_at from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e11'), '2027-01-01 06:00:00+00', false)), '2027-01-01 04:00:00+00'::timestamptz, 'year boundary keeps the service date December 31');
select is(pg_temp.ev('e11', '2027-01-01 06:00:00+00'), 'close/-/true', 'due after the year changed');
select pg_temp.mk('e12', 112, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2028-02-29 10:00', 'America/Chicago'));
select is(pg_temp.ev('e12', '2028-03-01 06:00:00+00'), 'close/-/true', 'leap day closes after midnight UTC');
select pg_temp.mk('e13', 113, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 18:00', 'America/Chicago'));
select is(pg_temp.ev('e13', pg_temp.at('2026-06-11 01:00', 'America/Chicago')), 'close/-/true', 'an overnight shift still open after midnight is due, closed at the service-date fallback');

-- schedule versions
select pg_temp.mk('e14', 114, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2099-06-10 10:00', 'America/Chicago'));
select is((select fallback_time::text from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e14'), '2099-06-12 00:00:00+00', false)), '18:00:00', 'a later revision applies from its effective date');
select is((select fallback_time::text from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e1'), '2026-06-12 00:00:00+00', false)), '22:00:00', 'an earlier service date keeps the earlier revision');

-- exceptions, never a mutation
select pg_temp.mk('e15', 115, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 14:00', 'America/Chicago'), 'on_break');
insert into public.attendance_breaks(session_id, organization_id, location_id, profile_id, start_time) select id, organization_id, location_id, profile_id, pg_temp.at('2026-06-10 15:00', 'America/Chicago') from public.attendance_sessions where id = pg_temp.sid('e15');
select is(pg_temp.ev('e15', pg_temp.at('2026-06-11 00:03', 'America/Chicago')), 'exception/OPEN_BREAK/true', 'an open break at the deadline needs review');
select pg_temp.mk('e16', 116, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 14:00', 'America/Chicago'));
insert into public.attendance_breaks(session_id, organization_id, location_id, profile_id, start_time, end_time, duration_seconds) select id, organization_id, location_id, profile_id, pg_temp.at('2026-06-10 21:50', 'America/Chicago'), pg_temp.at('2026-06-10 22:20', 'America/Chicago'), 1800 from public.attendance_sessions where id = pg_temp.sid('e16');
select is(pg_temp.ev('e16', pg_temp.at('2026-06-11 00:03', 'America/Chicago')), 'exception/BREAK_AFTER_FALLBACK/true', 'a break ending after the fallback needs review');
select pg_temp.mk('e17', 117, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 05:00', 'America/Chicago'));
select is(pg_temp.ev('e17', pg_temp.at('2026-06-11 00:03', 'America/Chicago')), 'exception/IMPLAUSIBLE_DURATION/true', 'a result longer than 16 hours needs review');
select pg_temp.mk('e18', 118, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 14:00', 'America/Chicago'));
select is(pg_temp.ev('e18', pg_temp.at('2026-06-13 00:00', 'America/Chicago')), 'exception/STALE_BEYOND_CATCHUP/true', 'older than the 36 hour catch-up window is routed to review');
select pg_temp.mk('e19', 119, '00000000-0000-4000-8000-0000098b0001', pg_temp.at('2026-06-10 14:00', 'America/Chicago'));
insert into public.payroll_periods(organization_id, neon_user_id, period_month, hours_snapshot, rate_cents_snapshot, gross_cents, status, generated_at, generated_by, attendance_source)
values ('00000000-0000-4000-8000-0000098a0001', 98119, '2026-06-01', 40, 2000, 80000, 'locked', now(), pg_temp.u(1), 'external_neon');
insert into public.attendance_identity_links(organization_id, profile_id, neon_user_id, linked_by) values ('00000000-0000-4000-8000-0000098a0001', pg_temp.u(119), 98119, pg_temp.u(1));
select is(pg_temp.ev('e19', pg_temp.at('2026-06-11 00:03', 'America/Chicago')), 'exception/PERIOD_FROZEN/true', 'a frozen payroll month blocks automatic changes');

-- enablement boundary, disabled and external locations
select pg_temp.mk('e20', 120, '00000000-0000-4000-8000-0000098b0001', '2024-01-01 12:00:00+00');
select is((select count(*)::int from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e20'), now(), false)), 0, 'a session opened before automation was enabled is excluded');
select is((select count(*)::int from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e20'), now(), true)), 1, 'only the preview mode can still see it');
select pg_temp.mk('e21', 301, '00000000-0000-4000-8000-0000098b0007', pg_temp.at('2026-06-10 14:00', 'America/Chicago'));
select is((select count(*)::int from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e21'), now(), false)), 0, 'a disabled location has no candidates');
update public.locations set attendance_mode = 'external' where id = '00000000-0000-4000-8000-0000098b0003';
select is((select count(*)::int from private.kiosk_auto_clock_out_evaluate(null, pg_temp.sid('e7'), now(), false)), 0, 'a location that is not on internal attendance has no candidates');
update public.locations set attendance_mode = 'internal_the_lineup' where id = '00000000-0000-4000-8000-0000098b0003';

-- retire every historical fixture session so the engine tests see only their own data
update public.attendance_sessions set status = 'voided' where id in (select id from ids) and status in ('active', 'on_break');

-- ---------------------------------------------------------------------------------------
-- engine: close, exceptions, idempotency, retries, single flight, bounds
-- ---------------------------------------------------------------------------------------
create temp table cal as select
  (now() at time zone 'America/Chicago')::date - 1 as y,
  (now() at time zone 'Asia/Kolkata')::date - 1 as yi,
  (now() at time zone 'America/Chicago')::date - 3 as old;
select pg_temp.mk('r1', 121, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 14:00', 'America/Chicago'));
select pg_temp.mk('r2', 122, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 22:30', 'America/Chicago'));
select pg_temp.mk('r3', 123, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 14:00', 'America/Chicago'), 'on_break');
insert into public.attendance_breaks(session_id, organization_id, location_id, profile_id, start_time) select id, organization_id, location_id, profile_id, pg_temp.at((select y from cal) || ' 18:00', 'America/Chicago') from public.attendance_sessions where id = pg_temp.sid('r3');
select pg_temp.mk('r4', 124, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 14:00', 'America/Chicago'), 'completed', pg_temp.at((select y from cal) || ' 22:45', 'America/Chicago'));
select pg_temp.mk('r5', 125, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select old from cal) || ' 14:00', 'America/Chicago'));
select pg_temp.mk('r6', 126, '00000000-0000-4000-8000-0000098b0003', pg_temp.at((select yi from cal) || ' 10:00', 'Asia/Kolkata'));
select pg_temp.mk('r7', 127, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 15:00', 'America/Chicago'));
select pg_temp.mk('r8', 128, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 15:30', 'America/Chicago'));
select pg_temp.mk('r9', 129, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 16:00', 'America/Chicago'));
select pg_temp.mk('r10', 130, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 14:00', 'America/Chicago'));
update public.attendance_sessions set status = 'voided' where id = pg_temp.sid('r10');

-- a trigger that makes closing r7 and r8 fail
create function pg_temp.fail_close() returns trigger language plpgsql as $$
begin
  if new.status = 'auto_clocked_out' and new.id in (select id from ids where name in ('r7', 'r8')) then raise exception 'simulated failure' using errcode = '58000'; end if;
  return new;
end $$;
create trigger t98_fail_close before update on public.attendance_sessions for each row execute function pg_temp.fail_close();

-- global switch off: the engine does nothing
select is(private.kiosk_auto_clock_out_run('manual') ->> 'skipped', 'global_off', 'global switch off: engine does nothing');
select is((select count(*)::int from public.kiosk_auto_clock_out_items), 0, 'no item written while the global switch is off');
update public.kiosk_auto_clock_out_control set enabled = true;

-- V2.0.15: the lock session connects to THIS database by its own address and port (was a hard-coded host
-- port that only matched the default local stack).
select extensions.dblink_connect('k98_lock', format('host=%s port=%s dbname=postgres user=postgres password=postgres', host(inet_server_addr()), current_setting('port')));
-- single flight: another connection already holds the global run lock
select pg_temp.hold('kiosk-auto-clock-out:run');
select is(private.kiosk_auto_clock_out_run('manual') ->> 'skipped', 'busy', 'an overlapping run exits immediately');
select pg_temp.release();
-- r9's employee is busy in another connection: it must be skipped and retried, not blocked
select pg_temp.hold('attendance:00000000-0000-4000-8000-0000098a0001:' || pg_temp.u(129)::text);
create temp table run1 as select private.kiosk_auto_clock_out_run('manual') as r;
select is((select r ->> 'closed' from run1), '2', 'run 1 closes the two eligible sessions (Chicago and Kolkata)');
select is((select r ->> 'exceptions' from run1), '3', 'run 1 routes fallback-before-clock-in, open break and stale to review');
select is((select r ->> 'retrying' from run1), '2', 'run 1 records the two failures as retrying');
select is((select r ->> 'busy' from run1), '1', 'run 1 skips the employee being edited elsewhere');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r1')), 'auto_clocked_out', 'eligible session is closed');
select is((select clock_out_at from public.attendance_sessions where id = pg_temp.sid('r1')), pg_temp.at((select y from cal) || ' 22:00', 'America/Chicago'), 'closed at the fallback time, not at the run time');
select is((select gross_elapsed_seconds from public.attendance_sessions where id = pg_temp.sid('r1')), 8 * 3600, 'gross time is fallback minus clock-in');
select is((select clock_out_at from public.attendance_sessions where id = pg_temp.sid('r6')), pg_temp.at((select yi from cal) || ' 23:00', 'Asia/Kolkata'), 'Kolkata session closed at its local fallback');
select is((select count(*)::int from public.attendance_events where session_id = pg_temp.sid('r1') and event_type = 'clock_out'), 1, 'exactly one clock-out event');
select is((select source::text || '/' || actor_profile_id::text from public.attendance_events where session_id = pg_temp.sid('r1') and event_type = 'clock_out'), 'system/00000000-0000-4000-8000-00000000a0c0', 'event is attributed to the system actor with source system');
select is((select event_time from public.attendance_events where session_id = pg_temp.sid('r1') and event_type = 'clock_out'), pg_temp.at((select y from cal) || ' 22:00', 'America/Chicago'), 'event time is the recorded fallback');
select is((select (metadata ->> 'automatic')::boolean from public.attendance_events where session_id = pg_temp.sid('r1') and event_type = 'clock_out'), true, 'event is marked automatic');
select ok((select (e.metadata ->> 'deadline_at')::timestamptz = i.deadline_at and i.processed_at >= i.deadline_at from public.kiosk_auto_clock_out_items i join public.attendance_events e on e.session_id = i.session_id and e.source = 'system' where i.session_id = pg_temp.sid('r1')), 'intended deadline and actual processing time are both recorded');
select is((select outcome || '/' || review_state from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r1')), 'closed/open', 'closed item awaits review');
select is((select count(*)::int from public.audit_events where action = 'kiosk_auto_clock_out' and entity_id = pg_temp.sid('r1')::text), 1, 'one audit row for the close');
select is((select actor_profile_id::text || '/' || (after_state ->> 'actor') from public.audit_events where action = 'kiosk_auto_clock_out' and entity_id = pg_temp.sid('r1')::text), null::text, 'the audit row names no human actor (the actor column stays NULL, the state says system)');
select is((select after_state ->> 'actor' from public.audit_events where action = 'kiosk_auto_clock_out' and entity_id = pg_temp.sid('r1')::text), 'system', 'the audit state attributes the close to the system');
select is((select reason_code from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r2')), 'FALLBACK_BEFORE_CLOCK_IN', 'late clock-in routed to review');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r2')), 'active', 'the exception did not touch the attendance');
select is((select reason_code from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r3')), 'OPEN_BREAK', 'open break routed to review');
select is((select count(*)::int from public.attendance_breaks where session_id = pg_temp.sid('r3') and end_time is not null), 0, 'the open break was not invented away');
select is((select reason_code from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r5')), 'STALE_BEYOND_CATCHUP', 'stale session routed to review');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r5')), 'active', 'stale session left open');
select is((select count(*)::int from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r4')), 0, 'manual clock-out was preserved untouched');
select is((select clock_out_at from public.attendance_sessions where id = pg_temp.sid('r4')), pg_temp.at((select y from cal) || ' 22:45', 'America/Chicago'), 'manual 22:45 is not replaced by 22:00');
select is((select outcome || '/' || attempts || '/' || (review_state is null) from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r7')), 'retrying/1/true', 'failed close is retryable and not yet in the inbox');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r7')), 'active', 'failed close rolled back completely');
select is((select count(*)::int from public.attendance_events where session_id = pg_temp.sid('r7') and event_type = 'clock_out'), 0, 'failed close left no event');
select is((select count(*)::int from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r9')), 0, 'busy employee left no item');
select is((select enabled from public.kiosk_auto_clock_out_control), true, 'switch stays on');

-- run 2: retry attempt 2; r9 still busy
create temp table run2 as select private.kiosk_auto_clock_out_run('manual') as r;
select is((select r ->> 'examined' from run2), '3', 'run 2 revisits only retryable and busy sessions');
select is((select attempts from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r7')), 2, 'attempt counted');
select is((select count(*)::int from public.kiosk_auto_clock_out_items where outcome in ('closed', 'exception') and session_id in (pg_temp.sid('r1'), pg_temp.sid('r2'), pg_temp.sid('r3'), pg_temp.sid('r5'), pg_temp.sid('r6'))), 5, 'terminal items are not revisited');

select pg_temp.release();
-- r7 can now succeed (retry), r8 keeps failing and escalates on its third attempt
create or replace function pg_temp.fail_close() returns trigger language plpgsql as $$
begin
  if new.status = 'auto_clocked_out' and new.id in (select id from ids where name = 'r8') then raise exception 'simulated failure' using errcode = '58000'; end if;
  return new;
end $$;
create temp table run3 as select private.kiosk_auto_clock_out_run('manual') as r;
select is((select r ->> 'closed' from run3), '2', 'run 3 closes the retried session and the formerly busy one');
select is((select outcome || '/' || attempts from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r7')), 'closed/2', 'retry succeeded without creating a second record');
select is((select count(*)::int from public.attendance_events where session_id = pg_temp.sid('r7') and event_type = 'clock_out'), 1, 'one event after a retry');
select is((select outcome || '/' || reason_code || '/' || attempts || '/' || review_state from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r8')), 'exception/ENGINE_ERROR/3/open', 'third failure escalates to review');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r8')), 'active', 'escalated session is untouched');
select is((select last_error_code from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r8')), '58000', 'only the SQL state is stored');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r9')), 'auto_clocked_out', 'the formerly busy employee is closed once free');

-- idempotency
create temp table run4 as select private.kiosk_auto_clock_out_run('manual') as r;
select is((select r ->> 'examined' from run4), '0', 'run 4 finds nothing left to do');
select is((select count(*)::int from public.attendance_events where source = 'system' and event_type = 'clock_out'), 4, 'four automatic clock-outs in total, none duplicated');
select is((select count(*)::int from public.kiosk_auto_clock_out_items), 8, 'one item per processed session');
select is((select count(*)::int from public.kiosk_auto_clock_out_runs where finished_at is not null), 3, 'runs with work are recorded; empty runs leave no rows');

-- ---------------------------------------------------------------------------------------
-- attendance read exposes the persisted automatic facts
-- ---------------------------------------------------------------------------------------
select is((select (j ->> 'autoClosed')::boolean from jsonb_array_elements(public.kiosk_management_attendance_read(repeat('1', 64), repeat('a', 64), (select y - 2 from cal), (select y + 1 from cal)) -> 'sessions') j where j ->> 'id' = pg_temp.sid('r1')::text), true, 'attendance read flags the automatic close');
select is((select (j ->> 'autoClosed')::boolean from jsonb_array_elements(public.kiosk_management_attendance_read(repeat('1', 64), repeat('a', 64), (select y - 2 from cal), (select y + 1 from cal)) -> 'sessions') j where j ->> 'id' = pg_temp.sid('r4')::text), false, 'a manual clock-out is not flagged');
select is(public.kiosk_management_attendance_read(repeat('1', 64), repeat('a', 64), (select y - 2 from cal), (select y + 1 from cal)) ->> 'autoEnabled', 'true', 'attendance read reports the enabled state');

-- ---------------------------------------------------------------------------------------
-- preview: same rules, writes nothing
-- ---------------------------------------------------------------------------------------
create temp table before_counts as select
  (select count(*) from public.kiosk_auto_clock_out_items) items, (select count(*) from public.attendance_events) events,
  (select count(*) from public.attendance_sessions where status = 'active') active_n, (select count(*) from public.audit_events) audits,
  (select count(*) from public.kiosk_auto_clock_out_runs) runs;
select is(jsonb_typeof(public.kiosk_management_auto_preview(repeat('1', 64), repeat('a', 64)) -> 'rows'), 'array', 'preview returns rows');
select ok((select count(*) from jsonb_array_elements(public.kiosk_management_auto_preview(repeat('1', 64), repeat('a', 64)) -> 'rows') j where j ->> 'sessionId' = pg_temp.sid('r2')::text and j ->> 'alreadyRouted' = 'exception') = 1, 'preview shows what was already routed to review');
select ok((select (items, events, active_n, audits, runs) = ((select count(*) from public.kiosk_auto_clock_out_items), (select count(*) from public.attendance_events), (select count(*) from public.attendance_sessions where status = 'active'), (select count(*) from public.audit_events), (select count(*) from public.kiosk_auto_clock_out_runs)) from before_counts), 'preview mutated nothing');

-- ---------------------------------------------------------------------------------------
-- review inbox
-- ---------------------------------------------------------------------------------------
select is(public.kiosk_management_auto_review_read(repeat('9', 64), repeat('a', 64)), null::jsonb, 'unknown token reads no reviews');
select is((public.kiosk_management_auto_review_read(repeat('1', 64), repeat('a', 64)) ->> 'openCount')::int, 7, 'owner sees the open items of this workspace only');
select is((public.kiosk_management_auto_review_read(repeat('2', 64), repeat('b', 64)) ->> 'openCount')::int, 7, 'enabled manager sees the same inbox');
select is((select count(*)::int from jsonb_array_elements(public.kiosk_management_auto_review_read(repeat('1', 64), repeat('a', 64)) -> 'items') j where j ->> 'sessionId' = pg_temp.sid('r6')::text), 0, 'items of another workspace are not listed');
select is((select (j ->> 'sessionVersion')::int > 0 from jsonb_array_elements(public.kiosk_management_auto_review_read(repeat('1', 64), repeat('a', 64)) -> 'items') j where j ->> 'sessionId' = pg_temp.sid('r1')::text), true, 'items carry the session version for safe resolution');

create temp table itm as select (select id from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r1')) r1,
  (select id from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r7')) r7,
  (select id from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r9')) r9,
  (select id from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r2')) r2,
  (select id from public.kiosk_auto_clock_out_items where session_id = pg_temp.sid('r6')) r6;

-- confirm
select is(public.kiosk_management_auto_review_resolve(repeat('9', 64), repeat('b', 64), (select r1 from itm), 'confirm', 1, null, null, 'resolve-aaaa-0001'), null::jsonb, 'unknown token resolves nothing');
select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('2',64),repeat('b',64),%s,'confirm',1,null,null,'resolve-aaaa-0002')$q$, (select r1 from itm))), 'P0004|%', 'stale version is rejected');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r1')), 'auto_clocked_out', 'a rejected resolution changed nothing');
select is(public.kiosk_management_auto_review_resolve(repeat('2', 64), repeat('b', 64), (select r1 from itm), 'confirm',
  (select version from public.attendance_sessions where id = pg_temp.sid('r1')), null, null, 'resolve-aaaa-0003') ->> 'reviewState', 'confirmed', 'an enabled manager confirms');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r1')), 'completed', 'confirmation makes the session a normal completed record');
select is((select clock_out_at from public.attendance_sessions where id = pg_temp.sid('r1')), pg_temp.at((select y from cal) || ' 22:00', 'America/Chicago'), 'confirmation does not change times');
select is((select count(*)::int from public.attendance_events where session_id = pg_temp.sid('r1') and source = 'system' and event_type = 'clock_out'), 1, 'the original automatic clock-out stays in the history');
select is((select actor_profile_id from public.attendance_events where session_id = pg_temp.sid('r1') and metadata ->> 'kind' = 'auto_clock_out_review'), pg_temp.u(2), 'the confirmation is attributed to the manager');
select is((select review_state || '/' || resolved_by::text from public.kiosk_auto_clock_out_items where id = (select r1 from itm)), 'confirmed/' || pg_temp.u(2)::text, 'item records who confirmed');
select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('1',64),repeat('a',64),%s,'confirm',1,null,null,'resolve-aaaa-0004')$q$, (select r1 from itm))), '55000|%', 'a resolved item cannot be resolved again');
select is(public.kiosk_management_auto_review_resolve(repeat('2', 64), repeat('b', 64), (select r1 from itm), 'confirm', 1, null, null, 'resolve-aaaa-0003') ->> 'replayed', 'true', 'retrying a call that already succeeded replays its result');
select is((select (j ->> 'autoClosed')::boolean from jsonb_array_elements(public.kiosk_management_attendance_read(repeat('1', 64), repeat('a', 64), (select y - 2 from cal), (select y + 1 from cal)) -> 'sessions') j where j ->> 'id' = pg_temp.sid('r1')::text), true, 'the automatic close is still counted after confirmation');

-- correct
select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('1',64),repeat('a',64),%s,'correct',(select version from public.attendance_sessions where id=%L),null,'Employee left earlier','resolve-aaaa-0005')$q$, (select r7 from itm), pg_temp.sid('r7'))), '22023|%', 'a correction needs a time');
select is(public.kiosk_management_auto_review_resolve(repeat('1', 64), repeat('a', 64), (select r7 from itm), 'correct',
  (select version from public.attendance_sessions where id = pg_temp.sid('r7')), pg_temp.at((select y from cal) || ' 21:30', 'America/Chicago'), 'Employee left earlier', 'resolve-aaaa-0006') ->> 'reviewState', 'corrected', 'owner corrects the time');
select is((select clock_out_at from public.attendance_sessions where id = pg_temp.sid('r7')), pg_temp.at((select y from cal) || ' 21:30', 'America/Chicago'), 'corrected clock-out stored');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r7')), 'completed', 'corrected session is payroll-trusted completed');
select is((select count(*)::int from public.attendance_events where session_id = pg_temp.sid('r7') and source = 'system' and event_type = 'clock_out'), 1, 'original automatic event kept after a correction');
select is((select event_time from public.attendance_events where session_id = pg_temp.sid('r7') and source = 'system' and event_type = 'clock_out'), pg_temp.at((select y from cal) || ' 22:00', 'America/Chicago'), 'original recorded value preserved');
select ok((select count(*) >= 1 from public.attendance_events where session_id = pg_temp.sid('r7') and is_manager_correction and metadata ->> 'kind' = 'session_correction'), 'the correction itself is a manager correction event');
select is((select corrected_clock_out_at from public.kiosk_auto_clock_out_items where id = (select r7 from itm)), pg_temp.at((select y from cal) || ' 21:30', 'America/Chicago'), 'item remembers the corrected value');
select is(auth.uid(), null::uuid, 'no identity leaks after a correction');

select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('1',64),repeat('a',64),%s,'acknowledge',null,null,'Looks fine','resolve-aaaa-0008')$q$, (select r9 from itm))), '55000|%', 'an automatic close must be confirmed or corrected, not just acknowledged');
-- payroll lock established after the automatic clock-out cannot be bypassed
insert into public.payroll_periods(organization_id, neon_user_id, period_month, hours_snapshot, rate_cents_snapshot, gross_cents, status, generated_at, generated_by, attendance_source)
values ('00000000-0000-4000-8000-0000098a0001', 98129, date_trunc('month', (select y from cal))::date, 40, 2000, 80000, 'locked', now(), pg_temp.u(1), 'external_neon');
insert into public.attendance_identity_links(organization_id, profile_id, neon_user_id, linked_by) values ('00000000-0000-4000-8000-0000098a0001', pg_temp.u(129), 98129, pg_temp.u(1));
select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('1',64),repeat('a',64),%s,'confirm',(select version from public.attendance_sessions where id=%L),null,null,'resolve-aaaa-0007')$q$, (select r9 from itm), pg_temp.sid('r9'))), '55000|PERIOD_FROZEN%', 'confirmation cannot bypass a payroll lock');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r9')), 'auto_clocked_out', 'frozen: stays payroll-unapproved');
select is((select (j ->> 'payrollFrozen')::boolean from jsonb_array_elements(public.kiosk_management_auto_review_read(repeat('1', 64), repeat('a', 64)) -> 'items') j where j ->> 'sessionId' = pg_temp.sid('r9')::text), true, 'the inbox flags the locked month');

-- acknowledge
select is(public.kiosk_management_auto_review_resolve(repeat('1', 64), repeat('a', 64), (select r9 from itm), 'acknowledge', null, null, 'Settled in the web app', 'resolve-aaaa-0013') ->> 'reviewState', 'acknowledged', 'a close in a locked payroll month can be acknowledged');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r9')), 'auto_clocked_out', 'acknowledging a locked close leaves it payroll-unapproved');
select is(public.kiosk_management_auto_review_resolve(repeat('1', 64), repeat('a', 64), (select r9 from itm), 'acknowledge', null, null, 'Settled in the web app', 'resolve-aaaa-0013') ->> 'replayed', 'true', 'an acknowledgement retry replays its result');
select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('1',64),repeat('a',64),%s,'acknowledge',null,null,'','resolve-aaaa-0009')$q$, (select r2 from itm))), '22023|%', 'acknowledging needs a note');
select is(public.kiosk_management_auto_review_resolve(repeat('2', 64), repeat('b', 64), (select r2 from itm), 'acknowledge', null, null, 'Reviewed with the employee', 'resolve-aaaa-0010') ->> 'reviewState', 'acknowledged', 'an exception can be acknowledged');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r2')), 'active', 'acknowledging never rewrites attendance');

-- boundaries of authority
select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('1',64),repeat('a',64),%s,'acknowledge',null,null,'Other workspace','resolve-aaaa-0011')$q$, (select r6 from itm))), '42501|%', 'an item of another workspace is not reachable');
select pg_temp.like_(pg_temp.err(format($q$select public.kiosk_management_auto_review_resolve(repeat('4',64),repeat('c',64),%s,'acknowledge',null,null,'Foreign owner','resolve-aaaa-0012')$q$, (select r2 from itm))), '42501|%', 'a foreign organization cannot reach the item');
select is((select count(*)::int from jsonb_array_elements(public.kiosk_management_auto_review_read(repeat('4', 64), repeat('c', 64)) -> 'items')), 0, 'a foreign organization sees nothing');
select is(public.kiosk_management_auto_review_read(repeat('1', 64), repeat('a', 64), 'resolved') ->> 'available', 'true', 'resolved history is readable');
select is((public.kiosk_management_auto_review_read(repeat('1', 64), repeat('a', 64), 'resolved') -> 'items' -> 0 ->> 'reviewState') in ('confirmed', 'corrected', 'acknowledged'), true, 'resolved list contains resolved items');
select pg_temp.like_(pg_temp.err($$select public.kiosk_management_auto_review_read(repeat('1',64),repeat('a',64),'bogus')$$), '22023|%', 'unknown state filter rejected');

-- disabling prevents processing; re-enabling does not reach back to earlier sessions
drop trigger t98_fail_close on public.attendance_sessions;
select pg_temp.mk('r11', 131, '00000000-0000-4000-8000-0000098b0001', pg_temp.at((select y from cal) || ' 15:00', 'America/Chicago'));
select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), false, null, 5) ->> 'enabled', 'false', 'owner disables');
select is(private.kiosk_auto_clock_out_run('manual') ->> 'examined', '0', 'disabled location: nothing processed');
select is((select status::text from public.attendance_sessions where id = pg_temp.sid('r11')), 'active', 'disabled: session untouched');
select is(public.kiosk_management_auto_settings_write(repeat('1', 64), repeat('a', 64), true, null, 6) ->> 'enabled', 'true', 'owner re-enables');
select is(private.kiosk_auto_clock_out_run('manual') ->> 'examined', '0', 'a session opened before the new enablement time is not closed');

-- ---------------------------------------------------------------------------------------
-- per-run bound: 200 sessions per tick
-- ---------------------------------------------------------------------------------------
insert into public.attendance_sessions(organization_id, location_id, profile_id, service_date, status, clock_in_at, created_by)
select '00000000-0000-4000-8000-0000098a0003', '00000000-0000-4000-8000-0000098b0008', pg_temp.u(i), (select y from cal), 'active',
  pg_temp.at((select y from cal) || ' 14:00', 'America/Chicago'), pg_temp.u(1)
from generate_series(501, 705) i;
select is(private.kiosk_auto_clock_out_run('manual') ->> 'closed', '200', 'a run closes at most 200 sessions');
select is(private.kiosk_auto_clock_out_run('manual') ->> 'closed', '5', 'the remainder is picked up on the next tick');

-- ---------------------------------------------------------------------------------------
-- job registration is explicit, idempotent and reversible
-- ---------------------------------------------------------------------------------------
select is(private.kiosk_auto_clock_out_set_job(true), 'registered', 'job registers on request');
select is(private.kiosk_auto_clock_out_set_job(true), 'already_registered', 'registration is idempotent');
select is((select schedule from cron.job where jobname = 'kiosk_auto_clock_out'), '*/5 * * * *', 'five-minute cadence');
select is(private.kiosk_auto_clock_out_set_job(false), 'unregistered', 'job parks on request');
select is(private.kiosk_auto_clock_out_set_job(false), 'not_registered', 'parking is idempotent');

select extensions.dblink_disconnect('k98_lock');
select * from finish();
rollback;
