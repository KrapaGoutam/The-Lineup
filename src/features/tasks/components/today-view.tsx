"use client";

import { useMemo } from "react";

import { cn } from "@/lib/utils";

import {
  isMine,
  sortTasks,
  summarizeToday,
  taskBucket,
  taskProgress,
  type TodayScope,
} from "../domain/task-rules";
import {
  isTasksManager,
  type ChecklistKind,
  type TaskView,
} from "../domain/task-types";
import type { TasksController } from "../hooks/use-tasks-controller";
import { ManagementToday } from "./management-today";
import { TaskList } from "./task-list";

type Props = {
  controller: TasksController;
  /** Management scope (All Staff / My Tasks / person); ignored for staff. */
  scope: TodayScope;
  onScopeChange: (scope: TodayScope) => void;
  categoryName: (slug: string) => string;
  onToggle: (task: TaskView) => void;
  onOpen: (task: TaskView) => void;
  onGoToMyTasks: () => void;
  onGoToAssigned?: () => void;
  onGoToChecklist: (kind: ChecklistKind) => void;
};

/** One figure in the status strip; a button when it leads somewhere. */
function StripItem({
  label,
  value,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  tone?: "danger";
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          "font-semibold tabular-nums",
          tone === "danger" && "text-destructive",
        )}
      >
        {value}
      </span>
    </>
  );
  const className =
    "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm";
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        className,
        "hover:bg-muted focus-visible:ring-ring outline-none focus-visible:ring-2",
      )}
    >
      {body}
    </button>
  ) : (
    <span className={className}>{body}</span>
  );
}

/** Opening / Closing progress card: a bar and the next step is one tap away. */
function RoutineCard({
  title,
  headline,
  percent,
  onClick,
}: {
  title: string;
  headline: string;
  percent: number | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border-border bg-card hover:border-primary/50 focus-visible:ring-ring min-h-16 rounded-2xl border px-4 py-3 text-left outline-none focus-visible:ring-2"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-muted-foreground text-sm tabular-nums">
          {headline}
        </span>
      </span>
      {percent !== null ? (
        <span className="bg-muted mt-2 block h-2 overflow-hidden rounded-full">
          <span
            className={cn(
              "block h-full rounded-full",
              percent === 100 ? "bg-ok" : "bg-primary",
            )}
            style={{ width: `${percent}%` }}
          />
        </span>
      ) : null}
    </button>
  );
}

/**
 * Operational and glanceable: what do I need to do, what is overdue, what
 * does the team still have open. Deliberately not an analytics dashboard.
 */
export function TodayView({
  controller,
  scope,
  onScopeChange,
  categoryName,
  onToggle,
  onOpen,
  onGoToMyTasks,
  onGoToAssigned,
  onGoToChecklist,
}: Props) {
  const snapshot = controller.snapshot;
  const manager = isTasksManager(controller.viewer.designation);

  const summary = useMemo(
    () =>
      snapshot
        ? summarizeToday(
            snapshot.tasks,
            controller.viewer,
            controller.now,
            snapshot.today,
          )
        : null,
    [snapshot, controller.viewer, controller.now],
  );

  const upNext = useMemo(() => {
    if (!snapshot) return [];
    const actionable = snapshot.tasks.filter((task) => {
      if (task.kind !== "task" || !isMine(controller.viewer, task))
        return false;
      const bucket = taskBucket(task, controller.now, snapshot.today);
      return bucket === "overdue" || bucket === "today";
    });
    return sortTasks(actionable, controller.now, snapshot.today).slice(0, 6);
  }, [snapshot, controller.viewer, controller.now]);

  if (!snapshot || !summary) return null;

  const checklistCard = (kind: ChecklistKind, title: string) => {
    const instances = snapshot.checklists.filter(
      (c) => c.kind === kind && c.serviceDate === snapshot.today,
    );
    const progress = taskProgress(instances.flatMap((c) => c.items));
    return (
      <RoutineCard
        title={title}
        headline={
          instances.length === 0
            ? "Not scheduled"
            : `${progress.done} / ${progress.total} completed`
        }
        percent={instances.length === 0 ? null : progress.percent}
        onClick={() => onGoToChecklist(kind)}
      />
    );
  };

  return (
    <section aria-label="Today" className="space-y-4">
      <div
        aria-label="Today summary"
        className="border-border bg-card flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-3 py-1.5"
      >
        <StripItem
          label="My tasks"
          value={`${summary.myOpen} open${
            summary.myOverdue > 0 ? ` · ${summary.myOverdue} overdue` : ""
          }`}
          tone={summary.myOverdue > 0 ? "danger" : undefined}
          onClick={onGoToMyTasks}
        />
        {manager ? (
          <StripItem
            label="Team tasks"
            value={`${summary.teamOpen} open${
              summary.teamOverdue > 0 ? ` · ${summary.teamOverdue} overdue` : ""
            }`}
            tone={summary.teamOverdue > 0 ? "danger" : undefined}
            onClick={onGoToAssigned}
          />
        ) : null}
        <StripItem
          label="Upcoming"
          value={String(summary.upcoming)}
          onClick={onGoToMyTasks}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {checklistCard("opening", "Opening")}
        {checklistCard("closing", "Closing")}
      </div>

      {manager ? (
        <ManagementToday
          controller={controller}
          scope={scope}
          onScopeChange={onScopeChange}
          categoryName={categoryName}
          onToggle={onToggle}
          onOpen={onOpen}
        />
      ) : (
        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold">Up next for you</h2>
          <TaskList
            tasks={upNext}
            controller={controller}
            categoryName={categoryName}
            emptyText="You're all caught up."
            onToggle={onToggle}
            onOpen={onOpen}
          />
        </div>
      )}
    </section>
  );
}
