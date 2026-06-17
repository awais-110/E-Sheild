"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CHART_COLORS, SECONDARY_CHART_HEIGHT } from "@/lib/constants";
import type { ScheduleInterval } from "@/lib/types";
import { formatHour } from "@/lib/utils";

interface ScheduleHeatmapChartProps {
  data: ScheduleInterval[];
}

export function ScheduleHeatmapChart({ data }: ScheduleHeatmapChartProps) {
  return (
    <Card className="border-slate-100 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Recommended AC Schedule</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="min-w-0" style={{ height: SECONDARY_CHART_HEIGHT }}>
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <BarChart data={data} margin={{ left: 6, right: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis
                dataKey="hour"
                tick={{ fontSize: 12 }}
                tickFormatter={formatHour}
                label={{ value: "Hour", position: "insideBottom", offset: -4 }}
              />
              <YAxis
                yAxisId="units"
                tick={{ fontSize: 12 }}
                label={{
                  value: "AC units",
                  angle: -90,
                  position: "insideLeft",
                }}
              />
              <YAxis
                yAxisId="temp"
                orientation="right"
                tick={{ fontSize: 12 }}
                label={{
                  value: "Temp (C)",
                  angle: 90,
                  position: "insideRight",
                }}
              />
              <Tooltip />
              <Legend verticalAlign="bottom" height={36} />
              <Bar
                yAxisId="units"
                dataKey="ac_units_on"
                name="AC units ON"
                stackId="ac"
                fill={CHART_COLORS.optimized}
              />
              <Bar
                yAxisId="units"
                dataKey="ac_units_off"
                name="AC units OFF"
                stackId="ac"
                fill="#CBD5E1"
              />
              <Line
                yAxisId="temp"
                type="monotone"
                dataKey="estimated_temperature_c"
                name="Temperature"
                stroke={CHART_COLORS.warning}
                strokeWidth={2}
                dot={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
