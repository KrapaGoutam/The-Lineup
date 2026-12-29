import "server-only";

import { readAllPages } from "@/lib/postgrest-paging";
import type { VerifiedLocationScope } from "@/features/context/domain/active-context";
import { createClient } from "@/lib/supabase/server";

import { getTasksPeople } from "./tasks-people";

import type { TaskHistoryData } from "../domain/task-history";
import {
  mapHistoryRow,
  TASK_HISTORY_COLUMNS,
  type TaskHistoryRow,
} from "./task-history-mapper";

// One bounded read of the most recent completions (newest first).
export const MAX_HISTORY_TASKS = 1000;

/**
 * Completed tasks (normal, Opening and Closing) for the Tasks → History tab.
 * Read through the caller's own Supabase session, so the same RLS that
 * governs the other Tasks screens decides which rows come back. Read-only;
 * it never writes and needs no schema change (`completed_by`, `completed_at`
 * and `task_assignments.assigned_at` already exist).
 */
export async function getTaskHistory(
  organizationId: string,
  scope: VerifiedLocationScope,
): Promise<TaskHistoryData | null> {
  if (scope.organizationId !== organizationId) return null;
  const location = { id: scope.locationId, time_zone: scope.timeZone };

  const supabase = await createClient();
  // V2.0.15 (F-02): `.limit(1001)` can never reveal truncation because PostgREST caps
  // each response at `max_rows` (1000). Page with an exact count so "truncated" is true
  // exactly when more than MAX_HISTORY_TASKS completed tasks exist (id breaks ties so
  // pages never overlap or skip).
  const paged = await readAllPages<TaskHistoryRow>(
    (from, to) =>
      supabase
        .from("tasks")
        .select(TASK_HISTORY_COLUMNS, { count: "exact" })
        .eq("organization_id", organizationId)
        .eq("location_id", location.id)
        .eq("status", "completed")
        .not("completed_at", "is", null)
        .order("completed_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
        .overrideTypes<TaskHistoryRow[], { merge: false }>(),
    { maxRows: MAX_HISTORY_TASKS },
  );
  if (!paged.ok) {
    console.error("getTaskHistory: tasks");
    return null;
  }

  const truncated = paged.truncated;
  const rows = paged.rows;

  const people = await getTasksPeople(scope);
  if (!people) return null;
  const names = new Map(
    people.map((person) => [person.profileId, person.name]),
  );

  return {
    entries: rows
      .filter(
        (row): row is TaskHistoryRow & { completed_at: string } =>
          row.completed_at !== null,
      )
      .map((row) => mapHistoryRow(row, names)),
    truncated,
  };
}
