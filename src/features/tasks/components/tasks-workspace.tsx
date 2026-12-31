"use client";

import { useCallback, useMemo, useState } from "react";
import { Bell, ChevronDown, Plus, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import type { TaskCommand } from "../domain/task-commands";
import {
  ALL_STAFF_SCOPE,
  summarizeToday,
  taskProgress,
  type TodayScope,
} from "../domain/task-rules";
import {
  DEFAULT_TASK_CATEGORIES,
  isTasksManager,
  type RecurrenceRuleView,
  type TaskEventView,
  type TaskView,
} from "../domain/task-types";
import type { ChoreController } from "../hooks/use-chore-controller";
import type { TasksController } from "../hooks/use-tasks-controller";
import { AllTasksView } from "./all-tasks-view";
import { AssignedView } from "./assigned-view";
import {
  ChoreSettings,
  CHORE_SETTINGS_LABELS,
  type ChoreSettingsSection,
} from "./chore-settings";
import { ChoreWheelView } from "./chore-wheel-view";
import { ChecklistView } from "./checklist-view";
import { ChecklistsView } from "./checklists-view";
import { DeleteTaskDialog } from "./delete-task-dialog";
import { HandoffPanel } from "./handoff-panel";
import { HistoryView, type HistoryPreset } from "./history-view";
import { NotificationsDialog } from "./notifications-dialog";
import { MyTasksView } from "./my-tasks-view";
import { ReassignDialog } from "./reassign-dialog";
import { SeriesPanel } from "./series-panel";
import { TaskDetailDialog } from "./task-detail-dialog";
import { TaskFormDialog } from "./task-form-dialog";
import { TemplatesPanel } from "./templates-panel";
import { TodayView } from "./today-view";

export type TasksTab =
  | "today"
  | "mine"
  | "all"
  | "checklists"
  | "chores"
  | "opening"
  | "closing"
  | "assigned"
  | "manage"
  | "history";

type Props = {
  controller: TasksController;
  /** V2.0.13 Batch B: the Chore Wheel data source (absent: the tab is not offered). */
  chores?: ChoreController;
  /** Active organization and branch for the All Tasks header (real mode). */
  contextLabel?: string | null;
};

const TAB_LABELS: Record<TasksTab, string> = {
  today: "Today",
  mine: "My Tasks",
  all: "All Tasks",
  checklists: "Checklists",
  chores: "Chore Wheel",
  opening: "Opening",
  closing: "Closing",
  assigned: "Assigned",
  manage: "Manage",
  history: "History",
};

/**
 * The Tasks module shell: sub-navigation, the shared task dialogs and the
 * mutation notice. Data and mutations come from the controller; this
 * component never keeps its own copy of task state, so whatever the server
 * last returned is always what is on screen.
 */
export function TasksWorkspace({
  controller,
  chores,
  contextLabel = null,
}: Props) {
  const { snapshot, viewer, run } = controller;
  const manager = isTasksManager(viewer.designation);
  const [tab, setTab] = useState<TasksTab>("today");
  // Kept here (not in TodayView) so the choice survives hopping to another
  // Tasks section and back. Only managers can change it.
  const [todayScope, setTodayScope] = useState<TodayScope>(ALL_STAFF_SCOPE);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  // A task opened from History may be older than the snapshot window: keep the row
  // History loaded so the dialog still opens, and the activity History loaded for it.
  const [openFallback, setOpenFallback] = useState<TaskView | null>(null);
  // Board the Chore Wheel opens on (set when coming from a run in History).
  const [wheelBoardId, setWheelBoardId] = useState<string | null>(null);
  const [historyEvents, setHistoryEvents] = useState<TaskEventView[]>([]);
  const [historyPreset, setHistoryPreset] = useState<HistoryPreset | null>(
    null,
  );
  const [form, setForm] = useState<{
    task?: TaskView;
    series?: RecurrenceRuleView;
    checklistFirst?: boolean;
  } | null>(null);
  const [reassignTask, setReassignTask] = useState<TaskView | null>(null);
  const [deleteTask, setDeleteTask] = useState<TaskView | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [showInbox, setShowInbox] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  // Tasks → Manage has the existing setup panels plus the chore board settings.
  const [manageSection, setManageSection] = useState<
    "setup" | ChoreSettingsSection
  >("setup");
  const [manageBoardId, setManageBoardId] = useState<string | null>(null);

  const categories = snapshot?.categories ?? DEFAULT_TASK_CATEGORIES;
  const categoryName = useCallback(
    (slug: string) => categories.find((c) => c.slug === slug)?.name ?? "Other",
    [categories],
  );

  const execute = useCallback(
    async (command: TaskCommand) => {
      const result = await run(command);
      setNotice(result.ok ? null : result.error);
      if (result.ok && command.type === "delete") {
        setInfo(
          result.outcome === "deleted"
            ? "Task deleted."
            : "Task archived. It left the active list; its history is kept.",
        );
      } else if (result.ok) {
        setInfo(null);
      }
      return result;
    },
    [run, setNotice, setInfo],
  );

  const toggle = useCallback(
    (task: TaskView) => {
      void execute(
        task.status === "completed"
          ? { type: "reopen", taskId: task.id }
          : { type: "complete", taskId: task.id },
      );
    },
    [execute],
  );

  const openTask = useMemo(() => {
    if (!snapshot || !openTaskId) return null;
    return (
      snapshot.tasks.find((t) => t.id === openTaskId) ??
      snapshot.checklists
        .flatMap((c) => c.items)
        .find((t) => t.id === openTaskId) ??
      (openFallback?.id === openTaskId ? openFallback : null)
    );
  }, [snapshot, openTaskId, openFallback]);

  // The dialog's activity: the snapshot's plus whatever History loaded (deduplicated).
  const dialogEvents = useMemo(() => {
    if (!snapshot) return [];
    if (historyEvents.length === 0) return snapshot.events;
    const seen = new Set(snapshot.events.map((e) => e.id));
    return [
      ...snapshot.events,
      ...historyEvents.filter((e) => !seen.has(e.id)),
    ];
  }, [snapshot, historyEvents]);

  const available = (id: TasksTab) =>
    (id !== "chores" || chores !== undefined) &&
    (manager || (id !== "assigned" && id !== "manage"));
  // Work / Routines / Admin: the approved grouping. Staff get the same groups
  // without the manager-only views (Assigned, Manage).
  const groups: { label: string; ids: TasksTab[] }[] = (
    [
      { label: "Work", ids: ["today", "mine", "all", "assigned"] },
      {
        label: "Routines",
        ids: ["opening", "closing", "checklists", "chores"],
      },
      { label: "Admin", ids: ["manage", "history"] },
    ] as { label: string; ids: TasksTab[] }[]
  ).map((g) => ({ ...g, ids: g.ids.filter(available) }));

  // Counts come only from data the module has already loaded (no extra query).
  const counts = ((): Partial<Record<TasksTab, string>> => {
    if (!snapshot) return {};
    const summary = summarizeToday(
      snapshot.tasks,
      viewer,
      controller.now,
      snapshot.today,
    );
    const routine = (kind: "opening" | "closing") => {
      const instances = snapshot.checklists.filter(
        (c) => c.kind === kind && c.serviceDate === snapshot.today,
      );
      if (instances.length === 0) return undefined;
      const p = taskProgress(instances.flatMap((c) => c.items));
      return `${p.done}/${p.total}`;
    };
    return {
      mine: summary.myOpen > 0 ? String(summary.myOpen) : undefined,
      assigned: manager ? String(summary.teamOpen) : undefined,
      opening: routine("opening"),
      closing: routine("closing"),
    };
  })();

  const viewButton = (id: TasksTab, variant: "rail" | "sheet") => (
    <button
      key={id}
      type="button"
      aria-current={tab === id ? "page" : undefined}
      onClick={() => {
        setTab(id);
        setSwitcherOpen(false);
      }}
      className={cn(
        "focus-visible:ring-ring flex min-h-11 items-center justify-between gap-3 rounded-xl px-4 text-left text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-2",
        tab === id
          ? "bg-primary/12 text-primary ring-primary/40 ring-1"
          : "text-foreground hover:bg-muted",
        variant === "sheet" && "w-full",
      )}
    >
      <span>{TAB_LABELS[id]}</span>
      {counts[id] ? (
        <span
          aria-hidden="true"
          className="text-muted-foreground text-xs font-medium tabular-nums"
        >
          {counts[id]}
        </span>
      ) : null}
    </button>
  );

  return (
    <section
      aria-label="Tasks"
      className="space-y-4 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:space-y-0 lg:gap-x-5 lg:gap-y-4 lg:[&>*:not(nav):not(:first-child)]:col-start-2"
    >
      <div className="flex flex-wrap items-center gap-3 lg:col-span-full">
        <div>
          <h1 className="text-xl font-semibold">Tasks</h1>
          {snapshot ? (
            <p className="text-muted-foreground text-sm">
              {new Intl.DateTimeFormat("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                timeZone: snapshot.timeZone,
              }).format(controller.now)}
            </p>
          ) : null}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {!controller.snapshot ? null : (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Refresh tasks"
              onClick={() => void controller.refresh()}
            >
              <RefreshCw aria-hidden="true" />
            </Button>
          )}
          {snapshot ? (
            <Button
              variant="ghost"
              size="icon"
              className="relative"
              aria-label={
                snapshot.unreadCount > 0
                  ? `Notifications, ${snapshot.unreadCount} unread`
                  : "Notifications"
              }
              onClick={() => setShowInbox(true)}
            >
              <Bell aria-hidden="true" />
              {snapshot.unreadCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="bg-primary text-primary-foreground absolute -top-0.5 -right-0.5 grid min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold"
                >
                  {snapshot.unreadCount > 99 ? "99+" : snapshot.unreadCount}
                </span>
              ) : null}
            </Button>
          ) : null}
          {manager ? (
            <Button onClick={() => setForm({})}>
              <Plus aria-hidden="true" />
              New task
            </Button>
          ) : null}
        </div>
      </div>

      <nav
        aria-label="Tasks sections"
        className="border-border bg-card hidden lg:sticky lg:top-4 lg:col-start-1 lg:row-span-6 lg:row-start-2 lg:block lg:rounded-2xl lg:border lg:p-2"
      >
        {groups.map((group, gi) => (
          <div
            key={group.label}
            className={cn("flex flex-col gap-0.5", gi > 0 && "mt-2")}
          >
            <span className="text-muted-foreground px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider uppercase">
              {group.label}
            </span>
            {group.ids.map((id) => viewButton(id, "rail"))}
          </div>
        ))}
      </nav>

      <div className="lg:hidden">
        <button
          type="button"
          aria-label={`View: ${TAB_LABELS[tab]}`}
          aria-haspopup="dialog"
          onClick={() => setSwitcherOpen(true)}
          className="border-border bg-card focus-visible:ring-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-4 text-left text-sm font-semibold outline-none focus-visible:ring-2"
        >
          <span>{TAB_LABELS[tab]}</span>
          <ChevronDown
            aria-hidden="true"
            className="text-muted-foreground size-4"
          />
        </button>
        <Sheet
          open={switcherOpen}
          onClose={() => setSwitcherOpen(false)}
          title="Tasks views"
          side="bottom"
        >
          <div className="flex flex-col gap-2 pb-2">
            {groups.map((group) => (
              <div key={group.label} className="flex flex-col gap-0.5">
                <span className="text-muted-foreground px-4 pb-1 text-[11px] font-semibold tracking-wider uppercase">
                  {group.label}
                </span>
                {group.ids.map((id) => viewButton(id, "sheet"))}
              </div>
            ))}
          </div>
        </Sheet>
      </div>

      {notice ? (
        <div
          role="alert"
          className="border-destructive/30 bg-destructive/10 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm"
        >
          <span className="text-destructive">{notice}</span>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground text-xs underline"
            onClick={() => setNotice(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {info ? (
        <div
          role="status"
          className="border-border bg-muted/50 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm"
        >
          <span>{info}</span>
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground text-xs underline"
            onClick={() => setInfo(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {snapshot?.tasksTruncated ? (
        <div
          role="status"
          data-testid="tasks-truncated"
          className="border-border bg-muted/50 rounded-xl border px-3.5 py-2.5 text-sm"
        >
          Showing the 500 newest active tasks. Older open tasks are not shown
          here; finish or archive some, or use History to find them.
        </div>
      ) : null}

      {controller.loadError && !snapshot ? (
        <div className="border-border rounded-2xl border p-6 text-center">
          <p className="text-sm">{controller.loadError}</p>
          <Button
            className="mt-3"
            variant="secondary"
            onClick={() => void controller.refresh()}
          >
            Try again
          </Button>
        </div>
      ) : !snapshot ? (
        <p
          role="status"
          className="text-muted-foreground p-6 text-center text-sm"
        >
          Loading tasks…
        </p>
      ) : (
        <>
          {tab === "today" ? (
            <TodayView
              controller={controller}
              scope={todayScope}
              onScopeChange={setTodayScope}
              categoryName={categoryName}
              onToggle={toggle}
              onOpen={(task) => setOpenTaskId(task.id)}
              onGoToMyTasks={() => setTab("mine")}
              onGoToChecklist={(kind) => setTab(kind)}
              onGoToAssigned={manager ? () => setTab("assigned") : undefined}
            />
          ) : null}
          {tab === "all" ? (
            <AllTasksView
              controller={controller}
              categoryName={categoryName}
              contextLabel={contextLabel}
              execute={execute}
              onToggle={toggle}
              onOpen={(task) => setOpenTaskId(task.id)}
              onEdit={(task) => setForm({ task })}
              onReassign={setReassignTask}
              onDelete={setDeleteTask}
            />
          ) : null}
          {tab === "checklists" ? (
            <ChecklistsView
              controller={controller}
              categoryName={categoryName}
              execute={execute}
              onOpen={(task) => setOpenTaskId(task.id)}
              onEdit={(task) => setForm({ task })}
              onNew={() => setForm({ checklistFirst: true })}
            />
          ) : null}
          {tab === "assigned" && manager ? (
            <AssignedView
              controller={controller}
              categoryName={categoryName}
              onToggle={toggle}
              onOpen={(task) => setOpenTaskId(task.id)}
            />
          ) : null}
          {tab === "chores" && chores ? (
            <ChoreWheelView
              key={wheelBoardId ?? "default"}
              initialBoardId={wheelBoardId}
              controller={chores}
              contextLabel={contextLabel}
              onManage={
                manager
                  ? (boardId) => {
                      setManageBoardId(boardId);
                      setManageSection(boardId ? "editor" : "boards");
                      setTab("manage");
                    }
                  : undefined
              }
              onOpenHistory={(boardId) => {
                setHistoryPreset({ scope: "chores", boardId });
                setTab("history");
              }}
            />
          ) : null}
          {tab === "manage" && manager ? (
            <div className="space-y-5">
              {chores ? (
                <nav
                  aria-label="Manage sections"
                  className="-mx-1 overflow-x-auto px-1"
                >
                  <div className="flex gap-1.5">
                    {(
                      [
                        "setup",
                        "editor",
                        "boards",
                        "people",
                        "chores",
                        "rules",
                        "access",
                      ] as const
                    ).map((id) => (
                      <button
                        key={id}
                        type="button"
                        aria-current={manageSection === id ? "page" : undefined}
                        onClick={() => setManageSection(id)}
                        className={cn(
                          "focus-visible:ring-ring min-h-11 rounded-xl px-4 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-2",
                          manageSection === id
                            ? "bg-primary text-primary-foreground"
                            : "border-border bg-surface text-foreground border",
                        )}
                      >
                        {id === "setup"
                          ? "Task setup"
                          : CHORE_SETTINGS_LABELS[id]}
                      </button>
                    ))}
                  </div>
                </nav>
              ) : null}
              {manageSection === "setup" || !chores ? (
                <>
                  <SeriesPanel
                    controller={controller}
                    execute={execute}
                    onEdit={(series) => setForm({ series })}
                  />
                  <TemplatesPanel controller={controller} execute={execute} />
                  <HandoffPanel
                    controller={controller}
                    categoryName={categoryName}
                    onOpen={(task) => setOpenTaskId(task.id)}
                    execute={execute}
                  />
                </>
              ) : (
                <ChoreSettings
                  controller={chores}
                  team={snapshot.team}
                  section={manageSection}
                  onSectionChange={setManageSection}
                  boardId={manageBoardId}
                  onBoardChange={setManageBoardId}
                />
              )}
            </div>
          ) : null}
          {tab === "opening" || tab === "closing" ? (
            <ChecklistView
              kind={tab}
              controller={controller}
              categoryName={categoryName}
              onToggle={toggle}
              onOpen={(task) => setOpenTaskId(task.id)}
              onGoToManage={() => setTab("manage")}
            />
          ) : null}
          {tab === "history" ? (
            <HistoryView
              // A new preset (board's "Run history") starts a fresh filter state.
              key={`${historyPreset?.scope ?? ""}:${historyPreset?.boardId ?? ""}`}
              controller={controller}
              chores={chores}
              preset={historyPreset}
              categoryName={categoryName}
              execute={execute}
              onOpen={(task) => {
                setOpenFallback(task);
                setOpenTaskId(task.id);
              }}
              onEdit={(task) => setForm({ task })}
              onReassign={setReassignTask}
              onDelete={setDeleteTask}
              onFeedEvents={setHistoryEvents}
              onOpenBoard={(boardId) => {
                setWheelBoardId(boardId);
                setTab("chores");
              }}
            />
          ) : null}
          {tab === "mine" ? (
            <MyTasksView
              controller={controller}
              categoryName={categoryName}
              onToggle={toggle}
              onOpen={(task) => setOpenTaskId(task.id)}
            />
          ) : null}
        </>
      )}

      {snapshot && openTask ? (
        <TaskDetailDialog
          key={openTask.id}
          task={openTask}
          viewer={viewer}
          now={controller.now}
          today={snapshot.today}
          timeZone={snapshot.timeZone}
          categoryName={categoryName(openTask.category)}
          events={dialogEvents}
          series={snapshot.series.find(
            (r) => r.id === openTask.recurrenceRuleId,
          )}
          onEditSeries={(series) => {
            setOpenTaskId(null);
            setForm({ series });
          }}
          team={snapshot.team}
          onClose={() => setOpenTaskId(null)}
          onEdit={(task) => {
            setOpenTaskId(null);
            setForm({ task });
          }}
          run={execute}
        />
      ) : null}

      {snapshot && showInbox ? (
        <NotificationsDialog
          notifications={snapshot.notifications}
          unreadCount={snapshot.unreadCount}
          timeZone={snapshot.timeZone}
          onClose={() => setShowInbox(false)}
          onRead={(ids) => void execute({ type: "notificationsRead", ids })}
          onOpenTask={(taskId) => setOpenTaskId(taskId)}
        />
      ) : null}

      {snapshot && form ? (
        <TaskFormDialog
          key={form.task?.id ?? form.series?.id ?? "new"}
          checklistFirst={form.checklistFirst}
          task={form.task}
          series={form.series}
          team={snapshot.team}
          categories={snapshot.categories}
          today={snapshot.today}
          onClose={() => setForm(null)}
          onSubmit={execute}
        />
      ) : null}

      {snapshot && reassignTask ? (
        <ReassignDialog
          key={reassignTask.id}
          task={reassignTask}
          team={snapshot.team}
          run={execute}
          onClose={() => setReassignTask(null)}
        />
      ) : null}

      {deleteTask ? (
        <DeleteTaskDialog
          key={deleteTask.id}
          task={deleteTask}
          run={execute}
          onClose={() => setDeleteTask(null)}
        />
      ) : null}
    </section>
  );
}
