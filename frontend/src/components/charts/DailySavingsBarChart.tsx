"use client";

import { format, parseISO } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CHART_COLORS } from "@/lib/constants";
import type { IntervalOutput } from "@/lib/types";
import { formatDecimal } from "@/lib/utils";

interface DailySavingsBarChartProps {
  data: IntervalOutput[];
}

export function DailySavingsBarChart({ data }: DailySavingsBarChartProps) {
  const dailyTotals = Array.from(
    data.reduce((days, row) => {
      const key = format(parseISO(row.timestamp_local), "MMM d");
      const current = days.get(key) ?? { day: key, baseline: 0, optimized: 0 };
      current.baseline += row.baseline_energy_kwh;
      current.optimized += row.total_cooling_load_kwh;
      days.set(key, current);
      return days;
    }, new Map<string, { day: string; baseline: number; optimized: number }>()),
  ).map(([, value]) => ({
    ...value,
    baseline: Number(value.baseline.toFixed(2)),
    optimized: Number(value.optimized.toFixed(2)),
  }));

  return (
    <Card className="border-slate-100 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Daily Energy Comparison</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-[320px] min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <BarChart data={dailyTotals}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 12 }}
                label={{ value: "Day", position: "insideBottom", offset: -4 }}
              />
              <YAxis
                tick={{ fontSize: 12 }}
                label={{
                  value: "Energy (kWh)",
                  angle: -90,
                  position: "insideLeft",
                }}
              />
              <Tooltip
                formatter={(value, name) => [
                  `${formatDecimal(Number(value ?? 0), 2)} kWh`,
                  String(name),
                ]}
              />
              <Legend verticalAlign="bottom" height={36} />
              <Bar
                dataKey="baseline"
                name="Baseline"
                fill={CHART_COLORS.baseline}
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="optimized"
                name="Optimized"
                fill={CHART_COLORS.optimized}
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
