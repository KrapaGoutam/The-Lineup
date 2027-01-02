begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.act(p text) returns void language plpgsql as $f$
begin
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p, true);
  perform set_config('request.jwt.claims', json_build_object('session_id', p)::text, true);
end $f$;
-- Lookups run as the table owner (no RLS) so fixtures can name rows and columns.
create function pg_temp.rid(b uuid, t text) returns uuid language sql security definer as
  $f$ select id from public.chore_rows where board_id = b and title = t $f$;
create function pg_temp.cid(b uuid, l text) returns uuid language sql security definer as
  $f$ select id from public.chore_columns where board_id = b and label = l $f$;
create function pg_temp.bid(n text) returns uuid language sql security definer as
  $f$ select id from public.chore_boards where name = n $f$;
create function pg_temp.cyc(b uuid) returns uuid language sql security definer as
  $f$ select id from public.chore_cycles where board_id = b and status = 'open' $f$;
-- Tick as a person; returns the outcome text.
create function pg_temp.tick(p_who text, b uuid, r text, c text, p_done boolean default true) returns text language plpgsql as $f$
declare v text;
begin
  perform pg_temp.act(p_who);
  select public.chore_cell_set(b, pg_temp.rid(b, r), pg_temp.cid(b, c), p_done, null) into v;
  return v;
end $f$;
-- A board with columns Ann + Bea and rows "Bucket 1" / "Bucket 2" (all columns, required).
create function pg_temp.mk(p_name text, p_rec text, p_reset text, p_override boolean default false) returns uuid language plpgsql as $f$
declare v uuid;
begin
  perform pg_temp.act('00000000-0000-4000-8000-000000104001');
  v := public.chore_board_save('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104021',
    null,p_name,null,'own_column',p_override,'all_columns',p_rec,p_reset,null);
  perform public.chore_column_save(v,null,'Ann','00000000-0000-4000-8000-000000104002');
  perform public.chore_column_save(v,null,'Bea','00000000-0000-4000-8000-000000104003');
  perform public.chore_row_save(v,null,'Bucket 1',null,true,'all_columns','{}');
  perform public.chore_row_save(v,null,'Bucket 2',null,true,'all_columns','{}');
  return v;
end $f$;

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000104001','t104-mona@test.invalid'),
 ('00000000-0000-4000-8000-000000104002','t104-ann@test.invalid'),
 ('00000000-0000-4000-8000-000000104003','t104-bea@test.invalid'),
 ('00000000-0000-4000-8000-000000104004','t104-cal@test.invalid'),
 ('00000000-0000-4000-8000-000000104005','t104-otto@test.invalid'),
 ('00000000-0000-4000-8000-000000104006','t104-dee@test.invalid'),
 ('00000000-0000-4000-8000-000000104007','t104-bo@test.invalid'),
 ('00000000-0000-4000-8000-000000104008','t104-eve@test.invalid');
insert into auth.sessions(id,user_id,created_at,updated_at) select id,id,now(),now() from auth.users where email like 't104-%';
insert into public.profiles(id,display_name) select id,split_part(split_part(email,'-',2),'@',1) from auth.users where email like 't104-%';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-000000104010','T104 org','t104-org','00000000-0000-4000-8000-000000104001'),
 ('00000000-0000-4000-8000-000000104011','T104 other','t104-other','00000000-0000-4000-8000-000000104005');
insert into public.locations(id,organization_id,name,time_zone) values
 ('00000000-0000-4000-8000-000000104021','00000000-0000-4000-8000-000000104010','A','America/Chicago'),
 ('00000000-0000-4000-8000-000000104022','00000000-0000-4000-8000-000000104010','B','America/Chicago'),
 ('00000000-0000-4000-8000-000000104023','00000000-0000-4000-8000-000000104011','C','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104001',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104002',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104003',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104004',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104006',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104007',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000104010','00000000-0000-4000-8000-000000104008',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000104011','00000000-0000-4000-8000-000000104005',array['owner']::public.app_role[]);
insert into public.location_memberships(location_id,profile_id,role) values
 ('00000000-0000-4000-8000-000000104021','00000000-0000-4000-8000-000000104001','manager'),
 ('00000000-0000-4000-8000-000000104022','00000000-0000-4000-8000-000000104001','staff'),
 ('00000000-0000-4000-8000-000000104021','00000000-0000-4000-8000-000000104002','staff'),
 ('00000000-0000-4000-8000-000000104021','00000000-0000-4000-8000-000000104003','staff'),
 ('00000000-0000-4000-8000-000000104022','00000000-0000-4000-8000-000000104004','staff'),
 ('00000000-0000-4000-8000-000000104021','00000000-0000-4000-8000-000000104006','assistant_manager'),
 ('00000000-0000-4000-8000-000000104022','00000000-0000-4000-8000-000000104007','manager'),
 ('00000000-0000-4000-8000-000000104022','00000000-0000-4000-8000-000000104008','assistant_manager'),
 ('00000000-0000-4000-8000-000000104023','00000000-0000-4000-8000-000000104005','manager');

create function pg_temp.fails(p_sql text) returns boolean language plpgsql as $f$
begin execute p_sql; return false; exception when others then return true; end $f$;

-- Board with the manager override OFF (the default): the point of this migration.

create function pg_temp.cnt(t text, b uuid) returns integer language plpgsql security definer as $f$
declare n integer; begin
  execute format('select count(*) from public.%I where board_id = $1', t) into n using b; return n; end $f$;
create function pg_temp.mona() returns void language sql as $f$ select pg_temp.act('00000000-0000-4000-8000-000000104001') $f$;

select pg_temp.mk('Unused','continuous','manual_restart');
select pg_temp.mk('Used','continuous','manual_restart');
select pg_temp.mk('Closed','continuous','manual_restart');
select pg_temp.mk('Other','continuous','manual_restart');

-- check
select pg_temp.mona();
select is((public.chore_board_delete_check(pg_temp.bid('Unused')) ->> 'deletable')::boolean, true, 'a board nobody used is deletable');

-- authorization
select pg_temp.act('00000000-0000-4000-8000-000000104002');
select throws_ok($q$select public.chore_board_delete_unused(pg_temp.bid('Unused'))$q$, '42501', null, 'staff cannot delete a board');
select throws_ok($q$select public.chore_board_delete_check(pg_temp.bid('Unused'))$q$, '42501', null, 'staff cannot even ask');
select pg_temp.act('00000000-0000-4000-8000-000000104005');
select throws_ok($q$select public.chore_board_delete_unused(pg_temp.bid('Unused'))$q$, '42501',
  'That board does not exist or you cannot use it.', 'a manager of another organization gets the same answer as for a missing board');
select pg_temp.act('00000000-0000-4000-8000-000000104007');
select throws_ok($q$select public.chore_board_delete_unused(pg_temp.bid('Unused'))$q$, '42501', null, 'a manager of another location cannot delete it');

-- protected history: a recorded check, then an uncheck (the event stays)
select pg_temp.tick('00000000-0000-4000-8000-000000104002', pg_temp.bid('Used'), 'Bucket 1', 'Ann');
select pg_temp.mona();
select is(public.chore_board_delete_check(pg_temp.bid('Used')) -> 'reasons', '["completion", "activity_event"]'::jsonb, 'a recorded check protects the board');
select throws_ok($q$select public.chore_board_delete_unused(pg_temp.bid('Used'))$q$, 'P0001',
  'This board has run history, so it cannot be deleted. Archive it instead.', 'and the delete is refused on the server');
select pg_temp.tick('00000000-0000-4000-8000-000000104002', pg_temp.bid('Used'), 'Bucket 1', 'Ann', false);
select pg_temp.mona();
select is(public.chore_board_delete_check(pg_temp.bid('Used')) -> 'reasons', '["activity_event"]'::jsonb, 'unchecking leaves the audit event, which still protects it');

-- a closed run protects
select public.chore_cycle_close(pg_temp.bid('Closed'), pg_temp.cyc(pg_temp.bid('Closed')), 'cancelled', 'not needed', false);
select ok((public.chore_board_delete_check(pg_temp.bid('Closed')) -> 'reasons') @> '["finished_run"]'::jsonb, 'a finished run protects the board');

-- the delete
select pg_temp.mona();
select is(public.chore_board_delete_unused(pg_temp.bid('Unused'), 'created by mistake'), 'deleted', 'an unused board is deleted');
reset role;
select is((select count(*)::integer from public.chore_boards where name = 'Unused'), 0, 'the board is gone');
select is(pg_temp.cnt('chore_columns', (select id from public.chore_boards where name = 'Other')), 2, 'other boards keep their columns');
select is((select count(*)::integer from public.audit_events where action = 'chore_board_deleted' and reason = 'created by mistake'
            and before_state -> 'board' ->> 'name' = 'Unused' and jsonb_array_length(before_state -> 'columns') = 2), 1,
  'the audit record keeps the board configuration after the board is gone');
select ok((select (before_state ->> 'event_count')::integer > 0 from public.audit_events where action = 'chore_board_deleted'), 'and a digest of its event log');
select is((select count(*)::integer from public.chore_events where board_id not in (select id from public.chore_boards)), 0,
  'no orphan events remain (they went with the board through the cascade)');

-- audit protection is untouched
select throws_ok($q$delete from public.chore_events where board_id = (select id from public.chore_boards where name = 'Used')$q$,
  '23514', 'Chore history is append-only.', 'chore_events stays append-only for every direct delete');
select pg_temp.mona();
select throws_ok($q$delete from public.chore_boards where name = 'Used'$q$, '42501', null, 'clients have no direct delete on boards');

-- archived unused board is deletable; a name can be reused
select public.chore_board_set_state(pg_temp.bid('Other'), 'archived');
select is(public.chore_board_delete_unused(pg_temp.bid('Other')), 'deleted', 'an archived unused board can be deleted');
select lives_ok($q$select pg_temp.mk('Unused','continuous','manual_restart')$q$, 'the name can be used again');

select * from finish();
rollback;
