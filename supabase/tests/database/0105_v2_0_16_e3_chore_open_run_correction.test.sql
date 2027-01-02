begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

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
  perform pg_temp.act('00000000-0000-4000-8000-000000105001');
  v := public.chore_board_save('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105021',
    null,p_name,null,'own_column',p_override,'all_columns',p_rec,p_reset,null);
  perform public.chore_column_save(v,null,'Ann','00000000-0000-4000-8000-000000105002');
  perform public.chore_column_save(v,null,'Bea','00000000-0000-4000-8000-000000105003');
  perform public.chore_row_save(v,null,'Bucket 1',null,true,'all_columns','{}');
  perform public.chore_row_save(v,null,'Bucket 2',null,true,'all_columns','{}');
  return v;
end $f$;

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000105001','t105-mona@test.invalid'),
 ('00000000-0000-4000-8000-000000105002','t105-ann@test.invalid'),
 ('00000000-0000-4000-8000-000000105003','t105-bea@test.invalid'),
 ('00000000-0000-4000-8000-000000105004','t105-cal@test.invalid'),
 ('00000000-0000-4000-8000-000000105005','t105-otto@test.invalid'),
 ('00000000-0000-4000-8000-000000105006','t105-dee@test.invalid'),
 ('00000000-0000-4000-8000-000000105007','t105-bo@test.invalid'),
 ('00000000-0000-4000-8000-000000105008','t105-eve@test.invalid');
insert into auth.sessions(id,user_id,created_at,updated_at) select id,id,now(),now() from auth.users where email like 't105-%';
insert into public.profiles(id,display_name) select id,split_part(split_part(email,'-',2),'@',1) from auth.users where email like 't105-%';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-000000105010','T105 org','t105-org','00000000-0000-4000-8000-000000105001'),
 ('00000000-0000-4000-8000-000000105011','T105 other','t105-other','00000000-0000-4000-8000-000000105005');
insert into public.locations(id,organization_id,name,time_zone) values
 ('00000000-0000-4000-8000-000000105021','00000000-0000-4000-8000-000000105010','A','America/Chicago'),
 ('00000000-0000-4000-8000-000000105022','00000000-0000-4000-8000-000000105010','B','America/Chicago'),
 ('00000000-0000-4000-8000-000000105023','00000000-0000-4000-8000-000000105011','C','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105001',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105002',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105003',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105004',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105006',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105007',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000105010','00000000-0000-4000-8000-000000105008',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000105011','00000000-0000-4000-8000-000000105005',array['owner']::public.app_role[]);
insert into public.location_memberships(location_id,profile_id,role) values
 ('00000000-0000-4000-8000-000000105021','00000000-0000-4000-8000-000000105001','manager'),
 ('00000000-0000-4000-8000-000000105022','00000000-0000-4000-8000-000000105001','staff'),
 ('00000000-0000-4000-8000-000000105021','00000000-0000-4000-8000-000000105002','staff'),
 ('00000000-0000-4000-8000-000000105021','00000000-0000-4000-8000-000000105003','staff'),
 ('00000000-0000-4000-8000-000000105022','00000000-0000-4000-8000-000000105004','staff'),
 ('00000000-0000-4000-8000-000000105021','00000000-0000-4000-8000-000000105006','assistant_manager'),
 ('00000000-0000-4000-8000-000000105022','00000000-0000-4000-8000-000000105007','manager'),
 ('00000000-0000-4000-8000-000000105022','00000000-0000-4000-8000-000000105008','assistant_manager'),
 ('00000000-0000-4000-8000-000000105023','00000000-0000-4000-8000-000000105005','manager');

create function pg_temp.fails(p_sql text) returns boolean language plpgsql as $f$
begin execute p_sql; return false; exception when others then return true; end $f$;

-- Board with the manager override OFF (the default): the point of this migration.

create function pg_temp.mona() returns void language sql as $f$ select pg_temp.act('00000000-0000-4000-8000-000000105001') $f$;
-- Correct as a person; returns the outcome text.
create function pg_temp.fix(p_who text, b uuid, r text, c text, p_done boolean, p_reason text, p_key uuid default null,
  p_cycle uuid default null) returns text language plpgsql as $f$
declare v text;
begin
  perform pg_temp.act(p_who);
  select public.chore_run_correct(b, coalesce(p_cycle, pg_temp.cyc(b)), pg_temp.rid(b, r), pg_temp.cid(b, c), p_done, p_reason, p_key) into v;
  return v;
end $f$;
create function pg_temp.events(b uuid, t text) returns integer language sql security definer as
  $f$ select count(*)::integer from public.chore_events where board_id = b and event_type = t $f$;
create function pg_temp.done(b uuid, r text, c text) returns boolean language sql security definer as
  $f$ select exists (select 1 from public.chore_completions where board_id = b and row_id = pg_temp.rid(b, r) and column_id = pg_temp.cid(b, c)) $f$;
create function pg_temp.prog(b uuid) returns text language sql security definer as
  $f$ select p.required_done || '/' || p.required_total from private.chore_cycle_progress(b, pg_temp.cyc(b)) p $f$;

select pg_temp.mk('Main','continuous','manual_restart');
select pg_temp.mk('Auto','continuous','automatic_after_completion');
select pg_temp.tick('00000000-0000-4000-8000-000000105002', pg_temp.bid('Main'), 'Bucket 1', 'Ann');
select is(pg_temp.prog(pg_temp.bid('Main')), '1/4', 'setup: one cell done by Ann');

-- authorization and validation (nothing is written on any of these)
select throws_ok($q$select pg_temp.fix('00000000-0000-4000-8000-000000105002', pg_temp.bid('Main'), 'Bucket 1', 'Ann', false, 'my own mistake')$q$,
  '42501', null, 'staff cannot use the correction path, even on their own cell');
select throws_ok($q$select pg_temp.fix('00000000-0000-4000-8000-000000105007', pg_temp.bid('Main'), 'Bucket 1', 'Ann', false, 'wrong place')$q$,
  '42501', 'That board does not exist or you cannot use it.', 'a manager of another location gets the missing-board answer');
select throws_ok($q$select pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Main'), 'Bucket 1', 'Ann', false, 'no')$q$,
  '22023', 'Give a reason for the correction (3 to 300 characters).', 'a reason is mandatory');
select throws_ok($q$select pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Main'), 'Bucket 1', 'Bea', true, '   ')$q$,
  '22023', 'Give a reason for the correction (3 to 300 characters).', 'a blank reason is refused');
select throws_ok($q$select pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Main'), 'Bucket 1', 'Ann', true, 'already done')$q$,
  '22023', 'That cell is already done. Nothing to correct.', 'a cell already in the requested state is a duplicate');
select throws_ok($q$select pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Main'), 'Bucket 1', 'Ann', false, 'stale view', null, gen_random_uuid())$q$,
  'P0001', 'This run has already ended. Reload to see the current run.', 'a stale run id is refused');
select is((select count(*)::integer from public.chore_run_corrections), 0, 'none of the refusals wrote a correction');

-- a manager undoes Ann's check: the original event stays, the correction is attributable
select is(pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Main'), 'Bucket 1', 'Ann', false, 'Ann ticked the wrong bucket', '11111111-1111-4111-8111-111111111111'),
  'corrected', 'Mona undoes the check with a reason');
select is(pg_temp.done(pg_temp.bid('Main'), 'Bucket 1', 'Ann'), false, 'the current state no longer shows it done');
select is(pg_temp.prog(pg_temp.bid('Main')), '0/4', 'completion is recomputed');
reset role;
select is(pg_temp.events(pg_temp.bid('Main'), 'cell_checked'), 1, 'the ORIGINAL check event is still there');
select is(pg_temp.events(pg_temp.bid('Main'), 'cell_unchecked') + pg_temp.events(pg_temp.bid('Main'), 'cycle_corrected'), 2, 'and the correction appended its events');
select is((select count(*)::integer from public.chore_run_corrections where reason = 'Ann ticked the wrong bucket'
           and before_completed_by_name is not null and corrected_by_name = 'mona' and done_before and not done_after), 1,
  'the record carries who, why, before/after and the original author');
-- idempotent retry
select is(pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Main'), 'Bucket 1', 'Ann', false, 'Ann ticked the wrong bucket', '11111111-1111-4111-8111-111111111111'),
  'duplicate', 'the same request key again changes nothing');
reset role;
select is((select count(*)::integer from public.chore_run_corrections), 1, 'and writes no second record');

-- a correction to done by an assistant manager (existing management authority)
select is(pg_temp.fix('00000000-0000-4000-8000-000000105006', pg_temp.bid('Main'), 'Bucket 2', 'Bea', true, 'Bea finished it, forgot to tick'),
  'corrected', 'an assistant manager of the location may correct');
select is(pg_temp.prog(pg_temp.bid('Main')), '1/4', 'progress counts the corrected cell');
reset role;
select is((select entered_as from public.chore_completions where board_id = pg_temp.bid('Main') and column_id = pg_temp.cid(pg_temp.bid('Main'), 'Bea')),
  'manager_correction', 'the cell is attributed to the manager, not impersonating Bea');

-- a chore added after the run opened is not part of it
select pg_temp.mona();
select public.chore_row_save(pg_temp.bid('Main'), null, 'Late', null, true, 'all_columns', '{}');
select throws_ok($q$select pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Main'), 'Late', 'Ann', true, 'not this run')$q$,
  '22023', null, 'a cell outside the frozen run is refused');

-- the correction that finishes an auto-reset run closes it the normal way (system), never reopens
select pg_temp.tick('00000000-0000-4000-8000-000000105002', pg_temp.bid('Auto'), 'Bucket 1', 'Ann');
select pg_temp.tick('00000000-0000-4000-8000-000000105003', pg_temp.bid('Auto'), 'Bucket 1', 'Bea');
select pg_temp.tick('00000000-0000-4000-8000-000000105002', pg_temp.bid('Auto'), 'Bucket 2', 'Ann');
select is(pg_temp.fix('00000000-0000-4000-8000-000000105001', pg_temp.bid('Auto'), 'Bucket 2', 'Bea', true, 'Bea confirmed verbally'),
  'corrected_closed', 'finishing the last required cell closes an auto-reset run exactly like a tick');
reset role;
select is((select status from public.chore_cycles where board_id = pg_temp.bid('Auto') and sequence = 1), 'completed', 'the run is completed');

-- a finished run is immutable through this path
select throws_ok($q$select public.chore_run_correct(pg_temp.bid('Auto'), (select id from public.chore_cycles where board_id = pg_temp.bid('Auto') and sequence = 1),
  pg_temp.rid(pg_temp.bid('Auto'), 'Bucket 1'), pg_temp.cid(pg_temp.bid('Auto'), 'Ann'), false, 'try to reopen')$q$,
  'P0001', 'This run has already ended. Reload to see the current run.', 'a closed run cannot be corrected here (it keeps chore_cycle_correct)');

-- evidence cannot be edited
select throws_ok($q$update public.chore_run_corrections set reason = 'edited'$q$, '23514', null, 'corrections are permanent records');
select pg_temp.mona();
select throws_ok($q$insert into public.chore_run_corrections(cycle_id,board_id,organization_id,row_id,column_id,done_before,done_after,reason,corrected_by,corrected_by_name)
  select cycle_id,board_id,organization_id,row_id,column_id,false,true,'forged','00000000-0000-4000-8000-000000105001','x' from public.chore_cycle_requirements limit 1$q$,
  '42501', null, 'clients cannot insert corrections directly');

select * from finish();
rollback;
