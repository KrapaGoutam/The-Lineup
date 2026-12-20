begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select no_plan();

insert into auth.users(id, email) values
 ('00000000-0000-4000-8000-000000096001','k96-owner@test.invalid'),
 ('00000000-0000-4000-8000-000000096002','k96-manager@test.invalid'),
 ('00000000-0000-4000-8000-000000096003','k96-assistant@test.invalid'),
 ('00000000-0000-4000-8000-000000096004','k96-other@test.invalid'),
 ('00000000-0000-4000-8000-000000096005','k96-overall@test.invalid'),
 ('00000000-0000-4000-8000-000000096006','k96-gm@test.invalid'),
 ('00000000-0000-4000-8000-000000096007','k96-overall-manager@test.invalid');
insert into public.profiles(id, display_name) select id, email from auth.users where email like 'k96-%@test.invalid';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-0000000960a1','K96 A','k96-a','00000000-0000-4000-8000-000000096001'),
 ('00000000-0000-4000-8000-0000000960a2','K96 B','k96-b','00000000-0000-4000-8000-000000096004');
insert into public.locations(id,organization_id,name,time_zone,attendance_mode) values
 ('00000000-0000-4000-8000-0000000960b1','00000000-0000-4000-8000-0000000960a1','A1','America/Chicago','internal_the_lineup'),
 ('00000000-0000-4000-8000-0000000960b2','00000000-0000-4000-8000-0000000960a1','A2','America/Chicago','internal_the_lineup'),
 ('00000000-0000-4000-8000-0000000960b3','00000000-0000-4000-8000-0000000960a2','B1','America/Chicago','internal_the_lineup');
insert into public.memberships(organization_id,profile_id,roles,active) values
 ('00000000-0000-4000-8000-0000000960a1','00000000-0000-4000-8000-000000096001','{owner}',true),
 ('00000000-0000-4000-8000-0000000960a1','00000000-0000-4000-8000-000000096002','{server}',true),
 ('00000000-0000-4000-8000-0000000960a1','00000000-0000-4000-8000-000000096003','{shift_manager}',true),
 ('00000000-0000-4000-8000-0000000960a2','00000000-0000-4000-8000-000000096004','{owner}',true),
 ('00000000-0000-4000-8000-0000000960a1','00000000-0000-4000-8000-000000096006','{general_manager}',true);
insert into public.location_memberships(location_id,profile_id,role,active) values
 ('00000000-0000-4000-8000-0000000960b1','00000000-0000-4000-8000-000000096002','manager',true),
 ('00000000-0000-4000-8000-0000000960b1','00000000-0000-4000-8000-000000096003','assistant_manager',true);
insert into public.overall_roles(profile_id,role) values
 ('00000000-0000-4000-8000-000000096005','owner'),
 ('00000000-0000-4000-8000-000000096007','manager');
insert into public.kiosk_devices(id,organization_id,location_id,name,device_token_hash,status) values
 ('00000000-0000-4000-8000-0000000960d1','00000000-0000-4000-8000-0000000960a1','00000000-0000-4000-8000-0000000960b1','Owner kiosk',repeat('a',64),'active'),
 ('00000000-0000-4000-8000-0000000960d2','00000000-0000-4000-8000-0000000960a1','00000000-0000-4000-8000-0000000960b1','Manager kiosk',repeat('b',64),'active');

select ok((select relrowsecurity from pg_class where oid='public.kiosk_management_sessions'::regclass),'session RLS');
select ok((select relrowsecurity from pg_class where oid='public.kiosk_management_settings'::regclass),'settings RLS');
select ok(not has_table_privilege('anon','public.kiosk_management_sessions','select'),'anon cannot read sessions');
select ok(not has_table_privilege('authenticated','public.kiosk_management_sessions','select'),'authenticated cannot read sessions');
select ok(not has_table_privilege('service_role','public.kiosk_management_sessions','insert'),'service must use guarded RPC');
select ok(not has_table_privilege('authenticated','public.kiosk_management_settings','update'),'authenticated cannot directly change access');
select ok(not has_function_privilege('anon','public.kiosk_management_start(uuid,text,text)','execute'),'anon cannot mint sessions');
select ok(not has_function_privilege('authenticated','public.kiosk_management_command(text,text,text,uuid,boolean)','execute'),'authenticated cannot invoke command');
select ok(not has_function_privilege('authenticated','public.kiosk_management_role(uuid,uuid)','execute'),'authenticated cannot inspect another identity');
select ok(has_function_privilege('service_role','public.kiosk_management_start(uuid,text,text)','execute'),'server may mint after PIN');

select is(public.kiosk_management_role('00000000-0000-4000-8000-000000096002','00000000-0000-4000-8000-0000000960b1'), null::text,'manager defaults off');
select ok(not public.kiosk_management_start('00000000-0000-4000-8000-000000096002',repeat('b',64),repeat('2',64)),'disabled manager denied');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000096001',repeat('a',64),repeat('1',64)),'owner starts');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'status')->>'authority','owner','owner status');
select is(public.kiosk_management_command(repeat('1',64),repeat('b',64),'status'),null::jsonb,'token on different device denied');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'switch','00000000-0000-4000-8000-0000000960b3'),null::jsonb,'org owner cannot cross organization');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'switch','00000000-0000-4000-8000-0000000960b2')->>'locationId','00000000-0000-4000-8000-0000000960b2','owner switches branch');
select is((select location_id from public.kiosk_devices where id='00000000-0000-4000-8000-0000000960d1'),'00000000-0000-4000-8000-0000000960b1'::uuid,'physical branch unchanged');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000960b1',true),null::jsonb,'stale workspace toggle denied');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'switch','00000000-0000-4000-8000-0000000960b1')->>'locationId','00000000-0000-4000-8000-0000000960b1','owner selects home');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000960b1',true)->>'allowManagers','true','owner enables managers');
select is((select actor_profile_id from public.audit_events where action='kiosk_management_access_changed' and location_id='00000000-0000-4000-8000-0000000960b1'),'00000000-0000-4000-8000-000000096001'::uuid,'toggle attributed');
select is(public.kiosk_management_role('00000000-0000-4000-8000-000000096006','00000000-0000-4000-8000-0000000960b1'),'manager','org GM admitted');
select is(public.kiosk_management_role('00000000-0000-4000-8000-000000096007','00000000-0000-4000-8000-0000000960b1'),'manager','overall manager admitted');
select is(public.kiosk_management_role('00000000-0000-4000-8000-000000096003','00000000-0000-4000-8000-0000000960b1'),null::text,'assistant denied');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000096002',repeat('b',64),repeat('2',64)),'enabled manager starts');
select is(public.kiosk_management_command(repeat('2',64),repeat('b',64),'switch','00000000-0000-4000-8000-0000000960b2'),null::jsonb,'manager cannot switch');
select is(public.kiosk_management_command(repeat('2',64),repeat('b',64),'toggle','00000000-0000-4000-8000-0000000960b1',false),null::jsonb,'manager cannot change setting');
select is(public.kiosk_management_command(repeat('2',64),repeat('b',64),'status')->'workspaces','[]'::jsonb,'no workspace list for managers');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000960b1',false)->>'allowManagers','false','owner disables manager access');
select is(public.kiosk_management_command(repeat('2',64),repeat('b',64),'status'),null::jsonb,'manager session invalidated');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000960b1',true)->>'allowManagers','true','owner reenables');
select is(public.kiosk_management_command(repeat('2',64),repeat('b',64),'status'),null::jsonb,'old session stays invalid');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000096002',repeat('b',64),repeat('3',64)),'manager signs in again');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000960b1',false)->>'allowManagers','false','owner disables again');
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'toggle','00000000-0000-4000-8000-0000000960b1',true)->>'allowManagers','true','owner re-enables before manager checks');
select is(public.kiosk_management_command(repeat('3',64),repeat('b',64),'status'),null::jsonb,'settings revision prevents resurrection even without an intervening manager call');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000096002',repeat('b',64),repeat('7',64)),'new manager session after re-enable');
update public.memberships set active=false where profile_id='00000000-0000-4000-8000-000000096002';
select is(public.kiosk_management_command(repeat('7',64),repeat('b',64),'status'),null::jsonb,'revoked membership denies access');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000096005',repeat('b',64),repeat('4',64)),'overall owner starts without home membership');
select is(public.kiosk_management_command(repeat('4',64),repeat('b',64),'switch','00000000-0000-4000-8000-0000000960b3')->>'locationId','00000000-0000-4000-8000-0000000960b3','overall owner authorized across organizations');
update public.kiosk_management_sessions set expires_at=now()+interval '1 minute' where token_hash=repeat('4',64);
select is(public.kiosk_management_command(repeat('4',64),repeat('b',64),'status')->>'authority','owner','status still valid');
select is((select expires_at from public.kiosk_management_sessions where token_hash=repeat('4',64)),now()+interval '1 minute','polling does not extend idle');
update public.kiosk_management_sessions set expires_at=now()-interval '1 second' where token_hash=repeat('4',64);
select is(public.kiosk_management_command(repeat('4',64),repeat('b',64),'continue'),null::jsonb,'expired session cannot renew');
select ok(public.kiosk_management_start('00000000-0000-4000-8000-000000096005',repeat('b',64),repeat('5',64)),'fresh overall owner session');
update public.kiosk_management_sessions set absolute_expires_at=now()+interval '1 minute',expires_at=now()+interval '30 seconds' where token_hash=repeat('5',64);
select is(public.kiosk_management_command(repeat('5',64),repeat('b',64),'continue')->>'authority','owner','interaction renews');
select is((select expires_at from public.kiosk_management_sessions where token_hash=repeat('5',64)),now()+interval '1 minute','absolute cap enforced');
select is(public.kiosk_management_command(repeat('5',64),repeat('b',64),'logout'),'{}'::jsonb,'logout acknowledges');
select is(public.kiosk_management_command(repeat('5',64),repeat('b',64),'status'),null::jsonb,'logout invalidates token');
update public.kiosk_devices set status='revoked', device_token_hash=null where id='00000000-0000-4000-8000-0000000960d1';
select is(public.kiosk_management_command(repeat('1',64),repeat('a',64),'status'),null::jsonb,'device revocation denies');
select * from finish();
rollback;
