import axios, { AxiosError } from "axios";
import { z } from "zod";

import { API_BASE_URL } from "@/lib/constants";
import type {
  Alert,
  DashboardData,
  IntervalOutput,
  KarachiTimeResponse,
  OptimizeResponse,
  OptimizerConfig,
  SolarRadiationResponse,
  ScenarioProfileInput,
  ScenarioResponse,
  ScenarioMetrics,
  ScenarioSummary,
  TariffScheduleResponse,
  UploadResponse,
  WeatherDataResponse,
} from "@/lib/types";

const comfortStatusSchema = z.enum(["Safe", "Warning", "Unsafe"]);

const reasonCodeSchema = z.enum([
  "HEAT_RISK",
  "COMFORT_REQUIRED",
  "SOLAR_AVAILABLE",
  "BATTERY_CHARGE",
  "BATTERY_DISCHARGE",
  "PEAK_TARIFF",
  "GRID_OUTAGE",
  "PRE_COOL",
  "VENTILATION_WINDOW",
  "UNOCCUPIED",
  "BUDGET_LIMIT",
  "DEMAND_LIMIT",
  "INSUFFICIENT_CAPACITY",
  "MISSING_DATA",
]);

const scenarioStatusSchema = z.enum([
  "pending",
  "processing",
  "complete",
  "error",
]);

const jobStatusSchema = z.enum(["queued", "running", "complete", "failed"]);

const intervalOutputSchema = z.object({
  timestamp_local: z.string(),
  scenario_id: z.string(),
  interval_index: z.number().int().nonnegative(),
  recommended_ac_units_on: z.number().nonnegative(),
  recommended_ac_setpoint_c: z.number(),
  grid_energy_kwh: z.number().nonnegative(),
  solar_energy_used_kwh: z.number().nonnegative(),
  battery_soc_kwh: z.number().nonnegative(),
  battery_charged_kwh: z.number().nonnegative(),
  battery_discharged_kwh: z.number().nonnegative(),
  total_cooling_load_kwh: z.number().nonnegative(),
  comfort_status: comfortStatusSchema,
  estimated_indoor_temp_c: z.number(),
  interval_cost_pkr: z.number().nonnegative(),
  co2_emissions_kg: z.number().nonnegative(),
  reason_code: reasonCodeSchema,
  explanation: z.string(),
  baseline_energy_kwh: z.number().nonnegative(),
  baseline_cost_pkr: z.number().nonnegative(),
  energy_saving_kwh: z.number(),
  cost_saving_pkr: z.number(),
});

const scenarioSummarySchema = z.object({
  scenario_id: z.string(),
  name: z.string(),
  description: z.string(),
  building_type: z.enum(["residential", "commercial", "school"]),
  has_solar: z.boolean(),
  has_battery: z.boolean(),
  days: z.number().int().positive(),
  status: scenarioStatusSchema,
  baseline_total_kwh: z.number().nonnegative(),
  optimized_total_kwh: z.number().nonnegative(),
  total_savings_pkr: z.number(),
  comfort_score_pct: z.number().min(0).max(100),
  co2_saved_kg: z.number(),
});

const scenarioResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  building_type: z.enum(["residential", "commercial", "school"]),
  has_solar: z.boolean(),
  has_battery: z.boolean(),
  days: z.number().int().nonnegative(),
  status: scenarioStatusSchema,
  created_at: z.string(),
  row_count: z.number().int().nonnegative(),
});

const scenarioProfileSchema = z.object({
  name: z.string().min(1),
  building_type: z.enum(["residential", "commercial", "school"]),
  has_solar: z.boolean(),
  has_battery: z.boolean(),
  solar_capacity_kw: z.number().nonnegative(),
  battery_capacity_kwh: z.number().nonnegative(),
  max_ac_units: z.number().int().nonnegative(),
  ac_power_kw: z.number().positive(),
  floor_area_m2: z.number().nonnegative(),
  comfort_min_c: z.number().min(16).max(30),
  comfort_max_c: z.number().min(20).max(35),
});

const alertSchema = z.object({
  id: z.string(),
  severity: z.enum(["critical", "warning", "info", "success"]),
  type: z.enum([
    "HEAT_RISK",
    "GRID_OUTAGE",
    "LOW_BATTERY",
    "BATTERY_DISCHARGE",
    "BUDGET_LIMIT",
    "DEMAND_LIMIT",
    "INSUFFICIENT_CAPACITY",
    "MISSING_DATA",
    "SOLAR_AVAILABLE",
    "BUDGET_WARNING",
  ]),
  title: z.string(),
  message: z.string(),
  timestamp: z.string(),
  reason_code: reasonCodeSchema,
  recommended_action: z.string(),
});

const backendAlertSchema = z.object({
  id: z.string(),
  scenario_id: z.string(),
  severity: z.enum(["critical", "warning", "info", "success"]),
  alert_type: z.enum([
    "HEAT_RISK",
    "GRID_OUTAGE",
    "LOW_BATTERY",
    "BATTERY_DISCHARGE",
    "BUDGET_LIMIT",
    "DEMAND_LIMIT",
    "INSUFFICIENT_CAPACITY",
    "MISSING_DATA",
    "SOLAR_AVAILABLE",
    "BUDGET_WARNING",
  ]),
  message: z.string(),
  timestamp_local: z.string(),
  reason_code: reasonCodeSchema,
  recommended_action: z.string(),
});

const uploadResponseSchema = z.object({
  success: z.boolean(),
  rows_loaded: z.number().int().nonnegative(),
  validation_errors: z.array(
    z.object({
      row: z.number().int().nonnegative(),
      column: z.string(),
      message: z.string(),
    }),
  ),
  scenario_id: z.string().nullable().optional(),
});

const optimizeResponseSchema = z.object({
  job_id: z.string(),
  status: jobStatusSchema,
  scenario_id: z.string(),
  progress_pct: z.number().min(0).max(100),
  message: z.string(),
  started_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  error: z.string().nullable(),
});

const metricComparisonSchema = z.object({
  label: z.string(),
  unit: z.string(),
  baseline: z.number(),
  optimized: z.number(),
  saving: z.number(),
  percent_change: z.number(),
});

const scenarioMetricsSchema = z.object({
  scenario_id: z.string(),
  total_energy_saved_kwh: z.number(),
  cost_savings_pkr: z.number(),
  co2_reduced_kg: z.number(),
  comfort_score_pct: z.number().min(0).max(100),
  comparison: z.array(metricComparisonSchema),
});

const energySourceBreakdownSchema = z.object({
  name: z.enum(["Grid", "Solar", "Battery"]),
  value_kwh: z.number().nonnegative(),
  percent: z.number().min(0).max(100),
});

const scheduleIntervalSchema = z.object({
  hour: z.number().int().min(0).max(23),
  ac_units_on: z.number().int().nonnegative(),
  ac_units_off: z.number().int().nonnegative(),
  estimated_temperature_c: z.number(),
});

const dashboardDataSchema = z.object({
  scenario: scenarioSummarySchema,
  metrics: scenarioMetricsSchema,
  timeline: z.array(intervalOutputSchema),
  sources: z.array(energySourceBreakdownSchema),
  schedule: z.array(scheduleIntervalSchema),
  alerts: z.array(alertSchema),
});

const optimizerConfigSchema = z.object({
  scenario_id: z.string(),
  comfort_min_c: z.number().min(18).max(26),
  comfort_max_c: z.number().min(24).max(32),
  peak_tariff_hours: z.array(z.number().int().min(0).max(23)),
  battery_reserve_pct: z.number().min(0).max(50),
  priority: z.enum(["cost", "comfort", "balanced"]),
});

const externalLocationSchema = z.object({
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string(),
});

const weatherDataSchema = z.object({
  source: z.string(),
  location: externalLocationSchema,
  hourly_units: z.record(z.string(), z.string()),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: z.array(z.number()),
    relativehumidity_2m: z.array(z.number()),
    direct_radiation: z.array(z.number()),
  }),
});

const solarRadiationSchema = z.object({
  source: z.string(),
  location: externalLocationSchema,
  parameter: z.literal("ALLSKY_SFC_SW_DWN"),
  unit: z.string(),
  start: z.string(),
  end: z.string(),
  hourly: z.record(z.string(), z.number()),
});

const karachiTimeSchema = z.object({
  source: z.string(),
  timezone: z.string(),
  datetime: z.string().nullable(),
  utc_datetime: z.string().nullable(),
  utc_offset: z.string().nullable(),
  day_of_week: z.number().nullable(),
});

const tariffBandSchema = z.object({
  band: z.enum(["peak", "off_peak", "normal"]).optional(),
  label: z.string(),
  start_hour: z.number().int().min(0).max(23),
  end_hour: z.number().int().min(0).max(23),
  tariff_pkr_kwh: z.number().nonnegative(),
});

const tariffScheduleSchema = z.object({
  source: z.string(),
  currency: z.literal("PKR"),
  unit: z.literal("kWh"),
  timezone: z.string(),
  rates: z.object({
    peak: tariffBandSchema,
    off_peak: tariffBandSchema,
    normal: tariffBandSchema,
  }),
  current_band: tariffBandSchema.optional(),
});

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
  headers: {
    Accept: "application/json",
  },
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ detail?: string }>) => {
    const message =
      error.response?.data?.detail ??
      error.message ??
      "Unable to reach the E-SHIELD API.";

    return Promise.reject(new Error(message));
  },
);

function parseResponse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);

  if (!result.success) {
    throw new Error("API response did not match the expected schema.");
  }

  return result.data;
}

function titleFromAlertType(type: Alert["type"]): string {
  return type.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) =>
    letter.toUpperCase(),
  );
}

function normalizeBackendAlert(alert: z.infer<typeof backendAlertSchema>): Alert {
  return {
    id: alert.id,
    severity: alert.severity,
    type: alert.alert_type,
    title: titleFromAlertType(alert.alert_type),
    message: alert.message,
    timestamp: alert.timestamp_local,
    reason_code: alert.reason_code,
    recommended_action: alert.recommended_action,
  };
}

export async function uploadScenarioFile(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await apiClient.post<unknown>("/api/upload", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
    timeout: 120_000,
  });

  return parseResponse(uploadResponseSchema, response.data);
}

export async function getScenarios(): Promise<ScenarioSummary[]> {
  const response = await apiClient.get<unknown>("/api/scenarios");

  return parseResponse(z.array(scenarioSummarySchema), response.data);
}

export async function createScenarioProfile(
  profile: ScenarioProfileInput,
): Promise<ScenarioResponse> {
  const payload = scenarioProfileSchema.parse(profile);
  const response = await apiClient.post<unknown>("/api/scenarios/profile", payload);

  return parseResponse(scenarioResponseSchema, response.data);
}

export async function runOptimization(
  config: OptimizerConfig,
): Promise<OptimizeResponse> {
  const payload = optimizerConfigSchema.parse(config);
  const response = await apiClient.post<unknown>("/api/optimize", payload);

  return parseResponse(optimizeResponseSchema, response.data);
}

export async function getJobStatus(jobId: string): Promise<OptimizeResponse> {
  const response = await apiClient.get<unknown>(
    `/api/jobs/${encodeURIComponent(jobId)}`,
  );

  return parseResponse(optimizeResponseSchema, response.data);
}

export async function getResults(
  scenarioId: string,
): Promise<IntervalOutput[]> {
  const response = await apiClient.get<unknown>(
    `/api/results/${encodeURIComponent(scenarioId)}`,
  );

  return parseResponse(z.array(intervalOutputSchema), response.data);
}

export async function getSummary(
  scenarioId: string,
): Promise<ScenarioMetrics> {
  const response = await apiClient.get<unknown>(
    `/api/summary/${encodeURIComponent(scenarioId)}`,
  );

  return parseResponse(scenarioMetricsSchema, response.data);
}

export async function getAlerts(scenarioId: string): Promise<Alert[]> {
  const response = await apiClient.get<unknown>(
    `/api/alerts/${encodeURIComponent(scenarioId)}`,
  );

  const parsed = parseResponse(
    z.array(z.union([alertSchema, backendAlertSchema])),
    response.data,
  );

  return parsed.map((alert) =>
    "alert_type" in alert ? normalizeBackendAlert(alert) : alert,
  );
}

export async function getDashboardData(
  scenarioId: string,
): Promise<DashboardData> {
  const response = await apiClient.get<unknown>(
    `/api/dashboard/${encodeURIComponent(scenarioId)}`,
  );

  return parseResponse(dashboardDataSchema, response.data);
}

export async function getWeatherData(): Promise<WeatherDataResponse> {
  const response = await apiClient.get<unknown>("/api/external/weather");

  return parseResponse(weatherDataSchema, response.data);
}

export async function getSolarRadiationData(
  start?: string,
  end?: string,
): Promise<SolarRadiationResponse> {
  const response = await apiClient.get<unknown>("/api/external/solar", {
    params: { start, end },
  });

  return parseResponse(solarRadiationSchema, response.data);
}

export async function getKarachiTime(): Promise<KarachiTimeResponse> {
  const response = await apiClient.get<unknown>("/api/external/time");

  return parseResponse(karachiTimeSchema, response.data);
}

export async function getTariffSchedule(
  hour?: number,
): Promise<TariffScheduleResponse> {
  const response = await apiClient.get<unknown>("/api/tariff", {
    params: { hour },
  });

  return parseResponse(tariffScheduleSchema, response.data);
}

export async function exportScenario(
  scenarioId: string,
  format: "csv" | "xlsx",
): Promise<Blob> {
  const response = await apiClient.get<Blob>(
    `/api/export/${encodeURIComponent(scenarioId)}`,
    {
      params: { format },
      responseType: "blob",
      timeout: 120_000,
    },
  );

  return response.data;
}

export async function exportAllScenarios(format: "csv" | "xlsx"): Promise<Blob> {
  const response = await apiClient.get<Blob>("/api/export/all", {
    params: { format },
    responseType: "blob",
    timeout: 120_000,
  });

  return response.data;
}

export async function exportSummary(format: "csv" | "xlsx"): Promise<Blob> {
  const response = await apiClient.get<Blob>("/api/export/summary", {
    params: { format },
    responseType: "blob",
    timeout: 120_000,
  });

  return response.data;
}

export function getApiErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong while contacting the E-SHIELD API.";
}
