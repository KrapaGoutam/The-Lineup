import "server-only";

/**
 * V2.0.15 observability. A phase timer for server work: one structured log line per
 * traced operation with elapsed milliseconds at each named phase. It records only the
 * operation name, phase labels and durations: no user, organisation, location, token,
 * payroll or request data, so it is safe to leave on and to ship to log drains.
 */
export type PerfTrace = {
  /** Record that `phase` just finished. */
  mark: (phase: string) => void;
  /** Emit the line. Call once, in a `finally`. */
  end: (outcome: "ok" | "denied" | "error") => void;
};

export function startPerfTrace(operation: string): PerfTrace {
  const started = performance.now();
  let last = started;
  const phases: Record<string, number> = {};
  return {
    mark(phase) {
      const now = performance.now();
      phases[phase] = Math.round(now - last);
      last = now;
    },
    end(outcome) {
      console.info(
        JSON.stringify({
          evt: "perf",
          op: operation,
          outcome,
          totalMs: Math.round(performance.now() - started),
          phasesMs: phases,
        }),
      );
    },
  };
}
