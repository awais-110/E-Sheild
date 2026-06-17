"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Terminal, Zap } from "lucide-react";

import { PageHeader } from "@/components/shared/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OPTIMIZER_DEFAULTS } from "@/lib/constants";
import type { OptimizationPriority, OptimizerConfig } from "@/lib/types";
import { useScenarioStore } from "@/store/useScenarioStore";

const LOG_LINES = [
  "Loading scenario data...",
  "Validating constraints...",
  "Running optimization loop...",
  "Applying solar/battery logic...",
  "Checking comfort bounds...",
  "Generating output rows...",
] as const;

export default function OptimizerPage() {
  const {
    selectedScenarioId,
    scenarios,
    results,
    error,
    isOptimizing,
    loadScenarios,
    optimizeScenario,
  } = useScenarioStore();
  const [scenarioId, setScenarioId] = useState(selectedScenarioId);
  const [comfortMin, setComfortMin] = useState<number>(
    OPTIMIZER_DEFAULTS.comfort_min_c,
  );
  const [comfortMax, setComfortMax] = useState<number>(
    OPTIMIZER_DEFAULTS.comfort_max_c,
  );
  const [peakHours, setPeakHours] = useState(
    OPTIMIZER_DEFAULTS.peak_tariff_hours.join(","),
  );
  const [batteryReserve, setBatteryReserve] = useState<number>(
    OPTIMIZER_DEFAULTS.battery_reserve_pct,
  );
  const [priority, setPriority] = useState<OptimizationPriority>(
    OPTIMIZER_DEFAULTS.priority,
  );
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    void loadScenarios();
  }, [loadScenarios]);

  function parsePeakHours(): number[] {
    return peakHours
      .split(",")
      .map((hour) => Number(hour.trim()))
      .filter((hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23);
  }

  async function handleRun(): Promise<void> {
    const config: OptimizerConfig = {
      scenario_id: scenarioId,
      comfort_min_c: comfortMin,
      comfort_max_c: comfortMax,
      peak_tariff_hours: parsePeakHours(),
      battery_reserve_pct: batteryReserve,
      priority,
    };

    setCompleted(false);
    await optimizeScenario(config);
    setCompleted(true);
  }

  return (
    <section>
      <PageHeader
        title="Optimizer"
        description="Configure comfort, tariff, and battery constraints, then run the CoolShift optimization engine."
      />

      {error ? (
        <Alert className="mb-6 border-red-200 bg-red-50 text-red-800">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Optimization issue</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <Card className="border-slate-100 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Configuration</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Select Scenario
              <Select value={scenarioId} onValueChange={setScenarioId}>
                <SelectTrigger className="mt-2">
                  <SelectValue placeholder="Scenario" />
                </SelectTrigger>
                <SelectContent>
                  {(scenarios.length > 0 ? scenarios.map((s) => s.scenario_id) : [scenarioId]).map((id) => (
                    <SelectItem key={id} value={id}>
                      {id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Comfort Min Temp (C)
              <input
                className="mt-2 h-10 w-full rounded-md border border-slate-200 px-3"
                type="number"
                min={18}
                max={26}
                value={comfortMin}
                onChange={(event) => setComfortMin(Number(event.target.value))}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Comfort Max Temp (C)
              <input
                className="mt-2 h-10 w-full rounded-md border border-slate-200 px-3"
                type="number"
                min={24}
                max={32}
                value={comfortMax}
                onChange={(event) => setComfortMax(Number(event.target.value))}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Peak Tariff Hours
              <input
                className="mt-2 h-10 w-full rounded-md border border-slate-200 px-3"
                value={peakHours}
                onChange={(event) => setPeakHours(event.target.value)}
                placeholder="18,19,20,21"
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Battery Reserve: {batteryReserve}%
              <input
                className="mt-2 w-full"
                type="range"
                min={0}
                max={50}
                value={batteryReserve}
                onChange={(event) => setBatteryReserve(Number(event.target.value))}
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Priority
              <Select
                value={priority}
                onValueChange={(value) => setPriority(value as OptimizationPriority)}
              >
                <SelectTrigger className="mt-2">
                  <SelectValue placeholder="Priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cost">Cost</SelectItem>
                  <SelectItem value="comfort">Comfort</SelectItem>
                  <SelectItem value="balanced">Balanced</SelectItem>
                </SelectContent>
              </Select>
            </label>

            <Button
              className="w-full bg-[#0F6CBD] text-white hover:bg-[#0c5a9e]"
              disabled={isOptimizing}
              onClick={() => void handleRun()}
            >
              <Zap className="mr-2 size-4" aria-hidden="true" />
              Run Optimization
            </Button>
          </CardContent>
        </Card>

        <Card className="border-slate-100 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              {completed ? (
                <CheckCircle2 className="size-5 text-green-600" />
              ) : (
                <Terminal className="size-5 text-slate-500" />
              )}
              {isOptimizing ? "Running..." : completed ? "Complete" : "Live Results"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="h-52 overflow-y-auto rounded-lg bg-slate-950 p-4 font-mono text-xs text-green-300">
              {LOG_LINES.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {completed ? (
                <p>{`Complete - ${results.length.toLocaleString()} rows generated`}</p>
              ) : null}
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>AC Units</TableHead>
                    <TableHead>Setpoint</TableHead>
                    <TableHead>Grid kWh</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.slice(0, 10).map((row) => (
                    <TableRow key={`${row.scenario_id}-${row.interval_index}`}>
                      <TableCell>{row.timestamp_local}</TableCell>
                      <TableCell>{row.recommended_ac_units_on}</TableCell>
                      <TableCell>{row.recommended_ac_setpoint_c.toFixed(1)}</TableCell>
                      <TableCell>{row.grid_energy_kwh.toFixed(2)}</TableCell>
                      <TableCell className="font-mono text-xs">{row.reason_code}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
