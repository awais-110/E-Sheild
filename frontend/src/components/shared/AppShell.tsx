"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";

import { Navbar } from "@/components/shared/Navbar";
import { Sidebar } from "@/components/shared/Sidebar";
import { APP_FOOTER } from "@/lib/constants";
import { useScenarioStore } from "@/store/useScenarioStore";

interface AppShellProps {
  children: ReactNode;
}

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard — E-SHIELD",
  "/upload": "Upload Data — E-SHIELD",
  "/optimizer": "Optimizer — E-SHIELD",
  "/results": "Results — E-SHIELD",
  "/alerts": "Alerts — E-SHIELD",
  "/settings": "Settings — E-SHIELD",
};

function getPageTitle(pathname: string): string {
  const matchingPath = Object.keys(PAGE_TITLES)
    .sort((first, second) => second.length - first.length)
    .find((path) => pathname === path || pathname.startsWith(`${path}/`));

  return matchingPath ? PAGE_TITLES[matchingPath] : "E-SHIELD";
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const {
    selectedScenarioId,
    scenarios,
    isLoadingDashboard,
    isLoadingScenarios,
    setSelectedScenarioId,
    loadDashboardData,
    loadScenarios,
  } = useScenarioStore();

  const pageTitle = getPageTitle(pathname);
  const scenarioIds = useMemo(() => {
    if (scenarios.length === 0) {
      return [selectedScenarioId];
    }

    return scenarios.map((scenario) => scenario.scenario_id);
  }, [scenarios, selectedScenarioId]);

  useEffect(() => {
    void loadScenarios();
  }, [loadScenarios]);

  function handleScenarioChange(scenarioId: string): void {
    setSelectedScenarioId(scenarioId);
  }

  function handleRefresh(): void {
    void loadDashboardData(selectedScenarioId);
  }

  return (
    <div className="min-h-dvh bg-[#F5F5F5] text-slate-950">
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      <div className="min-h-dvh lg:pl-[240px]">
        <Navbar
          title={pageTitle}
          selectedScenarioId={selectedScenarioId}
          scenarioIds={scenarioIds}
          isRefreshing={isLoadingDashboard || isLoadingScenarios}
          onMenuClick={() => setIsSidebarOpen(true)}
          onScenarioChange={handleScenarioChange}
          onRefresh={handleRefresh}
        />

        <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-6">
          {children}
        </main>

        <footer className="mx-auto w-full max-w-7xl px-4 pb-6 text-xs text-slate-500 lg:px-6">
          {APP_FOOTER}
        </footer>
      </div>
    </div>
  );
}
