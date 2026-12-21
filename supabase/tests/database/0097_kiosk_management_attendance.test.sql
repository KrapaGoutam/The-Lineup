begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

create function pg_temp.t97_ts(p_days_ago integer, p_at time) returns timestamptz language sql as $$
  select ((now() at time zone 'America/Chicago')::date - p_days_ago + p_at) at time zone 'America/Chicago'
$$;
create function pg_temp.t97_like(a text, pat text, d text) returns text language sql as $$ select ok(a like pat, d) $$;
create function pg_temp.t97_err(q text) returns text language plpgsql as $$
begin execute q; return 'no error'; exception when assert_failure then return sqlstate || '|' || sqlerrm; when others then return sqlstate || '|' || sqlerrm; end $$;

insert into auth.users(id, email) values
 ('00000000-0000-4000-8000-000000097001','k97-owner@test.invalid'),
 ('00000000-0000-4000-8000-000000097002','k97-manager@test.invalid'),
 ('00000000-0000-4000-8000-000000097003','k97-assistant@test.invalid'),
 ('00000000-0000-4000-8000-000000097004','k97-emp1@test.invalid'),
 ('00000000-0000-4000-8000-000000097005','k97-emp2@test.invalid'),
 ('00000000-0000-4000-8000-000000097006','k97-orgb-owner@test.invalid'),
 ('00000000-0000-4000-8000-000000097007','k97-orgb-emp@test.invalid'),
 ('00000000-0000-4000-8000-000000097008','k97-frozen@test.invalid'),
 ('00000000-0000-4000-8000-000000097009','k97-overdue@test.invalid');
insert into public.profiles(id, display_name) select id, split_part(email, '@', 1) from auth.users where email like 'k97-%@test.invalid';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-0000000970a1','K97 A','k97-a','00000000-0000-4000-8000-000000097001'),
 ('00000000-0000-4000-8000-0000000970a2','K97 B','k97-b','00000000-0000-4000-8000-000000097006');
insert into public.locations(id,organization_id,name,time_zone,attendance_mode) values
 ('00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-0000000970a1','A1','America/Chicago','internal_the_lineup'),
 ('00000000-0000-4000-8000-0000000970b2','00000000-0000-4000-8000-0000000970a1','A2','America/Chicago','internal_the_lineup'),
 ('00000000-0000-4000-8000-0000000970b3','00000000-0000-4000-8000-0000000970a2','B1','America/Chicago','internal_the_lineup');
insert into public.memberships(organization_id,profile_id,roles,active) values
 ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097001','{owner}',true),
 ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097002','{server}',true),
 ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097003','{shift_manager}',true),
 ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097004','{server}',true),
 ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097005','{server}',true),
 ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097008','{server}',true),
 ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097009','{server}',true),
 ('00000000-0000-4000-8000-0000000970a2','00000000-0000-4000-8000-000000097006','{owner}',true),
 ('00000000-0000-4000-8000-0000000970a2','00000000-0000-4000-8000-000000097007','{server}',true);
insert into public.location_memberships(location_id,profile_id,role,active) values
 ('00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097002','manager',true),
 ('00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097003','assistant_manager',true),
 ('00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097004','staff',true),
 ('00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097005','staff',true),
 ('00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097008','staff',true),
 ('00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097009','staff',true),
 ('00000000-0000-4000-8000-0000000970b3','00000000-0000-4000-8000-000000097007','staff',true);
insert into public.kiosk_devices(id,organization_id,location_id,name,device_token_hash,status) values
 ('00000000-0000-4000-8000-0000000970d1','00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-0000000970b1','Owner kiosk',repeat('a',64),'active'),
 ('00000000-0000-4000-8000-0000000970d2','00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-0000000970b1','Manager kiosk',repeat('b',64),'active');

-- grants
select ok(not has_function_privilege('anon','public.kiosk_management_attendance_read(text,text,date,date,boolean)','execute'),'anon cannot read');
select ok(not has_function_privilege('authenticated','public.kiosk_management_attendance_read(text,text,date,date,boolean)','execute'),'authenticated cannot read');
select ok(not has_function_privilege('anon','public.kiosk_management_attendance_write(text,text,text,jsonb,text,text)','execute'),'anon cannot write');
select ok(not has_function_privilege('authenticated','public.kiosk_management_attendance_write(text,text,text,jsonb,text,text)','execute'),'authenticated cannot write');
select ok(not has_function_privilege('authenticated','public.kiosk_pin_attempt_reserve(uuid,text,timestamptz,timestamptz,timestamptz,integer,integer)','execute'),'authenticated cannot reserve');
select ok(has_function_privilege('service_role','public.kiosk_management_attendance_write(text,text,text,jsonb,text,text)','execute'),'server may call write');
select ok(not has_function_privilege('authenticated','private.kiosk_attendance_scope(text,text,text)','execute'),'scope helper is private');

-- sessions
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000097001',repeat('a',64),repeat('1',64)),'owner starts');
select is(public.kiosk_management_attendance_read(repeat('9',64),repeat('a',64),current_date-7,current_date),null::jsonb,'unknown token reads nothing');
select is(public.kiosk_management_attendance_read(repeat('1',64),repeat('b',64),current_date-7,current_date),null::jsonb,'token from another device reads nothing');
select is(public.kiosk_management_attendance_write(repeat('9',64),repeat('a',64),'add','[{"profileId":"00000000-0000-4000-8000-000000097004","serviceDate":"2026-01-01","clockInAt":"2026-01-01T15:00:00Z"}]','Reason here','batch-forged-token'),null::jsonb,'unknown token writes nothing');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_read(repeat('1',64),repeat('a',64),current_date,current_date-1)$$),'22023|%','reversed range rejected');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_read(repeat('1',64),repeat('a',64),current_date-400,current_date)$$),'22023|%','oversized range rejected');

select is(public.kiosk_management_attendance_read(repeat('1',64),repeat('a',64),current_date-7,current_date)->>'available','true','owner reads home workspace');
select is(jsonb_array_length(public.kiosk_management_attendance_read(repeat('1',64),repeat('a',64),current_date-7,current_date)->'employees'),6,'lists assigned active members of this branch only, none from another organization');

-- add
select is((public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'add',
  jsonb_build_array(jsonb_build_object('profileId','00000000-0000-4000-8000-000000097004','serviceDate',(pg_temp.t97_ts(1,'09:00') at time zone 'America/Chicago')::date,'clockInAt',pg_temp.t97_ts(1,'09:00'),'clockOutAt',pg_temp.t97_ts(1,'17:00'))),
  'Forgot to clock','batch-add-0001')->>'count')::int,1,'owner adds a completed shift');
select is((select count(*)::int from public.attendance_sessions where profile_id='00000000-0000-4000-8000-000000097004'),1,'one session created');
select is((select actor_profile_id from public.attendance_events where profile_id='00000000-0000-4000-8000-000000097004' and event_type='clock_in'),'00000000-0000-4000-8000-000000097001'::uuid,'actor is the verified session owner');
select is((select source::text from public.attendance_events where profile_id='00000000-0000-4000-8000-000000097004' and event_type='clock_in'),'manager','source recorded as manager');
select is((select count(*)::int from public.audit_events where action='kiosk_attendance_add' and entity_id='batch-add-0001'),1,'batch audit written');
select is((select (after_state->>'deviceId')::uuid from public.audit_events where entity_id='batch-add-0001'),'00000000-0000-4000-8000-0000000970d1'::uuid,'audit names the kiosk device');
select is(auth.uid(),null::uuid,'identity claim does not leak after a call');

-- replay
select is((public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'add',
  jsonb_build_array(jsonb_build_object('profileId','00000000-0000-4000-8000-000000097004','serviceDate',(pg_temp.t97_ts(1,'09:00') at time zone 'America/Chicago')::date,'clockInAt',pg_temp.t97_ts(1,'09:00'),'clockOutAt',pg_temp.t97_ts(1,'17:00'))),
  'Forgot to clock','batch-add-0001')->'results'->0->>'idempotent')::boolean,true,'retry replays');
select is((select count(*)::int from public.attendance_sessions where profile_id='00000000-0000-4000-8000-000000097004'),1,'retry creates no duplicate');

-- forged identifiers and all-or-nothing
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'add',
  jsonb_build_array(
   jsonb_build_object('profileId','00000000-0000-4000-8000-000000097005','serviceDate',(pg_temp.t97_ts(2,'09:00') at time zone 'America/Chicago')::date,'clockInAt',pg_temp.t97_ts(2,'09:00'),'clockOutAt',pg_temp.t97_ts(2,'17:00')),
   jsonb_build_object('profileId','00000000-0000-4000-8000-000000097007','serviceDate',(pg_temp.t97_ts(2,'09:00') at time zone 'America/Chicago')::date,'clockInAt',pg_temp.t97_ts(2,'09:00'),'clockOutAt',pg_temp.t97_ts(2,'17:00'))),
  'Batch with a foreign employee','batch-forge-0001')$$),'42501|ROW:%','foreign-organization employee rejected and the row is named');
select is((select count(*)::int from public.attendance_sessions where profile_id='00000000-0000-4000-8000-000000097005'),0,'valid row rolled back with the failing row');
select is((select count(*)::int from public.audit_events where entity_id='batch-forge-0001'),0,'failed batch leaves no audit row');

insert into public.attendance_sessions(id,organization_id,location_id,profile_id,service_date,status,clock_in_at,created_by)
values ('00000000-0000-4000-8000-0000000970e1','00000000-0000-4000-8000-0000000970a2','00000000-0000-4000-8000-0000000970b3','00000000-0000-4000-8000-000000097007',(pg_temp.t97_ts(1,'09:00') at time zone 'America/Chicago')::date,'active',pg_temp.t97_ts(1,'09:00'),'00000000-0000-4000-8000-000000097006');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'void','[{"sessionId":"00000000-0000-4000-8000-0000000970e1","expectedVersion":1}]','Forged session','batch-forge-0002')$$),'42501|ROW:1:Record is not in this workspace','another organization session cannot be voided');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'clock_out','[{"sessionId":"00000000-0000-4000-8000-0000000970e1","expectedVersion":1}]',null,'batch-forge-0003')$$),'42501|ROW:1:Record is not in this workspace','another organization session cannot be clocked out');
select is((select status::text from public.attendance_sessions where id='00000000-0000-4000-8000-0000000970e1'),'active','foreign session untouched');

-- update, stale version, void
create temp table t97 as select id as sid, version as ver from public.attendance_sessions where profile_id='00000000-0000-4000-8000-000000097004';
select pg_temp.t97_like(pg_temp.t97_err(format($q$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'update','[{"sessionId":"%s","expectedVersion":%s,"clockOutAt":"%s"}]','Wrong end time','batch-upd-stale1')$q$,(select sid from t97),(select ver+5 from t97),pg_temp.t97_ts(1,'18:00'))),'P0004|ROW:1:%','stale version rejected');
select is((public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'update',
  jsonb_build_array(jsonb_build_object('sessionId',(select sid from t97),'expectedVersion',(select ver from t97),'clockOutAt',pg_temp.t97_ts(1,'18:00'))),
  'Left later than recorded','batch-upd-good01')->>'count')::int,1,'update with current version succeeds');
select is((select gross_elapsed_seconds from public.attendance_sessions where id=(select sid from t97)),9*3600,'gross recomputed by the existing function');
select is((select count(*)::int from public.attendance_events where session_id=(select sid from t97) and is_manager_correction),1,'correction event recorded');
select is((public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'void',
  jsonb_build_array(jsonb_build_object('sessionId',(select sid from t97),'expectedVersion',(select version from public.attendance_sessions where id=(select sid from t97)))),
  'Entered by mistake','batch-void-0001')->>'count')::int,1,'void succeeds');
select is((select status::text from public.attendance_sessions where id=(select sid from t97)),'voided','session is voided, not deleted');

-- selective clock out and overdue exclusion
insert into public.attendance_sessions(id,organization_id,location_id,profile_id,service_date,status,clock_in_at,created_by)
values ('00000000-0000-4000-8000-0000000970e2','00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097005',((now() - interval '1 hour') at time zone 'America/Chicago')::date,'active',now() - interval '1 hour','00000000-0000-4000-8000-000000097005'),
       ('00000000-0000-4000-8000-0000000970e3','00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097009',(pg_temp.t97_ts(2,'08:00') at time zone 'America/Chicago')::date,'active',pg_temp.t97_ts(2,'08:00'),'00000000-0000-4000-8000-000000097009');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'clock_out','[{"sessionId":"00000000-0000-4000-8000-0000000970e3","expectedVersion":1}]',null,'batch-co-overdue')$$),'55000|ROW:1:OVERDUE%','overdue shift refused by clock-out');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'clock_out','[{"sessionId":"00000000-0000-4000-8000-0000000970e2","expectedVersion":1},{"sessionId":"00000000-0000-4000-8000-0000000970e3","expectedVersion":1}]',null,'batch-co-mixed01')$$),'55000|ROW:2:OVERDUE%','mixed batch fails as a whole');
select is((select status::text from public.attendance_sessions where id='00000000-0000-4000-8000-0000000970e2'),'active','eligible row rolled back with the overdue row');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'clock_out','[{"sessionId":"00000000-0000-4000-8000-0000000970e2","expectedVersion":99}]',null,'batch-co-stale001')$$),'P0004|ROW:1:%','stale clock-out preview rejected');
select is((public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'clock_out','[{"sessionId":"00000000-0000-4000-8000-0000000970e2","expectedVersion":1}]',null,'batch-co-good0001')->>'count')::int,1,'clock-out succeeds');
select is((select status::text from public.attendance_sessions where id='00000000-0000-4000-8000-0000000970e2'),'completed','session completed');
select is((public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'clock_out','[{"sessionId":"00000000-0000-4000-8000-0000000970e2","expectedVersion":1}]',null,'batch-co-good0001')->'results'->0->>'idempotent')::boolean,true,'clock-out retry replays despite the new version');
select is((public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'update',
  jsonb_build_array(jsonb_build_object('sessionId','00000000-0000-4000-8000-0000000970e3','expectedVersion',1,'clockOutAt',pg_temp.t97_ts(2,'16:00'))),
  'Overdue shift closed at the real end','batch-upd-overdue')->>'count')::int,1,'overdue shift is correctable with an explicit end');

-- payroll-frozen months
insert into public.attendance_sessions(id,organization_id,location_id,profile_id,service_date,status,clock_in_at,clock_out_at,gross_elapsed_seconds,created_by)
values ('00000000-0000-4000-8000-0000000970e4','00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-0000000970b1','00000000-0000-4000-8000-000000097008','2026-06-10','completed','2026-06-10T15:00:00Z','2026-06-10T23:00:00Z',28800,'00000000-0000-4000-8000-000000097008');
insert into public.payroll_periods(organization_id,neon_user_id,period_month,hours_snapshot,rate_cents_snapshot,gross_cents,status,generated_at,generated_by,attendance_source)
values ('00000000-0000-4000-8000-0000000970a1',97008,'2026-06-01',40,2000,80000,'locked',now(),'00000000-0000-4000-8000-000000097001','external_neon');
insert into public.attendance_identity_links(organization_id,profile_id,neon_user_id,linked_by) values ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097008',97008,'00000000-0000-4000-8000-000000097001');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'update','[{"sessionId":"00000000-0000-4000-8000-0000000970e4","expectedVersion":1,"clockOutAt":"2026-06-11T00:00:00Z"}]','Edit in a frozen month','batch-frozen-upd')$$),'55000|ROW:1:PERIOD_FROZEN%','edit blocked in a payroll month');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'void','[{"sessionId":"00000000-0000-4000-8000-0000000970e4","expectedVersion":1}]','Void in a frozen month','batch-frozen-void')$$),'55000|ROW:1:PERIOD_FROZEN%','void blocked in a payroll month');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'add','[{"profileId":"00000000-0000-4000-8000-000000097008","serviceDate":"2026-06-12","clockInAt":"2026-06-12T15:00:00Z","clockOutAt":"2026-06-12T23:00:00Z"}]','Add in a frozen month','batch-frozen-add')$$),'55000|ROW:1:PERIOD_FROZEN%','add blocked in a payroll month');
select is((select (j->>'payrollFrozen')::boolean from jsonb_array_elements(public.kiosk_management_attendance_read(repeat('1',64),repeat('a',64),'2026-06-01','2026-06-30')->'sessions') j where j->>'id'='00000000-0000-4000-8000-0000000970e4'),true,'read flags frozen sessions');
select is((select status::text from public.attendance_sessions where id='00000000-0000-4000-8000-0000000970e4'),'completed','frozen session untouched');

-- manager authority and revocation
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000970b1',true)->>'allowManagers','true','owner enables managers');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000097002',repeat('b',64),repeat('2',64)),'manager signs in');
select is((public.kiosk_management_attendance_write(repeat('2',64),repeat('b',64),'add',
  jsonb_build_array(jsonb_build_object('profileId','00000000-0000-4000-8000-000000097005','serviceDate',(pg_temp.t97_ts(3,'09:00') at time zone 'America/Chicago')::date,'clockInAt',pg_temp.t97_ts(3,'09:00'),'clockOutAt',pg_temp.t97_ts(3,'12:00'))),
  'Manager correction','batch-mgr-add001')->>'count')::int,1,'manager adds attendance');
select is((select actor_profile_id from public.attendance_events where idempotency_key='batch-mgr-add001:1'),'00000000-0000-4000-8000-000000097002'::uuid,'manager attributed, not the owner');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000970b1',false)->>'allowManagers','false','owner disables managers');
select is(public.kiosk_management_attendance_write(repeat('2',64),repeat('b',64),'add','[{"profileId":"00000000-0000-4000-8000-000000097005","serviceDate":"2026-01-01","clockInAt":"2026-01-01T15:00:00Z"}]','Manager after revoke','batch-mgr-add002'),null::jsonb,'revoked manager cannot write');
select is(public.kiosk_management_attendance_read(repeat('2',64),repeat('b',64),current_date-7,current_date),null::jsonb,'revoked manager cannot read');

-- expiry
update public.kiosk_management_sessions set expires_at = now() - interval '1 second' where token_hash = repeat('1',64);
select is(public.kiosk_management_attendance_write(repeat('1',64),repeat('a',64),'clock_out','[{"sessionId":"00000000-0000-4000-8000-0000000970e3","expectedVersion":1}]',null,'batch-expired001'),null::jsonb,'expired session cannot write');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000097001',repeat('a',64),repeat('3',64)),'owner signs in again');

-- workspace boundaries
select is(public.kiosk_management_command(repeat('3',64),repeat('a',64),'switch','00000000-0000-4000-8000-0000000970b2')->>'locationId','00000000-0000-4000-8000-0000000970b2','owner switches workspace');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('3',64),repeat('a',64),'add','[{"profileId":"00000000-0000-4000-8000-000000097004","serviceDate":"2026-01-01","clockInAt":"2026-01-01T15:00:00Z","clockOutAt":"2026-01-01T20:00:00Z"}]','Not assigned there','batch-ws-add0001')$$),'42501|ROW:1:%','employee not assigned to the active workspace rejected');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('3',64),repeat('a',64),'void','[{"sessionId":"00000000-0000-4000-8000-0000000970e3","expectedVersion":1}]','Other branch','batch-ws-void0001')$$),'42501|ROW:1:Record is not in this workspace','sessions of the home branch are outside the active workspace');
update public.locations set attendance_mode='external' where id='00000000-0000-4000-8000-0000000970b2';
select is(public.kiosk_management_attendance_read(repeat('3',64),repeat('a',64),current_date-7,current_date)->>'reason','not_internal','external workspace reports unavailable');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('3',64),repeat('a',64),'add','[{"profileId":"00000000-0000-4000-8000-000000097004","serviceDate":"2026-01-01","clockInAt":"2026-01-01T15:00:00Z"}]','External workspace','batch-ws-ext00001')$$),'55000|%','external workspace refuses writes');

-- input validation
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('3',64),repeat('a',64),'delete','[{}]','Nope reason','batch-bad-op0001')$$),'22023|%','unknown operation rejected');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('3',64),repeat('a',64),'void','[{"sessionId":"00000000-0000-4000-8000-0000000970e3","expectedVersion":1}]','x','batch-bad-rsn0001')$$),'22023|%','short reason rejected');
select pg_temp.t97_like(pg_temp.t97_err($$select public.kiosk_management_attendance_write(repeat('3',64),repeat('a',64),'void','[]','Valid reason','batch-bad-empty01')$$),'22023|%','empty batch rejected');

-- PIN attempt reservation
insert into public.passcode_login_attempts(organization_id,fingerprint,succeeded) values ('00000000-0000-4000-8000-0000000970a1','kiosk:other',false);
select is(public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev1',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5)->>'locked',null,'first attempt reserved');
select public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev1',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5);
select public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev1',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5);
select is(public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev1',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5)->>'locked','device','device locks at the limit');
select is((select count(*)::int from public.passcode_login_attempts where fingerprint='kiosk:dev1'),3,'locked call records nothing');
select is(public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev2',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5)->>'locked',null,'another device is not device-locked');
select public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev2',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5);
select is(public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev3',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5)->>'locked','organization','organization locks at its own limit');
insert into public.passcode_login_attempts(organization_id,fingerprint,succeeded) values ('00000000-0000-4000-8000-0000000970a1','kiosk:dev3',true);
select is(public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev3',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5)->>'locked',null,'recent success exempts the organization lock');

insert into public.passcode_lockout_resets(organization_id,cleared_by,reason,cleared_at) values ('00000000-0000-4000-8000-0000000970a1','00000000-0000-4000-8000-000000097001','manager cleared',now()+interval '1 second');
select is(public.kiosk_pin_attempt_reserve('00000000-0000-4000-8000-0000000970a1','kiosk:dev4',now()-interval '15 minutes',now()-interval '15 minutes',now()-interval '24 hours',3,5)->>'locked',null,'a lockout reset clears the organization count');

select * from finish();
rollback;
