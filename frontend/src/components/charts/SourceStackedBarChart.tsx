"use client";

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

interface SourceStackedBarChartProps {
  data: IntervalOutput[];
}

export function SourceStackedBarChart({ data }: SourceStackedBarChartProps) {
  const sampledData = data
    .filter((_, index) => index % 8 === 0)
    .map((row) => ({
      time: row.timestamp_local,
      grid: row.grid_energy_kwh,
      solar: row.solar_energy_used_kwh,
      battery: row.battery_discharged_kwh,
    }));

  return (
    <Card className="border-slate-100 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Energy by Source</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-[320px] min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <BarChart data={sampledData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis
                dataKey="time"
                minTickGap={24}
                tick={{ fontSize: 12 }}
                tickFormatter={(value: string) => value.slice(11, 16)}
                label={{ value: "Time", position: "insideBottom", offset: -4 }}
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
              <Bar dataKey="grid" name="Grid" stackId="source" fill={CHART_COLORS.grid} />
              <Bar dataKey="solar" name="Solar" stackId="source" fill={CHART_COLORS.solar} />
              <Bar
                dataKey="battery"
                name="Battery"
                stackId="source"
                fill={CHART_COLORS.battery}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
