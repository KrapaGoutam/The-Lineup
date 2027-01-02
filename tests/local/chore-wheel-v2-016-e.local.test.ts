import { AsyncLocalStorage } from "node:async_hooks";

import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import {
  createTasksFixture,
  must,
  tasksEnv,
  type TasksFixture,
  type TasksTestUser,
} from "./support/tasks-fixture";

// V2.0.13 Batch C (run closure, recurrence sweep, immutable snapshots, corrections)
// against the DISPOSABLE local stack with real GoTrue sessions: the real server
// actions, the real loaders (PostgREST under RLS) and the real RPCs. Only the Next
// request/cookie adapter is supplied, exactly like chore-wheel-v2-013.local.test.ts.
let fx: TasksFixture;
// Per-call identity (AsyncLocalStorage): concurrent calls each carry THEIR OWN session
// client and actor, so a Promise.all race is two real people, not one shared binding.
type Store = { client: unknown; actor: unknown };
const request = vi.hoisted(() => ({
  als: null as null | { getStore(): Store | undefined },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => request.als?.getStore()?.client,
}));
vi.mock("@/features/tasks/data/tasks-actor", () => ({
  getTasksActor: async () => request.als?.getStore()?.actor,
}));
const als = new AsyncLocalStorage<Store>();
request.als = als;
import {
  getChoreHistoryAction,
  getChoreRunDetailAction,
  getChoreSnapshotAction,
  runChoreCommandAction,
} from "@/features/tasks/actions/chore-actions";
import { getTasksSnapshotAction } from "@/features/tasks/actions/tasks-actions";
import type { ChoreCommand } from "@/features/tasks/domain/chore-commands";
import type { ChoreBoardView } from "@/features/tasks/domain/chore-types";

type Who = { user: TasksTestUser; location: string; designation: string };
/** Runs `fn` as that person; `fn` receives the expected-context assertion the tab would send. */
function as<T>(
  { user, location, designation }: Who,
  fn: (expectedContext: {
    profileId: string;
    organizationId: string;
    locationId: string;
  }) => Promise<T>,
): Promise<T> {
  const store: Store = {
    client: user.client,
    actor: {
      organizationId: fx.org.id,
      scope: {
        organizationId: fx.org.id,
        locationId: location,
        timeZone: "America/Chicago",
      },
      viewer: { profileId: user.id, name: user.name, designation },
    },
  };
  const expectedContext = {
    profileId: user.id,
    organizationId: fx.org.id,
    locationId: location,
  };
  return als.run(store, () => fn(expectedContext));
}
const MGR = (): Who => ({
  user: fx.manager,
  location: fx.a,
  designation: "manager",
});
const STAFF = (): Who => ({
  user: fx.staff,
  location: fx.a,
  designation: "staff",
});
const DUAL = (): Who => ({
  user: fx.dual,
  location: fx.a,
  designation: "staff",
});

// The action reads the request adapter when it starts, so each call is started
// synchronously after binding; the awaits then overlap for real.
function run(who: Who, command: ChoreCommand) {
  return as(who, (expectedContext) =>
    runChoreCommandAction({
      restaurantSlug: fx.org.slug,
      expectedContext,
      command,
    }),
  );
}
async function snap(who: Who = MGR()) {
  const result = await as(who, (expectedContext) =>
    getChoreSnapshotAction({ restaurantSlug: fx.org.slug, expectedContext }),
  );
  if (!result.ok) throw Error(result.error);
  return result.data;
}
const detailOf = (who: Who, cycleId: string) =>
  as(who, (expectedContext) =>
    getChoreRunDetailAction({
      restaurantSlug: fx.org.slug,
      expectedContext,
      cycleId,
    }),
  );
const historyOf = (who: Who, month: string | null, boardId: string | null) =>
  as(who, (expectedContext) =>
    getChoreHistoryAction({
      restaurantSlug: fx.org.slug,
      expectedContext,
      month,
      boardId,
    }),
  );
async function ok(p: ReturnType<typeof run>) {
  const r = await p;
  if (!r.ok) throw Error(r.error);
  return r;
}
const boardOf = async (name: string, who: Who = MGR()) =>
  (await snap(who)).boards.find((b) => b.name === name) as ChoreBoardView;

function settings(
  name: string,
  over: Partial<Extract<ChoreCommand, { type: "boardSave" }>> = {},
) {
  return {
    type: "boardSave",
    boardId: null,
    name,
    description: null,
    staffAccess: "own_column",
    managerOverride: false,
    defaultMode: "all_columns",
    recurrenceIntent: "continuous",
    resetIntent: "automatic_after_completion",
    expectedVersion: null,
    ...over,
  } satisfies ChoreCommand;
}

/** Board with one required chore and one column each for staff + dual => 2 required cells. */
async function makeBoard(
  name: string,
  over: Partial<Extract<ChoreCommand, { type: "boardSave" }>> = {},
  rows = ["Bucket 1"],
) {
  await ok(run(MGR(), settings(name, over)));
  const b = await boardOf(name);
  for (const [label, user] of [
    ["Staff", fx.staff],
    ["Dual", fx.dual],
  ] as const) {
    await ok(
      run(MGR(), {
        type: "columnSave",
        boardId: b.id,
        columnId: null,
        label,
        profileId: user.id,
      }),
    );
  }
  for (const title of rows) {
    await ok(
      run(MGR(), {
        type: "rowSave",
        boardId: b.id,
        rowId: null,
        title,
        instructions: null,
        required: true,
        mode: "all_columns",
        columnIds: [],
      }),
    );
  }
  return boardOf(name);
}
const cell = (b: ChoreBoardView, row: string, col: string) => ({
  boardId: b.id,
  rowId: b.rows.find((r) => r.title === row)!.id,
  columnId: b.columns.find((c) => c.label === col)!.id,
});
const tick = (who: Who, b: ChoreBoardView, row: string, col: string) =>
  run(who, {
    type: "cellSet",
    ...cell(b, row, col),
    done: true,
    cycleId: b.cycle?.id ?? null,
  });
const cyclesOf = async (boardId: string) =>
  must(
    await fx.admin
      .from("chore_cycles")
      .select(
        "id, sequence, status, opened_by_kind, closed_by_kind, period_key",
      )
      .eq("board_id", boardId)
      .order("sequence"),
  )!;

let managerB: TasksTestUser;
afterAll(async () => {
  await fx?.teardown();
});
beforeAll(async () => {
  fx = await createTasksFixture();
  managerB = await fx.makeUser("manager-b");
  must(
    await fx.admin.from("memberships").insert({
      organization_id: fx.org.id,
      profile_id: managerB.id,
      roles: ["general_manager"],
      active: true,
    }),
  );
  must(
    await fx.admin
      .from("location_memberships")
      .insert({ location_id: fx.b, profile_id: managerB.id, role: "manager" }),
  );
});

const requirementCount = async (boardId: string) =>
  must(
    await fx.admin
      .from("chore_cycle_requirements")
      .select("row_id", { count: "exact" })
      .eq("board_id", boardId),
  )!.length;

// ------------------------------------------------------------------------------------------
// E1: configuration edits apply from the NEXT run, read back through the real loader (RLS).
// ------------------------------------------------------------------------------------------
it("E1: removing or adding chores mid-run leaves the active run's requirements intact, and the loader exposes the frozen run", async () => {
  const b = await makeBoard("E1 frozen", {}, ["Bucket 1", "Bucket 2"]);
  await ok(tick(STAFF(), b, "Bucket 1", "Staff"));
  await ok(
    run(MGR(), {
      type: "rowSetState",
      rowId: b.rows.find((r) => r.title === "Bucket 2")!.id,
      state: "archived",
    }),
  );
  await ok(
    run(MGR(), {
      type: "rowSave",
      boardId: b.id,
      rowId: null,
      title: "Late chore",
      instructions: null,
      required: true,
      mode: "all_columns",
      columnIds: [],
    }),
  );
  const after = await boardOf("E1 frozen");
  // The live template moved on...
  expect(
    after.rows
      .filter((r) => !r.archived)
      .map((r) => r.title)
      .sort(),
  ).toEqual(["Bucket 1", "Late chore"]);
  // ...but the open run is still held to the four cells it froze (2 chores x 2 people).
  expect(after.run).toBeDefined();
  expect(after.run!.rows.map((r) => r.title).sort()).toEqual([
    "Bucket 1",
    "Bucket 2",
  ]);
  expect(after.run!.rows.find((r) => r.title === "Bucket 2")).toMatchObject({
    retiring: true,
  });
  expect(after.run!.pending).toMatchObject({ added: 1, retiring: 1 });
  expect(await requirementCount(b.id)).toBe(4);
  // A chore that did not exist when the run opened cannot be ticked into it.
  const late = after.rows.find((r) => r.title === "Late chore")!;
  const refused = await tick(
    STAFF(),
    { ...after, rows: [late] } as ChoreBoardView,
    "Late chore",
    "Staff",
  );
  expect(refused.ok).toBe(false);
  expect(!refused.ok && refused.error).toMatch(/starts with the next run/);
});

it("E1: archiving the last unfinished chore never completes the run; finishing the frozen work does, and the next run follows the edited template", async () => {
  const b = await makeBoard("E1 last chore", {}, ["Only chore"]);
  await ok(tick(STAFF(), b, "Only chore", "Staff"));
  await ok(
    run(MGR(), {
      type: "rowSetState",
      rowId: b.rows[0]!.id,
      state: "archived",
    }),
  );
  await ok(run(MGR(), { type: "cyclesSweep" }));
  let cycles = await cyclesOf(b.id);
  expect(cycles.map((c) => c.status)).toEqual(["open"]);
  // Dual finishes the frozen work (their cell is still required of this run).
  const fresh = await boardOf("E1 last chore");
  // The archived chore is no longer in the live template but is still part of the open run.
  expect(fresh.rows.filter((r) => !r.archived)).toHaveLength(0);
  expect(fresh.run!.rows.map((r) => r.title)).toEqual(["Only chore"]);
  const done = await ok(
    tick(
      DUAL(),
      { ...b, cycle: fresh.cycle } as ChoreBoardView,
      "Only chore",
      "Dual",
    ),
  );
  expect(done.outcome).toBe("checked_closed");
  cycles = await cyclesOf(b.id);
  expect(cycles.map((c) => c.status)).toEqual(["completed", "open"]);
  // The new run follows the template (the only chore was archived, so nothing is required yet).
  const openId = cycles.find((c) => c.status === "open")!.id;
  const frozenNow = must(
    await fx.admin
      .from("chore_cycle_requirements")
      .select("row_id")
      .eq("cycle_id", openId),
  )!;
  expect(frozenNow).toHaveLength(0);
  // ...while the finished run 1 keeps the two-cell requirement it was held to.
  expect(
    must(
      await fx.admin
        .from("chore_cycle_snapshots")
        .select("required_total, required_done")
        .eq("board_id", b.id),
    )![0],
  ).toMatchObject({ required_total: 2, required_done: 2 });
});

// ------------------------------------------------------------------------------------------
// E2
// ------------------------------------------------------------------------------------------
it("E2: a manager deletes an unused board; staff, a foreign manager and a used board are refused; the audit record survives", async () => {
  const unused = await makeBoard("E2 unused");
  const used = await makeBoard("E2 used");
  await ok(tick(STAFF(), used, "Bucket 1", "Staff"));

  const staffTry = await run(STAFF(), {
    type: "boardDelete",
    boardId: unused.id,
    reason: null,
  });
  expect(staffTry.ok).toBe(false);
  const foreign = await run(
    { user: managerB, location: fx.b, designation: "manager" },
    { type: "boardDelete", boardId: unused.id, reason: null },
  );
  expect(foreign.ok).toBe(false);
  const usedTry = await run(MGR(), {
    type: "boardDelete",
    boardId: used.id,
    reason: null,
  });
  expect(usedTry.ok).toBe(false);
  expect(!usedTry.ok && usedTry.error).toMatch(/Archive it instead/);
  expect((await boardOf("E2 used"))?.id).toBe(used.id);

  const done = await ok(
    run(MGR(), {
      type: "boardDelete",
      boardId: unused.id,
      reason: "created twice",
    }),
  );
  expect(done.outcome).toBe("deleted");
  expect(
    (await snap()).boards.find((x) => x.name === "E2 unused"),
  ).toBeUndefined();
  const gone = must(
    await fx.admin.from("chore_boards").select("id").eq("id", unused.id),
  )!;
  expect(gone).toHaveLength(0);
  const audit = must(
    await fx.admin
      .from("audit_events")
      .select("action, reason, before_state")
      .eq("entity_id", unused.id),
  )!;
  expect(audit).toHaveLength(1);
  expect(audit[0]).toMatchObject({
    action: "chore_board_deleted",
    reason: "created twice",
  });
  // A direct delete of the board's own events is still impossible for every client.
  const events = await fx.manager.client
    .from("chore_events")
    .delete()
    .eq("board_id", used.id);
  expect((events.error ?? events.count === 0) ? true : false).toBe(true);
});

it("E2: delete racing a first tick ends in exactly one consistent outcome", async () => {
  for (let round = 0; round < 5; round += 1) {
    const b = await makeBoard(`E2 race ${round}`);
    const [del, t] = await Promise.all([
      run(MGR(), { type: "boardDelete", boardId: b.id, reason: null }),
      tick(STAFF(), b, "Bucket 1", "Staff"),
    ]);
    const exists = must(
      await fx.admin.from("chore_boards").select("id").eq("id", b.id),
    )!.length;
    if (del.ok) {
      // Deleted first: the tick must have failed as "not found", and nothing is left behind.
      expect(exists).toBe(0);
      expect(t.ok).toBe(false);
      expect(
        must(
          await fx.admin
            .from("chore_completions")
            .select("id")
            .eq("board_id", b.id),
        )!,
      ).toHaveLength(0);
    } else {
      // The tick won: the board and its completion survive and the delete explained why.
      expect(exists).toBe(1);
      expect(t.ok).toBe(true);
      expect(!del.ok && del.error).toMatch(/Archive it instead/);
    }
  }
});

// ------------------------------------------------------------------------------------------
// E3
// ------------------------------------------------------------------------------------------
it("E3: a manager corrects the open run with a reason; the original event and the record survive; duplicates and stale runs are rejected", async () => {
  const b = await makeBoard("E3 board", { resetIntent: "manual_restart" });
  await ok(tick(STAFF(), b, "Bucket 1", "Staff"));
  const open = await boardOf("E3 board");
  const key = crypto.randomUUID();
  const correction = {
    type: "runCorrect" as const,
    cycleId: open.cycle!.id,
    ...cell(open, "Bucket 1", "Staff"),
    done: false,
    reason: "Staff ticked the wrong bucket",
    requestKey: key,
  };
  expect((await run(STAFF(), correction)).ok).toBe(false);
  expect(
    (
      await run(
        { user: managerB, location: fx.b, designation: "manager" },
        correction,
      )
    ).ok,
  ).toBe(false);

  // Two simultaneous submissions of the SAME request: exactly one correction.
  const [x, y] = await Promise.all([
    run(MGR(), correction),
    run(MGR(), correction),
  ]);
  expect(x.ok && y.ok).toBe(true);
  expect([x, y].map((r) => (r.ok ? r.outcome : null)).sort()).toEqual([
    "corrected",
    "duplicate",
  ]);

  const rows = must(
    await fx.admin
      .from("chore_run_corrections")
      .select("reason, done_before, done_after, before_completed_by_name")
      .eq("board_id", b.id),
  )!;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    reason: "Staff ticked the wrong bucket",
    done_before: true,
    done_after: false,
  });
  const events = must(
    await fx.admin
      .from("chore_events")
      .select("event_type")
      .eq("board_id", b.id),
  )!.map((e) => e.event_type);
  expect(events.filter((t) => t === "cell_checked")).toHaveLength(1); // the original is kept
  expect(events).toContain("cycle_corrected");
  expect((await boardOf("E3 board")).completions).toHaveLength(0);

  // Not-done -> a different key, same state again: a duplicate correction is refused.
  const again = await run(MGR(), {
    ...correction,
    requestKey: crypto.randomUUID(),
  });
  expect(again.ok).toBe(false);
  expect(!again.ok && again.error).toMatch(/Nothing to correct/);

  // Stale: close the run, then try to correct it as if still looking at it.
  await ok(
    run(MGR(), {
      type: "cycleClose",
      boardId: b.id,
      cycleId: open.cycle!.id,
      outcome: "cancelled",
      note: "test over",
      startNext: false,
    }),
  );
  const stale = await run(MGR(), {
    ...correction,
    done: true,
    requestKey: crypto.randomUUID(),
  });
  expect(stale.ok).toBe(false);
  expect(!stale.ok && stale.error).toMatch(/already ended/);
});

it("E3: a correction that finishes the last required cell of an auto-reset board closes the run once (racing a tick)", async () => {
  for (let round = 0; round < 4; round += 1) {
    const b = await makeBoard(`E3 race ${round}`);
    await ok(tick(STAFF(), b, "Bucket 1", "Staff"));
    const open = await boardOf(`E3 race ${round}`);
    const [fix, t] = await Promise.all([
      run(MGR(), {
        type: "runCorrect",
        cycleId: open.cycle!.id,
        ...cell(open, "Bucket 1", "Dual"),
        done: true,
        reason: "Dual finished verbally",
        requestKey: crypto.randomUUID(),
      }),
      tick(DUAL(), open, "Bucket 1", "Dual"),
    ]);
    // Whichever lands first completes the run; the other is either a no-op or a stale refusal.
    expect(fix.ok || t.ok).toBe(true);
    const cycles = await cyclesOf(b.id);
    expect(cycles.filter((c) => c.status === "completed")).toHaveLength(1);
    expect(cycles.filter((c) => c.status === "open")).toHaveLength(1);
  }
});
