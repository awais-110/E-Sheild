"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Copy,
  FileText,
  Search,
  TableIcon,
} from "lucide-react";

import { ComfortTimeline } from "@/components/charts/ComfortTimeline";
import { DailySavingsBarChart } from "@/components/charts/DailySavingsBarChart";
import { EnergySourcesDonutChart } from "@/components/charts/EnergySourcesDonutChart";
import { ScheduleHeatmapChart } from "@/components/charts/ScheduleHeatmapChart";
import { SourceStackedBarChart } from "@/components/charts/SourceStackedBarChart";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { exportAllScenarios, exportScenario, exportSummary } from "@/lib/api";
import { OUTPUT_PAGE_SIZE, REASON_CODE_LABELS } from "@/lib/constants";
import type {
  EnergySourceBreakdown,
  IntervalOutput,
  ScheduleInterval,
} from "@/lib/types";
import {
  downloadBlob,
  formatCurrency,
  formatDecimal,
  getComfortStatusClass,
  getPageCount,
  includesSearch,
  paginate,
  sortByKey,
} from "@/lib/utils";
import { useScenarioStore } from "@/store/useScenarioStore";

type SortKey = keyof IntervalOutput;

function dayKey(timestamp: string): string {
  return timestamp.slice(0, 10);
}

function buildSchedule(rows: IntervalOutput[]): ScheduleInterval[] {
  return Array.from({ length: 24 }, (_, hour) => {
    const hourRows = rows.filter((row) => {
      const date = new Date(row.timestamp_local);
      return date.getHours() === hour;
    });
    const maxAc = Math.max(...hourRows.map((row) => row.recommended_ac_units_on), 0);
    const avgTemp =
      hourRows.reduce((sum, row) => sum + row.estimated_indoor_temp_c, 0) /
      Math.max(hourRows.length, 1);

    return {
      hour,
      ac_units_on: maxAc,
      ac_units_off: 0,
      estimated_temperature_c: Number(avgTemp.toFixed(2)),
    };
  });
}

function buildEnergySources(rows: IntervalOutput[]): EnergySourceBreakdown[] {
  const totals = rows.reduce(
    (acc, row) => {
      acc.Grid += row.grid_energy_kwh;
      acc.Solar += row.solar_energy_used_kwh;
      acc.Battery += row.battery_discharged_kwh;
      return acc;
    },
    { Grid: 0, Solar: 0, Battery: 0 },
  );
  const total = totals.Grid + totals.Solar + totals.Battery || 1;

  return (Object.entries(totals) as Array<[EnergySourceBreakdown["name"], number]>).map(
    ([name, value]) => ({
      name,
      value_kwh: Number(value.toFixed(2)),
      percent: Number(((value / total) * 100).toFixed(2)),
    }),
  );
}

export default function ResultsPage() {
  const {
    selectedScenarioId,
    results,
    summary,
    error,
    isLoadingResults,
    loadResults,
    loadSummary,
  } = useScenarioStore();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<SortKey>("interval_index");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [selectedDay, setSelectedDay] = useState("");

  useEffect(() => {
    void loadResults(selectedScenarioId);
    void loadSummary(selectedScenarioId);
  }, [loadResults, loadSummary, selectedScenarioId]);

  const days = useMemo(
    () => Array.from(new Set(results.map((row) => dayKey(row.timestamp_local)))),
    [results],
  );
  const activeDay = selectedDay || days[0] || "";
  const dayRows = useMemo(
    () => results.filter((row) => dayKey(row.timestamp_local) === activeDay),
    [activeDay, results],
  );
  const sourceTotals = useMemo(() => buildEnergySources(results), [results]);
  const scheduleRows = useMemo(() => buildSchedule(dayRows), [dayRows]);
  const unsafeRows = useMemo(
    () => results.filter((row) => row.comfort_status === "Unsafe"),
    [results],
  );
  const comfortCounts = useMemo(
    () =>
      results.reduce(
        (acc, row) => {
          acc[row.comfort_status] += 1;
          return acc;
        },
        { Safe: 0, Warning: 0, Unsafe: 0 },
      ),
    [results],
  );

  const filteredRows = useMemo(() => {
    const filtered = dayRows.filter((row) =>
      [
        row.timestamp_local,
        row.reason_code,
        row.comfort_status,
        row.explanation,
      ].some((value) => includesSearch(value, search)),
    );

    return sortByKey(filtered, sortKey, sortDirection);
  }, [dayRows, search, sortDirection, sortKey]);

  const pageCount = getPageCount(filteredRows.length, OUTPUT_PAGE_SIZE);
  const visibleRows = paginate(filteredRows, page, OUTPUT_PAGE_SIZE);

  function toggleSort(key: SortKey): void {
    if (sortKey === key) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
      return;
    }

    setSortKey(key);
    setSortDirection("asc");
  }

  async function handleExport(format: "csv" | "xlsx"): Promise<void> {
    const blob = await exportScenario(selectedScenarioId, format);
    downloadBlob(blob, `eshield-${selectedScenarioId}.${format}`);
  }

  async function handleExportAll(format: "csv" | "xlsx"): Promise<void> {
    const blob = await exportAllScenarios(format);
    downloadBlob(blob, `eshield-all.${format}`);
  }

  async function handleExportSummary(format: "csv" | "xlsx"): Promise<void> {
    const blob = await exportSummary(format);
    downloadBlob(blob, `eshield-summary.${format}`);
  }

  async function handleCopy(): Promise<void> {
    await navigator.clipboard.writeText(JSON.stringify(visibleRows, null, 2));
  }

  return (
    <section>
      <PageHeader
        title="Results"
        description="Review baseline comparison, schedule decisions, comfort safety, energy sources, and export files."
      />

      {error ? (
        <Alert className="mb-6 border-red-200 bg-red-50 text-red-800">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Unable to load results</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs defaultValue="overview" className="gap-5">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="schedule">Schedule</TabsTrigger>
          <TabsTrigger value="comfort">Comfort</TabsTrigger>
          <TabsTrigger value="sources">Energy Sources</TabsTrigger>
          <TabsTrigger value="export">Export</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Baseline vs Optimized</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead className="text-right">Baseline</TableHead>
                    <TableHead className="text-right">Optimized</TableHead>
                    <TableHead className="text-right">Saving</TableHead>
                    <TableHead className="text-right">% Change</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(summary?.comparison ?? []).map((row) => (
                    <TableRow key={row.label}>
                      <TableCell>{row.label}</TableCell>
                      <TableCell className="text-right">
                        {formatDecimal(row.baseline, 2)} {row.unit}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatDecimal(row.optimized, 2)} {row.unit}
                      </TableCell>
                      <TableCell className="text-right text-green-700">
                        {formatDecimal(row.saving, 2)} {row.unit}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatDecimal(row.percent_change, 2)}%
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {results.length > 0 ? (
            <DailySavingsBarChart data={results} />
          ) : (
            <EmptyState
              icon={TableIcon}
              title="No comparison data"
              description="Run optimization to load the 7-day baseline comparison."
            />
          )}
        </TabsContent>

        <TabsContent value="schedule" className="space-y-6">
          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-base">24-Hour Schedule</CardTitle>
                <select
                  className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm"
                  value={activeDay}
                  onChange={(event) => {
                    setSelectedDay(event.target.value);
                    setPage(1);
                  }}
                >
                  {days.map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent>
              {dayRows.length > 0 ? (
                <ScheduleHeatmapChart data={scheduleRows} />
              ) : (
                <EmptyState
                  icon={TableIcon}
                  title="No schedule rows"
                  description="Schedule rows will appear after scenario results load."
                />
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-base">Interval Table</CardTitle>
                <label className="relative block sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    className="h-10 w-full rounded-md border border-slate-200 pl-9 pr-3 text-sm"
                    placeholder="Search reason or explanation"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                </label>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {[
                      ["timestamp_local", "timestamp"],
                      ["recommended_ac_units_on", "AC units"],
                      ["recommended_ac_setpoint_c", "setpoint"],
                      ["grid_energy_kwh", "grid kWh"],
                      ["solar_energy_used_kwh", "solar kWh"],
                      ["battery_soc_kwh", "battery SOC"],
                      ["comfort_status", "comfort"],
                      ["interval_cost_pkr", "cost"],
                      ["reason_code", "reason"],
                      ["explanation", "explanation"],
                    ].map(([key, label]) => (
                      <TableHead key={key}>
                        <button
                          className="inline-flex items-center gap-1 whitespace-nowrap"
                          onClick={() => toggleSort(key as SortKey)}
                        >
                          {label}
                          <ChevronDown className="size-3" />
                        </button>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleRows.map((row) => (
                    <TableRow key={`${row.scenario_id}-${row.interval_index}`}>
                      <TableCell>{row.timestamp_local}</TableCell>
                      <TableCell>{row.recommended_ac_units_on}</TableCell>
                      <TableCell>{row.recommended_ac_setpoint_c.toFixed(1)}</TableCell>
                      <TableCell>{row.grid_energy_kwh.toFixed(2)}</TableCell>
                      <TableCell>{row.solar_energy_used_kwh.toFixed(2)}</TableCell>
                      <TableCell>{row.battery_soc_kwh.toFixed(2)}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={getComfortStatusClass(row.comfort_status)}
                        >
                          {row.comfort_status}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatCurrency(row.interval_cost_pkr)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-xs">
                          {row.reason_code}
                        </Badge>
                      </TableCell>
                      <TableCell className="min-w-[260px]">{row.explanation}</TableCell>
                    </TableRow>
                  ))}
                  {!isLoadingResults && visibleRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="h-24 text-center text-slate-500">
                        No output rows available.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
              <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
                <span>{filteredRows.length.toLocaleString()} rows</span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <span>
                    Page {page} of {pageCount}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= pageCount}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="comfort" className="space-y-6">
          {unsafeRows.length > 0 ? (
            <Alert className="border-red-200 bg-red-50 text-red-800">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertTitle>Unsafe occupied comfort intervals detected</AlertTitle>
              <AlertDescription>
                {unsafeRows.length} intervals could not maintain safe conditions.
                Review the table below for the affected times and actions.
              </AlertDescription>
            </Alert>
          ) : null}

          {results.length > 0 ? (
            <ComfortTimeline data={results} />
          ) : (
            <EmptyState
              icon={AlertCircle}
              title="No comfort intervals"
              description="Comfort analysis will appear after the API returns optimized output."
            />
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            {(["Safe", "Warning", "Unsafe"] as const).map((status) => (
              <Card key={status} className="border-slate-100 shadow-sm">
                <CardContent className="p-5">
                  <p className="text-sm text-slate-500">{status} intervals</p>
                  <p className="mt-2 text-3xl font-bold text-slate-950">
                    {comfortCounts[status].toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDecimal(
                      (comfortCounts[status] / Math.max(results.length, 1)) * 100,
                      1,
                    )}
                    % of output
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Unsafe Intervals</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Indoor temp</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Recommended action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {unsafeRows.slice(0, 50).map((row) => (
                    <TableRow key={`unsafe-${row.scenario_id}-${row.interval_index}`}>
                      <TableCell>{row.timestamp_local}</TableCell>
                      <TableCell>{row.estimated_indoor_temp_c.toFixed(1)} C</TableCell>
                      <TableCell>{REASON_CODE_LABELS[row.reason_code]}</TableCell>
                      <TableCell className="min-w-[260px]">{row.explanation}</TableCell>
                    </TableRow>
                  ))}
                  {unsafeRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="h-24 text-center text-slate-500">
                        No unsafe intervals in the current result set.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sources" className="space-y-6">
          {results.length > 0 ? (
            <div className="grid gap-6 xl:grid-cols-[420px_1fr]">
              <EnergySourcesDonutChart data={sourceTotals} />
              <SourceStackedBarChart data={results} />
            </div>
          ) : (
            <EmptyState
              icon={TableIcon}
              title="No source data"
              description="Energy source charts will appear after optimization completes."
            />
          )}
        </TabsContent>

        <TabsContent value="export" className="space-y-6">
          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Download Results</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void handleExport("csv")}>
                <FileText className="mr-2 size-4" />
                Export Interval CSV
              </Button>
              <Button variant="outline" onClick={() => void handleExport("xlsx")}>
                <TableIcon className="mr-2 size-4" />
                Export Interval Excel
              </Button>
              <Button variant="outline" onClick={() => void handleExportAll("csv")}>
                <FileText className="mr-2 size-4" />
                Export All CSV
              </Button>
              <Button variant="outline" onClick={() => void handleExportAll("xlsx")}>
                <TableIcon className="mr-2 size-4" />
                Export All Excel
              </Button>
              <Button variant="outline" onClick={() => void handleExportSummary("csv")}>
                <FileText className="mr-2 size-4" />
                Export Summary CSV
              </Button>
              <Button variant="outline" onClick={() => void handleExportSummary("xlsx")}>
                <TableIcon className="mr-2 size-4" />
                Export Summary Excel
              </Button>
              <Button variant="outline" onClick={() => void handleCopy()}>
                <Copy className="mr-2 size-4" />
                Copy Visible Rows
              </Button>
            </CardContent>
          </Card>

          <Card className="border-slate-100 shadow-sm">
            <CardHeader>
              <CardTitle className="text-base">Audit Info</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm text-slate-700 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Scenario ID:</span>{" "}
                <span className="font-mono">{selectedScenarioId}</span>
              </div>
              <div>
                <span className="text-slate-500">Algorithm version:</span> 2.0.0
              </div>
              <div>
                <span className="text-slate-500">Rows loaded:</span>{" "}
                {results.length.toLocaleString()}
              </div>
              <div>
                <span className="text-slate-500">Dataset:</span> SQLite optimized output
              </div>
              <div>
                <span className="text-slate-500">Run timestamp:</span>{" "}
                {new Date().toLocaleString("en-PK")}
              </div>
              <div>
                <span className="text-slate-500">Assumption:</span> Functional optimizer with
                simplified RC thermal model
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </section>
  );
}
