"use client";

import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CHART_COLORS, SECONDARY_CHART_HEIGHT } from "@/lib/constants";
import type { EnergySourceBreakdown } from "@/lib/types";
import { formatDecimal } from "@/lib/utils";

const COLORS: Record<EnergySourceBreakdown["name"], string> = {
  Grid: CHART_COLORS.grid,
  Solar: CHART_COLORS.solar,
  Battery: CHART_COLORS.battery,
};

interface EnergySourcesDonutChartProps {
  data: EnergySourceBreakdown[];
}

export function EnergySourcesDonutChart({ data }: EnergySourcesDonutChartProps) {
  const total = data.reduce((sum, item) => sum + item.value_kwh, 0);

  return (
    <Card className="border-slate-100 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Energy Source Breakdown</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="min-w-0" style={{ height: SECONDARY_CHART_HEIGHT }}>
          <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
            <PieChart>
              <Pie
                data={data}
                dataKey="value_kwh"
                nameKey="name"
                innerRadius={60}
                outerRadius={92}
                paddingAngle={3}
              >
                {data.map((entry) => (
                  <Cell key={entry.name} fill={COLORS[entry.name]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value, name) => [
                  `${formatDecimal(Number(value ?? 0), 2)} kWh`,
                  String(name),
                ]}
              />
              <Legend verticalAlign="bottom" />
              <text
                x="50%"
                y="47%"
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-slate-500 text-xs"
              >
                Total kWh
              </text>
              <text
                x="50%"
                y="55%"
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-slate-950 text-lg font-semibold"
              >
                {formatDecimal(total, 1)}
              </text>
            </PieChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
