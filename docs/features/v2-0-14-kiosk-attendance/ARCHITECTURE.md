# V2.0.14 Architecture contracts (Phase 1)

Status: **approved 2026-12-19; Phase 1 implementation in progress** (see [DECISIONS.md](DECISIONS.md)).

## Existing pieces reused (verified in source)

- Device identity: `lineup_kiosk_device` cookie, `getKioskDeviceByToken`, `verifyKioskDeviceContext` (revocation checked per call). Pairing/revoke/reassign RPCs unchanged.
- PIN identity: `kioskAuthenticatePinAction` resolves `personal_pin_accounts` / `passcode_credentials` with per-device and per-organization rate limits, collision handling and employee-membership checks. **Reused, not forked**: its identity-resolution and limiter logic is extracted to a shared helper so both flows use one implementation.
- Authority predicate: `private.kiosk_can_manage_location(location)` (migration `20261112200000`): live session, Overall owner/manager, org owner/general_manager, active location `manager` with active org membership; `assistant_manager` and staff denied. It depends on `auth.uid()`, so it cannot be evaluated for a kiosk PIN identity as is.
- Employee session cookie `lineup_kiosk_session` stays attendance-only and is never upgraded.

## Management session (P1-C)

1. Kiosk home gains an explicit **Management sign-in** entry. The employee PIN pad is unchanged; an employee PIN never creates a management session.
2. The entry reuses the shared PIN verification, then asks the database whether that profile may manage this device's location (new service-role-only function taking an explicit profile id; same rules as `kiosk_can_manage_location` plus the manager toggle).
3. On success a row in new table `kiosk_management_sessions` is created: hashed opaque token, `profile_id`, `device_id`, `organization_id`, `home_location_id` (the device's registered branch), `active_location_id`, `expires_at` (idle), `absolute_expires_at`, `revoked_at`. The token travels only in a separate Secure (production HTTPS), HttpOnly, SameSite=Strict cookie `lineup_kiosk_mgmt`. No Supabase access token or service credential reaches the browser.
4. **Every** management read or write server action: load the session by token hash → check not expired/revoked → re-verify device not revoked → re-evaluate live authority for `active_location_id` (role, active membership, banned user, manager toggle) → perform the protected read or write inside the same service-only database command. Direct session table grants are revoked even from the service role. Client-supplied organization/location ids are never authority.
5. Logout, idle/absolute expiry, device revocation, user deactivation and toggle-off all end authority on the next call. Logout also clears the cookie and client state; the shell unmounts private data before returning to the PIN pad.

## Workspace switching (P1-D)

Server-side `active_location_id` on the management session; selection action validates the requested location against the owner's authority (Overall owner → all locations; org owner → own organization's locations). The device's registered location, device token and pairing are never written. Employee actions continue to read the device's registration only, so clock-ins after a switch (or after logout) stay on the physical branch. Managers and staff cannot call the selection action successfully.

## Manager access toggle (P1-E)

New additive table `kiosk_management_settings(location_id pk, allow_managers boolean not null default false, updated_by, updated_at)` with RLS select-only for authorised readers and a service-only command RPC that changes it only for a verified owner session, writing an audit row. Role mapping (approved D-3): "manager" = active location `manager` and organization `general_manager`; Overall manager follows the same toggle at branch level; `assistant_manager` and staff are not granted. Owners (Overall/org) always pass. The setting revision is recorded in manager sessions and checked on every operation, so toggling off invalidates existing sessions even if access is subsequently re-enabled.

## Shell (P1-F)

Route under the kiosk layout (e.g. `/kiosk/manage`), reusing design tokens/dialog/button components. Navigation list is computed server-side from verified authority; Phase 2/3 destinations are not rendered. Settings is owner-only in Phase 1 (hosts the manager toggle).

## Schema impact (minimum)

One forward-only migration: `kiosk_management_sessions`, `kiosk_management_settings`, service-role authority function, owner RPC for the toggle, audit hook. No change to existing tables, policies or kiosk RPCs. Hosted DEV apply requires owner authorization; Production untouched until Phase 4.
