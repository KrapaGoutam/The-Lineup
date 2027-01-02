"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Eraser,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  Rows3,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Trash2,
  Undo2,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";

import type { SignedInUser } from "@/components/login-screen";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  executeBoardActionRemote,
  getAllocationContextForDateAction,
  redoBoardAction,
  undoBoardAction,
} from "@/features/allocation/actions/allocation-actions";
import { getAllocationHistoryWindow } from "@/features/allocation/domain/allocation-history-window";
import { AllocationViewBar } from "@/features/allocation/components/allocation-view-bar";
import { CombinedView } from "@/features/allocation/components/combined/combined-view";
import type {
  AssignRequest,
  ExecResult,
} from "@/features/allocation/components/combined/types";
import { computeDineInMetrics } from "@/features/allocation/domain/dine-in-metrics";
import { buildBoardReadModel } from "@/features/allocation/domain/board-read-model";
import { useBoardRealtime } from "@/features/allocation/hooks/use-board-realtime";
import { AllocationDateFilter } from "@/features/allocation/components/allocation-date-filter";
import { DashboardView } from "@/features/allocation/components/dashboard-view";
import { FloorView } from "@/features/allocation/components/floor-view";
import { openPickerUnlessInnerAction } from "@/features/allocation/components/picker-cell-click";
import { OffMapTables } from "@/features/allocation/components/off-map-tables";
import { ServerBoardView } from "@/features/allocation/components/server-board-view";
import { TableMap } from "@/features/allocation/components/table-map";
import { useTableClaim } from "@/features/allocation/components/table-claim";
import type {
  AllocationContext,
  CrossEditEntry,
} from "@/features/allocation/data/allocation-data";
import type { WorkspaceExpectation } from "@/features/context/domain/workspace-expectation";
import {
  crossEditToActivity,
  type BoardActivityEntry,
} from "@/features/allocation/domain/board-activity";
import {
  DEMO_FLOOR_LAYOUT,
  parseCombinedTableLabel,
} from "@/features/allocation/domain/floor-layout";
import {
  createBoardHistory,
  createRotationBoard,
  executeBoardAction,
  findEarliestEmptyRoundForColumn,
  getNextColumn,
  isCrossColumnEdit,
  mayWriteColumn,
  redoBoard,
  undoBoard,
  type BoardAction,
  type BoardHistory,
  type RotationBoard,
} from "@/features/allocation/domain/rotation-board";
import { canonicalizeTableLabel } from "@/features/allocation/domain/table-input";
import { can } from "@/features/auth/domain/passcode";
import type { TipsAuditEntry } from "@/features/tips/domain/tips-status";
import { team as seedTeam, type TeamMember } from "@/lib/demo-data";
import { DEMO_FLOOR_DESCRIPTOR } from "@/features/allocation/domain/floor-descriptor";
import { FloorDescriptorProvider } from "@/features/allocation/components/floor-descriptor-context";
import { cn } from "@/lib/utils";

const EMPTY_BOARD: RotationBoard = {
  columns: [],
  rounds: [],
  nextRoundNumber: 1,
};

function buildInitialHistory() {
  let history = createBoardHistory(
    createRotationBoard(
      // Seeds the board's starting four columns from the static demo
      // roster once, at first mount only — unrelated to who can be added
      // live afterward (that reads the `team` prop below, not this seed).
      seedTeam.slice(0, 4).map((member, position) => ({
        id: member.id,
        name: member.name,
        position,
        status: "active" as const,
      })),
    ),
  );
  const first = history.present.rounds[0].id;
  for (const [columnId, tableLabel] of [
    ["mia", "12"],
    ["leo", "8"],
    ["ava", "21 + 22"],
    ["noah", "4"],
  ]) {
    history = executeBoardAction(history, {
      type: "assign",
      roundId: first,
      columnId,
      tableLabel,
    });
  }
  // Mia's very first assignment above already opened round 2 (see
  // `ensureTrailingRound`'s doc comment — a round's first value is what
  // creates the next one, not waiting for the whole round to fill), so
  // round 2 already exists as index 1 by the time this runs. It's round
  // 2 itself, not whatever trailing buffer exists past it, where the
  // demo's partial second turn belongs.
  const second = history.present.rounds[1].id;
  for (const [columnId, tableLabel] of [
    ["mia", "15"],
    ["leo", "10"],
  ]) {
    history = executeBoardAction(history, {
      type: "assign",
      roundId: second,
      columnId,
      tableLabel,
    });
  }
  return { past: [], present: history.present, future: [] };
}

// Table Rotation Multi-View Upgrade 1.1: a Grid cell renders one of four
// distinct states (rotation-board.ts's RotationCellStatus) instead of
// just "has a label or not". Empty -> Assign or Skip Turn; Active ->
// Edit/Unassign; Ended/Skipped -> a read-only history badge plus
// Unassign-as-correction (the same clear-cell tool used for plain
// Unassign, unrestricted per the existing audit model -- no separate
// permission gate for correcting history).
//
// Transfer and End Table are intentionally NOT exposed here (Grid and
// Picker both render this component for their shared table) -- they live
// on the occupied-table surfaces: Floor's table panel and Servers' per-
// table dialog (see floor-view.tsx, server-board-view.tsx), which act on
// the whole logical assignment. The underlying board_transfer/
// board_end_table RPCs and the "transfer"/"end-table" BoardAction
// variants are all still fully live -- only this component's buttons
// were removed, not the capability.
function TableEntry({
  cellId,
  value,
  status,
  offMap = false,
  disabled,
  onSubmit,
  onClear,
  onSkipTurn,
}: {
  // "<server>|<turn>" -- a stable handle for automated checks; the visible
  // accessible name stays the shared "Table number or combined tables".
  cellId?: string;
  value: string | null;
  status: "empty" | "active" | "ended" | "skipped";
  // Cross-view integrity (X1): at least one of the cell's tables has no
  // position on the floor map (an unpositioned or free-text table, e.g. "Patio A").
  // It is still a real entry; the badge only says it will not appear as a
  // tile on Floor/Picker.
  offMap?: boolean;
  disabled: boolean;
  onSubmit: (value: string) => void;
  onClear: () => void;
  onSkipTurn: () => void;
}) {
  // Feature 028: an occupied cell used to be a static, permanently
  // read-only badge -- nobody, manager included, had any way to correct
  // an already-assigned table. board_assign's own RPC has always been
  // an upsert (see rotation-board.ts's own note), so this is purely a
  // UI gap: `editing` just toggles which of the two forms below renders
  // for an occupied cell: the same badge as before, or the identical
  // input/submit an empty cell already uses, pre-filled with the
  // current value. No new role logic -- gated by the exact same
  // `disabled` every empty-cell entry already respects.
  const [editing, setEditing] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = form.get("table");
    if (typeof input !== "string" || !input.trim()) return;
    // Feature 011, revised twice: a reason was first made optional, then
    // removed entirely — one input, no second field under it, for every
    // column regardless of whose it is. Attribution (who/what column/
    // when) is recorded by the caller unconditionally for any
    // cross-column write; that was always the actual safeguard, not the
    // reason text.
    onSubmit(input);
    setEditing(false);
    event.currentTarget.reset();
  }

  if (status === "skipped") {
    return (
      <div className="border-border bg-muted/40 flex min-h-14 flex-wrap items-center justify-between gap-1.5 rounded-xl border px-3 py-1.5">
        <span
          role="status"
          className="flex min-h-11 items-center gap-1.5 font-mono text-sm font-bold"
          aria-label="Skip turn"
        >
          0
        </span>
        {!disabled ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={onClear}
            aria-label="Unassign skip turn"
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    );
  }

  if (status === "ended") {
    return (
      <div className="border-border bg-muted/40 flex min-h-14 flex-wrap items-center justify-between gap-1.5 rounded-xl border px-3 py-1.5">
        <span className="flex min-h-11 flex-col justify-center gap-0.5">
          <span className="text-muted-foreground font-mono text-sm font-bold line-through decoration-2">
            Table {value}
          </span>
          <span className="text-muted-foreground text-[10px] tracking-[0.08em] uppercase">
            Ended{offMap ? " · Off-map" : ""}
          </span>
        </span>
        {!disabled ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={onClear}
            aria-label={`Unassign ended table ${value}`}
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
    );
  }

  if (status === "active" && !editing) {
    return (
      <div className="border-border bg-background/80 flex min-h-14 flex-wrap items-center justify-between gap-1.5 rounded-xl border px-3 py-1.5">
        <span className="flex min-h-11 items-center gap-1.5 font-mono text-sm font-bold">
          Table {value}
          <span
            className="size-2 flex-none rounded-full bg-emerald-300"
            aria-label="Recorded"
          />
          {offMap ? <Badge tone="warning">Off-map</Badge> : null}
        </span>
        {!disabled ? (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setEditing(true)}
              aria-label={`Edit table ${value}`}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClear}
              aria-label={`Unassign table ${value}`}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="flex min-h-14 gap-2">
      <Input
        name="table"
        aria-label="Table number or combined tables"
        data-cell={cellId}
        placeholder={disabled ? "Not available" : "Table #"}
        disabled={disabled}
        defaultValue={value ?? ""}
        autoFocus={editing}
        className="min-w-0 font-mono"
      />
      {editing ? (
        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={() => setEditing(false)}
          aria-label="Cancel edit"
        >
          <X aria-hidden="true" />
        </Button>
      ) : null}
      <Button
        size="icon"
        type="submit"
        disabled={disabled}
        aria-label={editing ? "Save table" : "Add table"}
      >
        {editing ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}
      </Button>
      {status === "empty" && !disabled ? (
        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={onSkipTurn}
          aria-label="Skip turn"
          title="Skip turn"
        >
          <SkipForward aria-hidden="true" />
        </Button>
      ) : null}
    </form>
  );
}

export function AllocationWorkspace({
  user,
  team,
  boardLocked,
  onReopenTips,
  tipsAuditLog,
  demoMode,
  restaurantSlug,
  initialContext: parentContext = null,
  onSessionInvalid,
  expectedContext = null,
  locationName = null,
  initialView = "combined",
}: {
  user: SignedInUser;
  team: TeamMember[];
  boardLocked: boolean;
  onReopenTips: (reason: string) => void;
  tipsAuditLog: TipsAuditEntry[];
  demoMode: boolean;
  restaurantSlug: string;
  initialContext?: AllocationContext | null;
  // Feature 017: called instead of setting the local error banner when a
  // board action's result reports sessionInvalid (this person was
  // deactivated mid-session, most commonly) -- the parent owns signing
  // out, this component only detects and reports it.
  onSessionInvalid: () => void;
  expectedContext?: WorkspaceExpectation | null;
  // V2.0.4: the active branch's display name (Combined View's header).
  locationName?: string | null;
  /** Internal / test override for active view. Defaults to "combined". */
  initialView?:
    | "combined"
    | "grid"
    | "floor"
    | "picker"
    | "servers"
    | "dashboard";
}) {
  const router = useRouter();
  const isManager = user.role !== "server";
  // V2.0.15 F-04: a live (Realtime / refocus) refresh reads ONLY the allocation context through
  // the existing authorised action instead of re-running the whole page loader (schedule, tips,
  // module and context lists). The result overrides the parent's snapshot only while the parent
  // has not delivered a newer one, so a full refresh (context switch, mutation revalidation)
  // always wins.
  const [liveOverride, setLiveOverride] = useState<{
    base: AllocationContext | null;
    ctx: AllocationContext;
  } | null>(null);
  const initialContext =
    liveOverride && liveOverride.base === parentContext
      ? liveOverride.ctx
      : parentContext;
  const [history, setHistory] = useState<BoardHistory>(() =>
    demoMode
      ? buildInitialHistory()
      : createBoardHistory(initialContext?.board ?? EMPTY_BOARD),
  );
  const [eventCount, setEventCount] = useState(
    () => initialContext?.eventCount ?? 6,
  );
  const [crossEditLog, setCrossEditLog] = useState<CrossEditEntry[]>(
    () => initialContext?.crossEditLog ?? [],
  );
  // #109 U2: server-read board events, presented by board-activity.ts.
  const [recentActivity, setRecentActivity] = useState<BoardActivityEntry[]>(
    () => initialContext?.recentActivity ?? [],
  );
  const [serviceSessionId, setServiceSessionId] = useState<number | null>(
    () => initialContext?.serviceSessionId ?? null,
  );
  const [canUndo, setCanUndo] = useState(
    () => initialContext?.canUndo ?? false,
  );
  const [canRedo, setCanRedo] = useState(
    () => initialContext?.canRedo ?? false,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  // Neutral, non-error message (e.g. "T6 is already assigned to TestOwner.").
  const [notice, setNotice] = useState<string | null>(null);
  const [showReopenForm, setShowReopenForm] = useState(false);
  const [reopenError, setReopenError] = useState("");
  // Table Allocation V2.0.4: Combined is the sole user-facing Table Allocation view.
  // Defaults to "combined" directly without briefly rendering Grid.
  const [activeView, setActiveView] = useState<
    "combined" | "grid" | "floor" | "picker" | "servers" | "dashboard"
  >(initialView ?? "combined");
  const isCombined = activeView === "combined";
  // Picker: which Grid cell the next table tap assigns into. Cleared
  // after each assignment and whenever the view changes away from Picker.
  const [pickerTarget, setPickerTarget] = useState<{
    roundId: string;
    columnId: string;
  } | null>(null);
  // Table Rotation Multi-View Upgrade 1.1 (multi-table): the TableMap
  // opens as a popup once a cell is selected, rather than always
  // rendering inline below the rotation table. Gated on `!!pickerTarget`
  // at the render site too, so it can never show with nothing selected.
  const [pickerMapOpen, setPickerMapOpen] = useState(false);
  const board = history.present;

  // Feature 028: `initialContext` (the Server Component's own page-load
  // read, page-data.ts) always means "today" -- its call site never
  // passes a date. Captured once at mount so it survives whatever the
  // user later browses to; recomputed client-side only when there's no
  // real context to read it from (demo mode, or no location set up yet).
  const [todayDate] = useState(
    () => initialContext?.serviceDate ?? new Date().toISOString().slice(0, 10),
  );
  const [viewDate, setViewDate] = useState(todayDate);
  const isHistoricalView = viewDate !== todayDate;
  const [dateLoading, setDateLoading] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);

  // A fresh initialContext arrives either from this browser's own action
  // completing (revalidatePath re-fetches automatically) or from the
  // Realtime subscription below calling router.refresh() after someone
  // else's change. Either way, it's the authoritative state for *today*
  // -- resync local state from it rather than leaving the lazy useState
  // initializer stuck on whatever was true at first mount (the same
  // staleness bug Phase B/D already hit once with schedule/tips state).
  // Done during render (React's own documented pattern for "adjust state
  // when a prop changes"), not in an effect -- an effect would commit the
  // stale frame first and only correct it a tick later. Guarded to only
  // today's view: `initialContext` never reflects a browsed-to historical
  // date, so applying it while isHistoricalView is true would silently
  // snap the board back to today underneath someone reading the past.
  const [syncedContext, setSyncedContext] = useState(initialContext);
  if (!demoMode && !isHistoricalView && initialContext !== syncedContext) {
    setSyncedContext(initialContext);
    setHistory(createBoardHistory(initialContext?.board ?? EMPTY_BOARD));
    setEventCount(initialContext?.eventCount ?? 0);
    setCrossEditLog(initialContext?.crossEditLog ?? []);
    setRecentActivity(initialContext?.recentActivity ?? []);
    setServiceSessionId(initialContext?.serviceSessionId ?? null);
    setCanUndo(initialContext?.canUndo ?? false);
    setCanRedo(initialContext?.canRedo ?? false);
  }

  // Feature 028. Demo mode has no multi-day historical data model (the
  // board is pure client-side, in-memory, undated) -- matches the
  // established precedent of Payroll being simply absent in demo mode,
  // rather than fabricating fake historical data that would look like an
  // uneventful but real day. The date filter still moves in demo mode
  // (so the control itself is honestly demonstrable), but the board
  // section renders a dedicated notice instead of a board.
  const showDemoHistoricalNotice = demoMode && isHistoricalView;

  async function changeViewDate(nextDate: string) {
    if (nextDate === viewDate) return;
    setDateError(null);

    const { minDate, maxDate } = getAllocationHistoryWindow(todayDate);
    if (nextDate < minDate || nextDate > maxDate) {
      setDateError(
        nextDate > maxDate
          ? "You can't browse to a date in the future."
          : "Table Allocation history is only available for the past 7 days.",
      );
      return;
    }

    // Demo mode's board is pure client-side, in-memory, and undated --
    // `history` is its only source of truth, never `initialContext`
    // (which stays null throughout demo mode). Moving the date pointer,
    // in either direction, never touches it: only isHistoricalView
    // (derived from viewDate) changes, which swaps in the notice below.
    if (demoMode) {
      setViewDate(nextDate);
      return;
    }

    if (nextDate === todayDate) {
      setViewDate(nextDate);
      setSyncedContext(initialContext);
      setHistory(createBoardHistory(initialContext?.board ?? EMPTY_BOARD));
      setEventCount(initialContext?.eventCount ?? 0);
      setCrossEditLog(initialContext?.crossEditLog ?? []);
      setRecentActivity(initialContext?.recentActivity ?? []);
      setServiceSessionId(initialContext?.serviceSessionId ?? null);
      setCanUndo(initialContext?.canUndo ?? false);
      setCanRedo(initialContext?.canRedo ?? false);
      // The cached context may predate events that happened while the user
      // was browsing history -- never trust it as current (REAL-001).
      router.refresh();
      return;
    }

    setDateLoading(true);
    const result = await getAllocationContextForDateAction({
      restaurantSlug,
      serviceDate: nextDate,
      expectedContext: expectedContext ?? undefined,
    });
    setDateLoading(false);
    if (!result.ok) {
      setDateError(result.error);
      return;
    }
    setViewDate(nextDate);
    setHistory(createBoardHistory(result.data.board));
    setEventCount(result.data.eventCount);
    setCrossEditLog(result.data.crossEditLog);
    setRecentActivity(result.data.recentActivity);
    setServiceSessionId(result.data.serviceSessionId);
    setCanUndo(result.data.canUndo);
    setCanRedo(result.data.canRedo);
  }

  const parentContextRef = useRef(parentContext);
  const liveInFlight = useRef(false);
  const liveQueued = useRef(false);
  useEffect(() => {
    parentContextRef.current = parentContext;
  });
  const refreshLive = useCallback(async () => {
    if (demoMode) return;
    // Coalesce: one read at a time; a burst of events costs at most one follow-up read.
    if (liveInFlight.current) {
      liveQueued.current = true;
      return;
    }
    liveInFlight.current = true;
    try {
      do {
        liveQueued.current = false;
        try {
          const result = await getAllocationContextForDateAction({
            restaurantSlug,
            serviceDate: todayDate,
            expectedContext: expectedContext ?? undefined,
          });
          if (
            result.ok &&
            !result.data.isHistorical &&
            result.data.serviceDate === todayDate
          ) {
            setLiveOverride({
              base: parentContextRef.current,
              ctx: result.data,
            });
          } else if (!result.ok && result.sessionInvalid) {
            onSessionInvalid();
          } else {
            // Anything unexpected (stale workspace, day rollover, error): the
            // full authoritative refresh.
            router.refresh();
          }
        } catch {
          router.refresh();
        }
      } while (liveQueued.current);
    } finally {
      liveInFlight.current = false;
    }
  }, [
    demoMode,
    restaurantSlug,
    todayDate,
    expectedContext,
    onSessionInvalid,
    router,
  ]);

  // Realtime: every board-mutating RPC inserts a board_events row
  // regardless of which table it actually changed, so subscribing to that
  // one table, filtered to this session, is sufficient to learn about every
  // kind of change. Before a session exists yet (an all-empty board),
  // watch service_sessions for the organization instead, just to learn the
  // moment one gets created.
  //
  // D-03: the subscription is only ever created AFTER the signed-in user's
  // JWT is applied to the Realtime socket (never as anon), is rebuilt when
  // the person or the session changes, and refetches authoritative state
  // on every re-subscribe -- see use-board-realtime.ts.
  useBoardRealtime({
    enabled: !demoMode,
    userId: user.profileId,
    organizationId: user.organizationId,
    serviceSessionId,
    onInvalidate: () => void refreshLive(),
  });

  // Production stability hotfix (multi-device sync, reconnect safety):
  // the Realtime subscription above only pushes events it actually
  // received while connected -- a tablet that slept, backgrounded the
  // tab, or lost wifi and reconnects gets no backlog of whatever it
  // missed, so it can sit on stale data indefinitely until the next new
  // event happens to arrive. This is deliberately a *secondary* safety
  // net, not the primary sync mechanism: a single revalidation
  // (router.refresh(), the same one-shot re-fetch used everywhere else
  // in this file, never a reload or a poll) whenever the tab becomes
  // visible again or the browser regains network connectivity -- exactly
  // the two moments a missed-backlog gap can exist. Debounced against
  // firing twice for the same moment (e.g. focus and reconnect landing
  // together).
  useEffect(() => {
    if (demoMode) return;
    let lastRefreshAt = 0;
    function revalidateIfDue() {
      const now = Date.now();
      if (now - lastRefreshAt < 2000) return;
      lastRefreshAt = now;
      void refreshLive();
    }
    function onVisibilityChange() {
      if (document.visibilityState === "visible") revalidateIfDue();
    }
    window.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", revalidateIfDue);
    window.addEventListener("online", revalidateIfDue);
    return () => {
      window.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", revalidateIfDue);
      window.removeEventListener("online", revalidateIfDue);
    };
  }, [demoMode, refreshLive]);

  const visibleColumns = useMemo(
    () =>
      board.columns
        .filter(({ status }) => status !== "removed")
        .sort((a, b) => a.position - b.position),
    [board.columns],
  );
  // Table Rotation Multi-View: Quick Add's clocked-in prioritization --
  // a suggestion/ordering signal only, never an auto-add (see
  // allocation-data.ts's clockedInProfileIds doc comment). Demo mode has
  // no attendance data, so this is simply empty there and the order is
  // unaffected.
  const clockedInProfileIds = initialContext?.clockedInProfileIds ?? [];
  const roster = initialContext?.team ?? team;
  const availableMembers = roster
    .filter((member) => !visibleColumns.some(({ id }) => id === member.id))
    .sort((a, b) => {
      const aClockedIn = clockedInProfileIds.includes(a.id);
      const bClockedIn = clockedInProfileIds.includes(b.id);
      if (aClockedIn === bClockedIn) return 0;
      return aClockedIn ? -1 : 1;
    });
  // FRONT-003: "next" is decided from cell STATUS (a skipped turn is a
  // recorded turn with no label), by the same domain function the read
  // model uses -- not from label presence.
  const nextColumn = getNextColumn(board);

  // Table Rotation Multi-View: Floor's physical layout -- demo mode uses
  // the static approved layout (no attendance/dining_tables data exists
  // there); real mode uses whatever this location has actually
  // registered in dining_tables (empty until someone has). Recomputed
  // from `board` on every render, same as the Grid, so Floor and Grid
  // always agree.
  // Table Rotation V2 Part 1 (1C): ONE read model feeds Floor, Picker,
  // Servers and Dashboard (Grid renders `board` itself). Nothing below
  // re-derives occupancy, counts or "who is next" on its own.
  const readModel = useMemo(() => {
    const floorLayout = demoMode
      ? DEMO_FLOOR_LAYOUT
      : (initialContext?.physicalTables ?? []);
    return buildBoardReadModel({
      board,
      layout: floorLayout,
      // Every registered table incl. unpositioned ones (off-map), so they are
      // represented instead of dropped. Demo mode: the static layout is the
      // whole registry.
      registry: demoMode ? undefined : initialContext?.registeredTables,
      team,
    });
  }, [
    demoMode,
    initialContext?.physicalTables,
    initialContext?.registeredTables,
    board,
    team,
  ]);
  const resolvedTables = readModel.tables;
  // Production stability hotfix: distinguishes "this location has zero
  // registered tables" from "the tables query itself failed" -- see
  // table-map.tsx's `loadError` prop and allocation-data.ts's
  // physicalTablesQueryFailed. Demo mode has no such query to fail.
  const physicalTablesLoadError = demoMode
    ? false
    : initialContext === null
      ? true
      : (initialContext.physicalTablesQueryFailed ?? false);

  // Picker popup: the server/turn context shown in the dialog's title --
  // "Choose a table for {server} · Turn {N}" -- so the operator doesn't
  // have to remember which cell they just tapped.
  const pickerColumnForTarget = pickerTarget
    ? visibleColumns.find((column) => column.id === pickerTarget.columnId)
    : undefined;
  const pickerRoundForTarget = pickerTarget
    ? board.rounds.find((round) => round.id === pickerTarget.roundId)
    : undefined;

  // Feature 028: a historical view is read-only for the same reason
  // boardLocked is -- both collapse into this one flag everywhere the UI
  // gates a write, so a browsed-to previous day never has to be handled
  // as a second, separate condition throughout the render below. The RPC
  // layer enforces the historical half independently too (see
  // 20260908210000_assert_board_not_locked_historical_date.sql) since a
  // client that already holds a past day's serviceSessionId could
  // otherwise call executeBoardActionRemote directly, bypassing this.
  const readOnly = boardLocked || isHistoricalView;
  // Table Rotation Multi-View: Active Floor Operations (add/clear row,
  // clear column/board, reorder, pause/resume, remove server, quick add)
  // are open to every active member, not just managers -- distinct from
  // `isManager`, which still gates the unrelated tips-reopen control
  // below. Server-side enforcement is the real gate (RLS/RPC, see
  // supabase/migrations/20260919120000_table_rotation_multi_view_foundation.sql);
  // this only controls visibility.
  const canOperateFloor = can(user.role, "allocation:operate") && !readOnly;

  // Canonical table input (#157): "1" is "T1" when T1 is registered. The
  // database re-resolves every label itself (board_assign is the authority);
  // this mirror only lets the Grid, the dialog and the optimistic state show
  // the canonical table at once and keeps demo mode (no database) honest.
  const tableRegistry = demoMode
    ? DEMO_FLOOR_LAYOUT
    : (initialContext?.registeredTables ?? []);
  const canonicalLabel = (label: string) =>
    canonicalizeTableLabel(label, tableRegistry) || label;

  // V2.0.4: ONE metric derivation for the Combined strip and the Dashboard's
  // "Dine-in Today" card (class from the registry, transfers not recounted).
  const dineInMetrics = useMemo(
    () => computeDineInMetrics({ board, registry: tableRegistry }),
    // tableRegistry is derived from these two inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, demoMode, initialContext?.registeredTables],
  );

  async function execute(rawAction: BoardAction): Promise<ExecResult> {
    // Defense in depth, same principle as RLS re-checking eligibility
    // server-side: the freeze banner disables the UI, but the mutation path
    // itself refuses too, in case a control somehow slips through disabled.
    if (readOnly) {
      return { ok: false, error: "The board is read-only right now." };
    }

    const action: BoardAction =
      rawAction.type === "assign" || rawAction.type === "end-and-assign"
        ? { ...rawAction, tableLabel: canonicalLabel(rawAction.tableLabel) }
        : rawAction;

    // Applied immediately in both modes -- demo mode has nothing else;
    // real mode gets the same instant feedback while the write is still
    // in flight, then either stays (the common case) or gets corrected by
    // the automatic refresh that follows a successful revalidatePath, or
    // rolled back below if the write itself failed.
    const previousHistory = history;
    // Demo mode has no database to refuse an invalid change, so a no-op
    // reducer result is the refusal (V2.0.4: callers show it, e.g. the quick
    // picker keeps its popup open instead of closing on a write that did not
    // happen).
    if (demoMode && executeBoardAction(history, action) === history) {
      return { ok: false, error: "That change isn't valid right now." };
    }
    setHistory((current) => executeBoardAction(current, action));
    setEventCount((count) => count + 1);

    if (demoMode) return { ok: true };

    const result = await executeBoardActionRemote({
      restaurantSlug,
      organizationId: user.organizationId,
      locationId: initialContext?.locationId ?? "",
      timeZone: initialContext?.timeZone ?? "America/Chicago",
      serviceSessionId,
      action,
      expectedContext: expectedContext ?? undefined,
    });
    if (!result.ok) {
      setHistory(previousHistory);
      setEventCount((count) => count - 1);
      if (result.sessionInvalid) {
        onSessionInvalid();
        return { ok: false, error: result.error };
      }
      if (result.contextStale) {
        setActionError(result.error);
        router.refresh();
        return { ok: false, error: result.error };
      }
      // Stale client: the database says the table is held. Show the same
      // decision a fresh client would have, and pull the authoritative state.
      if (result.conflict && action.type === "assign") {
        claim.presentServerConflict(
          {
            label: action.tableLabel,
            columnId: action.columnId,
            roundId: action.roundId,
            endPrevious: action.endPrevious ?? false,
          },
          result.conflict,
        );
        router.refresh();
        // The shared occupied-table dialog now owns the decision.
        return { ok: true, deferred: true };
      }
      setActionError(result.error);
      return { ok: false, error: result.error };
    }
    setServiceSessionId(result.data.serviceSessionId);
    return { ok: true };
  }

  // Cross-view integrity (X2): ONE occupied-table flow for every assignment
  // origin (Grid, Floor, Picker, Servers). See table-claim.tsx.
  const claim = useTableClaim({
    board,
    disabled: !canOperateFloor,
    canonicalize: canonicalLabel,
    onAssign: ({
      label,
      columnId,
      roundId,
      confirmTransfer,
      endWholeAssignment,
      endPrevious,
    }) => {
      execute({
        type: "assign",
        roundId,
        columnId,
        tableLabel: label,
        confirmTransfer,
        endWholeAssignment,
        endPrevious,
      });
      logCrossEdit(columnId);
    },
    onTransfer: ({ sourceRoundId, sourceColumnId, destColumnId }) =>
      execute({
        type: "transfer",
        sourceRoundId,
        sourceColumnId,
        destColumnId,
      }),
    onNotice: setNotice,
  });

  // Attribution for every cross-column write (kept for the demo activity feed;
  // real mode reads events).
  function logCrossEdit(columnId: string) {
    if (!isCrossColumnEdit({ profileId: user.profileId, columnId })) return;
    const column = board.columns.find(({ id }) => id === columnId);
    setCrossEditLog((log) => [
      ...log,
      {
        at: new Date().toISOString(),
        actorName: user.name,
        columnName: column?.name ?? "",
      },
    ]);
  }

  async function undo() {
    if (readOnly) return;
    if (demoMode) {
      setHistory((current) => undoBoard(current));
      return;
    }
    if (serviceSessionId === null) return;
    const result = await undoBoardAction({
      restaurantSlug,
      organizationId: user.organizationId,
      serviceSessionId,
      expectedContext: expectedContext ?? undefined,
    });
    if (!result.ok) {
      if (result.sessionInvalid) onSessionInvalid();
      else if (result.contextStale) {
        setActionError(result.error);
        router.refresh();
      } else setActionError(result.error);
    }
  }

  async function redo() {
    if (readOnly) return;
    if (demoMode) {
      setHistory((current) => redoBoard(current));
      return;
    }
    if (serviceSessionId === null) return;
    const result = await redoBoardAction({
      restaurantSlug,
      organizationId: user.organizationId,
      serviceSessionId,
      expectedContext: expectedContext ?? undefined,
    });
    if (!result.ok) {
      if (result.sessionInvalid) onSessionInvalid();
      else if (result.contextStale) {
        setActionError(result.error);
        router.refresh();
      } else setActionError(result.error);
    }
  }

  function submitReopen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReopenError("");
    const reason = String(
      new FormData(event.currentTarget).get("reason") ?? "",
    ).trim();
    if (reason.length < 3) {
      setReopenError("Enter a short reason (at least 3 characters).");
      return;
    }
    onReopenTips(reason);
    setShowReopenForm(false);
  }

  // A Grid cell is "off-map" when any of its tables has no position on the
  // floor map. Not judged while the map has no tables at all (not configured
  // yet, or the query failed) -- then nothing is meaningfully off the map.
  const mappedLabels = new Set(readModel.tables.map(({ label }) => label));
  function isOffMap(label: string) {
    if (mappedLabels.size === 0 || physicalTablesLoadError) return false;
    return parseCombinedTableLabel(label).some(
      (part) => !mappedLabels.has(part),
    );
  }

  const lastTipsAuditEntry = tipsAuditLog.at(-1);

  // Picker: a map tile or an off-map row was chosen for the selected cell.
  // Picker is a rotation-cell-driven surface, not a physical-operations one --
  // it never triggers Floor's "server already has tables" dialog; assigning
  // here creates a new active row at the selected cell, additive to whatever
  // else this server already holds (Upgrade 1.1 multi-table). A table that is
  // not free goes through the shared occupied-table flow instead.
  function pickTable(label: string) {
    if (!pickerTarget) return;
    const request = {
      label,
      columnId: pickerTarget.columnId,
      roundId: pickerTarget.roundId,
    };
    setPickerTarget(null);
    setPickerMapOpen(false);
    if (claim.intercept(request)) return;
    execute({
      type: "assign",
      roundId: request.roundId,
      columnId: request.columnId,
      tableLabel: label,
    });
  }

  // V2.0.4: Combined's "assign this table to this server" -- the SAME
  // occupied-table flow and trusted assign every other view uses, targeting the
  // server's own earliest empty turn (or the exact turn a cell asked for).
  async function assignFromCombined({
    label,
    columnId,
    roundId,
  }: AssignRequest): Promise<ExecResult> {
    const targetRound =
      roundId ?? findEarliestEmptyRoundForColumn(board, columnId)?.id;
    if (!targetRound) {
      return {
        ok: false,
        error: "This server has no open turn yet. Add a row and try again.",
      };
    }
    if (claim.intercept({ label, columnId, roundId: targetRound })) {
      return { ok: true, deferred: true };
    }
    const result = await execute({
      type: "assign",
      roundId: targetRound,
      columnId,
      tableLabel: label,
    });
    // A deferred result opened the occupied-table dialog: nothing was written.
    if (result.ok && !result.deferred) logCrossEdit(columnId);
    return result;
  }

  // Host Stand tray shortcut: End the holder's whole assignment and give the table to
  // this server in ONE atomic assign (claim.endAndAssignNow -> execute assign with
  // confirmTransfer + endWholeAssignment). Not-plain situations fall back to the
  // existing decision dialog; a free table is an ordinary assign.
  async function endAndAssignFromCombined({
    label,
    columnId,
    roundId,
  }: AssignRequest): Promise<ExecResult> {
    const targetRound =
      roundId ?? findEarliestEmptyRoundForColumn(board, columnId)?.id;
    if (!targetRound) {
      return {
        ok: false,
        error: "This server has no open turn yet. Add a row and try again.",
      };
    }
    const outcome = claim.endAndAssignNow({
      label,
      columnId,
      roundId: targetRound,
    });
    if (outcome === "committed") return { ok: true };
    if (outcome === "presented") return { ok: true, deferred: true };
    return assignFromCombined({ label, columnId, roundId: targetRound });
  }

  // Decoupled view switcher: removed from user workstation layout, preserved
  // for automated test harnesses and headless tooling.
  const decoupledViewTabs = (
    <div className="sr-only" role="tablist" aria-label="Table rotation view">
      <button
        type="button"
        role="tab"
        aria-selected={activeView === "combined"}
        onClick={() => setActiveView("combined")}
      >
        Combined
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeView === "grid"}
        onClick={() => setActiveView("grid")}
      >
        Grid
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeView === "floor"}
        onClick={() => setActiveView("floor")}
      >
        Floor
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeView === "picker"}
        onClick={() => setActiveView("picker")}
      >
        Picker
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeView === "servers"}
        onClick={() => setActiveView("servers")}
      >
        Servers
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeView === "dashboard"}
        onClick={() => setActiveView("dashboard")}
      >
        Dashboard
      </button>
    </div>
  );

  const dateRow = (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <AllocationDateFilter
        serviceDate={viewDate}
        today={todayDate}
        onChange={changeViewDate}
        disabled={dateLoading}
      />
      {dateLoading ? (
        <p className="text-muted-foreground text-xs">Loading that day…</p>
      ) : null}
    </div>
  );

  return (
    <FloorDescriptorProvider
      descriptor={
        demoMode
          ? DEMO_FLOOR_DESCRIPTOR
          : (initialContext?.floorDescriptor ?? null)
      }
    >
      <div className={cn("space-y-4", isCombined && "space-y-2")}>
        {!demoMode && initialContext?.boardLoadError && !isHistoricalView ? (
          <div
            role="alert"
            className="border-destructive/30 bg-destructive/10 flex items-center justify-between gap-3 rounded-xl border px-4 py-2 text-sm"
          >
            <span className="text-destructive">
              {initialContext.boardLoadError}
            </span>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground text-xs underline"
              onClick={() => router.refresh()}
            >
              Refresh
            </button>
          </div>
        ) : null}
        {!demoMode &&
        !isHistoricalView &&
        (initialContext?.claimDivergences.length ?? 0) > 0 ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100"
          >
            <span>
              Table ownership on screen disagrees with the floor ledger for{" "}
              {initialContext!.claimDivergences
                .map((divergence) => `Table ${divergence.label}`)
                .join(", ")}
              . Refresh to resync.
            </span>
            <button
              type="button"
              className="text-xs underline"
              onClick={() => router.refresh()}
            >
              Refresh
            </button>
          </div>
        ) : null}
        {notice ? (
          <div
            role="status"
            className="border-border bg-muted/40 flex items-center justify-between rounded-xl border px-4 py-2 text-sm"
          >
            <span>{notice}</span>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground text-xs underline"
              onClick={() => setNotice(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {actionError ? (
          <div className="border-destructive/30 bg-destructive/10 flex items-center justify-between rounded-xl border px-4 py-2 text-sm">
            <span className="text-destructive">{actionError}</span>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground text-xs underline"
              onClick={() => setActionError(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {isCombined ? null : (
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <Badge tone="accent">Module 2</Badge>
                <Badge tone="success">
                  <span className="size-1.5 rounded-full bg-emerald-300" /> Live
                  board
                </Badge>
              </div>
              <h1 className="text-3xl font-semibold tracking-[-0.04em]">
                Table allocation rotation
              </h1>
              <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
                Add each table as it is assigned. The next row opens
                automatically when every active server has a turn.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={undo}
                disabled={
                  (demoMode ? history.past.length === 0 : !canUndo) || readOnly
                }
              >
                <Undo2 aria-hidden="true" /> Undo
              </Button>
              <Button
                variant="secondary"
                onClick={redo}
                disabled={
                  (demoMode ? history.future.length === 0 : !canRedo) ||
                  readOnly
                }
              >
                <Redo2 aria-hidden="true" /> Redo
              </Button>
              {canOperateFloor ? (
                <Button
                  variant="outline"
                  onClick={() => execute({ type: "add-row" })}
                >
                  <Rows3 aria-hidden="true" /> Add row
                </Button>
              ) : null}
              {canOperateFloor ? (
                <Button
                  variant="outline"
                  onClick={() => execute({ type: "clear-board" })}
                >
                  <Eraser aria-hidden="true" /> Clear board
                </Button>
              ) : null}
            </div>
          </div>
        )}

        {decoupledViewTabs}
        <AllocationViewBar view={activeView} onSelect={setActiveView} />
        {isCombined ? null : dateRow}

        {dateError ? (
          <div className="border-destructive/30 bg-destructive/10 flex items-center justify-between rounded-xl border px-4 py-2 text-sm">
            <span className="text-destructive">{dateError}</span>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground text-xs underline"
              onClick={() => setDateError(null)}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {isHistoricalView && !showDemoHistoricalNotice ? (
          <div className="border-border bg-muted/40 text-muted-foreground flex items-center justify-between rounded-xl border px-4 py-2 text-sm">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
              You&apos;re viewing {viewDate} — a previous day. This board is
              read-only.
            </div>
            {isCombined ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => changeViewDate(todayDate)}
              >
                <RotateCcw className="mr-1 size-3" aria-hidden="true" /> Back to
                today
              </Button>
            ) : null}
          </div>
        ) : null}

        {boardLocked && !isHistoricalView ? (
          <Card className="border-amber-400/30 bg-amber-400/10">
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="flex items-center gap-2 text-sm font-medium text-amber-100">
                <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
                Tips are finalized for today — the board is locked for everyone.
              </p>
              {isManager ? (
                showReopenForm ? (
                  <form
                    onSubmit={submitReopen}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Input
                      name="reason"
                      placeholder="Reason for reopening"
                      aria-label="Reason for reopening tips"
                      className="h-9 w-48"
                      required
                      minLength={3}
                    />
                    <Button type="submit" size="sm">
                      Confirm
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowReopenForm(false)}
                    >
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowReopenForm(true)}
                  >
                    Reopen tips for corrections
                  </Button>
                )
              ) : null}
            </CardContent>
            {reopenError ? (
              <CardContent className="pt-0">
                <p className="text-destructive text-xs" aria-live="polite">
                  {reopenError}
                </p>
              </CardContent>
            ) : null}
            {lastTipsAuditEntry ? (
              <CardContent className="text-muted-foreground pt-0 text-xs">
                Last: {lastTipsAuditEntry.action} by{" "}
                {lastTipsAuditEntry.actorName}
                {lastTipsAuditEntry.reason
                  ? ` — ${lastTipsAuditEntry.reason}`
                  : ""}
              </CardContent>
            ) : null}
          </Card>
        ) : null}

        {showDemoHistoricalNotice ? (
          <Card>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="bg-muted text-muted-foreground grid size-10 flex-none place-items-center rounded-xl">
                  <ShieldAlert className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold">Demo mode only shows today</p>
                  <p className="text-muted-foreground text-xs">
                    Browsing past service days needs a real, signed-in
                    organization — this demo board has no historical data to
                    show for {viewDate}.
                  </p>
                </div>
              </div>
              {isCombined ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => changeViewDate(todayDate)}
                >
                  <RotateCcw className="mr-1 size-3" aria-hidden="true" /> Back
                  to today
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <>
            {activeView === "dashboard" || isCombined ? null : (
              <section
                className="grid gap-3 sm:grid-cols-3"
                aria-label="Allocation summary"
              >
                <Card>
                  <CardContent>
                    <p className="text-muted-foreground text-xs font-semibold tracking-[0.12em] uppercase">
                      Servers on floor
                    </p>
                    <p className="mt-2 text-2xl font-semibold">
                      {
                        visibleColumns.filter(
                          ({ status }) => status === "active",
                        ).length
                      }
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent>
                    <p className="text-muted-foreground text-xs font-semibold tracking-[0.12em] uppercase">
                      Next turn
                    </p>
                    <p className="mt-2 text-2xl font-semibold">
                      {nextColumn?.name.split(" ")[0] ?? "New round"}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent>
                    <p className="text-muted-foreground text-xs font-semibold tracking-[0.12em] uppercase">
                      Recorded events
                    </p>
                    <p className="mt-2 text-2xl font-semibold">{eventCount}</p>
                  </CardContent>
                </Card>
              </section>
            )}

            {canOperateFloor && availableMembers.length && !isCombined ? (
              <Card className="border-primary/15">
                <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <span className="bg-primary/10 text-primary grid size-10 place-items-center rounded-xl">
                      <UserPlus className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-semibold">Floor team changed?</p>
                      <p className="text-muted-foreground text-xs">
                        Add a server column without rebuilding the board.
                        {clockedInProfileIds.length
                          ? " Clocked-in staff are listed first."
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {availableMembers.map((member) => {
                      const clockedIn = clockedInProfileIds.includes(member.id);
                      return (
                        <Button
                          key={member.id}
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            execute({
                              type: "add-column",
                              column: {
                                id: member.id,
                                name: member.name,
                                position: board.columns.length,
                                status: "active",
                              },
                            })
                          }
                        >
                          <Plus aria-hidden="true" /> {member.shortName}
                          {clockedIn ? (
                            <span
                              className="size-1.5 rounded-full bg-emerald-300"
                              aria-label="Clocked in"
                            />
                          ) : null}
                        </Button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {activeView === "combined" ? (
              <CombinedView
                board={board}
                columns={visibleColumns}
                team={team}
                readModel={readModel}
                metrics={dineInMetrics}
                roster={roster}
                clockedInProfileIds={clockedInProfileIds}
                locationName={locationName}
                scopeKey={initialContext?.locationId ?? "demo"}
                liveLabel={
                  demoMode
                    ? isHistoricalView
                      ? `${viewDate} (Demo)`
                      : "Demo board"
                    : isHistoricalView
                      ? `${viewDate} (Read-only)`
                      : "Live board"
                }
                tablesLoadError={physicalTablesLoadError}
                disabled={!canOperateFloor}
                readOnly={readOnly}
                canUndo={demoMode ? history.past.length > 0 : canUndo}
                canRedo={demoMode ? history.future.length > 0 : canRedo}
                serviceDate={viewDate}
                todayDate={todayDate}
                onDateChange={changeViewDate}
                dateLoading={dateLoading}
                execute={execute}
                onAssign={assignFromCombined}
                onEndAndAssign={endAndAssignFromCombined}
                onUndo={undo}
                onRedo={redo}
              />
            ) : activeView === "floor" ? (
              <FloorView
                tables={resolvedTables}
                offMapTables={readModel.offMapTables}
                intercept={claim.intercept}
                servers={readModel.servers}
                tablesLoadError={physicalTablesLoadError}
                activeColumns={visibleColumns}
                team={team}
                board={board}
                disabled={!canOperateFloor}
                onAssign={({ label, columnId, roundId, confirmTransfer }) =>
                  execute({
                    type: "assign",
                    roundId,
                    columnId,
                    tableLabel: label,
                    confirmTransfer,
                  })
                }
                onUnassign={({ columnId, roundId }) =>
                  execute({ type: "clear-cell", roundId, columnId })
                }
                onTransfer={({ sourceRoundId, sourceColumnId, destColumnId }) =>
                  execute({
                    type: "transfer",
                    sourceRoundId,
                    sourceColumnId,
                    destColumnId,
                  })
                }
                onEndTable={({ roundId, columnId }) =>
                  execute({ type: "end-table", roundId, columnId })
                }
                onEndAndAssign={({ endRoundIds, columnId, tableLabel }) =>
                  execute({
                    type: "end-and-assign",
                    endRoundIds,
                    columnId,
                    tableLabel,
                  })
                }
              />
            ) : activeView === "servers" ? (
              <ServerBoardView
                columns={visibleColumns}
                team={team}
                tables={resolvedTables}
                offMapTables={readModel.offMapTables}
                intercept={claim.intercept}
                servers={readModel.servers}
                tablesLoadError={physicalTablesLoadError}
                board={board}
                disabled={!canOperateFloor}
                onAssign={({ label, columnId, roundId, confirmTransfer }) =>
                  execute({
                    type: "assign",
                    roundId,
                    columnId,
                    tableLabel: label,
                    confirmTransfer,
                  })
                }
                onMove={(columnId, direction) =>
                  execute({ type: "move-column", columnId, direction })
                }
                onSetStatus={(columnId, status) =>
                  execute({ type: "set-column-status", columnId, status })
                }
                onClearColumn={(columnId) =>
                  execute({ type: "clear-column", columnId })
                }
                onTransfer={({ sourceRoundId, sourceColumnId, destColumnId }) =>
                  execute({
                    type: "transfer",
                    sourceRoundId,
                    sourceColumnId,
                    destColumnId,
                  })
                }
                onEndTable={({ roundId, columnId }) =>
                  execute({ type: "end-table", roundId, columnId })
                }
                onEndAndAssign={({ endRoundIds, columnId, tableLabel }) =>
                  execute({
                    type: "end-and-assign",
                    endRoundIds,
                    columnId,
                    tableLabel,
                  })
                }
                onUnassign={({ columnId, roundId }) =>
                  execute({ type: "clear-cell", roundId, columnId })
                }
              />
            ) : activeView === "dashboard" ? (
              <DashboardView
                columns={visibleColumns}
                board={board}
                readModel={readModel}
                dineInToday={dineInMetrics.dineInToday}
                recentActivity={
                  demoMode ? crossEditToActivity(crossEditLog) : recentActivity
                }
                timeZone={initialContext?.timeZone}
                onOpenGrid={() => setActiveView("grid")}
              />
            ) : (
              <>
                <Card className="overflow-hidden">
                  <CardHeader className="flex flex-row items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="bg-primary/10 text-primary grid size-10 place-items-center rounded-xl">
                        <UsersRound className="size-5" aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="font-semibold">Dinner rotation</h2>
                        <p className="text-muted-foreground text-xs">
                          Scrollable on smaller screens · combined tables
                          accepted
                        </p>
                      </div>
                    </div>
                    <Badge tone="neutral">{board.rounds.length} rows</Badge>
                  </CardHeader>
                  <CardContent className="overflow-x-auto p-0 pt-5">
                    <div className="border-border min-w-max border-t">
                      <div
                        className="grid"
                        style={{
                          gridTemplateColumns: `72px repeat(${visibleColumns.length}, minmax(190px, 1fr))`,
                        }}
                      >
                        <div className="border-border bg-secondary text-muted-foreground sticky left-0 z-20 border-r p-3 text-xs font-semibold">
                          Turn
                        </div>
                        {visibleColumns.map((column, columnIndex) => {
                          const member = team.find(
                            ({ id }) => id === column.id,
                          );
                          const own = column.id === user.profileId;
                          return (
                            <div
                              key={column.id}
                              className={cn(
                                "border-border bg-secondary border-r p-3 last:border-r-0",
                                own && "bg-primary/10",
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <span
                                  className="size-2.5 rounded-full"
                                  style={{ backgroundColor: member?.color }}
                                />
                                <p className="min-w-0 flex-1 truncate text-sm font-semibold">
                                  {column.name}
                                </p>
                                {own ? <Badge tone="accent">You</Badge> : null}
                              </div>
                              <p className="text-muted-foreground mt-1 text-[11px] capitalize">
                                {column.status}
                              </p>
                              {canOperateFloor ? (
                                <div className="mt-2 flex flex-wrap gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Move ${column.name} up`}
                                    disabled={columnIndex === 0}
                                    onClick={() =>
                                      execute({
                                        type: "move-column",
                                        columnId: column.id,
                                        direction: "up",
                                      })
                                    }
                                  >
                                    <ChevronUp />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Move ${column.name} down`}
                                    disabled={
                                      columnIndex === visibleColumns.length - 1
                                    }
                                    onClick={() =>
                                      execute({
                                        type: "move-column",
                                        columnId: column.id,
                                        direction: "down",
                                      })
                                    }
                                  >
                                    <ChevronDown />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      execute({
                                        type: "set-column-status",
                                        columnId: column.id,
                                        status:
                                          column.status === "paused"
                                            ? "active"
                                            : "paused",
                                      })
                                    }
                                  >
                                    {column.status === "paused" ? (
                                      <Play />
                                    ) : (
                                      <Pause />
                                    )}
                                    {column.status === "paused"
                                      ? "Resume"
                                      : "Pause"}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      execute({
                                        type: "clear-column",
                                        columnId: column.id,
                                      })
                                    }
                                  >
                                    <RotateCcw /> Clear
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Remove ${column.name}`}
                                    onClick={() =>
                                      execute({
                                        type: "set-column-status",
                                        columnId: column.id,
                                        status: "removed",
                                      })
                                    }
                                  >
                                    <Trash2 />
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                        {board.rounds.map((round) => (
                          <div className="contents" key={round.id}>
                            <div className="border-border bg-card sticky left-0 z-10 flex min-h-20 flex-col items-center justify-center border-t border-r p-2">
                              <span className="font-mono text-sm font-bold">
                                {round.sequence}
                              </span>
                              {canOperateFloor ? (
                                <div className="mt-1 flex gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 min-h-8"
                                    aria-label={`Clear row ${round.sequence}`}
                                    onClick={() =>
                                      execute({
                                        type: "clear-row",
                                        roundId: round.id,
                                      })
                                    }
                                  >
                                    <Eraser className="size-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 min-h-8"
                                    aria-label={`Delete row ${round.sequence}`}
                                    // Delete is structural, not content-clearing —
                                    // only safe once the row has nothing recorded
                                    // (clear first, then delete). See
                                    // board_delete_row's own migration comment.
                                    disabled={round.cells.some(
                                      (cell) => cell.status !== "empty",
                                    )}
                                    onClick={() =>
                                      execute({
                                        type: "delete-row",
                                        roundId: round.id,
                                      })
                                    }
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                </div>
                              ) : null}
                            </div>
                            {visibleColumns.map((column) => {
                              const cell = round.cells.find(
                                ({ columnId }) => columnId === column.id,
                              );
                              const canWrite =
                                column.status === "active" &&
                                mayWriteColumn() &&
                                !readOnly;
                              const crossColumn = isCrossColumnEdit({
                                profileId: user.profileId,
                                columnId: column.id,
                              });
                              const isPickerTarget =
                                activeView === "picker" &&
                                pickerTarget?.roundId === round.id &&
                                pickerTarget?.columnId === column.id;
                              return (
                                <div
                                  key={`${round.id}-${column.id}`}
                                  className={cn(
                                    "border-border min-h-20 border-t border-r p-3 last:border-r-0",
                                    column.status === "paused" && "bg-muted",
                                    isPickerTarget &&
                                      "ring-ring ring-2 ring-inset",
                                  )}
                                  // Picker: tapping an eligible cell selects
                                  // it as the target and immediately opens
                                  // the Table Layout popup -- no separate
                                  // "Choose table" step in between (Picker/
                                  // Server follow-up). #109 U1: the cell's own
                                  // buttons (Skip turn, Edit, Unassign, ...)
                                  // run their action and do NOT also open it.
                                  onClick={
                                    activeView === "picker" && canWrite
                                      ? openPickerUnlessInnerAction(() => {
                                          setPickerTarget({
                                            roundId: round.id,
                                            columnId: column.id,
                                          });
                                          setPickerMapOpen(true);
                                        })
                                      : undefined
                                  }
                                >
                                  <TableEntry
                                    cellId={`${column.name}|${round.sequence}`}
                                    value={cell?.tableLabel ?? null}
                                    status={cell?.status ?? "empty"}
                                    offMap={isOffMap(cell?.tableLabel ?? "")}
                                    disabled={!canWrite}
                                    onSubmit={(tableLabel) => {
                                      // Cross-view integrity (X2): typing a table
                                      // another server holds no longer silently
                                      // takes it. The shared occupied-table flow
                                      // asks Transfer / End + Assign / Cancel; a
                                      // free table assigns directly.
                                      if (
                                        claim.intercept({
                                          label: tableLabel.trim(),
                                          columnId: column.id,
                                          roundId: round.id,
                                        })
                                      ) {
                                        return;
                                      }
                                      execute({
                                        type: "assign",
                                        roundId: round.id,
                                        columnId: column.id,
                                        tableLabel,
                                      });
                                      // Attribution is recorded for every
                                      // cross-column write, unconditionally — there
                                      // is no reason field to gate it on anymore.
                                      if (crossColumn) logCrossEdit(column.id);
                                    }}
                                    onClear={() => {
                                      execute({
                                        type: "clear-cell",
                                        roundId: round.id,
                                        columnId: column.id,
                                      });
                                      if (crossColumn) {
                                        setCrossEditLog((log) => [
                                          ...log,
                                          {
                                            at: new Date().toISOString(),
                                            actorName: user.name,
                                            columnName: column.name,
                                          },
                                        ]);
                                      }
                                    }}
                                    onSkipTurn={() =>
                                      execute({
                                        type: "skip-turn",
                                        roundId: round.id,
                                        columnId: column.id,
                                      })
                                    }
                                  />
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
                {activeView === "picker" ? (
                  // Picker/Server follow-up: clicking an eligible empty cell
                  // (above) immediately opens this popup -- there is no
                  // inline "Table picker" section rendered below the grid
                  // anymore, and no intermediate "Choose table" click. Skip
                  // Turn lives inside the popup itself, alongside the table
                  // layout, rather than as a separate always-visible button.
                  <Dialog
                    open={pickerMapOpen && !!pickerTarget}
                    onClose={() => {
                      setPickerMapOpen(false);
                      setPickerTarget(null);
                    }}
                    title={
                      pickerColumnForTarget
                        ? `Choose a table for ${pickerColumnForTarget.name}`
                        : "Choose a table"
                    }
                    description={
                      pickerRoundForTarget
                        ? `Turn ${pickerRoundForTarget.sequence}`
                        : undefined
                    }
                  >
                    <TableMap
                      tables={resolvedTables}
                      loadError={physicalTablesLoadError}
                      hasOffMapTables={readModel.offMapTables.length > 0}
                      selectedLabel={null}
                      disabled={!canOperateFloor}
                      onSelectTable={pickTable}
                    />
                    <OffMapTables
                      tables={readModel.offMapTables}
                      disabled={!canOperateFloor}
                      heading="Off-map / unpositioned tables"
                      onSelectTable={pickTable}
                    />
                    {canOperateFloor && pickerTarget ? (
                      <div className="border-border flex flex-col gap-1.5 border-t pt-3">
                        <p className="text-muted-foreground text-xs">
                          No table this turn?
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            execute({
                              type: "skip-turn",
                              roundId: pickerTarget.roundId,
                              columnId: pickerTarget.columnId,
                            });
                            setPickerTarget(null);
                            setPickerMapOpen(false);
                          }}
                        >
                          <SkipForward aria-hidden="true" /> Skip turn (0)
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setPickerMapOpen(false);
                            setPickerTarget(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : null}
                  </Dialog>
                ) : null}
              </>
            )}

            {crossEditLog.length > 0 && !isCombined ? (
              <Card>
                <CardHeader>
                  <h2 className="text-sm font-semibold">Cross-column edits</h2>
                  <p className="text-muted-foreground text-xs">
                    Anyone can edit any column now — every edit to someone
                    else&apos;s column is recorded here with who did it and
                    when, visible to the whole team, not just managers.
                  </p>
                </CardHeader>
                <CardContent className="space-y-1.5 text-xs">
                  {crossEditLog
                    .slice(-5)
                    .reverse()
                    .map((entry, index) => (
                      <p key={index} className="text-muted-foreground">
                        <span className="text-foreground font-medium">
                          {entry.actorName}
                        </span>{" "}
                        edited {entry.columnName}&apos;s column
                      </p>
                    ))}
                </CardContent>
              </Card>
            ) : null}
          </>
        )}

        {claim.dialog}

        {isCombined ? null : (
          <p className="text-muted-foreground text-xs">
            Undo and redo restore the previous board state. In Supabase mode the
            same operations are stored as append-only events with actor and
            timestamp.
          </p>
        )}
      </div>
    </FloorDescriptorProvider>
  );
}
