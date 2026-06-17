"use client";

import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CHART_COLORS, DASHBOARD_TIMELINE_HEIGHT } from "@/lib/constants";
import type { IntervalOutput } from "@/lib/types";
import { formatDecimal } from "@/lib/utils";

interface EnergyTimelineChartProps {
  data: IntervalOutput[];
}

export function EnergyTimelineChart({ data }: EnergyTimelineChartProps) {
  const chartData = data.map((row) => ({
    time: row.timestamp_local,
    baseline: row.baseline_energy_kwh,
    optimized: row.grid_energy_kwh + row.solar_energy_used_kwh,
    solar: row.solar_energy_used_kwh,
    batterySoc: row.battery_soc_kwh,
  }));

  return (
    <Card className="border-slate-100 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">
          Energy Overview — Baseline vs Optimized
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="min-w-0" style={{ height: DASHBOARD_TIMELINE_HEIGHT }}>
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <ComposedChart data={chartData} margin={{ left: 8, right: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis
                dataKey="time"
                minTickGap={32}
                tick={{ fontSize: 12 }}
                tickFormatter={(value: string) => value.slice(11, 16)}
                label={{ value: "Time", position: "insideBottom", offset: -4 }}
              />
              <YAxis
                yAxisId="energy"
                tick={{ fontSize: 12 }}
                label={{
                  value: "Energy (kWh)",
                  angle: -90,
                  position: "insideLeft",
                }}
              />
              <YAxis
                yAxisId="soc"
                orientation="right"
                tick={{ fontSize: 12 }}
                label={{
                  value: "Battery SoC (kWh)",
                  angle: 90,
                  position: "insideRight",
                }}
              />
              <Tooltip
                formatter={(value, name) => [
                  formatDecimal(Number(value ?? 0), 2),
                  String(name),
                ]}
                labelFormatter={(label) => `Timestamp: ${String(label)}`}
              />
              <Legend verticalAlign="bottom" height={36} />
              <Area
                yAxisId="energy"
                type="monotone"
                dataKey="solar"
                name="Solar generation"
                fill={CHART_COLORS.solar}
                fillOpacity={0.22}
                stroke={CHART_COLORS.solar}
              />
              <Line
                yAxisId="energy"
                type="monotone"
                dataKey="baseline"
                name="Baseline consumption"
                stroke={CHART_COLORS.baseline}
                strokeDasharray="6 4"
                dot={false}
              />
              <Line
                yAxisId="energy"
                type="monotone"
                dataKey="optimized"
                name="Optimized consumption"
                stroke={CHART_COLORS.optimized}
                strokeWidth={2}
                dot={false}
              />
              <Line
                yAxisId="soc"
                type="monotone"
                dataKey="batterySoc"
                name="Battery SoC"
                stroke={CHART_COLORS.battery}
                strokeDasharray="2 4"
                strokeWidth={2}
                dot={false}
              />
              <Brush dataKey="time" height={24} travellerWidth={8} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
