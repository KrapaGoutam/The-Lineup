import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { localDbContainer } from "./support/db-container";

/**
 * V2.0.16 D1 + F1 data-operation rehearsal against the DISPOSABLE local stack.
 * Everything runs in ONE transaction that is rolled back, so the local database
 * is left exactly as it was. The SQL under test is the real operator script,
 * read from supabase/data-ops/v2-0-16-monks-floor, not a copy.
 */
const dir = path.resolve(
  process.cwd(),
  "supabase/data-ops/v2-0-16-monks-floor",
);
const read = (f: string) => readFileSync(path.join(dir, f), "utf8");
const rows: { label: string; old: number[]; new: number[] }[] = JSON.parse(
  read("coordinates.json"),
);

const LOC_A = "00000000-0000-4000-8000-0000d1000a01";
const LOC_B = "00000000-0000-4000-8000-0000d1000b01";
const ORG_A = "00000000-0000-4000-8000-0000d1000a00";
const ORG_B = "00000000-0000-4000-8000-0000d1000b00";
const USR = "00000000-0000-4000-8000-0000d1000c00";

const lit = (sql: string, id: string) =>
  `$op$${sql.replaceAll("__LOCATION_ID__", id)}$op$`;

function script(): string {
  const tableValues = (loc: string, org: string, area: number) =>
    rows
      .map(
        (r, i) =>
          `('${org}','${loc}',${area},'${r.label}',4,${i + 1},${r.old[0]},${r.old[1]})`,
      )
      .join(",\n");
  return `
begin;
create function pg_temp.try(p text) returns text language plpgsql as $f$
begin execute p; return 'ok'; exception when others then return sqlerrm; end $f$;
create function pg_temp.assert(c boolean, m text) returns void language plpgsql as $f$
begin if not coalesce(c,false) then raise exception 'ASSERT FAILED: %', m; end if; end $f$;
-- digest of every column EXCEPT the two coordinates (identity must never move)
create function pg_temp.ident(loc uuid) returns text language sql as $f$
  select md5(coalesce(string_agg(concat_ws('|',id,organization_id,location_id,dining_area_id,label,seat_count,sequence,combinable_group,active,created_at), ',' order by id),'')) from public.dining_tables where location_id = loc $f$;
create function pg_temp.pos(loc uuid) returns text language sql as $f$
  select md5(coalesce(string_agg(concat_ws('|',id,label,position_x,position_y), ',' order by id),'')) from public.dining_tables where location_id = loc $f$;
create function pg_temp.hist(loc uuid) returns text language sql as $f$
  select md5(coalesce(string_agg(t::text, ',' order by t.id),'')) from public.section_assignments t where location_id = loc $f$;

insert into auth.users(id,email) values ('${USR}','d1-rehearsal@test.invalid');
insert into public.profiles(id,display_name) values ('${USR}','d1');
insert into public.organizations(id,name,slug,created_by) values
 ('${ORG_A}','D1 A','d1-a','${USR}'),('${ORG_B}','D1 B','d1-b','${USR}');
insert into public.locations(id,organization_id,name,time_zone) values
 ('${LOC_A}','${ORG_A}','A','America/Chicago'),('${LOC_B}','${ORG_B}','B','America/Chicago');
insert into public.memberships(organization_id,profile_id,roles) values
 ('${ORG_A}','${USR}',array['server']::public.app_role[]);
insert into public.dining_areas(id,organization_id,location_id,name) overriding system value values
 (940001,'${ORG_A}','${LOC_A}','Main'),(940002,'${ORG_B}','${LOC_B}','Main');
insert into public.dining_tables(organization_id,location_id,dining_area_id,label,seat_count,sequence,position_x,position_y) values
${tableValues(LOC_A, ORG_A, 940001)},
${tableValues(LOC_B, ORG_B, 940002)};
insert into public.service_sessions(id,organization_id,location_id,service_date,meal_period,status) overriding system value
 values (940001,'${ORG_A}','${LOC_A}',current_date,'service','active');
insert into public.section_assignments(organization_id,service_session_id,dining_table_id,server_profile_id,location_id)
 select '${ORG_A}',940001,t.id,null,'${LOC_A}' from public.dining_tables t where t.location_id='${LOC_A}' and t.label='T1';

create temp table ev(k text, v text);
insert into ev values
 ('ident_a', pg_temp.ident('${LOC_A}')), ('pos_a_before', pg_temp.pos('${LOC_A}')),
 ('pos_b_before', pg_temp.pos('${LOC_B}')), ('hist_a', pg_temp.hist('${LOC_A}'));

-- 1. a drifted row fails atomically (nothing changes)
update public.dining_tables set position_x = 99 where location_id='${LOC_A}' and label='T3';
select pg_temp.assert(pg_temp.try(${lit(read("apply-coordinates.sql"), LOC_A)}) like 'Expected to update exactly 27%', 'drifted row is refused');
select pg_temp.assert((select count(*) from public.dining_tables where location_id='${LOC_A}' and position_x = 8 and label in ('T1','T2','T4','T5')) = 4, 'a refused apply changed nothing');
update public.dining_tables set position_x = 8 where location_id='${LOC_A}' and label='T3';
select pg_temp.assert(pg_temp.pos('${LOC_A}') = (select v from ev where k='pos_a_before'), 'restored fixture equals the recorded before-state');

-- 2. the real apply: exactly 27 rows move, identity and history do not
select pg_temp.assert(pg_temp.try(${lit(read("apply-coordinates.sql"), LOC_A)}) = 'ok', 'apply succeeds');
select pg_temp.assert((select count(*) from public.dining_tables t join (values ${rows
    .map((r) => `('${r.label}',${r.new[0]},${r.new[1]})`)
    .join(
      ",",
    )}) v(l,x,y) on v.l=t.label where t.location_id='${LOC_A}' and t.position_x=v.x and t.position_y=v.y) = 27, 'all 27 tables are at their new coordinates');
select pg_temp.assert(pg_temp.ident('${LOC_A}') = (select v from ev where k='ident_a'), 'table identity columns are byte-identical');
select pg_temp.assert(pg_temp.hist('${LOC_A}') = (select v from ev where k='hist_a'), 'assignments are untouched');
select pg_temp.assert(pg_temp.pos('${LOC_B}') = (select v from ev where k='pos_b_before'), 'a second organization with the same 27 labels is unchanged (tenant scope)');

-- 3. idempotent
select pg_temp.assert(pg_temp.try(${lit(read("apply-coordinates.sql"), LOC_A)}) = 'ok', 'second run is a no-op');

-- 4. inverse restores byte-identical old values
select pg_temp.assert(pg_temp.try(${lit(read("inverse-coordinates.sql"), LOC_A)}) = 'ok', 'inverse succeeds');
select pg_temp.assert(pg_temp.pos('${LOC_A}') = (select v from ev where k='pos_a_before'), 'inverse restores the exact recorded before-state');
select pg_temp.assert(pg_temp.ident('${LOC_A}') = (select v from ev where k='ident_a'), 'identity still identical after the inverse');

-- 5. an unknown location is refused, a wrong location changes nothing
select pg_temp.assert(pg_temp.try(${lit(read("apply-coordinates.sql"), "00000000-0000-4000-8000-0000d1000fff")}) like 'Location % does not exist', 'unknown location refused');

-- 6. descriptor data: applies, is audited, is scoped, is idempotent, inverts
select pg_temp.assert(pg_temp.try(${lit(read("apply-descriptor.sql"), LOC_A)}) = 'ok', 'descriptor applies');
select pg_temp.assert((select floor_descriptor -> 'tableForms' ->> 'T9' from public.locations where id='${LOC_A}') = 'four_top', 'descriptor stored');
select pg_temp.assert((select count(*) from public.audit_events where location_id='${LOC_A}' and action='location_floor_descriptor_set') = 1, 'one audit event');
select pg_temp.assert((select floor_descriptor from public.locations where id='${LOC_B}') is null, 'the other location has no descriptor');
select pg_temp.assert(pg_temp.try(${lit(read("apply-descriptor.sql"), LOC_A)}) = 'ok', 'descriptor re-apply is a no-op');
select pg_temp.assert((select count(*) from public.audit_events where location_id='${LOC_A}' and action='location_floor_descriptor_set') = 1, 'the repeat wrote no second audit event');
select pg_temp.assert(pg_temp.try(${lit(read("apply-descriptor.sql"), LOC_B)}) = 'ok', 'descriptor applies to a second location with the same labels');
select pg_temp.assert(pg_temp.try(${lit(read("inverse-descriptor.sql"), LOC_B)}) = 'ok', 'inverse for the second location');
select pg_temp.assert(pg_temp.try(${lit(read("inverse-descriptor.sql"), LOC_A)}) = 'ok', 'descriptor inverse');
select pg_temp.assert((select floor_descriptor from public.locations where id='${LOC_A}') is null, 'cleared');
select pg_temp.assert(pg_temp.pos('${LOC_A}') = (select v from ev where k='pos_a_before'), 'descriptor operations never touch coordinates');
-- a descriptor naming a table that the location does not have is refused
delete from public.dining_tables where location_id='${LOC_B}' and label='B1';
select pg_temp.assert(pg_temp.try(${lit(read("apply-descriptor.sql"), LOC_B)}) like 'Table B1 does not exist%', 'unscoped label refused');
select 'REHEARSAL-OK';
rollback;
`;
}

describe("V2.0.16 D1/F1 floor data operations (local rehearsal)", () => {
  it("apply, idempotency, atomic refusal, tenant scope, audit and byte-identical inverse", () => {
    const out = execFileSync(
      "docker",
      [
        "exec",
        "-i",
        localDbContainer(),
        "psql",
        "-U",
        "postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-tA",
      ],
      { input: script(), encoding: "utf8" },
    );
    expect(out).toContain("REHEARSAL-OK");
  });
});
