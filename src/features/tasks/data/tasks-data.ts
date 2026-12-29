import "server-only";

import type { VerifiedLocationScope } from "@/features/context/domain/active-context";
import { getTasksPeople } from "./tasks-people";
import { createClient } from "@/lib/supabase/server";
import { zonedWallTimeFromInstant } from "@/lib/timezone";
import { addDaysToDate } from "../domain/task-rules";

import {
  DEFAULT_TASK_CATEGORIES,
  type ChecklistInstanceView,
  isTasksManager,
  type TaskEventView,
  type TaskView,
  type TaskViewer,
  type TasksSnapshot,
} from "../domain/task-types";
import {
  mapEventRow,
  mapTaskRow,
  mapTemplateRow,
  TASK_ROW_COLUMNS,
  TASK_STEP_EMBED,
  NOTIFICATION_ROW_COLUMNS,
  SERIES_ROW_COLUMNS,
  mapNotificationRow,
  type NotificationRow,
  TEMPLATE_ROW_COLUMNS,
  mapSeriesRow,
  type SeriesRow,
  type TemplateRow,
  type TaskEventRow,
  type TaskRow,
} from "./task-mapper";

// Finished work stays visible for a bounded window; open work never ages out.
const FINISHED_WINDOW_DAYS = 14;
const MAX_TASKS = 500;
const MAX_EVENTS = 400;
// Bounded checklist history: staff see the last week, managers the last month.
const STAFF_HISTORY_DAYS = 7;
const MANAGER_HISTORY_DAYS = 30;

/**
 * The authoritative Tasks read model for one signed-in person. Everything is
 * read through the caller's own Supabase session, so RLS (not this function)
 * decides which tasks and which audit rows come back; the manager gate on
 * events/team below only avoids pointless queries for staff.
 */
export async function getTasksSnapshot(
  organizationId: string,
  viewer: TaskViewer,
  scope: VerifiedLocationScope,
): Promise<TasksSnapshot | null> {
  if (scope.organizationId !== organizationId) return null;
  const location = { id: scope.locationId, time_zone: scope.timeZone };

  const supabase = await createClient();
  const now = new Date();
  const today = zonedWallTimeFromInstant(now, location.time_zone).date;
  const cutoff = new Date(
    now.getTime() - FINISHED_WINDOW_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const manager = isTasksManager(viewer.designation);
  const people = await getTasksPeople(scope);
  if (!people) return null;

  // V2.0.15 (F-03): the five reconcile sweeps are independent, idempotent and
  // best-effort, and every one of them already tolerates a concurrent run (two
  // people open Tasks at shift start), so they now run TOGETHER instead of one
  // after another: one round trip's latency instead of five. They still all
  // finish before any snapshot read below, so a reminder / notification / chore
  // run that just fell due is in this snapshot. A failure is logged and only
  // means no new row this load; the next load (any member, any tab) retries.
  //   - checklist_generate_daily: start today's checklists if nobody has yet.
  //   - task_opening_reminders_sweep: open / +15 / +30 reminders (database clock
  //     and location time zone, at most one per recipient and stage).
  //   - task_notifications_sweep: due soon / overdue.
  //   - task_recurrence_generate: keep the recurring-task horizon filled.
  //   - chore_cycles_sweep: V2.0.13 chore boards of THIS verified location (close
  //     a complete auto-reset run, expire a stale one, open the current period's).
  //     On-demand reconcile, NOT an unattended scheduler.
  const sweepArgs = {
    p_organization_id: organizationId,
    p_location_id: location.id,
  };
  const sweeps = await Promise.all(
    (
      [
        "checklist_generate_daily",
        "task_opening_reminders_sweep",
        "task_notifications_sweep",
        "task_recurrence_generate",
        "chore_cycles_sweep",
      ] as const
    ).map(async (name) => ({
      name,
      result: await supabase.rpc(name, sweepArgs),
    })),
  );
  for (const { name, result } of sweeps) {
    if (result.error) console.error(`getTasksSnapshot: ${name}`, result.error);
  }

  const historyFrom = addDaysToDate(
    today,
    -(manager ? MANAGER_HISTORY_DAYS : STAFF_HISTORY_DAYS),
  );

  // V2.0.15 (F-03): every read that does not depend on another read's rows runs
  // in one parallel stage. Only checklist ITEMS (need the instance ids) and
  // EVENTS (need the task + item ids) have to wait.
  const [
    tasksResult,
    categoriesResult,
    instanceResult,
    templatesResult,
    notificationResult,
    unreadResult,
    seriesResult,
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select(`${TASK_ROW_COLUMNS}${TASK_STEP_EMBED}`)
      .eq("organization_id", organizationId)
      .eq("location_id", location.id)
      .eq("kind", "task")
      // V2.0.13: archived tasks leave the active register (history keeps them).
      .is("archived_at", null)
      .or(`status.in.(open,in_progress,blocked),updated_at.gte.${cutoff}`)
      .order("created_at", { ascending: false })
      .limit(MAX_TASKS + 1)
      .overrideTypes<TaskRow[], { merge: false }>(),
    supabase
      .from("task_categories")
      .select("slug, name")
      .order("sort_order", { ascending: true }),
    supabase
      .from("checklist_instances")
      .select("id, kind, name, service_date")
      .eq("organization_id", organizationId)
      .eq("location_id", location.id)
      .gte("service_date", historyFrom)
      .order("service_date", { ascending: false })
      .order("name", { ascending: true })
      .limit(200),
    manager
      ? supabase
          .from("checklist_templates")
          .select(TEMPLATE_ROW_COLUMNS)
          .eq("organization_id", organizationId)
          .eq("location_id", location.id)
          .order("kind", { ascending: true })
          .order("name", { ascending: true })
          .overrideTypes<TemplateRow[], { merge: false }>()
      : Promise.resolve(null),
    supabase
      .from("task_notifications")
      .select(NOTIFICATION_ROW_COLUMNS)
      .eq("recipient_profile_id", viewer.profileId)
      .eq("organization_id", organizationId)
      .eq("location_id", location.id)
      .order("id", { ascending: false })
      .limit(50)
      .overrideTypes<NotificationRow[], { merge: false }>(),
    supabase
      .from("task_notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_profile_id", viewer.profileId)
      .eq("organization_id", organizationId)
      .eq("location_id", location.id)
      .is("read_at", null),
    manager
      ? supabase
          .from("task_recurrence_rules")
          .select(SERIES_ROW_COLUMNS)
          .eq("organization_id", organizationId)
          .eq("location_id", location.id)
          .eq("active", true)
          .order("created_at", { ascending: true })
          .overrideTypes<SeriesRow[], { merge: false }>()
      : Promise.resolve(null),
  ]);

  const roster = people;
  if (tasksResult.error || !roster) {
    console.error("getTasksSnapshot: tasks", tasksResult.error);
    return null;
  }
  // One extra row is requested so a full page can be told apart from an exactly-full one.
  const allRows = tasksResult.data ?? [];
  const tasksTruncated = allRows.length > MAX_TASKS;
  const rows = tasksTruncated ? allRows.slice(0, MAX_TASKS) : allRows;
  if (instanceResult.error) {
    console.error("getTasksSnapshot: instances", instanceResult.error);
  }
  const instanceRows = instanceResult.data ?? [];
  if (templatesResult?.error) {
    console.error("getTasksSnapshot: templates", templatesResult.error);
  }
  const templateRows: TemplateRow[] = templatesResult?.data ?? [];
  if (notificationResult.error) {
    console.error("getTasksSnapshot: notifications", notificationResult.error);
  }
  if (seriesResult?.error) {
    console.error("getTasksSnapshot: series", seriesResult.error);
  }
  const seriesRows: SeriesRow[] = seriesResult?.data ?? [];

  let itemRows: TaskRow[] = [];
  if (instanceRows.length > 0) {
    const { data, error } = await supabase
      .from("tasks")
      .select(TASK_ROW_COLUMNS)
      .eq("organization_id", organizationId)
      .eq("location_id", location.id)
      .in(
        "checklist_instance_id",
        instanceRows.map((row) => row.id),
      )
      .order("sort_order", { ascending: true })
      .limit(2000)
      .overrideTypes<TaskRow[], { merge: false }>();
    if (error) console.error("getTasksSnapshot: checklist items", error);
    itemRows = data ?? [];
  }

  let eventRows: TaskEventRow[] = [];
  if (manager && rows.length + itemRows.length > 0) {
    const { data, error } = await supabase
      .from("task_events")
      .select("id, task_id, event_type, actor_profile_id, payload, created_at")
      .eq("organization_id", organizationId)
      .in(
        "task_id",
        [...rows, ...itemRows.filter((r) => r.checklist_instance_id)]
          .slice(0, 800)
          .map((row) => row.id),
      )
      .order("id", { ascending: false })
      .limit(MAX_EVENTS)
      .overrideTypes<TaskEventRow[], { merge: false }>();
    if (error) console.error("getTasksSnapshot: events", error);
    eventRows = data ?? [];
  }

  const names = new Map(
    roster.map((person) => [person.profileId, person.name]),
  );
  // Generation above may have introduced the first references to an Overall
  // actor who is intentionally absent from the workforce roster.
  names.set(viewer.profileId, viewer.name);

  const tasks: TaskView[] = rows.map((row) => mapTaskRow(row, names));
  const itemsByInstance = new Map<string, TaskView[]>();
  for (const row of itemRows) {
    if (!row.checklist_instance_id) continue;
    const list = itemsByInstance.get(row.checklist_instance_id) ?? [];
    list.push(mapTaskRow(row, names));
    itemsByInstance.set(row.checklist_instance_id, list);
  }
  const checklists: ChecklistInstanceView[] = instanceRows.map((row) => ({
    id: row.id,
    kind: row.kind,
    name: row.name,
    serviceDate: row.service_date,
    items: itemsByInstance.get(row.id) ?? [],
  }));
  const events: TaskEventView[] = eventRows.map((row) =>
    mapEventRow(row, names),
  );

  return {
    organizationId,
    locationId: location.id,
    timeZone: location.time_zone,
    today,
    generatedAt: now.toISOString(),
    tasks,
    tasksTruncated,
    checklists,
    notifications: (notificationResult.data ?? []).map(mapNotificationRow),
    unreadCount: unreadResult.count ?? 0,
    series: seriesRows.map((row) => mapSeriesRow(row, names)),
    templates: templateRows.map(mapTemplateRow),
    events,
    team: roster
      .filter((person) => person.eligible)
      .map(({ profileId, name, designation }) => ({
        profileId,
        name,
        designation,
      })),
    categories:
      categoriesResult.data && categoriesResult.data.length > 0
        ? categoriesResult.data
        : DEFAULT_TASK_CATEGORIES.map((c) => ({ ...c })),
  };
}
