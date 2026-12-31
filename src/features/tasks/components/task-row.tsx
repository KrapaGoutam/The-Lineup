"use client";

import {
  Ban,
  Check,
  CircleAlert,
  Flag,
  ListChecks,
  LoaderCircle,
  Play,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import {
  PRIORITY_LABELS,
  canWorkTask,
  dueText,
  isOverdue,
  staffLabel,
  taskTypeLabel,
} from "../domain/task-rules";
import type { TaskView, TaskViewer } from "../domain/task-types";
import { isTasksManager } from "../domain/task-types";
import { stepProgress } from "../domain/task-register";

type Props = {
  task: TaskView;
  viewer: TaskViewer;
  now: Date;
  today: string;
  pending: boolean;
  categoryName: string;
  /** Show who the task is assigned to (management views). */
  showAssignees?: boolean;
  /** History view: the checkbox is informational only. */
  readOnly?: boolean;
  /** All Tasks register: show a short preview of the instructions. */
  showPreview?: boolean;
  /** Extra controls under the task (status picker, row actions). */
  footer?: ReactNode;
  onToggle: (task: TaskView) => void;
  onOpen: (task: TaskView) => void;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")
  ).toUpperCase();
}

/** A completed task can be un-checked by a manager or whoever checked it. */
export function canToggleTask(task: TaskView, viewer: TaskViewer): boolean {
  if (task.status === "cancelled") return false;
  if (!canWorkTask(viewer, task)) return false;
  if (task.status !== "completed") return true;
  return (
    isTasksManager(viewer.designation) ||
    task.completedBy?.profileId === viewer.profileId
  );
}

/**
 * One task as a large, one-tap row. Status is always carried by text and an
 * icon as well as color (overdue / blocked / in progress / priority).
 */
export function TaskRow({
  task,
  viewer,
  now,
  today,
  pending,
  categoryName,
  showAssignees = false,
  readOnly = false,
  showPreview = false,
  footer,
  onToggle,
  onOpen,
}: Props) {
  const done = task.status === "completed";
  const cancelled = task.status === "cancelled";
  const overdue = isOverdue(task, now);
  const toggleable = !readOnly && canToggleTask(task, viewer);
  const verb = done ? "Reopen" : "Mark complete";
  const steps = stepProgress(task);

  return (
    <li
      data-testid="task-row"
      data-task-title={task.title}
      data-status={task.status}
      className={cn(
        "border-border flex items-start gap-2.5 border-b px-3 py-2 last:border-b-0",
        overdue && "bg-destructive/5",
        (done || cancelled) && "opacity-75",
      )}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${verb}: ${task.title}`}
        aria-busy={pending}
        disabled={!toggleable || pending}
        onClick={() => onToggle(task)}
        className={cn(
          "focus-visible:ring-ring group grid size-11 flex-none place-items-center rounded-xl outline-none focus-visible:ring-2 disabled:cursor-not-allowed",
          !toggleable && !done && "opacity-50",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "grid size-6 place-items-center rounded-md border-2 transition",
            done
              ? "border-ok bg-ok text-white"
              : "border-input bg-surface group-hover:border-primary",
          )}
        >
          {pending ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : done ? (
            <Check className="size-4" />
          ) : null}
        </span>
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onOpen(task)}
          className="focus-visible:ring-ring -m-1 block w-[calc(100%+0.5rem)] min-w-0 rounded-lg p-1 text-left outline-none focus-visible:ring-2"
        >
          <span
            className={cn(
              "block text-[15px] leading-snug font-semibold",
              (done || cancelled) && "text-muted-foreground line-through",
            )}
          >
            {task.title}
          </span>
          <span className="text-muted-foreground mt-0.5 block text-xs">
            {cancelled
              ? "Cancelled"
              : done
                ? `Completed${task.completedBy ? ` by ${task.completedBy.name}` : ""}`
                : dueText(task, today)}
            {" · "}
            {categoryName}
            {showAssignees && staffLabel(task) ? (
              <>
                {" · "}
                <span data-testid="task-staff">{staffLabel(task)}</span>
              </>
            ) : null}
          </span>
          {showPreview && task.instructions ? (
            <span className="text-muted-foreground mt-1 line-clamp-2 block text-xs">
              {task.instructions}
            </span>
          ) : null}
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            {steps.total > 0 ? (
              <Badge tone={steps.done === steps.total ? "success" : "neutral"}>
                <ListChecks className="size-3.5" aria-hidden="true" />
                {steps.done} of {steps.total} steps
              </Badge>
            ) : null}
            {overdue ? (
              <Badge tone="danger">
                <CircleAlert className="size-3.5" aria-hidden="true" />
                Overdue
              </Badge>
            ) : null}
            {task.status === "blocked" ? (
              <Badge tone="warning">
                <Ban className="size-3.5" aria-hidden="true" />
                Blocked
              </Badge>
            ) : null}
            {task.status === "in_progress" ? (
              <Badge tone="accent">
                <Play className="size-3.5" aria-hidden="true" />
                In progress
              </Badge>
            ) : null}
            {task.priority !== "normal" && !done && !cancelled ? (
              <Badge tone={task.priority === "urgent" ? "danger" : "warning"}>
                <Flag className="size-3.5" aria-hidden="true" />
                {PRIORITY_LABELS[task.priority]}
              </Badge>
            ) : null}
            {task.kind === "task" && task.assignmentMode !== "individual" ? (
              <Badge>
                <Users className="size-3.5" aria-hidden="true" />
                {taskTypeLabel(task)}
              </Badge>
            ) : null}
          </span>
          {task.status === "blocked" && task.blockedReason ? (
            <span className="text-warn mt-1.5 block text-xs">
              Blocked: {task.blockedReason}
            </span>
          ) : null}
          {done && task.completionNote ? (
            <span className="text-muted-foreground mt-1.5 block text-xs italic">
              “{task.completionNote}”
            </span>
          ) : null}
        </button>
        {footer}
      </div>
      {task.assignees.length > 0 ? (
        <span
          aria-hidden="true"
          title={task.assignees.map((a) => a.name).join(", ")}
          className="bg-muted text-foreground mt-1.5 grid size-8 flex-none place-items-center rounded-full text-[11px] font-bold"
        >
          {initials(task.assignees[0].name)}
          {task.assignees.length > 1 ? (
            <span className="sr-only">+{task.assignees.length - 1}</span>
          ) : null}
        </span>
      ) : null}
    </li>
  );
}
