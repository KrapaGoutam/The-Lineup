begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

-- V2.0.16 F1: optional floor descriptor. Cast: Olga = general manager of org A (locations A1, A2),
-- Sam = server in org A, Otto = owner of org B (location B1), Gus = Overall Owner.
create function pg_temp.act(p text) returns void language plpgsql as $f$
begin
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p, true);
  perform set_config('request.jwt.claims', json_build_object('session_id', p)::text, true);
end $f$;
create function pg_temp.fails(p_sql text) returns boolean language plpgsql as $f$
begin execute p_sql; return false; exception when others then return true; end $f$;

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000101001','t101-olga@test.invalid'),
 ('00000000-0000-4000-8000-000000101002','t101-sam@test.invalid'),
 ('00000000-0000-4000-8000-000000101003','t101-otto@test.invalid'),
 ('00000000-0000-4000-8000-000000101004','t101-gus@test.invalid');
insert into auth.sessions(id,user_id,created_at,updated_at) select id,id,now(),now() from auth.users where email like 't101-%';
insert into public.profiles(id,display_name) select id,split_part(split_part(email,'-',2),'@',1) from auth.users where email like 't101-%';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-000000101010','T101 A','t101-a','00000000-0000-4000-8000-000000101001'),
 ('00000000-0000-4000-8000-000000101011','T101 B','t101-b','00000000-0000-4000-8000-000000101003');
insert into public.locations(id,organization_id,name,time_zone) values
 ('00000000-0000-4000-8000-000000101021','00000000-0000-4000-8000-000000101010','A1','America/Chicago'),
 ('00000000-0000-4000-8000-000000101022','00000000-0000-4000-8000-000000101010','A2','America/Chicago'),
 ('00000000-0000-4000-8000-000000101023','00000000-0000-4000-8000-000000101011','B1','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('00000000-0000-4000-8000-000000101010','00000000-0000-4000-8000-000000101001',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000101010','00000000-0000-4000-8000-000000101002',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000101011','00000000-0000-4000-8000-000000101003',array['owner']::public.app_role[]);
insert into public.overall_roles(profile_id, role) values ('00000000-0000-4000-8000-000000101004','owner');
insert into public.dining_areas(id,organization_id,location_id,name) overriding system value values
 (910001,'00000000-0000-4000-8000-000000101010','00000000-0000-4000-8000-000000101021','Main'),
 (910002,'00000000-0000-4000-8000-000000101011','00000000-0000-4000-8000-000000101023','Main');
insert into public.dining_tables(id,organization_id,location_id,dining_area_id,label,seat_count,sequence) overriding system value values
 (910001,'00000000-0000-4000-8000-000000101010','00000000-0000-4000-8000-000000101021',910001,'T1',4,1),
 (910002,'00000000-0000-4000-8000-000000101010','00000000-0000-4000-8000-000000101021',910001,'T2',4,2),
 (910003,'00000000-0000-4000-8000-000000101011','00000000-0000-4000-8000-000000101023',910002,'X9',4,1);

select has_column('public','locations','floor_descriptor','locations.floor_descriptor exists');
select col_is_null('public','locations','floor_descriptor','and is nullable (absent = derive from coordinates)');
select is((select count(*)::int from public.locations where floor_descriptor is not null and id::text like '00000000-0000-4000-8000-0000001010%'), 0,
  'existing locations are unchanged (no descriptor)');

-- Validator (pure)
select ok(private.floor_descriptor_valid('{"version":1}'::jsonb), 'minimal descriptor is valid');
select ok(private.floor_descriptor_valid(
  '{"version":1,"outline":[{"x":0,"y":0},{"x":60,"y":0},{"x":60,"y":100}],"counters":[{"x":1,"y":2,"w":3,"h":40}],"tableForms":{"T1":"booth","T2":"four_top"}}'::jsonb),
  'a full descriptor is valid');
select ok(not private.floor_descriptor_valid('{"version":2}'::jsonb), 'unknown version is rejected');
select ok(not private.floor_descriptor_valid('{"version":1,"evil":1}'::jsonb), 'unknown key is rejected');
select ok(not private.floor_descriptor_valid('{"version":1,"outline":[{"x":0,"y":0},{"x":1,"y":1}]}'::jsonb), 'outline needs 3+ points');
select ok(not private.floor_descriptor_valid('{"version":1,"tableForms":{"T1":"spaceship"}}'::jsonb), 'unknown form is rejected');
select ok(not private.floor_descriptor_valid('{"version":1,"counters":[{"x":0,"y":0,"w":0,"h":5}]}'::jsonb), 'counter needs a positive size');

-- Authorization
select pg_temp.act('00000000-0000-4000-8000-000000101002');
select ok(pg_temp.fails($$select public.location_floor_descriptor_set('00000000-0000-4000-8000-000000101021','{"version":1}'::jsonb)$$),
  'a server cannot set it');
select pg_temp.act('00000000-0000-4000-8000-000000101003');
select ok(pg_temp.fails($$select public.location_floor_descriptor_set('00000000-0000-4000-8000-000000101021','{"version":1}'::jsonb)$$),
  'another organization cannot set it');
select pg_temp.act('00000000-0000-4000-8000-000000101001');
select ok(pg_temp.fails($$update public.locations set floor_descriptor = '{"version":1}'::jsonb where id = '00000000-0000-4000-8000-000000101021'$$),
  'even a manager cannot write the column directly (RLS-permitted update is guarded)');
select ok(pg_temp.fails($$select public.location_floor_descriptor_set('00000000-0000-4000-8000-000000101021','{"version":1,"tableForms":{"X9":"booth"}}'::jsonb)$$),
  'a label from another location is rejected (location scope)');
select ok(pg_temp.fails($$select public.location_floor_descriptor_set('00000000-0000-4000-8000-000000101021','{"version":9}'::jsonb)$$),
  'an invalid descriptor is rejected by the RPC');

-- Happy path + audit + idempotency
select lives_ok($$select public.location_floor_descriptor_set('00000000-0000-4000-8000-000000101021','{"version":1,"tableForms":{"T1":"booth","T2":"four_top"}}'::jsonb)$$,
  'a general manager sets a valid descriptor');
select is((select floor_descriptor -> 'tableForms' ->> 'T1' from public.locations where id='00000000-0000-4000-8000-000000101021'), 'booth', 'it is stored');
select lives_ok($$select public.location_floor_descriptor_set('00000000-0000-4000-8000-000000101021','{"version":1,"tableForms":{"T1":"booth","T2":"four_top"}}'::jsonb)$$, 'setting the same value again is a no-op');
reset role;
select is((select count(*)::int from public.audit_events where action='location_floor_descriptor_set' and location_id='00000000-0000-4000-8000-000000101021'), 1,
  'exactly one audit event (the repeat wrote none)');
select pg_temp.act('00000000-0000-4000-8000-000000101004');
select lives_ok($$select public.location_floor_descriptor_set('00000000-0000-4000-8000-000000101021', null)$$, 'the Overall Owner can clear it (back to derived)');
reset role;
select is((select floor_descriptor from public.locations where id='00000000-0000-4000-8000-000000101021'), null::jsonb, 'cleared');

select * from finish();
rollback;
