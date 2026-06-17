from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


ReasonCode = Literal[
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
]

BuildingType = Literal["residential", "commercial", "school"]
ScenarioStatus = Literal["pending", "processing", "complete", "error"]
JobStatus = Literal["queued", "running", "complete", "failed"]
Priority = Literal["cost", "comfort", "balanced"]
ComfortStatus = Literal["Safe", "Warning", "Unsafe"]
AlertSeverity = Literal["critical", "warning", "info", "success"]
AlertType = Literal[
    "HEAT_RISK",
    "GRID_OUTAGE",
    "LOW_BATTERY",
    "BATTERY_DISCHARGE",
    "BUDGET_LIMIT",
    "DEMAND_LIMIT",
    "INSUFFICIENT_CAPACITY",
    "MISSING_DATA",
    "SOLAR_AVAILABLE",
]


class StrictModel(BaseModel):
    model_config = ConfigDict(strict=True, from_attributes=True)


class ValidationErrorItem(StrictModel):
    row: int = Field(ge=0)
    column: str
    message: str


class UploadResponse(StrictModel):
    success: bool
    rows_loaded: int = Field(default=0, ge=0)
    validation_errors: list[ValidationErrorItem] = Field(default_factory=list)
    scenario_id: str | None = None
    days: int = Field(default=0, ge=0)
    errors: list[ValidationErrorItem] = Field(default_factory=list)


class ScenarioCreate(StrictModel):
    name: str
    building_type: BuildingType
    has_solar: bool
    has_battery: bool
    solar_capacity_kw: float = Field(default=0.0, ge=0)
    battery_capacity_kwh: float = Field(default=0.0, ge=0)
    max_ac_units: int = Field(ge=0)
    ac_power_kw: float = Field(gt=0)
    floor_area_m2: float = Field(ge=0)
    comfort_min_c: float = Field(default=22.0, ge=16, le=30)
    comfort_max_c: float = Field(default=28.0, ge=20, le=35)


class ScenarioResponse(StrictModel):
    id: str
    name: str
    building_type: str
    has_solar: bool
    has_battery: bool
    days: int
    status: str
    created_at: str
    row_count: int = 0


class ScenarioSummary(StrictModel):
    scenario_id: str
    name: str
    description: str
    building_type: BuildingType
    has_solar: bool
    has_battery: bool
    days: int = Field(gt=0)
    status: ScenarioStatus
    baseline_total_kwh: float = Field(ge=0)
    optimized_total_kwh: float = Field(ge=0)
    total_savings_pkr: float
    comfort_score_pct: float = Field(ge=0, le=100)
    co2_saved_kg: float


class OptimizerConfig(StrictModel):
    comfort_min: float = Field(ge=18, le=26)
    comfort_max: float = Field(ge=24, le=32)
    peak_hours: list[int]
    battery_reserve: float = Field(ge=0, le=50)
    priority: Priority


class OptimizeRequest(StrictModel):
    scenario_id: str
    comfort_min_c: float = Field(default=22.0, ge=16, le=26)
    comfort_max_c: float = Field(default=28.0, ge=24, le=35)
    peak_tariff_hours: list[int] = Field(default_factory=lambda: [18, 19, 20, 21])
    battery_reserve_pct: float = Field(default=20.0, ge=0, le=50)
    priority: Priority = "balanced"
    days_to_process: int = Field(default=7, ge=1, le=30)


class LegacyOptimizeRequest(StrictModel):
    scenario_id: str
    config: OptimizerConfig


class OptimizeResponse(StrictModel):
    job_id: str
    status: ScenarioStatus


class JobStatusResponse(StrictModel):
    job_id: str
    status: str
    scenario_id: str
    progress_pct: float = Field(default=0.0, ge=0, le=100)
    message: str = ""
    started_at: str | None
    completed_at: str | None
    error: str | None = None


class IntervalOutput(StrictModel):
    timestamp_local: str
    scenario_id: str
    interval_index: int = Field(ge=0)
    recommended_ac_units_on: int = Field(ge=0)
    recommended_ac_setpoint_c: float
    grid_energy_kwh: float = Field(ge=0)
    solar_energy_used_kwh: float = Field(ge=0)
    battery_soc_kwh: float = Field(ge=0)
    battery_charged_kwh: float = Field(ge=0)
    battery_discharged_kwh: float = Field(ge=0)
    total_cooling_load_kwh: float = Field(ge=0)
    comfort_status: ComfortStatus
    estimated_indoor_temp_c: float
    interval_cost_pkr: float = Field(ge=0)
    co2_emissions_kg: float = Field(ge=0)
    reason_code: ReasonCode
    explanation: str
    baseline_energy_kwh: float = Field(ge=0)
    baseline_cost_pkr: float = Field(ge=0)
    energy_saving_kwh: float
    cost_saving_pkr: float


class IntervalOutputRow(StrictModel):
    timestamp_local: str
    scenario_id: str
    interval_index: int
    recommended_ac_units_on: int
    recommended_ac_setpoint_c: float
    grid_energy_kwh: float
    solar_energy_used_kwh: float
    battery_soc_kwh: float
    comfort_status: ComfortStatus
    estimated_indoor_temp_c: float
    interval_cost_pkr: float
    co2_emissions_kg: float
    reason_code: str
    explanation: str
    baseline_energy_kwh: float
    energy_saving_kwh: float
    cost_saving_pkr: float


class MetricComparison(StrictModel):
    label: str
    unit: str
    baseline: float
    optimized: float
    saving: float
    percent_change: float


class ScenarioMetrics(StrictModel):
    scenario_id: str
    total_energy_saved_kwh: float
    cost_savings_pkr: float
    co2_reduced_kg: float
    comfort_score_pct: float = Field(ge=0, le=100)
    comparison: list[MetricComparison]


class SummaryResponse(StrictModel):
    scenario_id: str
    scenario_name: str
    total_intervals: int
    days_processed: int
    baseline_total_kwh: float
    optimized_total_kwh: float
    energy_saving_kwh: float
    energy_saving_pct: float
    baseline_total_cost_pkr: float
    optimized_total_cost_pkr: float
    cost_saving_pkr: float
    cost_saving_pct: float
    co2_saved_kg: float
    comfort_safe_pct: float
    comfort_warning_pct: float
    comfort_unsafe_pct: float
    solar_utilization_pct: float
    battery_cycles: int
    peak_demand_kw: float
    alerts_count: int


class Alert(StrictModel):
    id: str
    severity: AlertSeverity
    type: AlertType
    title: str
    message: str
    timestamp: str
    reason_code: ReasonCode
    recommended_action: str


class AlertResponse(StrictModel):
    id: str
    scenario_id: str
    severity: str
    alert_type: str
    message: str
    timestamp_local: str
    reason_code: str
    recommended_action: str


class EnergySourceBreakdown(StrictModel):
    name: Literal["Grid", "Solar", "Battery"]
    value_kwh: float = Field(ge=0)
    percent: float = Field(ge=0, le=100)


class ScheduleInterval(StrictModel):
    hour: int = Field(ge=0, le=23)
    ac_units_on: int = Field(ge=0)
    ac_units_off: int = Field(ge=0)
    estimated_temperature_c: float


class DashboardData(StrictModel):
    scenario: ScenarioSummary
    metrics: ScenarioMetrics
    timeline: list[IntervalOutput]
    sources: list[EnergySourceBreakdown]
    schedule: list[ScheduleInterval]
    alerts: list[Alert]


class DashboardResponse(StrictModel):
    scenario_id: str
    summary: SummaryResponse
    recent_alerts: list[AlertResponse]
    timeline_data: list[dict[str, Any]]
    energy_sources: dict[str, float]
    comfort_breakdown: dict[str, float]
    daily_savings: list[dict[str, Any]]
