import { create } from "zustand";

import {
  getAlerts,
  getDashboardData,
  getJobStatus,
  getResults,
  getScenarios,
  getSummary,
  runOptimization,
} from "@/lib/api";
import { DEFAULT_SCENARIO_ID } from "@/lib/constants";
import type {
  Alert,
  DashboardData,
  IntervalOutput,
  OptimizerConfig,
  ScenarioMetrics,
  ScenarioSummary,
} from "@/lib/types";

interface ScenarioState {
  selectedScenarioId: string;
  scenarios: ScenarioSummary[];
  dashboardData: DashboardData | null;
  results: IntervalOutput[];
  summary: ScenarioMetrics | null;
  alerts: Alert[];
  isLoadingScenarios: boolean;
  isLoadingDashboard: boolean;
  isLoadingResults: boolean;
  isLoadingSummary: boolean;
  isLoadingAlerts: boolean;
  isOptimizing: boolean;
  error: string | null;
  setSelectedScenarioId: (scenarioId: string) => void;
  clearError: () => void;
  loadScenarios: () => Promise<void>;
  loadDashboardData: (scenarioId?: string) => Promise<void>;
  loadResults: (scenarioId?: string) => Promise<void>;
  loadSummary: (scenarioId?: string) => Promise<void>;
  loadAlerts: (scenarioId?: string) => Promise<void>;
  optimizeScenario: (config: OptimizerConfig) => Promise<void>;
}

function getMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected E-SHIELD state error occurred.";
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export const useScenarioStore = create<ScenarioState>((set, get) => ({
  selectedScenarioId: DEFAULT_SCENARIO_ID,
  scenarios: [],
  dashboardData: null,
  results: [],
  summary: null,
  alerts: [],
  isLoadingScenarios: false,
  isLoadingDashboard: false,
  isLoadingResults: false,
  isLoadingSummary: false,
  isLoadingAlerts: false,
  isOptimizing: false,
  error: null,

  setSelectedScenarioId: (scenarioId) => {
    set({ selectedScenarioId: scenarioId });
  },

  clearError: () => {
    set({ error: null });
  },

  loadScenarios: async () => {
    set({ isLoadingScenarios: true, error: null });

    try {
      const scenarios = await getScenarios();
      const currentScenarioId = get().selectedScenarioId;
      const selectedScenarioExists = scenarios.some(
        (scenario) => scenario.scenario_id === currentScenarioId,
      );

      set({
        scenarios,
        selectedScenarioId:
          selectedScenarioExists || scenarios.length === 0
            ? currentScenarioId
            : scenarios[0].scenario_id,
      });
    } catch (error) {
      set({ error: getMessage(error) });
    } finally {
      set({ isLoadingScenarios: false });
    }
  },

  loadDashboardData: async (scenarioId) => {
    const targetScenarioId = scenarioId ?? get().selectedScenarioId;

    set({ isLoadingDashboard: true, error: null });

    try {
      const dashboardData = await getDashboardData(targetScenarioId);

      set({
        dashboardData,
        selectedScenarioId: targetScenarioId,
      });
    } catch (error) {
      set({ error: getMessage(error), dashboardData: null });
    } finally {
      set({ isLoadingDashboard: false });
    }
  },

  loadResults: async (scenarioId) => {
    const targetScenarioId = scenarioId ?? get().selectedScenarioId;

    set({ isLoadingResults: true, error: null });

    try {
      const results = await getResults(targetScenarioId);

      set({
        results,
        selectedScenarioId: targetScenarioId,
      });
    } catch (error) {
      set({ error: getMessage(error), results: [] });
    } finally {
      set({ isLoadingResults: false });
    }
  },

  loadSummary: async (scenarioId) => {
    const targetScenarioId = scenarioId ?? get().selectedScenarioId;

    set({ isLoadingSummary: true, error: null });

    try {
      const summary = await getSummary(targetScenarioId);

      set({
        summary,
        selectedScenarioId: targetScenarioId,
      });
    } catch (error) {
      set({ error: getMessage(error), summary: null });
    } finally {
      set({ isLoadingSummary: false });
    }
  },

  loadAlerts: async (scenarioId) => {
    const targetScenarioId = scenarioId ?? get().selectedScenarioId;

    set({ isLoadingAlerts: true, error: null });

    try {
      const alerts = await getAlerts(targetScenarioId);

      set({
        alerts,
        selectedScenarioId: targetScenarioId,
      });
    } catch (error) {
      set({ error: getMessage(error), alerts: [] });
    } finally {
      set({ isLoadingAlerts: false });
    }
  },

  optimizeScenario: async (config) => {
    set({ isOptimizing: true, error: null });

    try {
      const job = await runOptimization(config);
      for (let attempt = 0; attempt < 90; attempt += 1) {
        const status = await getJobStatus(job.job_id);

        if (status.status === "complete") {
          break;
        }

        if (status.status === "failed") {
          throw new Error(status.error ?? "Optimization failed on the backend.");
        }

        await wait(1000);
      }

      set({ selectedScenarioId: config.scenario_id });
      await Promise.all([
        get().loadDashboardData(config.scenario_id),
        get().loadResults(config.scenario_id),
        get().loadSummary(config.scenario_id),
        get().loadAlerts(config.scenario_id),
      ]);
    } catch (error) {
      set({ error: getMessage(error) });
    } finally {
      set({ isOptimizing: false });
    }
  },
}));
