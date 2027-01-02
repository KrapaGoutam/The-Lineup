-- F1 data: set the Monk's floor descriptor (walls, bar counter, table forms).
-- Replace __LOCATION_ID__ with the explicit location uuid. One statement, idempotent.
-- Validated by private.floor_descriptor_valid via the locations guard trigger;
-- every table label must exist at THIS location (the RPC's scope rule, repeated here
-- because this runs outside a user session).
do $$
declare
  v_loc uuid := '__LOCATION_ID__';
  v_desc jsonb := '{"version":1,"outline":[{"x":0,"y":0},{"x":63,"y":0},{"x":63,"y":45},{"x":21,"y":45},{"x":21,"y":100},{"x":0,"y":100}],"counters":[{"x":14.6,"y":53.6,"w":3.2,"h":35.8}],"tableForms":{"T15":"booth","T16":"booth","T17":"booth","T18":"booth","T19":"booth","T14":"four_top","T13":"four_top","T12":"four_top","T11":"four_top","T10":"four_top","T9":"four_top","T6":"booth","T7":"booth","T8":"booth","T5":"booth","T4":"booth","T3":"booth","T2":"booth","T1":"booth","B1":"stool","B2":"stool","B3":"stool","B4":"stool","B5":"stool","B6":"stool","B7":"stool","B8":"stool"}}'::jsonb;
  v_org uuid;
  v_before jsonb;
  v_bad text;
begin
  select organization_id, floor_descriptor into v_org, v_before from public.locations where id = v_loc;
  if v_org is null then raise exception 'Location % does not exist', v_loc; end if;
  select k into v_bad from jsonb_object_keys(v_desc -> 'tableForms') k
  where not exists (select 1 from public.dining_tables t where t.location_id = v_loc and t.label = k) limit 1;
  if v_bad is not null then raise exception 'Table % does not exist at this location', v_bad; end if;
  if v_before is not distinct from v_desc then
    raise notice 'already applied';
    return;
  end if;
  update public.locations set floor_descriptor = v_desc where id = v_loc;
  insert into public.audit_events (organization_id, location_id, actor_profile_id, action, entity_type, entity_id, before_state, after_state)
  values (v_org, v_loc, null, 'location_floor_descriptor_set', 'location', v_loc::text,
          jsonb_build_object('floor_descriptor', v_before), jsonb_build_object('floor_descriptor', v_desc));
end
$$;
