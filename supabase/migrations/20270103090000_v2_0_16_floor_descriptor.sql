-- V2.0.16 F1: optional generic floor descriptor (additive, nullable).
--
-- One nullable jsonb on public.locations describes the room beyond what table
-- coordinates can: wall outline, counters, and per-table forms (booth, two_top,
-- four_top, stool, table). Absent (NULL) = the renderer derives the room from
-- coordinates exactly as before, so every existing location is unchanged.
--
-- Rules enforced here, not only in the app:
--   * structure is validated on every write (private.floor_descriptor_valid);
--   * client roles cannot write the column directly (it changes only through
--     public.location_floor_descriptor_set, which authorizes first, scopes
--     table labels to the location, and writes an audit event);
--   * no label, slug or organization is ever interpreted by the database.
--
-- Rollback: application rollback / clear descriptors with the RPC first
-- (set to NULL), then, only if no location holds a descriptor, drop the column
-- and the two functions. A populated column must be preserved, not dropped.

alter table public.locations
  add column if not exists floor_descriptor jsonb;

comment on column public.locations.floor_descriptor is
  'Optional versioned floor descriptor (outline, counters, tableForms). NULL = derive from table coordinates. Written only by location_floor_descriptor_set.';

create or replace function private.floor_descriptor_valid(d jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
  e jsonb;
  n numeric;
begin
  if d is null then return true; end if;
  if jsonb_typeof(d) <> 'object' then return false; end if;
  if octet_length(d::text) > 16384 then return false; end if;
  if (d ->> 'version') is distinct from '1' then return false; end if;
  -- only known keys
  for k in select jsonb_object_keys(d) loop
    if k not in ('version', 'outline', 'counters', 'tableForms') then
      return false;
    end if;
  end loop;

  if d ? 'outline' then
    if jsonb_typeof(d -> 'outline') <> 'array'
       or jsonb_array_length(d -> 'outline') not between 3 and 64 then
      return false;
    end if;
    for e in select * from jsonb_array_elements(d -> 'outline') loop
      if jsonb_typeof(e) <> 'object'
         or jsonb_typeof(e -> 'x') <> 'number'
         or jsonb_typeof(e -> 'y') <> 'number' then
        return false;
      end if;
      for k in select jsonb_object_keys(e) loop
        if k not in ('x', 'y') then return false; end if;
      end loop;
      if (e ->> 'x')::numeric not between -50 and 250
         or (e ->> 'y')::numeric not between -50 and 250 then
        return false;
      end if;
    end loop;
  end if;

  if d ? 'counters' then
    if jsonb_typeof(d -> 'counters') <> 'array'
       or jsonb_array_length(d -> 'counters') > 8 then
      return false;
    end if;
    for e in select * from jsonb_array_elements(d -> 'counters') loop
      if jsonb_typeof(e) <> 'object' then return false; end if;
      for k in select jsonb_object_keys(e) loop
        if k not in ('x', 'y', 'w', 'h') then return false; end if;
      end loop;
      for k in select unnest(array['x', 'y', 'w', 'h']) loop
        if jsonb_typeof(e -> k) <> 'number' then return false; end if;
        n := (e ->> k)::numeric;
        if k in ('w', 'h') then
          if n <= 0 or n > 250 then return false; end if;
        elsif n not between -50 and 250 then
          return false;
        end if;
      end loop;
    end loop;
  end if;

  if d ? 'tableForms' then
    if jsonb_typeof(d -> 'tableForms') <> 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(d -> 'tableForms')) > 200 then
      return false;
    end if;
    for k in select jsonb_object_keys(d -> 'tableForms') loop
      if length(k) not between 1 and 40 then return false; end if;
      if jsonb_typeof(d -> 'tableForms' -> k) <> 'string'
         or (d -> 'tableForms' ->> k) not in
            ('booth', 'two_top', 'four_top', 'stool', 'table') then
        return false;
      end if;
    end loop;
  end if;

  return true;
end;
$$;

revoke all on function private.floor_descriptor_valid(jsonb) from public, anon, authenticated;

create or replace function private.locations_guard_floor_descriptor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Nested on purpose: plpgsql resolves every name in one IF expression at plan time, and roles
  -- without USAGE on schema private (service_role) must still be able to write locations.
  if new.floor_descriptor is not null then
    if not private.floor_descriptor_valid(new.floor_descriptor) then
      raise exception 'Invalid floor descriptor' using errcode = '22023';
    end if;
  end if;
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if new.floor_descriptor is not null then
        raise exception 'The floor descriptor can only be set through public.location_floor_descriptor_set'
          using errcode = '42501';
      end if;
    elsif new.floor_descriptor is distinct from old.floor_descriptor then
      raise exception 'The floor descriptor can only be set through public.location_floor_descriptor_set'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.locations_guard_floor_descriptor() from public, anon, authenticated;

drop trigger if exists locations_guard_floor_descriptor on public.locations;
create trigger locations_guard_floor_descriptor
  before insert or update on public.locations
  for each row execute function private.locations_guard_floor_descriptor();

create or replace function public.location_floor_descriptor_set(
  p_location_id uuid,
  p_descriptor jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_loc public.locations;
  v_bad text;
begin
  if v_actor is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;

  select * into v_loc from public.locations where id = p_location_id;
  -- Authorize first, and answer identically for "missing" and "not yours".
  if v_loc.id is null or not (
    exists (
      select 1 from public.overall_roles
      where profile_id = v_actor and role in ('owner', 'manager')
    )
    or private.has_org_role(
      v_loc.organization_id,
      array['owner', 'general_manager']::public.app_role[]
    )
  ) then
    raise exception 'You do not have permission to change this floor.' using errcode = '42501';
  end if;

  if p_descriptor is not null then
    if not private.floor_descriptor_valid(p_descriptor) then
      raise exception 'Invalid floor descriptor' using errcode = '22023';
    end if;
    -- Location scope: every table label named must exist at THIS location.
    select k into v_bad
    from jsonb_object_keys(coalesce(p_descriptor -> 'tableForms', '{}'::jsonb)) k
    where not exists (
      select 1 from public.dining_tables t
      where t.location_id = p_location_id and t.label = k
    )
    limit 1;
    if v_bad is not null then
      raise exception 'Table % does not exist at this location', v_bad using errcode = '22023';
    end if;
  end if;

  if v_loc.floor_descriptor is not distinct from p_descriptor then
    return; -- idempotent: nothing to change, no audit noise
  end if;

  update public.locations
  set floor_descriptor = p_descriptor
  where id = p_location_id;

  insert into public.audit_events (
    organization_id, location_id, actor_profile_id, action, entity_type,
    entity_id, before_state, after_state
  ) values (
    v_loc.organization_id, v_loc.id, v_actor, 'location_floor_descriptor_set',
    'location', v_loc.id::text,
    jsonb_build_object('floor_descriptor', v_loc.floor_descriptor),
    jsonb_build_object('floor_descriptor', p_descriptor)
  );
end;
$$;

revoke all on function public.location_floor_descriptor_set(uuid, jsonb) from public, anon;
grant execute on function public.location_floor_descriptor_set(uuid, jsonb) to authenticated;
