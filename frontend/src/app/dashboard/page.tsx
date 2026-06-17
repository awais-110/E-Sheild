"use client";

import { useEffect } from "react";
import { AlertCircle, BarChart3, Leaf, Thermometer, Zap } from "lucide-react";

import { EnergySourcesDonutChart } from "@/components/charts/EnergySourcesDonutChart";
import { EnergyTimelineChart } from "@/components/charts/EnergyTimelineChart";
import { ScheduleHeatmapChart } from "@/components/charts/ScheduleHeatmapChart";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatCurrency,
  formatKilograms,
  formatKilowattHours,
  formatPercent,
} from "@/lib/utils";
import { useScenarioStore } from "@/store/useScenarioStore";

function MetricSkeleton() {
  return (
    <Card className="border-slate-100 shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="size-9 rounded-lg" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-8 w-24" />
        <Skeleton className="mt-3 h-3 w-40" />
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const {
    selectedScenarioId,
    dashboardData,
    isLoadingDashboard,
    error,
    loadDashboardData,
  } = useScenarioStore();

  useEffect(() => {
    void loadDashboardData(selectedScenarioId);
  }, [loadDashboardData, selectedScenarioId]);

  const metrics = dashboardData?.metrics;

  return (
    <section>
      <PageHeader
        title="Dashboard"
        description="Track energy savings, comfort performance, carbon reduction, and optimization readiness across the active scenario."
      />

      {error ? (
        <Alert className="mb-6 border-red-200 bg-red-50 text-red-800">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Unable to load dashboard</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {isLoadingDashboard ? (
          <>
            <MetricSkeleton />
            <MetricSkeleton />
            <MetricSkeleton />
            <MetricSkeleton />
          </>
        ) : (
          <>
            <Card className="border-slate-100 shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-600">
                  Total Energy Saved
                </CardTitle>
                <Zap className="size-5 text-amber-500" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tracking-tight text-slate-950">
                  {metrics
                    ? formatKilowattHours(metrics.total_energy_saved_kwh)
                    : "0.00 kWh"}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  vs baseline this week
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-100 shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-600">
                  Cost Savings
                </CardTitle>
                <BarChart3 className="size-5 text-green-600" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tracking-tight text-slate-950">
                  {metrics ? formatCurrency(metrics.cost_savings_pkr) : "PKR 0"}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  estimated savings
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-100 shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-600">
                  CO2 Reduced
                </CardTitle>
                <Leaf className="size-5 text-green-600" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tracking-tight text-slate-950">
                  {metrics ? formatKilograms(metrics.co2_reduced_kg) : "0.00 kg"}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  carbon emissions avoided
                </p>
              </CardContent>
            </Card>

            <Card className="border-slate-100 shadow-sm">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-600">
                  Comfort Score
                </CardTitle>
                <Thermometer className="size-5 text-[#0F6CBD]" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-semibold tracking-tight text-slate-950">
                  {metrics ? formatPercent(metrics.comfort_score_pct) : "0%"}
                </div>
                <Progress
                  value={metrics?.comfort_score_pct ?? 0}
                  className="mt-3 h-2"
                />
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <div className="mt-6">
        {dashboardData && dashboardData.timeline.length > 0 ? (
          <EnergyTimelineChart data={dashboardData.timeline} />
        ) : (
          <EmptyState
            icon={BarChart3}
            title="No energy timeline available"
            description="Start the FastAPI backend and load a scenario to render the baseline, optimized, solar, and battery timeline."
          />
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        {dashboardData && dashboardData.sources.length > 0 ? (
          <EnergySourcesDonutChart data={dashboardData.sources} />
        ) : (
          <EmptyState
            icon={BarChart3}
            title="No source breakdown available"
            description="Energy source totals will appear here after scenario results are returned by the API."
          />
        )}

        {dashboardData && dashboardData.schedule.length > 0 ? (
          <ScheduleHeatmapChart data={dashboardData.schedule} />
        ) : (
          <EmptyState
            icon={Thermometer}
            title="No AC schedule available"
            description="Recommended AC schedule data will appear here after optimization output is available."
          />
        )}
      </div>
    </section>
  );
}
