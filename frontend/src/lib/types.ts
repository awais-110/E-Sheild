export type BuildingType = "residential" | "commercial" | "school";

export type ScenarioStatus = "pending" | "processing" | "complete" | "error";

export type JobStatus = "queued" | "running" | "complete" | "failed";

export type ComfortStatus = "Safe" | "Warning" | "Unsafe";

export type AlertSeverity = "critical" | "warning" | "info" | "success";

export type AlertType =
  | "HEAT_RISK"
  | "GRID_OUTAGE"
  | "LOW_BATTERY"
  | "BATTERY_DISCHARGE"
  | "BUDGET_LIMIT"
  | "DEMAND_LIMIT"
  | "INSUFFICIENT_CAPACITY"
  | "MISSING_DATA"
  | "SOLAR_AVAILABLE"
  | "BUDGET_WARNING";

export type OptimizationPriority = "cost" | "comfort" | "balanced";

export type ExportFormat = "csv" | "xlsx" | "pdf";

export type ReasonCode =
  | "HEAT_RISK"
  | "COMFORT_REQUIRED"
  | "SOLAR_AVAILABLE"
  | "BATTERY_CHARGE"
  | "BATTERY_DISCHARGE"
  | "PEAK_TARIFF"
  | "GRID_OUTAGE"
  | "PRE_COOL"
  | "VENTILATION_WINDOW"
  | "UNOCCUPIED"
  | "BUDGET_LIMIT"
  | "DEMAND_LIMIT"
  | "INSUFFICIENT_CAPACITY"
  | "MISSING_DATA";

export interface IntervalOutput {
  timestamp_local: string;
  scenario_id: string;
  interval_index: number;
  recommended_ac_units_on: number;
  recommended_ac_setpoint_c: number;
  grid_energy_kwh: number;
  solar_energy_used_kwh: number;
  battery_soc_kwh: number;
  battery_charged_kwh: number;
  battery_discharged_kwh: number;
  total_cooling_load_kwh: number;
  comfort_status: ComfortStatus;
  estimated_indoor_temp_c: number;
  interval_cost_pkr: number;
  co2_emissions_kg: number;
  reason_code: ReasonCode;
  explanation: string;
  baseline_energy_kwh: number;
  baseline_cost_pkr: number;
  energy_saving_kwh: number;
  cost_saving_pkr: number;
}

export interface ScenarioSummary {
  scenario_id: string;
  name: string;
  description: string;
  building_type: BuildingType;
  has_solar: boolean;
  has_battery: boolean;
  days: number;
  status: ScenarioStatus;
  baseline_total_kwh: number;
  optimized_total_kwh: number;
  total_savings_pkr: number;
  comfort_score_pct: number;
  co2_saved_kg: number;
}

export interface ScenarioResponse {
  id: string;
  name: string;
  building_type: BuildingType;
  has_solar: boolean;
  has_battery: boolean;
  days: number;
  status: ScenarioStatus;
  created_at: string;
  row_count: number;
}

export interface ScenarioProfileInput {
  name: string;
  building_type: BuildingType;
  has_solar: boolean;
  has_battery: boolean;
  solar_capacity_kw: number;
  battery_capacity_kwh: number;
  max_ac_units: number;
  ac_power_kw: number;
  floor_area_m2: number;
  comfort_min_c: number;
  comfort_max_c: number;
}

export interface Alert {
  id: string;
  severity: AlertSeverity;
  type: AlertType;
  title: string;
  message: string;
  timestamp: string;
  reason_code: ReasonCode;
  recommended_action: string;
}

export interface OptimizerConfig {
  scenario_id: string;
  comfort_min_c: number;
  comfort_max_c: number;
  peak_tariff_hours: number[];
  battery_reserve_pct: number;
  priority: OptimizationPriority;
}

export interface UploadValidationError {
  row: number;
  column: string;
  message: string;
}

export interface UploadResponse {
  success: boolean;
  rows_loaded: number;
  validation_errors: UploadValidationError[];
  scenario_id?: string | null;
}

export interface OptimizeResponse {
  job_id: string;
  status: JobStatus;
  scenario_id: string;
  progress_pct: number;
  message: string;
  started_at: string | null;
  completed_at: string | null;
  error: string | null;
}

export interface MetricComparison {
  label: string;
  unit: string;
  baseline: number;
  optimized: number;
  saving: number;
  percent_change: number;
}

export interface ScenarioMetrics {
  scenario_id: string;
  total_energy_saved_kwh: number;
  cost_savings_pkr: number;
  co2_reduced_kg: number;
  comfort_score_pct: number;
  comparison: MetricComparison[];
}

export interface EnergySourceBreakdown {
  name: "Grid" | "Solar" | "Battery";
  value_kwh: number;
  percent: number;
}

export interface ScheduleInterval {
  hour: number;
  ac_units_on: number;
  ac_units_off: number;
  estimated_temperature_c: number;
}

export interface DashboardData {
  scenario: ScenarioSummary;
  metrics: ScenarioMetrics;
  timeline: IntervalOutput[];
  sources: EnergySourceBreakdown[];
  schedule: ScheduleInterval[];
  alerts: Alert[];
}

export interface ExportRequest {
  scenario_id: string;
  format: ExportFormat;
}

export interface ApiErrorResponse {
  detail: string;
}

export interface ExternalLocation {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface WeatherDataResponse {
  source: string;
  location: ExternalLocation;
  hourly_units: Record<string, string>;
  hourly: {
    time: string[];
    temperature_2m: number[];
    relativehumidity_2m: number[];
    direct_radiation: number[];
  };
}

export interface SolarRadiationResponse {
  source: string;
  location: ExternalLocation;
  parameter: "ALLSKY_SFC_SW_DWN";
  unit: string;
  start: string;
  end: string;
  hourly: Record<string, number>;
}

export interface KarachiTimeResponse {
  source: string;
  timezone: string;
  datetime: string | null;
  utc_datetime: string | null;
  utc_offset: string | null;
  day_of_week: number | null;
}

export interface TariffBand {
  band?: "peak" | "off_peak" | "normal";
  label: string;
  start_hour: number;
  end_hour: number;
  tariff_pkr_kwh: number;
}

export interface TariffScheduleResponse {
  source: string;
  currency: "PKR";
  unit: "kWh";
  timezone: string;
  rates: {
    peak: TariffBand;
    off_peak: TariffBand;
    normal: TariffBand;
  };
  current_band?: TariffBand;
}
