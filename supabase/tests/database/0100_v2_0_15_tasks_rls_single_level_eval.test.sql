begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

-- V2.0.15 Phase 2: tasks_can_view / tasks_is_manager now evaluate the caller's level once.
-- This test proves the DECISIONS are unchanged by comparing the shipped functions with
-- reference oracles that reproduce the previous bodies verbatim (migration 20261107160548
-- tasks_is_manager; tasks_can_view from the same migration family), over every
-- (user x task) pair of a cast that covers every authority path.
--
-- Cast (org 1: locations A and B; org 2: location C):
--   Mona  manager at A            Dee  assistant manager at A     Ann, Bea  staff at A
--   Cal   staff at B only         Bo   manager at B only          Gus  owner (overall role)
--   Ned   NO live session         Ban  banned manager at A        Ivy  INACTIVE staff at A
--   Otto  owner of org 2 (location C)
create function pg_temp.act(p text) returns void language plpgsql as $f$
begin
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p, true);
  perform set_config('request.jwt.claims', json_build_object('session_id', p)::text, true);
end $f$;

-- Reference oracles: the exact previous bodies.
create function pg_temp.old_is_manager(p_org uuid, p_loc uuid) returns boolean language sql stable as $f$
  select private.tasks_can_access_location(p_org, p_loc)
    and private.tasks_profile_level(p_org, p_loc, (select auth.uid())) >= 2;
$f$;
create function pg_temp.old_can_view(p_task uuid) returns boolean language sql stable as $f$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task
      and private.tasks_can_access_location(t.organization_id, t.location_id)
      and (
        pg_temp.old_is_manager(t.organization_id, t.location_id)
        or t.kind <> 'task'
        or t.assignment_mode in ('all_team', 'anyone')
        or private.tasks_is_assignee(t.id)
      ));
$f$;

insert into auth.users(id,email,banned_until) values
 ('00000000-0000-4000-8000-000000100001','t100-mona@test.invalid',null),
 ('00000000-0000-4000-8000-000000100002','t100-ann@test.invalid',null),
 ('00000000-0000-4000-8000-000000100003','t100-bea@test.invalid',null),
 ('00000000-0000-4000-8000-000000100004','t100-cal@test.invalid',null),
 ('00000000-0000-4000-8000-000000100005','t100-otto@test.invalid',null),
 ('00000000-0000-4000-8000-000000100006','t100-dee@test.invalid',null),
 ('00000000-0000-4000-8000-000000100007','t100-bo@test.invalid',null),
 ('00000000-0000-4000-8000-000000100008','t100-gus@test.invalid',null),
 ('00000000-0000-4000-8000-000000100009','t100-ned@test.invalid',null),
 ('00000000-0000-4000-8000-000000100010','t100-ban@test.invalid',now() + interval '1 day'),
 ('00000000-0000-4000-8000-000000100011','t100-ivy@test.invalid',null);
-- Everyone but Ned has a live session.
insert into auth.sessions(id,user_id,created_at,updated_at)
  select id,id,now(),now() from auth.users where email like 't100-%' and email <> 't100-ned@test.invalid';
insert into public.profiles(id,display_name) select id,split_part(split_part(email,'-',2),'@',1) from auth.users where email like 't100-%';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-000000100020','T100 org','t100-org','00000000-0000-4000-8000-000000100001'),
 ('00000000-0000-4000-8000-000000100021','T100 other','t100-other','00000000-0000-4000-8000-000000100005');
insert into public.locations(id,organization_id,name,time_zone) values
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100020','A','America/Chicago'),
 ('00000000-0000-4000-8000-000000100032','00000000-0000-4000-8000-000000100020','B','America/Chicago'),
 ('00000000-0000-4000-8000-000000100033','00000000-0000-4000-8000-000000100021','C','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100001',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100002',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100003',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100004',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100006',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100007',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100009',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100010',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100021','00000000-0000-4000-8000-000000100005',array['owner']::public.app_role[]);
-- Ivy: staff at A whose membership is INACTIVE (no access). Gus: overall owner (baseline 4).
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000100012','t100-extra@test.invalid') on conflict do nothing;
insert into public.memberships(organization_id,profile_id,roles,active) values
 ('00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100011',array['server']::public.app_role[],false);
insert into public.overall_roles(profile_id,role) values ('00000000-0000-4000-8000-000000100008','owner');
insert into public.location_memberships(location_id,profile_id,role,active) values
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100001','manager',true),
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100002','staff',true),
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100003','staff',true),
 ('00000000-0000-4000-8000-000000100032','00000000-0000-4000-8000-000000100004','staff',true),
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100006','assistant_manager',true),
 ('00000000-0000-4000-8000-000000100032','00000000-0000-4000-8000-000000100007','manager',true),
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100009','staff',true),
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100010','manager',true),
 ('00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100011','staff',false),
 ('00000000-0000-4000-8000-000000100033','00000000-0000-4000-8000-000000100005','manager',true);

-- An Opening checklist (a task of kind <> task needs its checklist instance).
insert into public.checklist_templates(id,organization_id,location_id,kind,name,created_by) values
 ('00000000-0000-4000-8000-000000100201','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100031','opening','T100 opening','00000000-0000-4000-8000-000000100001');
insert into public.checklist_instances(id,organization_id,location_id,template_id,kind,name,service_date) values
 ('00000000-0000-4000-8000-000000100202','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100031','00000000-0000-4000-8000-000000100201','opening','T100 opening',current_date);

-- Tasks (inserted as the table owner). Ann is the assignee of the 'individual' task.
insert into public.tasks(id,organization_id,location_id,kind,title,assignment_mode,created_by,checklist_instance_id) values
 ('00000000-0000-4000-8000-000000100101','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100031','task','A individual','individual','00000000-0000-4000-8000-000000100001',null),
 ('00000000-0000-4000-8000-000000100102','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100031','task','A all team','all_team','00000000-0000-4000-8000-000000100001',null),
 ('00000000-0000-4000-8000-000000100103','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100031','task','A anyone','anyone','00000000-0000-4000-8000-000000100001',null);
-- The Opening task needs its template-item bookkeeping; the fixture row is written with triggers
-- off (table owner; CHECK constraints still apply) because only its kind matters here.
set local session_replication_role = replica;
insert into public.tasks(id,organization_id,location_id,kind,title,assignment_mode,created_by,checklist_instance_id) values
 ('00000000-0000-4000-8000-000000100104','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100031','opening','A opening (individual mode)','individual','00000000-0000-4000-8000-000000100001','00000000-0000-4000-8000-000000100202');
set local session_replication_role = origin;
insert into public.tasks(id,organization_id,location_id,kind,title,assignment_mode,created_by,checklist_instance_id) values
 ('00000000-0000-4000-8000-000000100105','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100032','task','B individual','individual','00000000-0000-4000-8000-000000100007',null),
 ('00000000-0000-4000-8000-000000100106','00000000-0000-4000-8000-000000100021','00000000-0000-4000-8000-000000100033','task','C individual','individual','00000000-0000-4000-8000-000000100005',null);
insert into public.task_assignments(task_id,profile_id,organization_id,assigned_by) values
 ('00000000-0000-4000-8000-000000100101','00000000-0000-4000-8000-000000100002','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100001'),
 ('00000000-0000-4000-8000-000000100105','00000000-0000-4000-8000-000000100004','00000000-0000-4000-8000-000000100020','00000000-0000-4000-8000-000000100007');

-- 1. The matrix: every (user, task) decision equals the oracle -------------------------------
create table pg_temp.matrix(who text, task_id uuid, new_v boolean, old_v boolean, new_m boolean, old_m boolean);
do $$
declare u record; t record;
begin
  execute 'reset role';
  for u in select id::text as p, split_part(split_part(email,'-',2),'@',1) as nm from auth.users where email like 't100-%' and email <> 't100-extra@test.invalid' loop
    -- Claims only (no role switch): the helpers are SECURITY DEFINER and read auth.uid() and
    -- the session id from the claims, exactly as in a request; the owner role keeps the loop
    -- itself free of RLS so every task is compared.
    perform set_config('request.jwt.claim.sub', u.p, true);
    perform set_config('request.jwt.claims', json_build_object('session_id', u.p)::text, true);
    for t in select id, organization_id, location_id from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%' loop
      insert into pg_temp.matrix values (u.nm, t.id,
        private.tasks_can_view(t.id), pg_temp.old_can_view(t.id),
        private.tasks_is_manager(t.organization_id, t.location_id), pg_temp.old_is_manager(t.organization_id, t.location_id));
    end loop;
  end loop;
end $$;
reset role;
select is((select count(*)::int from pg_temp.matrix), 66, '11 users x 6 tasks are compared');
select is((select count(*)::int from pg_temp.matrix where new_v is distinct from old_v), 0, 'tasks_can_view decides exactly as before for every user and task');
select is((select count(*)::int from pg_temp.matrix where new_m is distinct from old_m), 0, 'tasks_is_manager decides exactly as before for every user and task');
select ok((select count(*) from pg_temp.matrix where new_v) between 10 and 55, 'the matrix is not trivial: some pairs are visible and some are not');

-- 2. Named expectations (so the oracle cannot be wrong in the same way) --------------------------
select is((select new_v from pg_temp.matrix where who='ann' and task_id='00000000-0000-4000-8000-000000100101'), true, 'the assignee sees her individual task');
select is((select new_v from pg_temp.matrix where who='bea' and task_id='00000000-0000-4000-8000-000000100101'), false, 'other staff do not see an individual task');
select is((select new_v from pg_temp.matrix where who='bea' and task_id='00000000-0000-4000-8000-000000100102'), true, 'staff see an all-team task');
select is((select new_v from pg_temp.matrix where who='bea' and task_id='00000000-0000-4000-8000-000000100104'), true, 'staff see an Opening task (kind <> task)');
select is((select new_v from pg_temp.matrix where who='mona' and task_id='00000000-0000-4000-8000-000000100101'), true, 'the manager sees an individual task at her location');
select is((select new_v from pg_temp.matrix where who='dee' and task_id='00000000-0000-4000-8000-000000100101'), true, 'the assistant manager sees an individual task');
select is((select new_v from pg_temp.matrix where who='mona' and task_id='00000000-0000-4000-8000-000000100105'), false, 'a manager of A does not see location B (no access)');
select is((select new_v from pg_temp.matrix where who='bo' and task_id='00000000-0000-4000-8000-000000100101'), false, 'a manager of B does not see location A');
select is((select new_v from pg_temp.matrix where who='otto' and task_id='00000000-0000-4000-8000-000000100101'), false, 'another organization sees nothing');
select is((select count(*)::int from pg_temp.matrix where who='ned' and (new_v or new_m)), 0, 'no live session: nothing is visible and nobody is a manager');
select is((select count(*)::int from pg_temp.matrix where who='ban' and (new_v or new_m)), 0, 'a banned user sees nothing and is not a manager');
select is((select count(*)::int from pg_temp.matrix where who='ivy' and new_v), 0, 'an inactive member sees nothing');
select ok((select bool_and(new_v) from pg_temp.matrix where who='gus' and task_id::text like '%10010_' and task_id <> '00000000-0000-4000-8000-000000100106'), 'the overall owner keeps baseline access to organization locations');

-- 2b. The POLICY (set-based tasks_select) shows exactly the rows the old per-row decision showed.
create table pg_temp.seen(who text, task_id uuid);
do $$
declare u record; ids uuid[];
begin
  for u in select id::text as p, split_part(split_part(email,'-',2),'@',1) as nm from auth.users where email like 't100-%' and email <> 't100-extra@test.invalid' loop
    execute 'reset role';
    perform pg_temp.act(u.p);   -- authenticated role + claims: the real RLS path
    select coalesce(array_agg(id), '{}') into ids from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%';
    execute 'reset role';
    insert into pg_temp.seen select u.nm, unnest(ids);
  end loop;
  execute 'reset role';
end $$;
reset role;
select is((select count(*)::int from pg_temp.matrix m where m.old_v is distinct from exists (select 1 from pg_temp.seen s where s.who = m.who and s.task_id = m.task_id)), 0, 'the tasks_select policy shows exactly the rows the old per-row decision showed, for every user x task');
select ok((select count(*) from pg_temp.seen) between 10 and 55, 'the policy comparison is not trivial');

-- 3. Real RLS through the table: row counts as the authenticated role -------------------------
select pg_temp.act('00000000-0000-4000-8000-000000100002');
select is((select count(*)::int from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%'), 4, 'Ann reads 4 tasks through RLS (individual, all-team, anyone, opening)');
select pg_temp.act('00000000-0000-4000-8000-000000100001');
select is((select count(*)::int from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%'), 4, 'Mona reads the 4 tasks of location A through RLS');

-- 4. Independent-review additions -------------------------------------------------------------
-- 4a. Inactive / archived location: hidden under the old path, must stay hidden under the new.
select pg_temp.act('00000000-0000-4000-8000-000000100001');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100031'), 4, 'baseline: Mona sees the 4 tasks of A');
reset role; update public.locations set active=false where id='00000000-0000-4000-8000-000000100031';
select pg_temp.act('00000000-0000-4000-8000-000000100001');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100031'), 0, 'an inactive location hides its tasks from a manager');
select pg_temp.act('00000000-0000-4000-8000-000000100008');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100031'), 0, 'an inactive location hides its tasks from the overall owner');
reset role;
select is(pg_temp.old_can_view('00000000-0000-4000-8000-000000100101'), false, 'the old path also hid the inactive location (no regression)');
reset role; update public.locations set active=false, archived_at=now() where id='00000000-0000-4000-8000-000000100031';
select pg_temp.act('00000000-0000-4000-8000-000000100008');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100031'), 0, 'an archived location hides its tasks from the overall owner');
reset role; update public.locations set archived_at=null, active=true where id='00000000-0000-4000-8000-000000100031';

-- 4b. Expired session and another user's session id.
reset role; update auth.sessions set not_after = now() - interval '1 minute' where id='00000000-0000-4000-8000-000000100001';
select pg_temp.act('00000000-0000-4000-8000-000000100001');
select is((select count(*)::int from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%'), 0, 'an expired session sees nothing');
reset role; update auth.sessions set not_after = null where id='00000000-0000-4000-8000-000000100001';
reset role; set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000100001',true);
select set_config('request.jwt.claims',json_build_object('session_id','00000000-0000-4000-8000-000000100002')::text,true);
select is((select count(*)::int from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%'), 0, 'another user''s session id grants nothing');

-- 4c. Overall manager / assistant_manager with NO membership (the overall_roles-only candidate route).
reset role;
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000100013','t100-ovm@test.invalid'),('00000000-0000-4000-8000-000000100014','t100-ova@test.invalid');
insert into auth.sessions(id,user_id,created_at,updated_at) values ('00000000-0000-4000-8000-000000100013','00000000-0000-4000-8000-000000100013',now(),now()),('00000000-0000-4000-8000-000000100014','00000000-0000-4000-8000-000000100014',now(),now());
insert into public.profiles(id,display_name) values ('00000000-0000-4000-8000-000000100013','ovm'),('00000000-0000-4000-8000-000000100014','ova');
insert into public.overall_roles(profile_id,role) values ('00000000-0000-4000-8000-000000100013','manager'),('00000000-0000-4000-8000-000000100014','assistant_manager');
select pg_temp.act('00000000-0000-4000-8000-000000100013');
select is((select count(*)::int from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%'), 6, 'an overall manager without membership sees every active location across organizations');
select pg_temp.act('00000000-0000-4000-8000-000000100014');
select is((select count(*)::int from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%'), 6, 'an overall assistant manager (level 2) sees every active location');

-- 4d. Helper ACLs, hardening and direct invocation.
reset role;
select ok(has_function_privilege('authenticated','private.tasks_caller_levels()','execute'), 'tasks_caller_levels: authenticated may execute');
select ok(not has_function_privilege('anon','private.tasks_caller_levels()','execute'), 'tasks_caller_levels: anon may not');
select ok(has_function_privilege('authenticated','private.tasks_caller_assigned(uuid)','execute'), 'tasks_caller_assigned: authenticated may execute');
select ok(not has_function_privilege('anon','private.tasks_caller_assigned(uuid)','execute'), 'tasks_caller_assigned: anon may not');
select ok(not has_function_privilege('authenticated','private.tasks_is_assignee(uuid)','execute'), 'tasks_is_assignee stays unexposed (0026 protection)');
select ok((select bool_and(prosecdef and proconfig @> array['search_path=""']) from pg_proc where oid in ('private.tasks_caller_levels()'::regprocedure,'private.tasks_caller_assigned(uuid)'::regprocedure)), 'both helpers are SECURITY DEFINER with a pinned empty search_path');
select pg_temp.act('00000000-0000-4000-8000-000000100002');
select is((select count(*)::int from private.tasks_caller_levels() where lvl>=2), 0, 'staff has no manager-level rows');
select is((select count(*)::int from private.tasks_caller_levels() where location_id='00000000-0000-4000-8000-000000100033'), 0, 'Ann has no row for another organization''s location');
select is(private.tasks_caller_assigned('00000000-0000-4000-8000-000000100101'), true, 'the caller sees their own assignment');
select is(private.tasks_caller_assigned('00000000-0000-4000-8000-000000100105'), false, 'it does not reveal someone else''s assignment');
select pg_temp.act('00000000-0000-4000-8000-000000100009');
select is((select count(*)::int from private.tasks_caller_levels()), 0, 'no live session: no levels');

-- 5. Pre-apply gap closure: task states, revocation, module enforcement, compatibility fallback.
-- The policy never reads status or recurrence columns, so this proves it empirically.
-- 5a. Completed and cancelled tasks are decided exactly like open ones.
reset role;
update public.tasks set status='completed', completed_at=now(), completed_by='00000000-0000-4000-8000-000000100002' where id in ('00000000-0000-4000-8000-000000100101','00000000-0000-4000-8000-000000100105');
update public.tasks set status='cancelled', cancelled_at=now(), cancelled_by='00000000-0000-4000-8000-000000100001' where id='00000000-0000-4000-8000-000000100103';
create temp table seen5(who text, task_id uuid);
do $$
declare u text; ids uuid[];
begin
  foreach u in array array['02','01','04'] loop
    execute 'reset role';
    perform pg_temp.act('00000000-0000-4000-8000-0000001000'||u);
    select coalesce(array_agg(id),'{}') into ids from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%';
    execute 'reset role';
    insert into seen5 select u, unnest(ids);
  end loop;
end $$;
reset role;
select is((select count(*)::int from public.tasks t where t.id::text like '00000000-0000-4000-8000-0000001001%' and (select count(*) from seen5 s where s.who='02' and s.task_id=t.id) <> 0 and not exists (select 1 from pg_temp.matrix m where m.who='ann' and m.task_id=t.id and m.old_v)), 0, 'completed/cancelled states: Ann sees nothing the old path denied');
select is((select count(*)::int from pg_temp.matrix m where m.who in ('ann','mona','cal') and m.old_v and not exists (select 1 from seen5 s where s.task_id=m.task_id and s.who = case m.who when 'ann' then '02' when 'mona' then '01' else '04' end)), 0, 'completed/cancelled states: nothing the old path allowed is lost (Ann, Mona, Cal)');

-- 5b. Revoked membership: access ends immediately.
reset role; update public.memberships set active=false where profile_id='00000000-0000-4000-8000-000000100002';
select pg_temp.act('00000000-0000-4000-8000-000000100002');
select is((select count(*)::int from public.tasks where id::text like '00000000-0000-4000-8000-0000001001%'), 0, 'a revoked membership sees no tasks');
reset role; select pg_temp.act('00000000-0000-4000-8000-000000100002'); reset role;
select is(pg_temp.old_can_view('00000000-0000-4000-8000-000000100102'), false, 'the old path also denied the revoked member');
reset role; update public.memberships set active=true where profile_id='00000000-0000-4000-8000-000000100002';

-- 5c. Module enforcement: the RESTRICTIVE policy still ANDs with the new permissive policy.
alter table public.module_enforcement_settings disable trigger user;
update public.module_enforcement_settings set mode='active', activated_at=now(), activation_reference='t100' where singleton;
select pg_temp.act('00000000-0000-4000-8000-000000100001');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100031'), 0, 'enforcement active and no Tasks module config: the restrictive policy hides the location');
reset role;
insert into public.location_module_configs(location_id,module_key,is_enabled) values ('00000000-0000-4000-8000-000000100031','tasks',true);
select pg_temp.act('00000000-0000-4000-8000-000000100001');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100031'), 4, 'with the Tasks module enabled the manager sees the location again (completed/cancelled rows included)');
reset role;
update public.location_module_configs set is_enabled=false where location_id='00000000-0000-4000-8000-000000100031' and module_key='tasks';
select pg_temp.act('00000000-0000-4000-8000-000000100001');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100031'), 0, 'a Disabled Tasks module hides the location again');
reset role;
update public.module_enforcement_settings set mode='staged', activated_at=null, activation_reference=null where singleton;
alter table public.module_enforcement_settings enable trigger user;

-- 5d. Single-location compatibility fallback: an org with NO location_memberships rows.
insert into auth.users(id,email) values ('00000000-0000-4000-8000-000000100015','t100-fo@test.invalid'),('00000000-0000-4000-8000-000000100016','t100-fs@test.invalid');
insert into auth.sessions(id,user_id,created_at,updated_at) values ('00000000-0000-4000-8000-000000100015','00000000-0000-4000-8000-000000100015',now(),now()),('00000000-0000-4000-8000-000000100016','00000000-0000-4000-8000-000000100016',now(),now());
insert into public.profiles(id,display_name) values ('00000000-0000-4000-8000-000000100015','fo'),('00000000-0000-4000-8000-000000100016','fs');
insert into public.organizations(id,name,slug,created_by) values ('00000000-0000-4000-8000-000000100022','T100 solo','t100-solo','00000000-0000-4000-8000-000000100015');
insert into public.locations(id,organization_id,name,time_zone) values ('00000000-0000-4000-8000-000000100034','00000000-0000-4000-8000-000000100022','D','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('00000000-0000-4000-8000-000000100022','00000000-0000-4000-8000-000000100015',array['owner']::public.app_role[]),
 ('00000000-0000-4000-8000-000000100022','00000000-0000-4000-8000-000000100016',array['server']::public.app_role[]);
insert into public.tasks(id,organization_id,location_id,kind,title,assignment_mode,created_by) values
 ('00000000-0000-4000-8000-000000100107','00000000-0000-4000-8000-000000100022','00000000-0000-4000-8000-000000100034','task','D individual assigned','individual','00000000-0000-4000-8000-000000100015'),
 ('00000000-0000-4000-8000-000000100108','00000000-0000-4000-8000-000000100022','00000000-0000-4000-8000-000000100034','task','D individual other','individual','00000000-0000-4000-8000-000000100015');
insert into public.task_assignments(task_id,profile_id,organization_id,assigned_by) values ('00000000-0000-4000-8000-000000100107','00000000-0000-4000-8000-000000100016','00000000-0000-4000-8000-000000100022','00000000-0000-4000-8000-000000100015');
select pg_temp.act('00000000-0000-4000-8000-000000100015');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100034'), 2, 'fallback: the membership owner (no location_memberships rows) sees both tasks');
select pg_temp.act('00000000-0000-4000-8000-000000100016');
select is((select count(*)::int from public.tasks where location_id='00000000-0000-4000-8000-000000100034'), 1, 'fallback: the server sees only the task assigned to them');
reset role;
select pg_temp.act('00000000-0000-4000-8000-000000100016'); reset role;
select is(pg_temp.old_can_view('00000000-0000-4000-8000-000000100107'), true, 'the old path allowed the assigned server');
select is(pg_temp.old_can_view('00000000-0000-4000-8000-000000100108'), false, 'the old path denied the unassigned task to the server');

select * from finish();
rollback;
