/**
 * Sample data for the Print Management preview ONLY. It is composed by the
 * same pure `composeCombinedReport` the Reporting Center uses, so the preview
 * exercises the real renderer; every name and amount is invented and the
 * report is never stored, exported or printed as a statement.
 */
import { composeCombinedReport } from "@/features/reporting/domain/report-composer";
import type { CombinedReport } from "@/features/reporting/domain/report-types";
import { normalizeNativeAttendanceToUnified } from "@/features/attendance/domain/unified-attendance-report";
import type { NativeReportRow } from "@/features/attendance/domain/native-report";

const ORG = { id: "sample-org", name: "Sample Restaurant", slug: "sample" };
const BRANCH = {
  id: "sample-branch",
  organizationId: ORG.id,
  name: "Main Floor",
  timeZone: "America/Chicago",
};

function row(over: Partial<NativeReportRow>): NativeReportRow {
  return {
    sessionId: "s1",
    profileId: "p-sample",
    employeeName: "Sample Employee",
    locationId: BRANCH.id,
    serviceDate: "2026-11-04",
    status: "completed",
    clockInAt: "2026-11-04T16:00:00.000Z",
    clockOutAt: "2026-11-04T22:00:00.000Z",
    grossElapsedSeconds: 21600,
    totalBreakSeconds: 0,
    paidBreakSeconds: 0,
    unpaidBreakSeconds: 0,
    unclassifiedBreakSeconds: 0,
    openBreakCount: 0,
    breakCount: 0,
    breakPolicyResolved: true,
    netPayableSeconds: 21600,
    version: 1,
    correctionCount: 0,
    lastCorrectedAt: null,
    source: "internal_the_lineup",
    timeZone: "America/Chicago",
    ...over,
  };
}

export function sampleReport(): CombinedReport {
  return composeCombinedReport({
    generatedAt: "2026-11-30T20:00:00.000Z",
    filters: {
      content: "both",
      output: "combined",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    },
    organizations: [ORG],
    branches: [BRANCH],
    attendance: [
      {
        organizationId: ORG.id,
        locationId: BRANCH.id,
        provider: "internal_the_lineup" as const,
        report: normalizeNativeAttendanceToUnified(
          [
            row({}),
            row({
              sessionId: "s2",
              serviceDate: "2026-11-05",
              clockInAt: "2026-11-05T16:00:00.000Z",
              clockOutAt: "2026-11-05T21:00:00.000Z",
              grossElapsedSeconds: 18000,
              netPayableSeconds: 18000,
              correctionCount: 1,
            }),
          ],
          {
            organization: ORG.name,
            branch: BRANCH.name,
            reportingPeriod: "November 2026",
            timeZone: "America/Chicago",
            truncated: false,
          },
        ),
      },
    ],
    payroll: [
      {
        periodId: 1,
        source: "internal_the_lineup",
        organizationId: ORG.id,
        locationId: BRANCH.id,
        branchAttribution: "recorded",
        profileId: "p-sample",
        neonUserId: null,
        periodMonth: "2026-11-01",
        status: "locked",
        hoursSnapshot: 11,
        rateCents: 2000,
        grossCents: 22000,
        payments: [],
        adjustments: [],
      },
    ],
    identityLinks: [],
    profileNames: { "p-sample": "Sample Employee" },
    neonUsers: {},
    actorNames: {},
    issues: [],
  });
}
