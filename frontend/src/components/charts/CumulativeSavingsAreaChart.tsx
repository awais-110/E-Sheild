"use client";

import {
  Area,
  AreaChart,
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

interface CumulativeSavingsAreaChartProps {
  data: IntervalOutput[];
}

export function CumulativeSavingsAreaChart({
  data,
}: CumulativeSavingsAreaChartProps) {
  const cumulative = data.reduce<
    Array<{ time: string; energySavings: number; costSavings: number }>
  >((rows, row) => {
    const previous = rows.at(-1) ?? { energySavings: 0, costSavings: 0 };
    const energySavings = previous.energySavings + row.energy_saving_kwh;
    const costSavings = previous.costSavings + row.cost_saving_pkr;

    rows.push({
      time: row.timestamp_local,
      energySavings: Number(energySavings.toFixed(2)),
      costSavings: Number(costSavings.toFixed(2)),
    });

    return rows;
  }, []);

  return (
    <Card className="border-slate-100 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Cumulative Savings</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-[320px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={cumulative}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E0E0E0" />
              <XAxis
                dataKey="time"
                minTickGap={32}
                tick={{ fontSize: 12 }}
                tickFormatter={(value: string) => value.slice(5, 16)}
                label={{ value: "Time", position: "insideBottom", offset: -4 }}
              />
              <YAxis
                tick={{ fontSize: 12 }}
                label={{
                  value: "Savings",
                  angle: -90,
                  position: "insideLeft",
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
                type="monotone"
                dataKey="energySavings"
                name="Energy savings (kWh)"
                stroke={CHART_COLORS.optimized}
                fill={CHART_COLORS.optimized}
                fillOpacity={0.2}
              />
              <Area
                type="monotone"
                dataKey="costSavings"
                name="Cost savings (PKR)"
                stroke={CHART_COLORS.battery}
                fill={CHART_COLORS.battery}
                fillOpacity={0.18}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
