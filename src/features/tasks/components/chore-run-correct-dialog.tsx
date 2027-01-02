"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

import type { ChoreCommand } from "../domain/chore-commands";
import {
  findCompletion,
  liveColumns,
  liveRows,
  rowAppliesTo,
} from "../domain/chore-rules";
import type { ChoreBoardView } from "../domain/chore-types";
import type { ChoreRunResult } from "../hooks/use-chore-controller";

type Props = {
  board: ChoreBoardView;
  run: (command: ChoreCommand) => Promise<ChoreRunResult>;
  onClose: () => void;
};

/**
 * V2.0.16 E3: a manager fixes one cell of the run that is open right now. A reason is
 * mandatory, the original check stays in the audit trail, and a double submit is a no-op
 * (the request key). The server re-checks authority, that this is still the current run,
 * and that the cell really is in the state shown here.
 */
export function ChoreRunCorrectDialog({ board, run, onClose }: Props) {
  const cycle = board.cycle;
  const rows = useMemo(() => liveRows(board), [board]);
  const columns = useMemo(() => liveColumns(board), [board]);
  const [rowId, setRowId] = useState(rows[0]?.id ?? "");
  const [columnId, setColumnId] = useState(columns[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const row = rows.find((r) => r.id === rowId);
  const column = columns.find((c) => c.id === columnId);
  const applies = row && column ? rowAppliesTo(row, column) : false;
  const current =
    row && column ? Boolean(findCompletion(board, row.id, column.id)) : false;
  const willBeDone = !current;
  const valid = Boolean(cycle && row && column && applies);

  async function save() {
    if (busy || !cycle || !row || !column) return;
    setBusy(true);
    setError(null);
    setDone(null);
    const result = await run({
      type: "runCorrect",
      boardId: board.id,
      cycleId: cycle.id,
      rowId: row.id,
      columnId: column.id,
      done: willBeDone,
      reason: reason.trim(),
      requestKey,
    });
    setBusy(false);
    if (result.ok) {
      setDone(
        willBeDone
          ? `${row.title} is now marked done for ${column.label}.`
          : `${row.title} is now marked not done for ${column.label}.`,
      );
      setReason("");
      // A new correction is a new request; a retry of THIS one reuses the key.
      setRequestKey(crypto.randomUUID());
    } else {
      setError(result.error);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Correct a check"
      description={`${board.name} · run ${cycle?.sequence ?? ""}`}
      className="max-w-[min(94vw,32rem)] sm:w-[min(94vw,32rem)]"
    >
      <div className="space-y-3">
        <p className="text-muted-foreground text-sm">
          Fix a cell of the run that is open now. The original check stays in
          the record, and your name, the time and your reason are saved with the
          change.
        </p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Chore</span>
          <Select
            value={rowId}
            onChange={(e) => setRowId(e.target.value)}
            data-testid="chore-correct-row"
          >
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Person</span>
          <Select
            value={columnId}
            onChange={(e) => setColumnId(e.target.value)}
            data-testid="chore-correct-column"
          >
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </label>
        {row && column ? (
          <p className="text-sm" data-testid="chore-correct-state">
            {applies
              ? current
                ? "Currently done. This will mark it not done."
                : "Currently not done. This will mark it done."
              : "That chore does not apply to this person."}
          </p>
        ) : null}
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Why is it being corrected?</span>
          <Input
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            data-testid="chore-correct-reason"
            placeholder="e.g. Ticked the wrong bucket"
          />
        </label>
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
        {done ? (
          <p role="status" className="text-sm" data-testid="chore-correct-done">
            {done}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Close
          </Button>
          <Button
            onClick={() => void save()}
            disabled={busy || !valid || reason.trim().length < 3}
            data-testid="chore-correct-confirm"
          >
            {busy ? "Saving…" : willBeDone ? "Mark done" : "Mark not done"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
