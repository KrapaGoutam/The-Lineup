begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

-- V2.0.16 FINANCE-01. Cast: Mo = general manager (org-wide), Lea = location manager at A1 only,
-- Sam = server, Otto = owner of another organization. P1 (A1), P2 (A2), P3 (organization-wide).
create function pg_temp.act(p text) returns void language plpgsql as $f$
begin
  execute 'reset role';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', p, true);
  perform set_config('request.jwt.claims', json_build_object('session_id', p)::text, true);
end $f$;
create function pg_temp.msg(p_sql text) returns text language plpgsql as $f$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $f$;

insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000102001','t102-mo@test.invalid'),
 ('00000000-0000-4000-8000-000000102002','t102-lea@test.invalid'),
 ('00000000-0000-4000-8000-000000102003','t102-sam@test.invalid'),
 ('00000000-0000-4000-8000-000000102004','t102-otto@test.invalid');
insert into auth.sessions(id,user_id,created_at,updated_at) select id,id,now(),now() from auth.users where email like 't102-%';
insert into public.profiles(id,display_name) select id,split_part(split_part(email,'-',2),'@',1) from auth.users where email like 't102-%';
insert into public.organizations(id,name,slug,created_by) values
 ('00000000-0000-4000-8000-000000102010','T102 A','t102-a','00000000-0000-4000-8000-000000102001'),
 ('00000000-0000-4000-8000-000000102011','T102 B','t102-b','00000000-0000-4000-8000-000000102004');
insert into public.locations(id,organization_id,name,time_zone) values
 ('00000000-0000-4000-8000-000000102021','00000000-0000-4000-8000-000000102010','A1','America/Chicago'),
 ('00000000-0000-4000-8000-000000102022','00000000-0000-4000-8000-000000102010','A2','America/Chicago'),
 ('00000000-0000-4000-8000-000000102023','00000000-0000-4000-8000-000000102011','B1','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('00000000-0000-4000-8000-000000102010','00000000-0000-4000-8000-000000102001',array['general_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000102010','00000000-0000-4000-8000-000000102002',array['shift_manager']::public.app_role[]),
 ('00000000-0000-4000-8000-000000102010','00000000-0000-4000-8000-000000102003',array['server']::public.app_role[]),
 ('00000000-0000-4000-8000-000000102011','00000000-0000-4000-8000-000000102004',array['owner']::public.app_role[]);
insert into public.location_memberships(location_id,profile_id,role) values
 ('00000000-0000-4000-8000-000000102021','00000000-0000-4000-8000-000000102002','manager'),
 ('00000000-0000-4000-8000-000000102021','00000000-0000-4000-8000-000000102003','staff');
insert into public.payroll_periods(id,organization_id,location_id,neon_user_id,period_month,hours_snapshot,rate_cents_snapshot,gross_cents,generated_by) overriding system value values
 (9201,'00000000-0000-4000-8000-000000102010','00000000-0000-4000-8000-000000102021',501,'2027-01-01',100,1500,150000,'00000000-0000-4000-8000-000000102001'),
 (9202,'00000000-0000-4000-8000-000000102010','00000000-0000-4000-8000-000000102022',502,'2027-01-01',10,1500,15000,'00000000-0000-4000-8000-000000102001'),
 (9203,'00000000-0000-4000-8000-000000102010',null,503,'2027-01-01',10,1500,15000,'00000000-0000-4000-8000-000000102001');

-- ---------------------------------------------------------------- lock / unlock
select pg_temp.act('00000000-0000-4000-8000-000000102003');
select is(pg_temp.msg($$select public.payroll_period_lock(9201)$$), 'That payroll period could not be found.', 'a server cannot lock (same answer as a missing period)');
select pg_temp.act('00000000-0000-4000-8000-000000102004');
select is(pg_temp.msg($$select public.payroll_period_lock(9201)$$), 'That payroll period could not be found.', 'another organization cannot lock');
select pg_temp.act('00000000-0000-4000-8000-000000102002');
select is(pg_temp.msg($$select public.payroll_period_lock(9202)$$), 'That payroll period could not be found.', 'a location manager cannot lock another location''s period');
select is(pg_temp.msg($$select public.payroll_period_lock(99999)$$), 'That payroll period could not be found.', 'a missing period gives the identical answer');
select is(pg_temp.msg($$select public.payroll_period_lock(9201)$$), 'ok', 'the location manager locks their own period');
select is(pg_temp.msg($$select public.payroll_period_lock(9201)$$), 'This payroll period is already locked.', 'locking twice is refused');
reset role;
select is((select status || ':' || (locked_by = '00000000-0000-4000-8000-000000102002')::text from public.payroll_periods where id=9201), 'locked:true', 'locked by the actor from the session, not an argument');
select is((select count(*)::int from public.audit_events where action='payroll_period_locked' and entity_id='9201' and location_id='00000000-0000-4000-8000-000000102021' and actor_profile_id='00000000-0000-4000-8000-000000102002'), 1, 'one audit event with actor and location');
select pg_temp.act('00000000-0000-4000-8000-000000102002');
select is(pg_temp.msg($$select public.payroll_period_unlock(9201, 'ab')$$), 'A reason of 3 to 500 characters is required to unlock a period.', 'unlock needs a reason');
select is(pg_temp.msg($$select public.payroll_period_unlock(9201, 'Hours were wrong')$$), 'ok', 'unlock with a reason');
select is(pg_temp.msg($$select public.payroll_period_unlock(9201, 'Again please')$$), 'This payroll period isn''t locked.', 'unlocking an unlocked period is refused');
reset role;
select is((select reason from public.audit_events where action='payroll_period_unlocked' and entity_id='9201'), 'Hours were wrong', 'the unlock reason is audited');

-- ---------------------------------------------------------------- payments
select pg_temp.act('00000000-0000-4000-8000-000000102001');
select is(pg_temp.msg($$select public.payroll_payment_record(9201, 0, '2027-01-05')$$), 'Enter an amount greater than zero.', 'zero payment is refused');
select is(pg_temp.msg($$select public.payroll_payment_record(9201, 40000, '2027-01-05', 'first', '00000000-0000-4000-8000-0000001020a1')$$), 'ok', 'a payment is recorded');
select is(pg_temp.msg($$select public.payroll_payment_record(9201, 40000, '2027-01-05', 'first', '00000000-0000-4000-8000-0000001020a1')$$), 'ok', 'the same request key again is accepted');
reset role;
select is((select count(*)::int from public.payroll_payments where payroll_period_id=9201), 1, 'idempotent: still exactly one payment row');
select is((select count(*)::int from public.audit_events where action='payroll_payment_recorded' and entity_type='payroll_payment'), 1, 'idempotent: exactly one audit event');
select is((select status || ':' || amount_cents from public.payroll_payments where payroll_period_id=9201), 'draft:40000', 'draft, exact integer cents');
select pg_temp.act('00000000-0000-4000-8000-000000102002');
select is(pg_temp.msg($$select public.payroll_payment_record(9201, 1000, '2027-01-05', null, '00000000-0000-4000-8000-0000001020a1')$$), 'That request key was already used for a different operation.', 'another actor cannot reuse the key');
select is(pg_temp.msg($$select public.payroll_payment_record(9202, 1000, '2027-01-05')$$), 'That payroll period could not be found.', 'a location manager cannot pay into another location');
select pg_temp.act('00000000-0000-4000-8000-000000102001');
select is(pg_temp.msg($$select public.payroll_payment_edit_draft((select id from public.payroll_payments where payroll_period_id=9201), 45000, '2027-01-06', 'fixed')$$), 'ok', 'a draft is edited');
reset role;
select is((select amount_cents from public.payroll_payments where payroll_period_id=9201), 45000, 'edit stored');
select is((select after_state ->> 'amount_cents' from public.audit_events where action='payroll_payment_edited'), '45000', 'edit audited with before and after');
select pg_temp.act('00000000-0000-4000-8000-000000102004');
select is(pg_temp.msg($$select public.payroll_payment_edit_draft((select id from public.payroll_payments where payroll_period_id=9201), 1, '2027-01-06')$$), 'That payment could not be found.', 'another organization cannot edit (same answer as missing)');
select is(pg_temp.msg($$select public.payroll_payment_edit_draft(999999, 1, '2027-01-06')$$), 'That payment could not be found.', 'a missing payment answers identically');
select pg_temp.act('00000000-0000-4000-8000-000000102001');
select is(pg_temp.msg($$select public.payroll_payment_confirm((select id from public.payroll_payments where payroll_period_id=9201))$$), 'ok', 'a draft is confirmed');
select is(pg_temp.msg($$select public.payroll_payment_confirm((select id from public.payroll_payments where payroll_period_id=9201))$$), 'This payment is already confirmed.', 'double confirm is refused');
select is(pg_temp.msg($$select public.payroll_payment_edit_draft((select id from public.payroll_payments where payroll_period_id=9201), 1, '2027-01-06')$$), 'This payment is confirmed and can no longer be edited. Record a manual adjustment instead.', 'a confirmed payment cannot be edited');
select is(pg_temp.msg($$select public.payroll_payment_delete_draft((select id from public.payroll_payments where payroll_period_id=9201))$$), 'This payment is confirmed and can no longer be deleted. Record a manual adjustment instead.', 'nor deleted');
reset role;
select is((select confirmed_by::text from public.payroll_payments where payroll_period_id=9201), '00000000-0000-4000-8000-000000102001', 'confirmed by the session actor');
select is((select count(*)::int from public.audit_events where action='payroll_payment_confirmed'), 1, 'one confirm audit event');
select pg_temp.act('00000000-0000-4000-8000-000000102001');
select is(pg_temp.msg($$select public.unconfirm_payroll_payment((select id from public.payroll_payments where payroll_period_id=9201), 'entered wrong')$$), 'ok', 'the existing atomic unconfirm still works unchanged');
select is(pg_temp.msg($$select public.payroll_payment_delete_draft((select id from public.payroll_payments where payroll_period_id=9201))$$), 'ok', 'a draft is deleted');
reset role;
select is((select count(*)::int from public.payroll_payments where payroll_period_id=9201), 0, 'deleted');
select is((select count(*)::int from public.audit_events where action='payroll_payment_deleted'), 1, 'delete audited');

-- ---------------------------------------------------------------- adjustments
select pg_temp.act('00000000-0000-4000-8000-000000102001');
select is(pg_temp.msg($$select public.payroll_adjustment_record(9201, 0, 'no change')$$), 'An adjustment must be a nonzero amount.', 'zero adjustment refused');
select is(pg_temp.msg($$select public.payroll_adjustment_record(9201, 500, 'x')$$), 'Enter a reason (3 to 500 characters).', 'short reason refused');
select is(pg_temp.msg($$select public.payroll_adjustment_record(9201, -36000, 'Clawback of a wrong payment', '00000000-0000-4000-8000-0000001020b1')$$), 'ok', 'a signed adjustment is recorded');
select is(pg_temp.msg($$select public.payroll_adjustment_record(9201, -36000, 'Clawback of a wrong payment', '00000000-0000-4000-8000-0000001020b1')$$), 'ok', 'the repeat with the same key is accepted');
reset role;
select is((select count(*)::int from public.payroll_adjustments where payroll_period_id=9201), 1, 'idempotent adjustment: one row');
select is((select count(*)::int from public.audit_events where action='payroll_adjustment_recorded'), 1, 'idempotent adjustment: one audit event');
select is((select delta_cents from public.payroll_adjustments where payroll_period_id=9201), -36000, 'the sign is stored exactly as sent (negative increases what is owed)');

-- ---------------------------------------------------------------- atomicity: audit failure rolls the write back
create function public.t102_block_audit() returns trigger language plpgsql as $f$
begin
  if new.action in ('payroll_payment_confirmed','payroll_payment_recorded','payroll_payment_edited','payroll_payment_deleted','payroll_period_locked','payroll_period_unlocked','payroll_adjustment_recorded') then
    raise exception 'simulated audit failure';
  end if;
  return new;
end $f$;
create trigger t102_block_audit before insert on public.audit_events for each row execute function public.t102_block_audit();
reset role;
insert into public.payroll_payments(id,organization_id,payroll_period_id,amount_cents,payment_date,created_by) overriding system value
  values (9301,'00000000-0000-4000-8000-000000102010',9201,1000,'2027-01-07','00000000-0000-4000-8000-000000102001');
select pg_temp.act('00000000-0000-4000-8000-000000102001');
select ok(pg_temp.msg($$select public.payroll_payment_confirm(9301)$$) like '%simulated audit failure%', 'confirm fails when its audit row fails');
select ok(pg_temp.msg($$select public.payroll_payment_record(9201, 500, '2027-01-08')$$) like '%simulated audit failure%', 'record fails when its audit row fails');
select ok(pg_temp.msg($$select public.payroll_payment_edit_draft(9301, 2000, '2027-01-08')$$) like '%simulated audit failure%', 'edit fails when its audit row fails');
select ok(pg_temp.msg($$select public.payroll_payment_delete_draft(9301)$$) like '%simulated audit failure%', 'delete fails when its audit row fails');
select ok(pg_temp.msg($$select public.payroll_period_lock(9201)$$) like '%simulated audit failure%', 'lock fails when its audit row fails');
select ok(pg_temp.msg($$select public.payroll_adjustment_record(9201, 100, 'should not persist')$$) like '%simulated audit failure%', 'adjust fails when its audit row fails');
-- unlock: a locked period must stay locked (with its lock owner) when the unlock audit row fails
reset role;
update public.payroll_periods set status='locked', locked_at=now(), locked_by='00000000-0000-4000-8000-000000102001' where id=9201;
select pg_temp.act('00000000-0000-4000-8000-000000102001');
select ok(pg_temp.msg($$select public.payroll_period_unlock(9201, 'Hours were wrong')$$) like '%simulated audit failure%', 'unlock fails when its audit row fails');
reset role;
select is((select status || ':' || (locked_by is not null) from public.payroll_periods where id=9201), 'locked:true', 'nothing changed: the period is still locked after the failed unlock');
update public.payroll_periods set status='draft', locked_at=null, locked_by=null where id=9201;
reset role;
select is((select status || ':' || amount_cents from public.payroll_payments where id=9301), 'draft:1000', 'nothing changed: the payment is still the untouched draft');
select is(((select count(*) from public.payroll_payments where payroll_period_id=9201) || ':' || (select status from public.payroll_periods where id=9201) || ':' || (select count(*) from public.payroll_adjustments where payroll_period_id=9201)), '1:draft:1', 'no new payment, period still unlocked, no new adjustment (each write was rolled back with its audit)');

select * from finish();
rollback;
