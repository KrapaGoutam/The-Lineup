// Test double for the atomic PIN-attempt reservation (kiosk_pin_attempt_reserve) and the
// follow-up "mark succeeded" update. It records attempts the way the database does:
// a reserved attempt is a failure until marked succeeded; a locked call records nothing.
export interface AttemptRow extends Record<string, unknown> {
  succeeded: boolean;
}

export const limiterDouble = {
  attempts: [] as AttemptRow[],
  locked: null as null | "device" | "organization",
  reserveError: false,
  completeError: false,
  reset() {
    this.attempts.length = 0;
    this.locked = null;
    this.reserveError = false;
    this.completeError = false;
  },
  async reserve(args: { p_organization_id: string; p_fingerprint: string }) {
    if (this.reserveError)
      return { data: null, error: { message: "reserve failed" } };
    if (this.locked) return { data: { locked: this.locked }, error: null };
    this.attempts.push({
      organization_id: args.p_organization_id,
      fingerprint: args.p_fingerprint,
      succeeded: false,
    });
    return {
      data: { locked: null, attemptId: this.attempts.length },
      error: null,
    };
  },
  update(values: { succeeded: boolean }) {
    return {
      eq: async (_column: string, id: number) => {
        if (limiterDouble.completeError)
          return { error: { message: "update failed" } };
        limiterDouble.attempts[id - 1].succeeded = values.succeeded;
        return { error: null };
      },
    };
  },
};

type AdminLike = {
  from: (table: string) => unknown;
  rpc: (name: string, args?: never) => unknown;
};

export function withLimiter<T extends AdminLike>(client: T): T {
  return {
    ...client,
    rpc: (name: string, args?: never) =>
      name === "kiosk_pin_attempt_reserve"
        ? limiterDouble.reserve(args as never)
        : client.rpc(name, args),
    from: (table: string) => {
      const base = client.from(table);
      return table === "passcode_login_attempts"
        ? { ...((base as object) ?? {}), update: limiterDouble.update }
        : base;
    },
  } as T;
}
