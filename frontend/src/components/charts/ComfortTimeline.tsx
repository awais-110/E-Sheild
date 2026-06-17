"use client";

import type { IntervalOutput } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ComfortTimelineProps {
  data: IntervalOutput[];
}

export function ComfortTimeline({ data }: ComfortTimelineProps) {
  const sampledData = data.filter((_, index) => index % 4 === 0);
  const counts = data.reduce(
    (acc, row) => {
      acc[row.comfort_status] += 1;
      return acc;
    },
    { Safe: 0, Warning: 0, Unsafe: 0 },
  );

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-base font-semibold text-slate-950">
          Comfort Analysis
        </h3>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-green-50 px-2.5 py-1 text-green-700">
            {counts.Safe.toLocaleString()} safe
          </span>
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">
            {counts.Warning.toLocaleString()} warning
          </span>
          <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-700">
            {counts.Unsafe.toLocaleString()} unsafe
          </span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-24 gap-1">
        {sampledData.map((row) => (
          <div
            key={`${row.scenario_id}-${row.interval_index}`}
            className={cn(
              "h-8 rounded-sm",
              row.comfort_status === "Safe" && "bg-green-500",
              row.comfort_status === "Warning" && "bg-amber-400",
              row.comfort_status === "Unsafe" && "bg-red-500",
            )}
            title={`${row.timestamp_local}: ${row.comfort_status}`}
            aria-label={`${row.timestamp_local}: ${row.comfort_status}`}
          />
        ))}
      </div>
    </div>
  );
}
