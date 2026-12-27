# V2.0.14 Architecture contracts (Phases 1-3)

Status: **Phases 1-2 delivered; Phase 3 implemented locally (see the last section)** (see [DECISIONS.md](DECISIONS.md)).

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

## Phase 3 — automatic clock-out (migration `20261228090000_kiosk_auto_clock_out.sql`)

**Activation is three independent conditions** and the migration satisfies none of them: (1) the `pg_cron` job `kiosk_auto_clock_out` (`*/5 * * * *`) is registered by `private.kiosk_auto_clock_out_set_job(true)`, (2) the singleton `kiosk_auto_clock_out_control.enabled` switch is on, (3) the workspace row in `kiosk_auto_clock_out_settings` is enabled. Turning any one off stops processing; the engine re-checks (2) and (3) inside the per-employee lock before it writes.

**Tables** (RLS on, every privilege revoked from `public`, `anon`, `authenticated` and `service_role`; reachable only through the security-definer functions): `kiosk_auto_clock_out_control`, `_settings` (enabled, `enabled_at`, revision), `_schedule` (append-only revisions: seven weekday rows with a nullable recorded fallback time, an execution deadline defaulting to 23:59 and `effective_from`; check fallback ≤ deadline), `_runs` (evidence, pruned after 90 days) and `_items` (exactly one row per session; outcome `retrying | closed | exception`; review state `open | confirmed | corrected | acknowledged`).

**One evaluator.** `private.kiosk_auto_clock_out_evaluate` decides `close | exception | skip` for a session. The engine, the in-lock recheck and the owner's dry run all call it, so the preview cannot disagree with the run. It never closes a shift that was open before the workspace was first enabled, never closes with an open break or a break after the recorded time, never closes in a frozen payroll month, never writes a duration over 16 hours, and routes anything more than 36 hours past its deadline to review instead of closing it.

**Engine.** `private.kiosk_auto_clock_out_run` (single-flight advisory lock, at most 200 sessions per tick, stale routing capped at 25 per run) calls `private.kiosk_auto_clock_out_process` per session: employee advisory lock (the same key every clock operation uses; busy employees are skipped and retried), session `FOR UPDATE`, re-evaluation, then either an exception item or the close. A close sets status `auto_clocked_out`, `clock_out_at` to the **recorded fallback time on the service date** (never the run time), and appends an immutable `clock_out` event with `source = system`, `actor = system actor` and idempotency key `auto:<session_id>`. Failures are isolated per session inside a sub-transaction: three attempts, then a permanent `ENGINE_ERROR` exception. A retryable item is a normal row in state `retrying`; the unique per-session constraint therefore cannot block a legitimate retry, and cannot allow a second close.

**System actor.** A dedicated auth user and profile (`00000000-0000-4000-8000-00000000a0c0`): banned until infinity, no password, no identities, no membership, filtered out of employee lists. `audit_events` rows use a null actor with `actor = system` in the payload, because the audit table's actor-authority trigger (which requires an actor to belong to the organization) is unchanged.

**Payroll.** Payroll already treats `auto_clocked_out` as unapproved (`AUTO_CLOCK_OUT_UNAPPROVED`). A person resolves it in the review inbox: **Confirm** flips the status to `completed` and appends a `manager_edit` event; **Correct** goes through `attendance_correct_session` under the management actor (the original automatic event stays in the history) and then completes; both re-check the payroll freeze and the record version in the same transaction as the write. **Acknowledge** is only for exceptions.

**RPCs** (service-role only, actor derived from the management session row): `kiosk_management_auto_settings_read/write`, `kiosk_management_auto_preview` (owner only; settings and preview report `forbidden` for managers), `kiosk_management_auto_review_read/resolve` (owner and enabled managers). `kiosk_management_attendance_read` additionally returns the persisted `autoClosed` flag, review state, deadline and processed time per session, and `autoEnabled`, so counts survive confirmation and later disablement.

**Interface.** Settings (owner only): enable switch, weekly editor with two clearly different times (Recorded as clock-out / Checked at), Copy-to-days (times only), preview. A new "Auto clock-out review" section for owners and enabled managers. Dashboard card shows the persisted count, how many await review, or "Off".

**Rollback.** Forward-only. Disable first: `select private.kiosk_auto_clock_out_set_job(false)` and `update kiosk_auto_clock_out_control set enabled = false`. Business records are untouched by that; closed sessions remain and are reviewed normally. The tables and functions can be dropped by a later forward migration once no review items are open.
