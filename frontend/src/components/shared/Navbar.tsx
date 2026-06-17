"use client";

import { Menu, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEFAULT_SCENARIO_ID } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface NavbarProps {
  title: string;
  selectedScenarioId?: string;
  scenarioIds?: string[];
  isRefreshing?: boolean;
  onMenuClick: () => void;
  onScenarioChange?: (scenarioId: string) => void;
  onRefresh?: () => void;
}

export function Navbar({
  title,
  selectedScenarioId = DEFAULT_SCENARIO_ID,
  scenarioIds = [DEFAULT_SCENARIO_ID],
  isRefreshing = false,
  onMenuClick,
  onScenarioChange,
  onRefresh,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 shadow-sm lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Open navigation menu"
          onClick={onMenuClick}
        >
          <Menu className="size-5" aria-hidden="true" />
        </Button>

        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold tracking-tight text-slate-950">
            {title}
          </h1>
          <p className="hidden truncate text-xs text-slate-500 sm:block">
            Adaptive cooling and energy optimization
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Select value={selectedScenarioId} onValueChange={onScenarioChange}>
          <SelectTrigger
            className="hidden h-9 w-[140px] border-slate-200 text-sm sm:flex"
            aria-label="Select scenario"
          >
            <SelectValue placeholder="Scenario" />
          </SelectTrigger>
          <SelectContent align="end">
            {scenarioIds.map((scenarioId) => (
              <SelectItem key={scenarioId} value={scenarioId}>
                {scenarioId}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Refresh dashboard data"
          disabled={!onRefresh || isRefreshing}
          onClick={onRefresh}
        >
          <RefreshCw
            className={cn("size-4", isRefreshing && "animate-spin")}
            aria-hidden="true"
          />
        </Button>
      </div>
    </header>
  );
}
