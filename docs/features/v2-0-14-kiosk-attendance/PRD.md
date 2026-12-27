# V2.0.14 PRD

## User outcome

An owner (and, when enabled per branch, a manager) can sign in to a management workspace on the branch Clock Kiosk and review, correct and bulk-manage attendance, and configure automatic clock-out, without affecting ordinary employee clock-in/out on that kiosk.

## Accepted inventory (approved mockup)

Navigation: Dashboard · Calendar · Attendance · Bulk Management · Automatic Clock-Out Review Inbox · Settings (permission-aware; later-phase sections stay absent in Phase 1).

### Dashboard (Phase 2) — exactly eight metrics

Currently Working · On Break · Total Clocked In · Employees Worked · Completed Hours · Live Working Hours · Missing Clock-Outs · Automatic Clock-Outs.
Periods: Today, Yesterday, This week, Last week, This month, Last month, Selected month, Custom range.

### Calendar (Phase 2)

Weekly/Monthly switch; colour-coded status; date click opens the daily Attendance popup (mini dashboard then employee records; no middle hourly staffing chart). A separate actual hourly timeline follows physical working intervals; calendar/report totals follow service-date conventions.

### Attendance, Bulk, Reports (Phase 2)

Individual Add/Edit/Void; bulk Add/Update/Void; individual, selective and all-employee clock-out; reports with print/export; previous-day unfinished-attendance warning.

### Automatic clock-out (Phase 3)

Two independent settings: (1) recorded fallback end time per weekday; (2) execution deadline (e.g. 11:59 PM). Nobody is closed at the recorded time; at the deadline, still-open eligible sessions are closed using the recorded time for that service date. Earlier manual clock-outs are preserved even if later than the fallback; never produce an end before the clock-in; exceptions, audit, correction safeguards and confirmed financial history preserved. **Disabled by default.**
Selected enhancements only: colour-coded calendar, previous-day warning, dry run/preview, review inbox, duplicate weekly schedule.

## Phase 1 outcome

Management authentication on the kiosk, owner workspace switching, owner-controlled per-branch manager access toggle, and the permission-aware shell with Settings. Nothing from Phase 2/3 ships.

## Non-goals

Phase 2/3 functionality; Production changes; any unselected enhancement; permanent kiosk reassignment via switching; changes to employee PIN attendance behaviour.
