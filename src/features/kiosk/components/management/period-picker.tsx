"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  resolvePeriod,
  type PeriodSelection,
} from "../../domain/management-attendance";

const OPTIONS: Array<{ value: PeriodSelection["type"]; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_week", label: "This week" },
  { value: "last_week", label: "Last week" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "month", label: "Selected month" },
  { value: "custom", label: "Custom range" },
];

export function PeriodPicker({
  value,
  today,
  onChange,
  idPrefix,
}: {
  value: PeriodSelection;
  today: string;
  onChange: (next: PeriodSelection) => void;
  idPrefix: string;
}) {
  const [customStart, setCustomStart] = React.useState(today);
  const [customEnd, setCustomEnd] = React.useState(today);
  const [error, setError] = React.useState("");
  const resolved = resolvePeriod(value, today);

  function select(type: PeriodSelection["type"]) {
    setError("");
    if (type === "month") {
      const [year, month] = today.split("-").map(Number);
      onChange({ type, year, month });
    } else if (type === "custom")
      onChange({ type, start: customStart, end: customEnd });
    else onChange({ type } as PeriodSelection);
  }

  function applyCustom(start: string, end: string) {
    setCustomStart(start);
    setCustomEnd(end);
    if (!resolvePeriod({ type: "custom", start, end }, today)) {
      setError("Choose a start on or before the end, up to 366 days apart.");
      return;
    }
    setError("");
    onChange({ type: "custom", start, end });
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-44 flex-col gap-1">
        <Label className="text-[#f6f3ed]" htmlFor={`${idPrefix}-period`}>
          Period
        </Label>
        <Select
          id={`${idPrefix}-period`}
          value={value.type}
          onChange={(e) => select(e.target.value as PeriodSelection["type"])}
        >
          {OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>
      {value.type === "month" && (
        <div className="flex flex-col gap-1">
          <Label className="text-[#f6f3ed]" htmlFor={`${idPrefix}-month`}>
            Month
          </Label>
          <Input
            id={`${idPrefix}-month`}
            type="month"
            value={`${value.year}-${String(value.month).padStart(2, "0")}`}
            onChange={(e) => {
              const [y, m] = e.target.value.split("-").map(Number);
              if (y && m) onChange({ type: "month", year: y, month: m });
            }}
          />
        </div>
      )}
      {value.type === "custom" && (
        <>
          <div className="flex flex-col gap-1">
            <Label className="text-[#f6f3ed]" htmlFor={`${idPrefix}-start`}>
              From
            </Label>
            <Input
              id={`${idPrefix}-start`}
              type="date"
              value={customStart}
              onChange={(e) => applyCustom(e.target.value, customEnd)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[#f6f3ed]" htmlFor={`${idPrefix}-end`}>
              To (inclusive)
            </Label>
            <Input
              id={`${idPrefix}-end`}
              type="date"
              value={customEnd}
              onChange={(e) => applyCustom(customStart, e.target.value)}
            />
          </div>
        </>
      )}
      {resolved && (
        <p className="pb-3 text-sm text-[#aaa7a1]">
          {resolved.start === resolved.end
            ? resolved.start
            : `${resolved.start} to ${resolved.end}`}
        </p>
      )}
      {error && (
        <p role="alert" className="pb-3 text-sm text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}
