begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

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
  perform pg_temp.act('00000000-0000-4000-8000-000000103001');
  v := public.chore_board_save('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103021',
    null,p_name,null,'own_column',p_override,'all_columns',p_rec,p_reset,null);
  perform public.chore_column_save(v,null,'Ann','00000000-0000-4000-8000-000000103002');
  perform public.chore_column_save(v,null,'Bea','00000000-0000-4000-8000-000000103003');
  perform public.chore_row_save(v,null,'Bucket 1',null,true,'all_columns','{}');
  perform public.chore_row_save(v,null,'Bucket 2',null,true,'all_columns','{}');
  return v;
end $f$;

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000103001','t103-mona@test.invalid'),
 ('00000000-0000-4000-8000-000000103002','t103-ann@test.invalid'),
 ('00000000-0000-4000-8000-000000103003','t103-bea@test.invalid'),
 ('00000000-0000-4000-8000-000000103004','t103-cal@test.invalid'),
 ('00000000-0000-4000-8000-000000103005','t103-otto@test.invalid'),
 ('00000000-0000-4000-8000-000000103006','t103-dee@test.invalid'),
 ('00000000-0000-4000-8000-000000103007','t103-bo@test.invalid'),
 ('00000000-0000-4000-8000-000000103008','t103-eve@test.invalid');
insert into auth.sessions(id,user_id,created_at,updated_at) select id,id,now(),now() from auth.users where email like 't103-%';
insert into public.profiles(id,display_name) select id,split_part(split_part(email,'-',2),'@',1) from auth.users where email like 't103-%';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-000000103010','T103 org','t103-org','00000000-0000-4000-8000-000000103001'),
 ('00000000-0000-4000-8000-000000103011','T103 other','t103-other','00000000-0000-4000-8000-000000103005');
insert into public.locations(id,organization_id,name,time_zone) values
 ('00000000-0000-4000-8000-000000103021','00000000-0000-4000-8000-000000103010','A','America/Chicago'),
 ('00000000-0000-4000-8000-000000103022','00000000-0000-4000-8000-000000103010','B','America/Chicago'),
 ('00000000-0000-4000-8000-000000103023','00000000-0000-4000-8000-000000103011','C','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103001',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103002',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103003',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103004',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103006',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103007',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000103010','00000000-0000-4000-8000-000000103008',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000103011','00000000-0000-4000-8000-000000103005',array['owner']::public.app_role[]);
insert into public.location_memberships(location_id,profile_id,role) values
 ('00000000-0000-4000-8000-000000103021','00000000-0000-4000-8000-000000103001','manager'),
 ('00000000-0000-4000-8000-000000103022','00000000-0000-4000-8000-000000103001','staff'),
 ('00000000-0000-4000-8000-000000103021','00000000-0000-4000-8000-000000103002','staff'),
 ('00000000-0000-4000-8000-000000103021','00000000-0000-4000-8000-000000103003','staff'),
 ('00000000-0000-4000-8000-000000103022','00000000-0000-4000-8000-000000103004','staff'),
 ('00000000-0000-4000-8000-000000103021','00000000-0000-4000-8000-000000103006','assistant_manager'),
 ('00000000-0000-4000-8000-000000103022','00000000-0000-4000-8000-000000103007','manager'),
 ('00000000-0000-4000-8000-000000103022','00000000-0000-4000-8000-000000103008','assistant_manager'),
 ('00000000-0000-4000-8000-000000103023','00000000-0000-4000-8000-000000103005','manager');

create function pg_temp.fails(p_sql text) returns boolean language plpgsql as $f$
begin execute p_sql; return false; exception when others then return true; end $f$;

-- Board with the manager override OFF (the default): the point of this migration.

-- E1 cast: same as 0095 (Mona manager at A, Ann + Bea staff at A, Cal staff at B only).
create function pg_temp.prog(b uuid) returns text language plpgsql security definer as $f$
declare v text;
begin
  select p.required_done || '/' || p.required_total into v
  from private.chore_cycle_progress(b, (select id from public.chore_cycles where board_id = b and status = 'open')) p;
  return v;
end $f$;
create function pg_temp.frozen(b uuid) returns integer language sql security definer as
  $f$ select count(*)::integer from public.chore_cycle_requirements q
      join public.chore_cycles c on c.id = q.cycle_id and c.status = 'open' where c.board_id = b $f$;
create function pg_temp.status_of(b uuid, s integer) returns text language sql security definer as
  $f$ select status from public.chore_cycles where board_id = b and sequence = s $f$;
create function pg_temp.mona() returns void language sql as $f$ select pg_temp.act('00000000-0000-4000-8000-000000103001') $f$;

-- 1-2. A board built before anyone ticks: the empty first run adopts the template edits.
select pg_temp.mk('Manual','continuous','manual_restart');
select is(pg_temp.frozen(pg_temp.bid('Manual')), 4, 'pristine run: 2 chores x 2 people are frozen as the run is configured');
select is(pg_temp.prog(pg_temp.bid('Manual')), '0/4', 'progress starts at 0/4');

-- 3-4. After the first tick the run keeps its configuration: archive a chore, nothing changes.
select pg_temp.tick('00000000-0000-4000-8000-000000103002', pg_temp.bid('Manual'), 'Bucket 1', 'Ann');
select pg_temp.mona();
select public.chore_row_set_state(pg_temp.rid(pg_temp.bid('Manual'),'Bucket 2'), 'archived');
select is(pg_temp.prog(pg_temp.bid('Manual')), '1/4', 'archiving a chore does not shrink the active run');
select is(pg_temp.frozen(pg_temp.bid('Manual')), 4, 'the frozen set is unchanged by the archive');

-- 5-7. A chore / person added mid-run starts with the NEXT run.
select pg_temp.mona();
select public.chore_row_save(pg_temp.bid('Manual'), null, 'Bucket 3', null, true, 'all_columns', '{}');
select is(pg_temp.frozen(pg_temp.bid('Manual')), 4, 'a chore added mid-run is not frozen into the active run');
select is(pg_temp.prog(pg_temp.bid('Manual')), '1/4', 'and does not change the active run total');
select throws_ok($q$select pg_temp.tick('00000000-0000-4000-8000-000000103002', pg_temp.bid('Manual'), 'Bucket 3', 'Ann')$q$,
  '22023', 'That chore or person starts with the next run.', 'ticking a chore that starts next run is refused');

-- 8. The archived chore's cells stay tickable for the active run (management, not its retired person).
select is(pg_temp.tick('00000000-0000-4000-8000-000000103001', pg_temp.bid('Manual'), 'Bucket 2', 'Ann'), 'checked',
  'an archived chore the run still requires can be ticked until the run ends');
select is(pg_temp.prog(pg_temp.bid('Manual')), '2/4', 'and it counts toward the run');

-- 9-11. The last-chore-removed hazard on an AUTO-reset board: archiving the only unfinished
-- chore must not complete the run.
select pg_temp.mk('Auto','continuous','automatic_after_completion');
select pg_temp.mona();
select public.chore_row_set_state(pg_temp.rid(pg_temp.bid('Auto'),'Bucket 2'), 'archived');
select pg_temp.tick('00000000-0000-4000-8000-000000103002', pg_temp.bid('Auto'), 'Bucket 1', 'Ann');
select pg_temp.mona();
select public.chore_row_set_state(pg_temp.rid(pg_temp.bid('Auto'),'Bucket 1'), 'archived');
select public.chore_cycles_sweep('00000000-0000-4000-8000-000000103010', '00000000-0000-4000-8000-000000103021');
select is(pg_temp.status_of(pg_temp.bid('Auto'), 1), 'open', 'removing chores never completes the active run by itself');
select is(pg_temp.frozen(pg_temp.bid('Auto')), 2, 'its requirement set is intact (Bucket 1 x 2 people; Bucket 2 was archived before the first tick)');
select is(pg_temp.prog(pg_temp.bid('Auto')), '1/2', 'progress still reads 1 of 2');
-- finishing the run the normal way closes it exactly once and rolls to a fresh run with the NEW config
select is(pg_temp.tick('00000000-0000-4000-8000-000000103003', pg_temp.bid('Auto'), 'Bucket 1', 'Bea'), 'checked_closed',
  'completing the frozen work closes the run');
select is(pg_temp.status_of(pg_temp.bid('Auto'), 1), 'completed', 'run 1 is completed');
select is(pg_temp.frozen(pg_temp.bid('Auto')), 0, 'the next run follows the edited template (every chore was archived: nothing required)');

-- 12. The closing snapshot keeps what the run was held to, including the archived chore.
reset role;
select is((select count(*)::integer from public.chore_cycle_snapshot_rows s
           join public.chore_cycles c on c.id = s.cycle_id
           where c.board_id = pg_temp.bid('Auto') and c.sequence = 1 and s.row_id = pg_temp.rid(pg_temp.bid('Auto'),'Bucket 1') and not s.was_live),
  1, 'the snapshot lists the since-archived chore the run required');

-- 13-14. A retired person cannot tick; management can.
select pg_temp.mona();
select public.chore_column_set_state(pg_temp.cid(pg_temp.bid('Manual'),'Ann'), 'archived');
select throws_ok($q$select pg_temp.tick('00000000-0000-4000-8000-000000103002', pg_temp.bid('Manual'), 'Bucket 1', 'Ann', false)$q$,
  '42501', null, 'the archived column''s own person can no longer change it');
select is(pg_temp.tick('00000000-0000-4000-8000-000000103001', pg_temp.bid('Manual'), 'Bucket 1', 'Ann', false), 'unchecked',
  'a manager still can, for the active run');

-- 15. RLS: a member of another location cannot read the frozen set.
select pg_temp.act('00000000-0000-4000-8000-000000103004');
select is((select count(*)::integer from public.chore_cycle_requirements where board_id = pg_temp.bid('Manual')), 0,
  'staff of another location read no requirements');
select pg_temp.act('00000000-0000-4000-8000-000000103002');
select ok((select count(*)::integer from public.chore_cycle_requirements where board_id = pg_temp.bid('Manual')) > 0,
  'staff of the location read them');
select pg_temp.act('00000000-0000-4000-8000-000000103002');
select throws_ok($q$insert into public.chore_cycle_requirements(cycle_id,board_id,organization_id,row_id,column_id,is_required,requirement_mode)
  values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), true, 'all_columns')$q$,
  '42501', null, 'clients cannot write requirements directly');

select * from finish();
rollback;
