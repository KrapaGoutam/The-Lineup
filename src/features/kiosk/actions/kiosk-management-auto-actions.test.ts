import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const data = vi.hoisted(() => ({
  previewAutoClockOut: vi.fn(),
  readAutoReview: vi.fn(),
  readAutoSettings: vi.fn(),
  resolveAutoReview: vi.fn(),
  writeAutoSettings: vi.fn(),
}));
vi.mock("../data/kiosk-management-auto", () => data);

import {
  kioskAutoReviewResolveAction,
  kioskAutoSettingsReadAction,
  kioskAutoSettingsWriteAction,
} from "./kiosk-management-auto-actions";

const schedule = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  fallback: weekday === 1 ? "22:00" : null,
  deadline: "23:59",
}));

beforeEach(() => vi.clearAllMocks());

describe("kioskAutoSettingsWriteAction", () => {
  it("rejects a schedule that is not exactly seven days before touching the database", async () => {
    const r = await kioskAutoSettingsWriteAction({
      enabled: true,
      schedule: schedule.slice(0, 6),
      expectedRevision: 0,
    });
    expect(r.ok).toBe(false);
    expect(data.writeAutoSettings).not.toHaveBeenCalled();
  });

  it("rejects malformed times and a missing revision", async () => {
    expect(
      (
        await kioskAutoSettingsWriteAction({
          enabled: true,
          schedule: schedule.map((d) => ({ ...d, deadline: "24:00" })),
          expectedRevision: 0,
        })
      ).ok,
    ).toBe(false);
    expect(
      (await kioskAutoSettingsWriteAction({ enabled: false, schedule: null }))
        .ok,
    ).toBe(false);
    expect(data.writeAutoSettings).not.toHaveBeenCalled();
  });

  it("allows an on/off change with no schedule and forwards the revision", async () => {
    data.writeAutoSettings.mockResolvedValue({
      ok: true,
      data: { revision: 4, enabled: false, scheduleChanged: false },
    });
    const r = await kioskAutoSettingsWriteAction({
      enabled: false,
      schedule: null,
      expectedRevision: 3,
    });
    expect(r.ok).toBe(true);
    expect(data.writeAutoSettings).toHaveBeenCalledWith({
      enabled: false,
      schedule: null,
      expectedRevision: 3,
    });
  });

  it("surfaces a stable failure code and never throws", async () => {
    data.writeAutoSettings.mockResolvedValue({
      ok: false,
      failure: { code: "stale", message: "changed" },
    });
    const stale = await kioskAutoSettingsWriteAction({
      enabled: true,
      schedule,
      expectedRevision: 1,
    });
    expect(stale).toEqual({ ok: false, error: "changed", code: "stale" });
    data.writeAutoSettings.mockRejectedValue(new Error("boom: secret"));
    const thrown = await kioskAutoSettingsWriteAction({
      enabled: true,
      schedule,
      expectedRevision: 1,
    });
    expect(thrown.ok).toBe(false);
    expect(JSON.stringify(thrown)).not.toMatch(/secret/);
  });
});

describe("kioskAutoReviewResolveAction", () => {
  it("requires a reason for correct and acknowledge, but not for confirm", async () => {
    data.resolveAutoReview.mockResolvedValue({
      ok: true,
      data: { itemId: 1, reviewState: "confirmed" },
    });
    expect(
      (
        await kioskAutoReviewResolveAction({
          action: "correct",
          itemId: 1,
          expectedVersion: 2,
          clockOutAt: "2026-12-10T23:00:00Z",
          reason: "x",
          key: "autoreview-12345678",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await kioskAutoReviewResolveAction({
          action: "acknowledge",
          itemId: 1,
          key: "autoreview-12345678",
        })
      ).ok,
    ).toBe(false);
    expect(data.resolveAutoReview).not.toHaveBeenCalled();
    const ok = await kioskAutoReviewResolveAction({
      action: "confirm",
      itemId: 1,
      expectedVersion: 2,
      key: "autoreview-12345678",
    });
    expect(ok.ok).toBe(true);
    expect(data.resolveAutoReview).toHaveBeenCalledWith({
      itemId: 1,
      action: "confirm",
      expectedVersion: 2,
      clockOutAt: null,
      reason: null,
      key: "autoreview-12345678",
    });
  });

  it("requires a real instant for a correction and forwards it unchanged", async () => {
    data.resolveAutoReview.mockResolvedValue({
      ok: true,
      data: { itemId: 1, reviewState: "corrected" },
    });
    expect(
      (
        await kioskAutoReviewResolveAction({
          action: "correct",
          itemId: 1,
          expectedVersion: 2,
          clockOutAt: "11pm",
          reason: "Left at 11",
          key: "autoreview-12345678",
        })
      ).ok,
    ).toBe(false);
    await kioskAutoReviewResolveAction({
      action: "correct",
      itemId: 1,
      expectedVersion: 2,
      clockOutAt: "2026-12-10T23:00:00Z",
      reason: "Left at 11",
      key: "autoreview-12345678",
    });
    expect(data.resolveAutoReview).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "correct",
        clockOutAt: "2026-12-10T23:00:00Z",
        expectedVersion: 2,
      }),
    );
  });

  it("sends no record version for an acknowledgement", async () => {
    data.resolveAutoReview.mockResolvedValue({
      ok: true,
      data: { itemId: 1, reviewState: "acknowledged" },
    });
    await kioskAutoReviewResolveAction({
      action: "acknowledge",
      itemId: 1,
      reason: "Handled in Attendance",
      key: "autoreview-12345678",
    });
    expect(data.resolveAutoReview).toHaveBeenCalledWith(
      expect.objectContaining({ expectedVersion: null }),
    );
  });

  it("rejects an unknown action and a short key", async () => {
    expect(
      (await kioskAutoReviewResolveAction({ action: "delete", itemId: 1 })).ok,
    ).toBe(false);
    expect(
      (
        await kioskAutoReviewResolveAction({
          action: "confirm",
          itemId: 1,
          expectedVersion: 1,
          key: "short",
        })
      ).ok,
    ).toBe(false);
    expect(data.resolveAutoReview).not.toHaveBeenCalled();
  });
});

describe("kioskAutoSettingsReadAction", () => {
  it("passes a non-owner forbidden verdict through untouched", async () => {
    data.readAutoSettings.mockResolvedValue({
      ok: true,
      data: { forbidden: true },
    });
    expect(await kioskAutoSettingsReadAction()).toEqual({
      ok: true,
      data: { forbidden: true },
    });
  });
  it("reports an expired management session with its code", async () => {
    data.readAutoSettings.mockResolvedValue({
      ok: false,
      failure: {
        code: "session_expired",
        message: "Management access expired.",
      },
    });
    const r = await kioskAutoSettingsReadAction();
    expect(r.ok === false && r.code).toBe("session_expired");
  });
});
