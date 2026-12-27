import type {
  DayStatus,
  SessionState,
} from "../../domain/management-attendance";

export const DAY_STATUS_STYLE: Record<
  DayStatus,
  { label: string; dot: string; text: string }
> = {
  none: { label: "No attendance", dot: "bg-white/20", text: "text-[#aaa7a1]" },
  complete: {
    label: "Complete",
    dot: "bg-emerald-400",
    text: "text-emerald-300",
  },
  in_progress: {
    label: "In progress",
    dot: "bg-sky-400",
    text: "text-sky-300",
  },
  break_review: {
    label: "Break review needed",
    dot: "bg-amber-400",
    text: "text-amber-300",
  },
  needs_clock_out: {
    label: "Needs clock-out",
    dot: "bg-red-400",
    text: "text-red-300",
  },
};

export function StatusLegend() {
  return (
    <ul
      aria-label="Status legend"
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs"
    >
      {(Object.keys(DAY_STATUS_STYLE) as DayStatus[]).map((key) => (
        <li key={key} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`size-2.5 rounded-full ${DAY_STATUS_STYLE[key].dot}`}
          />
          <span className={DAY_STATUS_STYLE[key].text}>
            {DAY_STATUS_STYLE[key].label}
          </span>
        </li>
      ))}
    </ul>
  );
}

const STATE_STYLE: Record<SessionState, { label: string; cls: string }> = {
  completed: {
    label: "Completed",
    cls: "border-emerald-400/40 text-emerald-300",
  },
  open: { label: "Clocked in", cls: "border-sky-400/40 text-sky-300" },
  overdue: { label: "Needs clock-out", cls: "border-red-400/50 text-red-300" },
  voided: { label: "Voided", cls: "border-white/20 text-[#aaa7a1]" },
};

export function Chip({
  children,
  cls,
}: {
  children: React.ReactNode;
  cls: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}
    >
      {children}
    </span>
  );
}

export function StateChip({ state }: { state: SessionState }) {
  return <Chip cls={STATE_STYLE[state].cls}>{STATE_STYLE[state].label}</Chip>;
}
