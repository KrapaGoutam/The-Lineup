-- V2.0.14 Phase 1. The device and employee session models are unchanged.
create table public.kiosk_management_settings (
  location_id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  allow_managers boolean not null default false,
  revision bigint not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (location_id, organization_id) references public.locations(id, organization_id) on delete cascade
);

create table public.kiosk_management_sessions (
  token_hash text primary key check (length(token_hash) = 64),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  device_id uuid not null references public.kiosk_devices(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  home_location_id uuid not null,
  active_location_id uuid not null references public.locations(id) on delete cascade,
  authority text not null check (authority in ('owner', 'manager')),
  manager_revision bigint,
  expires_at timestamptz not null,
  absolute_expires_at timestamptz not null,
  revoked_at timestamptz,
  foreign key (home_location_id, organization_id) references public.locations(id, organization_id) on delete cascade,
  check (expires_at <= absolute_expires_at)
);
create index kiosk_management_sessions_device_idx on public.kiosk_management_sessions(device_id);
create index kiosk_management_sessions_profile_idx on public.kiosk_management_sessions(profile_id);
create index kiosk_management_sessions_expiry_idx on public.kiosk_management_sessions(absolute_expires_at);

alter table public.kiosk_management_settings enable row level security;
alter table public.kiosk_management_sessions enable row level security;
revoke all on public.kiosk_management_settings, public.kiosk_management_sessions from public, anon, authenticated, service_role;
grant select on public.kiosk_management_settings to authenticated;
create policy kiosk_management_settings_read on public.kiosk_management_settings
  for select to authenticated using (private.kiosk_can_manage_location(location_id));

-- Live authority for the already verified PIN identity. Only the trusted server
-- can call this function. Never derive authority from a browser claim.
create function public.kiosk_management_role(p_profile_id uuid, p_location_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.overall_roles r where r.profile_id = p_profile_id and r.role = 'owner')
      or exists (select 1 from public.memberships m where m.profile_id = p_profile_id and m.organization_id = l.organization_id and m.active and 'owner'::public.app_role = any(m.roles))
      then 'owner'
    when coalesce(s.allow_managers, false) and (
      exists (select 1 from public.overall_roles r where r.profile_id = p_profile_id and r.role = 'manager')
      or exists (select 1 from public.memberships m where m.profile_id = p_profile_id and m.organization_id = l.organization_id and m.active and (
        'general_manager'::public.app_role = any(m.roles)
        or exists (select 1 from public.location_memberships lm where lm.profile_id = p_profile_id and lm.location_id = l.id and lm.active and lm.role = 'manager')
      ))) then 'manager'
    else null end
  from public.locations l
  join auth.users u on u.id = p_profile_id and (u.banned_until is null or u.banned_until <= now())
  left join public.kiosk_management_settings s on s.location_id = l.id
  where l.id = p_location_id and l.active and l.archived_at is null;
$$;
revoke all on function public.kiosk_management_role(uuid, uuid) from public, anon, authenticated;
grant execute on function public.kiosk_management_role(uuid, uuid) to service_role;

-- The caller supplies a profile only at creation, after canonical PIN verification.
-- Subsequent operations resolve the actor exclusively from the opaque session.
create function public.kiosk_management_start(p_profile_id uuid, p_device_hash text, p_token_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  d public.kiosk_devices%rowtype;
  v_role text;
  v_revision bigint;
begin
  select * into d from public.kiosk_devices where device_token_hash = p_device_hash and status = 'active' for update;
  if not found or not exists (select 1 from public.locations l where l.id = d.location_id and l.organization_id = d.organization_id and l.attendance_mode = 'internal_the_lineup') then return false; end if;
  select revision into v_revision from public.kiosk_management_settings where location_id = d.location_id;
  v_role := public.kiosk_management_role(p_profile_id, d.location_id);
  if v_role is null then return false; end if;
  -- One management session per physical kiosk. Expired rows are removed on sign-in.
  delete from public.kiosk_management_sessions where device_id = d.id and absolute_expires_at <= now();
  update public.kiosk_management_sessions set revoked_at = now() where device_id = d.id and revoked_at is null;
  insert into public.kiosk_management_sessions(token_hash, profile_id, device_id, organization_id, home_location_id, active_location_id, authority, manager_revision, expires_at, absolute_expires_at)
    values (p_token_hash, p_profile_id, d.id, d.organization_id, d.location_id, d.location_id, v_role, v_revision, now() + interval '10 minutes', now() + interval '60 minutes');
  return true;
end;
$$;
revoke all on function public.kiosk_management_start(uuid, text, text) from public, anon, authenticated;
grant execute on function public.kiosk_management_start(uuid, text, text) to service_role;

-- All session operations share this guard and transaction. Status is read-only
-- with respect to idle time. A settings revision invalidates past manager sessions
-- even when managers are subsequently enabled again.
create function public.kiosk_management_command(p_token_hash text, p_device_hash text, p_command text, p_location_id uuid default null, p_allow_managers boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.kiosk_management_sessions%rowtype;
  d public.kiosk_devices%rowtype;
  l public.locations%rowtype;
  v_role text;
  v_revision bigint;
  v_previous boolean;
  v_options jsonb := '[]'::jsonb;
begin
  select * into d from public.kiosk_devices where device_token_hash = p_device_hash and status = 'active' for update;
  if not found then return null; end if;
  select * into s from public.kiosk_management_sessions where token_hash = p_token_hash and device_id = d.id for update;
  if not found then return null; end if;
  if p_command = 'logout' then
    update public.kiosk_management_sessions set revoked_at = now() where token_hash = s.token_hash;
    return '{}'::jsonb;
  end if;
  v_role := public.kiosk_management_role(s.profile_id, s.home_location_id);
  select revision into v_revision from public.kiosk_management_settings where location_id = s.home_location_id;
  if s.revoked_at is not null or s.expires_at <= now() or s.absolute_expires_at <= now()
    or d.organization_id <> s.organization_id or d.location_id <> s.home_location_id
    or not exists (select 1 from public.locations home where home.id = d.location_id and home.organization_id = d.organization_id and home.attendance_mode = 'internal_the_lineup')
    or v_role is distinct from s.authority
    or public.kiosk_management_role(s.profile_id, s.active_location_id) is distinct from s.authority
    or (s.authority = 'manager' and (s.active_location_id <> s.home_location_id or s.manager_revision is distinct from v_revision)) then
    update public.kiosk_management_sessions set revoked_at = now() where token_hash = s.token_hash and revoked_at is null;
    return null;
  end if;

  if p_command = 'switch' then
    if s.authority <> 'owner' or public.kiosk_management_role(s.profile_id, p_location_id) is distinct from 'owner' then return null; end if;
    s.active_location_id := p_location_id;
  elsif p_command = 'toggle' then
    if s.authority <> 'owner' or p_allow_managers is null or p_location_id is distinct from s.active_location_id then return null; end if;
    -- Serialize concurrent settings changes, including the first insert.
    perform 1 from public.locations where id = s.active_location_id for update;
    select allow_managers into v_previous from public.kiosk_management_settings where location_id = s.active_location_id;
    if coalesce(v_previous, false) is distinct from p_allow_managers then
      insert into public.kiosk_management_settings(location_id, organization_id, allow_managers, updated_by)
      select id, organization_id, p_allow_managers, s.profile_id from public.locations where id = s.active_location_id
      on conflict (location_id) do update set allow_managers = excluded.allow_managers, updated_by = excluded.updated_by, updated_at = now(), revision = public.kiosk_management_settings.revision + 1;
      insert into public.audit_events(organization_id, location_id, actor_profile_id, action, entity_type, entity_id, before_state, after_state)
      select organization_id, id, s.profile_id, 'kiosk_management_access_changed', 'kiosk_management_settings', id::text,
        jsonb_build_object('allow_managers', coalesce(v_previous, false)), jsonb_build_object('allow_managers', p_allow_managers)
      from public.locations where id = s.active_location_id;
    end if;
  elsif p_command not in ('status', 'continue') or p_command is null then
    return null;
  end if;

  if p_command <> 'status' then
    s.expires_at := least(now() + interval '10 minutes', s.absolute_expires_at);
    update public.kiosk_management_sessions set active_location_id = s.active_location_id, expires_at = s.expires_at where token_hash = s.token_hash;
  end if;
  select * into l from public.locations where id = s.active_location_id;
  if s.authority = 'owner' then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'organizationName', o.name) order by o.name, x.name, x.id), '[]'::jsonb) into v_options
    from public.locations x join public.organizations o on o.id = x.organization_id
    where public.kiosk_management_role(s.profile_id, x.id) = 'owner';
  end if;
  return jsonb_build_object('authority', s.authority, 'locationId', l.id, 'locationName', l.name,
    'organizationId', l.organization_id, 'organizationName', (select name from public.organizations where id = l.organization_id),
    'homeLocationName', (select name from public.locations where id = s.home_location_id),
    'allowManagers', coalesce((select allow_managers from public.kiosk_management_settings where location_id = l.id), false),
    'expiresAt', s.expires_at, 'absoluteExpiresAt', s.absolute_expires_at, 'workspaces', v_options);
end;
$$;
revoke all on function public.kiosk_management_command(text, text, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.kiosk_management_command(text, text, text, uuid, boolean) to service_role;
