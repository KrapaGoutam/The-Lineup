-- F1 data inverse: clear the floor descriptor (back to derived geometry).
do $$
declare
  v_loc uuid := '__LOCATION_ID__';
  v_org uuid;
  v_before jsonb;
begin
  select organization_id, floor_descriptor into v_org, v_before from public.locations where id = v_loc;
  if v_org is null then raise exception 'Location % does not exist', v_loc; end if;
  if v_before is null then raise notice 'already clear'; return; end if;
  update public.locations set floor_descriptor = null where id = v_loc;
  insert into public.audit_events (organization_id, location_id, actor_profile_id, action, entity_type, entity_id, before_state, after_state)
  values (v_org, v_loc, null, 'location_floor_descriptor_set', 'location', v_loc::text,
          jsonb_build_object('floor_descriptor', v_before), jsonb_build_object('floor_descriptor', null));
end
$$;
