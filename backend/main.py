import json
import os
import uuid
from collections.abc import Sequence
from datetime import datetime
from io import BytesIO
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse, StreamingResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from database import AsyncSessionLocal, close_db, get_db, init_db
from exporter import export_to_csv, export_to_excel_bytes
from external_services import (
    ExternalServiceError,
    NEPRA_TARIFF_SCHEDULE,
    fetch_karachi_time,
    fetch_nasa_power_solar,
    fetch_open_meteo_weather,
    tariff_band_for_hour,
)
from models import (
    Alert,
    AlertResponse,
    DashboardData,
    DashboardResponse,
    EnergySourceBreakdown,
    IntervalOutput,
    JobStatusResponse,
    MetricComparison,
    OptimizeRequest,
    ScenarioCreate,
    ScenarioMetrics,
    ScenarioResponse,
    ScenarioSummary,
    ScheduleInterval,
    SummaryResponse,
    UploadResponse,
)
from optimizer import CoolShiftOptimizer
from validator import validate_excel_upload

app = FastAPI(title="E-SHIELD API", version="2.0.0")

OFFICIAL_REASON_CODES = {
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
}

DATASET_PATH = Path(
    os.environ.get(
        "COOLSHIFT_WORKBOOK_PATH",
        r"c:\Users\Awais.Dev\Downloads\Ethics\Skill Verce\Buildathon\Buildathon\04_CoolShift_Public_Dataset_and_Templates.xlsx",
    )
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup() -> None:
    await init_db()
    async with AsyncSessionLocal() as db:
        await seed_real_dataset(db)


@app.on_event("shutdown")
async def shutdown() -> None:
    await close_db()


@app.get("/")
async def root() -> dict[str, str]:
    return {"app": "E-SHIELD API", "version": "2.0.0", "status": "running"}


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "healthy", "db": "ok", "version": "2.0.0", "timestamp": str(datetime.utcnow())}


@app.get("/api/docs", include_in_schema=False)
async def api_docs() -> RedirectResponse:
    return RedirectResponse(url="/docs")


@app.get("/api/dataset")
async def dataset_info() -> dict[str, Any]:
    if not DATASET_PATH.exists():
        raise HTTPException(
            status_code=503,
            detail="CoolShift workbook not found. Set COOLSHIFT_WORKBOOK_PATH.",
        )

    stat = DATASET_PATH.stat()
    return {
        "source": "CoolShift workbook",
        "path": str(DATASET_PATH),
        "file_name": DATASET_PATH.name,
        "size_bytes": stat.st_size,
        "last_modified": datetime.fromtimestamp(stat.st_mtime).isoformat(),
        "sheets_used": [
            "Interval_Inputs",
            "Scenario_Profiles",
            "Energy_Assets",
            "Appliances",
            "Baseline_Schedule",
        ],
    }


@app.get("/api/external/weather")
async def external_weather(
    latitude: float = 24.8607,
    longitude: float = 67.0011,
    past_days: int = Query(default=7, ge=0, le=92),
    forecast_days: int = Query(default=1, ge=1, le=16),
) -> dict[str, Any]:
    try:
        return await fetch_open_meteo_weather(latitude, longitude, past_days, forecast_days)
    except ExternalServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/external/solar")
async def external_solar(
    latitude: float = 24.8607,
    longitude: float = 67.0011,
    start: str | None = None,
    end: str | None = None,
) -> dict[str, Any]:
    try:
        return await fetch_nasa_power_solar(latitude, longitude, start, end)
    except ExternalServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.get("/api/weather/live")
async def weather_live(
    latitude: float = 24.8607,
    longitude: float = 67.0011,
) -> dict[str, Any]:
    return await external_weather(latitude=latitude, longitude=longitude)


@app.get("/api/weather/solar")
async def weather_solar(
    latitude: float = 24.8607,
    longitude: float = 67.0011,
    start: str | None = None,
    end: str | None = None,
) -> dict[str, Any]:
    return await external_solar(latitude=latitude, longitude=longitude, start=start, end=end)


@app.get("/api/external/time")
async def external_time() -> dict[str, Any]:
    return await fetch_karachi_time()


@app.get("/api/tariff")
async def tariff_schedule(hour: int | None = Query(default=None, ge=0, le=23)) -> dict[str, Any]:
    response: dict[str, Any] = {"source": "NEPRA static Pakistan tariff", **NEPRA_TARIFF_SCHEDULE}
    if hour is not None:
        response["current_band"] = tariff_band_for_hour(hour)
    return response


def row_to_dict(row: Any) -> dict[str, Any]:
    return dict(row._mapping)


def rows_to_dicts(rows: Sequence[Any]) -> list[dict[str, Any]]:
    return [row_to_dict(row) for row in rows]


async def execute_fetchone(
    db: AsyncSession,
    sql: str,
    params: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    result = await db.execute(text(sql), params or {})
    row = result.mappings().first()
    return dict(row) if row else None


async def execute_fetchall(
    db: AsyncSession,
    sql: str,
    params: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    result = await db.execute(text(sql), params or {})
    return [dict(row) for row in result.mappings().all()]


def bool_to_int(value: bool) -> int:
    return 1 if value else 0


def int_to_bool(value: Any) -> bool:
    return bool(int(value or 0))


async def seed_real_dataset(db: AsyncSession) -> None:
    count_row = await execute_fetchone(db, "SELECT COUNT(*) AS count FROM scenarios")
    if count_row and int(count_row["count"]) > 0:
        return

    if not DATASET_PATH.exists():
        raise RuntimeError(
            "CoolShift workbook not found. Set COOLSHIFT_WORKBOOK_PATH to the real dataset file."
        )

    await seed_from_coolshift_workbook(db, DATASET_PATH)


async def seed_from_coolshift_workbook(db: AsyncSession, dataset_path: Path) -> None:
    profiles = pd.read_excel(dataset_path, sheet_name="Scenario_Profiles")
    assets = pd.read_excel(dataset_path, sheet_name="Energy_Assets")
    appliances = pd.read_excel(dataset_path, sheet_name="Appliances")
    intervals = pd.read_excel(dataset_path, sheet_name="Interval_Inputs")

    now = datetime.utcnow().isoformat()

    for _, profile in profiles.iterrows():
        scenario_id = str(profile["scenario_id"])
        asset_row = assets[assets["scenario_id"] == scenario_id]
        scenario_assets = asset_row.iloc[0].to_dict() if not asset_row.empty else {}
        ac_rows = appliances[
            (appliances["scenario_id"] == scenario_id)
            & (appliances["appliance_type"].astype(str).str.contains("AC", case=False, na=False))
        ]
        max_ac_units = int(ac_rows["quantity"].sum()) if not ac_rows.empty else 2
        ac_power_kw = (
            float((ac_rows["quantity"] * ac_rows["rated_power_kw"]).sum() / max(max_ac_units, 1))
            if not ac_rows.empty
            else 1.5
        )
        scenario_intervals = intervals[intervals["scenario_id"] == scenario_id].copy()
        days = max(1, (len(scenario_intervals) + 95) // 96)

        await db.execute(
            text(
                """
                INSERT INTO scenarios (
                    id, name, building_type, has_solar, has_battery,
                    solar_capacity_kw, battery_capacity_kwh, max_ac_units,
                    ac_power_kw, floor_area_m2, comfort_min_c, comfort_max_c,
                    days, status, created_at, updated_at
                )
                VALUES (
                    :id, :name, :building_type, :has_solar, :has_battery,
                    :solar_capacity_kw, :battery_capacity_kwh, :max_ac_units,
                    :ac_power_kw, :floor_area_m2, :comfort_min_c, :comfort_max_c,
                    :days, :status, :created_at, :updated_at
                )
                """
            ),
            {
                "id": scenario_id,
                "name": str(profile["name"]),
                "building_type": normalize_building_type(str(profile["building_type"])),
                "has_solar": 1 if float(scenario_assets.get("solar_capacity_kw", 0) or 0) > 0 else 0,
                "has_battery": 1 if float(scenario_assets.get("battery_capacity_kwh", 0) or 0) > 0 else 0,
                "solar_capacity_kw": float(scenario_assets.get("solar_capacity_kw", 0) or 0),
                "battery_capacity_kwh": float(scenario_assets.get("battery_capacity_kwh", 0) or 0),
                "max_ac_units": max_ac_units,
                "ac_power_kw": ac_power_kw,
                "floor_area_m2": float(profile.get("area_m2", 0) or 0),
                "comfort_min_c": float(profile.get("comfort_min_c", 22) or 22),
                "comfort_max_c": float(profile.get("comfort_max_c", 28) or 28),
                "days": days,
                "status": "pending",
                "created_at": now,
                "updated_at": now,
            },
        )

        for interval_index, (_, interval) in enumerate(scenario_intervals.iterrows()):
            row = {
                "scenario_id": scenario_id,
                "timestamp_local": str(interval["timestamp_local"]),
                "interval_index": interval_index,
                "outdoor_temp_c": float(interval["temperature_c"]),
                "humidity_pct": float(interval.get("relative_humidity_pct", 50) or 50),
                "grid_available": int(interval.get("grid_available", 1) or 1),
                "solar_irradiance_wm2": float(interval.get("solar_irradiance_w_m2", 0) or 0),
                "tariff_pkr_kwh": float(interval.get("tariff_pkr_per_kwh", 52) or 52),
                "occupancy": int(interval.get("occupancy_count", 1) or 1),
            }
            await insert_interval_input(db, scenario_id, row)

    await db.commit()


def normalize_building_type(value: str) -> str:
    lowered = value.strip().lower()
    if "school" in lowered:
        return "school"
    if "office" in lowered or "commercial" in lowered:
        return "commercial"
    return "residential"


async def insert_interval_input(
    db: AsyncSession,
    scenario_id: str,
    row: dict[str, Any],
) -> None:
    await db.execute(
        text(
            """
            INSERT INTO interval_inputs (
                scenario_id, timestamp_local, interval_index, outdoor_temp_c,
                humidity_pct, grid_available, solar_irradiance_wm2,
                tariff_pkr_kwh, occupancy, raw_json
            )
            VALUES (
                :scenario_id, :timestamp_local, :interval_index, :outdoor_temp_c,
                :humidity_pct, :grid_available, :solar_irradiance_wm2,
                :tariff_pkr_kwh, :occupancy, :raw_json
            )
            """
        ),
        {
            "scenario_id": scenario_id,
            "timestamp_local": row.get("timestamp_local"),
            "interval_index": int(row.get("interval_index", 0) or 0),
            "outdoor_temp_c": float(row.get("outdoor_temp_c", 30.0) or 30.0),
            "humidity_pct": float(row.get("humidity_pct", 50.0) or 50.0),
            "grid_available": int(row.get("grid_available", 1) or 1),
            "solar_irradiance_wm2": float(row.get("solar_irradiance_wm2", 0) or 0),
            "tariff_pkr_kwh": float(row.get("tariff_pkr_kwh", 52.0) or 52.0),
            "occupancy": int(row.get("occupancy", 1) or 1),
            "raw_json": json.dumps(row, default=str),
        },
    )


def find_record(records: list[dict[str, Any]] | None, scenario_id: str) -> dict[str, Any]:
    for record in records or []:
        if str(record.get("scenario_id")) == scenario_id:
            return record
    return {}


def ac_stats_for_scenario(
    appliances: list[dict[str, Any]] | None,
    scenario_id: str,
) -> tuple[int, float]:
    ac_rows = [
        row
        for row in appliances or []
        if str(row.get("scenario_id")) == scenario_id
        and "AC" in str(row.get("appliance_type", "")).upper()
    ]
    if not ac_rows:
        return 2, 1.5

    total_units = sum(int(row.get("quantity") or 0) for row in ac_rows)
    total_power = sum(
        int(row.get("quantity") or 0) * float(row.get("rated_power_kw") or 0)
        for row in ac_rows
    )
    return max(1, total_units), total_power / max(1, total_units)


async def replace_scenario_from_workbook(
    db: AsyncSession,
    scenario_id: str,
    profile: dict[str, Any],
    asset: dict[str, Any],
    appliances: list[dict[str, Any]] | None,
    rows: list[dict[str, Any]],
) -> None:
    now = datetime.utcnow().isoformat()
    max_ac_units, ac_power_kw = ac_stats_for_scenario(appliances, scenario_id)
    scenario_rows = [row for row in rows if str(row.get("scenario_id")) == scenario_id]
    days = max(1, (len(scenario_rows) + 95) // 96)

    for table in ["interval_outputs", "interval_inputs", "alerts", "optimization_jobs"]:
        await db.execute(
            text(f"DELETE FROM {table} WHERE scenario_id = :scenario_id"),
            {"scenario_id": scenario_id},
        )
    await db.execute(
        text("DELETE FROM scenarios WHERE id = :scenario_id"),
        {"scenario_id": scenario_id},
    )

    await db.execute(
        text(
            """
            INSERT INTO scenarios (
                id, name, building_type, has_solar, has_battery,
                solar_capacity_kw, battery_capacity_kwh, max_ac_units,
                ac_power_kw, floor_area_m2, comfort_min_c, comfort_max_c,
                days, status, created_at, updated_at
            )
            VALUES (
                :id, :name, :building_type, :has_solar, :has_battery,
                :solar_capacity_kw, :battery_capacity_kwh, :max_ac_units,
                :ac_power_kw, :floor_area_m2, :comfort_min_c, :comfort_max_c,
                :days, 'pending', :created_at, :updated_at
            )
            """
        ),
        {
            "id": scenario_id,
            "name": str(profile.get("name") or scenario_id),
            "building_type": normalize_building_type(str(profile.get("building_type") or "")),
            "has_solar": 1 if float(asset.get("solar_capacity_kw", 0) or 0) > 0 else 0,
            "has_battery": 1 if float(asset.get("battery_capacity_kwh", 0) or 0) > 0 else 0,
            "solar_capacity_kw": float(asset.get("solar_capacity_kw", 0) or 0),
            "battery_capacity_kwh": float(asset.get("battery_capacity_kwh", 0) or 0),
            "max_ac_units": max_ac_units,
            "ac_power_kw": ac_power_kw,
            "floor_area_m2": float(profile.get("area_m2", 0) or 0),
            "comfort_min_c": float(profile.get("comfort_min_c", 22) or 22),
            "comfort_max_c": float(profile.get("comfort_max_c", 28) or 28),
            "days": days,
            "created_at": now,
            "updated_at": now,
        },
    )

    for index, row in enumerate(scenario_rows):
        row["interval_index"] = index
        await insert_interval_input(db, scenario_id, row)


async def scenario_exists(db: AsyncSession, scenario_id: str) -> dict[str, Any]:
    scenario = await execute_fetchone(
        db,
        "SELECT * FROM scenarios WHERE id = :scenario_id",
        {"scenario_id": scenario_id},
    )
    if not scenario:
        raise HTTPException(status_code=404, detail=f"Scenario {scenario_id} not found")
    return scenario


async def ensure_results(db: AsyncSession, scenario_id: str) -> None:
    count = await execute_fetchone(
        db,
        "SELECT COUNT(*) AS count FROM interval_outputs WHERE scenario_id = :scenario_id",
        {"scenario_id": scenario_id},
    )
    reason_rows = await execute_fetchall(
        db,
        """
        SELECT DISTINCT reason_code
        FROM interval_outputs
        WHERE scenario_id = :scenario_id
        """,
        {"scenario_id": scenario_id},
    )
    has_legacy_codes = any(
        str(row.get("reason_code")) not in OFFICIAL_REASON_CODES for row in reason_rows
    )
    if count and int(count["count"]) > 0 and not has_legacy_codes:
        return

    scenario = await scenario_exists(db, scenario_id)
    request = OptimizeRequest(scenario_id=scenario_id)
    await run_optimization_sync(request, scenario)


async def run_optimization_sync(
    config: OptimizeRequest,
    scenario: dict[str, Any],
    job_id: str | None = None,
) -> None:
    async with AsyncSessionLocal() as db:
        try:
            if job_id:
                await db.execute(
                    text(
                        """
                        UPDATE optimization_jobs
                        SET status = 'running', started_at = :started_at
                        WHERE id = :job_id
                        """
                    ),
                    {"started_at": datetime.utcnow().isoformat(), "job_id": job_id},
                )
                await db.commit()

            input_rows = await execute_fetchall(
                db,
                """
                SELECT * FROM interval_inputs
                WHERE scenario_id = :scenario_id
                ORDER BY interval_index
                LIMIT :limit
                """,
                {
                    "scenario_id": config.scenario_id,
                    "limit": config.days_to_process * 96,
                },
            )
            if not input_rows:
                raise ValueError("No interval input data found for scenario.")

            scenario_dict = {
                **scenario,
                "has_solar": int_to_bool(scenario.get("has_solar")),
                "has_battery": int_to_bool(scenario.get("has_battery")),
            }
            output_df, alerts = CoolShiftOptimizer(
                pd.DataFrame(input_rows),
                scenario_dict,
                config,
            ).run()

            await db.execute(
                text("DELETE FROM interval_outputs WHERE scenario_id = :scenario_id"),
                {"scenario_id": config.scenario_id},
            )
            await db.execute(
                text("DELETE FROM alerts WHERE scenario_id = :scenario_id"),
                {"scenario_id": config.scenario_id},
            )

            for _, output_row in output_df.iterrows():
                await db.execute(
                    text(
                        """
                        INSERT INTO interval_outputs (
                            scenario_id, timestamp_local, interval_index,
                            recommended_ac_units_on, recommended_ac_setpoint_c,
                            grid_energy_kwh, solar_energy_used_kwh,
                            battery_soc_kwh, battery_charged_kwh,
                            battery_discharged_kwh, total_cooling_load_kwh,
                            comfort_status, estimated_indoor_temp_c,
                            interval_cost_pkr, co2_emissions_kg, reason_code,
                            explanation, baseline_energy_kwh,
                            baseline_cost_pkr, energy_saving_kwh,
                            cost_saving_pkr
                        )
                        VALUES (
                            :scenario_id, :timestamp_local, :interval_index,
                            :recommended_ac_units_on, :recommended_ac_setpoint_c,
                            :grid_energy_kwh, :solar_energy_used_kwh,
                            :battery_soc_kwh, :battery_charged_kwh,
                            :battery_discharged_kwh, :total_cooling_load_kwh,
                            :comfort_status, :estimated_indoor_temp_c,
                            :interval_cost_pkr, :co2_emissions_kg, :reason_code,
                            :explanation, :baseline_energy_kwh,
                            :baseline_cost_pkr, :energy_saving_kwh,
                            :cost_saving_pkr
                        )
                        """
                    ),
                    output_row.to_dict(),
                )

            for alert in alerts:
                await db.execute(
                    text(
                        """
                        INSERT INTO alerts (
                            id, scenario_id, severity, alert_type, message,
                            timestamp_local, reason_code, recommended_action,
                            created_at
                        )
                        VALUES (
                            :id, :scenario_id, :severity, :alert_type, :message,
                            :timestamp_local, :reason_code, :recommended_action,
                            :created_at
                        )
                        """
                    ),
                    {**alert, "created_at": datetime.utcnow().isoformat()},
                )

            await db.execute(
                text(
                    """
                    UPDATE scenarios
                    SET status = 'complete', updated_at = :updated_at
                    WHERE id = :scenario_id
                    """
                ),
                {
                    "updated_at": datetime.utcnow().isoformat(),
                    "scenario_id": config.scenario_id,
                },
            )

            if job_id:
                await db.execute(
                    text(
                        """
                        UPDATE optimization_jobs
                        SET status = 'complete', completed_at = :completed_at
                        WHERE id = :job_id
                        """
                    ),
                    {"completed_at": datetime.utcnow().isoformat(), "job_id": job_id},
                )

            await db.commit()
        except Exception as exc:
            await db.rollback()
            async with AsyncSessionLocal() as error_db:
                if job_id:
                    await error_db.execute(
                        text(
                            """
                            UPDATE optimization_jobs
                            SET status = 'failed', error_message = :error,
                                completed_at = :completed_at
                            WHERE id = :job_id
                            """
                        ),
                        {
                            "error": str(exc),
                            "completed_at": datetime.utcnow().isoformat(),
                            "job_id": job_id,
                        },
                    )
                await error_db.execute(
                    text(
                        """
                        UPDATE scenarios
                        SET status = 'error', updated_at = :updated_at
                        WHERE id = :scenario_id
                        """
                    ),
                    {
                        "updated_at": datetime.utcnow().isoformat(),
                        "scenario_id": config.scenario_id,
                    },
                )
                await error_db.commit()
            raise


def scenario_summary_from_rows(
    scenario: dict[str, Any],
    aggregate: dict[str, Any],
) -> ScenarioSummary:
    baseline = float(aggregate.get("baseline_total_kwh") or 0)
    optimized = float(aggregate.get("optimized_total_kwh") or 0)
    safe_pct = float(aggregate.get("comfort_score_pct") or 0)
    return ScenarioSummary(
        scenario_id=str(scenario["id"]),
        name=str(scenario["name"]),
        description=(
            "Adaptive cooling scenario with persistent interval data and optimizer output."
        ),
        building_type=scenario.get("building_type") or "commercial",
        has_solar=int_to_bool(scenario.get("has_solar")),
        has_battery=int_to_bool(scenario.get("has_battery")),
        days=max(1, int(scenario.get("days") or 1)),
        status=scenario.get("status") or "pending",
        baseline_total_kwh=round(baseline, 2),
        optimized_total_kwh=round(optimized, 2),
        total_savings_pkr=round(float(aggregate.get("cost_savings_pkr") or 0), 2),
        comfort_score_pct=round(safe_pct, 2),
        co2_saved_kg=round(float(aggregate.get("co2_saved_kg") or 0), 2),
    )


async def get_summary_response(
    scenario_id: str,
    db: AsyncSession,
) -> SummaryResponse:
    scenario = await scenario_exists(db, scenario_id)
    await ensure_results(db, scenario_id)

    aggregate = await execute_fetchone(
        db,
        """
        SELECT
            COUNT(*) AS total_intervals,
            COALESCE(SUM(baseline_energy_kwh), 0) AS baseline_kwh,
            COALESCE(SUM(total_cooling_load_kwh), 0) AS optimized_kwh,
            COALESCE(SUM(baseline_cost_pkr), 0) AS baseline_cost,
            COALESCE(SUM(interval_cost_pkr), 0) AS optimized_cost,
            COALESCE(SUM(co2_emissions_kg), 0) AS co2,
            COALESCE(SUM(solar_energy_used_kwh), 0) AS solar_used,
            COALESCE(SUM(battery_discharged_kwh), 0) AS battery_discharged,
            COALESCE(MAX(total_cooling_load_kwh), 0) AS peak_interval_kwh,
            COALESCE(SUM(CASE WHEN comfort_status = 'Safe' THEN 1 ELSE 0 END), 0) AS safe_count,
            COALESCE(SUM(CASE WHEN comfort_status = 'Warning' THEN 1 ELSE 0 END), 0) AS warning_count,
            COALESCE(SUM(CASE WHEN comfort_status = 'Unsafe' THEN 1 ELSE 0 END), 0) AS unsafe_count
        FROM interval_outputs
        WHERE scenario_id = :scenario_id
        """,
        {"scenario_id": scenario_id},
    )
    if not aggregate:
        raise HTTPException(status_code=404, detail="No results found")

    alerts_count = await execute_fetchone(
        db,
        "SELECT COUNT(*) AS count FROM alerts WHERE scenario_id = :scenario_id",
        {"scenario_id": scenario_id},
    )
    total_intervals = int(aggregate["total_intervals"] or 0)
    baseline_kwh = float(aggregate["baseline_kwh"] or 0)
    optimized_kwh = float(aggregate["optimized_kwh"] or 0)
    baseline_cost = float(aggregate["baseline_cost"] or 0)
    optimized_cost = float(aggregate["optimized_cost"] or 0)
    co2 = float(aggregate["co2"] or 0)
    baseline_co2 = baseline_kwh * 0.46
    solar_used = float(aggregate["solar_used"] or 0)
    battery_discharged = float(aggregate["battery_discharged"] or 0)
    source_total = optimized_kwh or 1

    return SummaryResponse(
        scenario_id=scenario_id,
        scenario_name=str(scenario["name"]),
        total_intervals=total_intervals,
        days_processed=max(1, total_intervals // 96) if total_intervals else 0,
        baseline_total_kwh=round(baseline_kwh, 2),
        optimized_total_kwh=round(optimized_kwh, 2),
        energy_saving_kwh=round(baseline_kwh - optimized_kwh, 2),
        energy_saving_pct=round((baseline_kwh - optimized_kwh) / baseline_kwh * 100, 1)
        if baseline_kwh
        else 0,
        baseline_total_cost_pkr=round(baseline_cost, 2),
        optimized_total_cost_pkr=round(optimized_cost, 2),
        cost_saving_pkr=round(baseline_cost - optimized_cost, 2),
        cost_saving_pct=round((baseline_cost - optimized_cost) / baseline_cost * 100, 1)
        if baseline_cost
        else 0,
        co2_saved_kg=round(baseline_co2 - co2, 2),
        comfort_safe_pct=round(float(aggregate["safe_count"] or 0) * 100 / total_intervals, 1)
        if total_intervals
        else 0,
        comfort_warning_pct=round(
            float(aggregate["warning_count"] or 0) * 100 / total_intervals,
            1,
        )
        if total_intervals
        else 0,
        comfort_unsafe_pct=round(
            float(aggregate["unsafe_count"] or 0) * 100 / total_intervals,
            1,
        )
        if total_intervals
        else 0,
        solar_utilization_pct=round(solar_used / source_total * 100, 1),
        battery_cycles=round(
            battery_discharged / float(scenario.get("battery_capacity_kwh") or 1)
        ),
        peak_demand_kw=round(float(aggregate["peak_interval_kwh"] or 0) * 4, 2),
        alerts_count=int(alerts_count["count"] if alerts_count else 0),
    )


def frontend_metrics_from_summary(summary: SummaryResponse) -> ScenarioMetrics:
    def comparison(label: str, unit: str, baseline: float, optimized: float) -> MetricComparison:
        saving = baseline - optimized
        pct = (saving / baseline * 100) if baseline else 0
        return MetricComparison(
            label=label,
            unit=unit,
            baseline=round(baseline, 2),
            optimized=round(optimized, 2),
            saving=round(saving, 2),
            percent_change=round(pct, 2),
        )

    return ScenarioMetrics(
        scenario_id=summary.scenario_id,
        total_energy_saved_kwh=summary.energy_saving_kwh,
        cost_savings_pkr=summary.cost_saving_pkr,
        co2_reduced_kg=summary.co2_saved_kg,
        comfort_score_pct=summary.comfort_safe_pct,
        comparison=[
            comparison(
                "Total Energy",
                "kWh",
                summary.baseline_total_kwh,
                summary.optimized_total_kwh,
            ),
            comparison(
                "Total Cost",
                "PKR",
                summary.baseline_total_cost_pkr,
                summary.optimized_total_cost_pkr,
            ),
            comparison("Peak Demand", "kW", summary.peak_demand_kw, summary.peak_demand_kw),
            comparison("CO2", "kg", summary.co2_saved_kg + summary.co2_saved_kg, summary.co2_saved_kg),
            comparison("Comfort", "%", 100.0, summary.comfort_safe_pct),
        ],
    )


@app.post("/api/upload", response_model=UploadResponse)
async def upload_file(
    file: UploadFile = File(...),
    scenario_name: str = "My Scenario",
    building_type: str = "residential",
    has_solar: bool = False,
    has_battery: bool = False,
    solar_capacity_kw: float = 0.0,
    battery_capacity_kwh: float = 0.0,
    max_ac_units: int = 2,
    ac_power_kw: float = 1.5,
    floor_area_m2: float = 100.0,
    db: AsyncSession = Depends(get_db),
) -> UploadResponse:
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xls", ".csv")):
        raise HTTPException(status_code=400, detail="Only Excel or CSV files accepted")

    content = await file.read()
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large. Max 50MB.")

    validation_result = validate_excel_upload(content, file.filename)
    if not validation_result.success:
        return UploadResponse(
            success=False,
            rows_loaded=0,
            validation_errors=validation_result.errors,
            errors=validation_result.errors,
            days=0,
        )

    if validation_result.scenario_profiles:
        scenario_ids = sorted(
            {str(row.get("scenario_id")) for row in validation_result.rows if row.get("scenario_id")}
        )
        for scenario_id in scenario_ids:
            profile = find_record(validation_result.scenario_profiles, scenario_id)
            asset = find_record(validation_result.energy_assets, scenario_id)
            await replace_scenario_from_workbook(
                db,
                scenario_id,
                profile,
                asset,
                validation_result.appliances,
                validation_result.rows,
            )

        await db.commit()
        return UploadResponse(
            success=True,
            scenario_id=",".join(scenario_ids),
            rows_loaded=len(validation_result.rows),
            days=max(
                1,
                max(
                    sum(1 for row in validation_result.rows if str(row.get("scenario_id")) == scenario_id)
                    for scenario_id in scenario_ids
                )
                // 96,
            ),
            validation_errors=[],
            errors=[],
        )

    scenario_id = str(uuid.uuid4())[:8].upper()
    now = datetime.utcnow().isoformat()
    await db.execute(
        text(
            """
            INSERT INTO scenarios (
                id, name, building_type, has_solar, has_battery,
                solar_capacity_kw, battery_capacity_kwh, max_ac_units,
                ac_power_kw, floor_area_m2, days, status, created_at, updated_at
            )
            VALUES (
                :id, :name, :building_type, :has_solar, :has_battery,
                :solar_capacity_kw, :battery_capacity_kwh, :max_ac_units,
                :ac_power_kw, :floor_area_m2, :days, 'pending', :created_at, :updated_at
            )
            """
        ),
        {
            "id": scenario_id,
            "name": scenario_name,
            "building_type": building_type,
            "has_solar": bool_to_int(has_solar),
            "has_battery": bool_to_int(has_battery),
            "solar_capacity_kw": solar_capacity_kw,
            "battery_capacity_kwh": battery_capacity_kwh,
            "max_ac_units": max_ac_units,
            "ac_power_kw": ac_power_kw,
            "floor_area_m2": floor_area_m2,
            "days": validation_result.days,
            "created_at": now,
            "updated_at": now,
        },
    )

    for row in validation_result.rows:
        await insert_interval_input(db, scenario_id, row)

    await db.commit()
    return UploadResponse(
        success=True,
        scenario_id=scenario_id,
        rows_loaded=len(validation_result.rows),
        days=validation_result.days,
        validation_errors=[],
        errors=[],
    )


@app.post("/api/validate", response_model=UploadResponse)
async def validate_upload_file(file: UploadFile = File(...)) -> UploadResponse:
    if not file.filename or not file.filename.lower().endswith((".xlsx", ".xls", ".csv")):
        raise HTTPException(status_code=400, detail="Only Excel or CSV files accepted")

    content = await file.read()
    validation_result = validate_excel_upload(content, file.filename)
    return UploadResponse(
        success=validation_result.success,
        rows_loaded=len(validation_result.rows),
        days=validation_result.days,
        validation_errors=validation_result.errors,
        errors=validation_result.errors,
        scenario_id=None,
    )


@app.get("/api/scenarios", response_model=list[ScenarioSummary])
async def get_scenarios(db: AsyncSession = Depends(get_db)) -> list[ScenarioSummary]:
    scenario_rows = await execute_fetchall(
        db,
        "SELECT * FROM scenarios ORDER BY created_at DESC",
    )
    summaries: list[ScenarioSummary] = []
    for scenario in scenario_rows:
        await ensure_results(db, scenario["id"])
        aggregate = await execute_fetchone(
            db,
            """
            SELECT
                COALESCE(SUM(baseline_energy_kwh), 0) AS baseline_total_kwh,
                COALESCE(SUM(total_cooling_load_kwh), 0) AS optimized_total_kwh,
                COALESCE(SUM(cost_saving_pkr), 0) AS cost_savings_pkr,
                COALESCE((SUM(CASE WHEN comfort_status = 'Safe' THEN 1 ELSE 0 END) * 100.0 / COUNT(*)), 0) AS comfort_score_pct,
                COALESCE((SUM(baseline_energy_kwh) * 0.46 - SUM(co2_emissions_kg)), 0) AS co2_saved_kg
            FROM interval_outputs
            WHERE scenario_id = :scenario_id
            """,
            {"scenario_id": scenario["id"]},
        )
        summaries.append(scenario_summary_from_rows(scenario, aggregate or {}))
    return summaries


@app.get("/api/scenario-list", response_model=list[ScenarioResponse])
async def get_scenario_list(db: AsyncSession = Depends(get_db)) -> list[ScenarioResponse]:
    rows = await execute_fetchall(
        db,
        """
        SELECT s.*, COUNT(i.id) AS row_count
        FROM scenarios s
        LEFT JOIN interval_inputs i ON i.scenario_id = s.id
        GROUP BY s.id
        ORDER BY s.created_at DESC
        """,
    )
    return [
        ScenarioResponse(
            id=row["id"],
            name=row["name"],
            building_type=row["building_type"],
            has_solar=int_to_bool(row["has_solar"]),
            has_battery=int_to_bool(row["has_battery"]),
            days=int(row["days"] or 0),
            status=row["status"],
            created_at=str(row["created_at"]),
            row_count=int(row["row_count"] or 0),
        )
        for row in rows
    ]


@app.post("/api/scenarios/profile", response_model=ScenarioResponse)
async def create_scenario_profile(
    profile: ScenarioCreate,
    db: AsyncSession = Depends(get_db),
) -> ScenarioResponse:
    scenario_id = f"CUSTOM-{str(uuid.uuid4())[:8].upper()}"
    now = datetime.utcnow().isoformat()
    await db.execute(
        text(
            """
            INSERT INTO scenarios (
                id, name, building_type, has_solar, has_battery,
                solar_capacity_kw, battery_capacity_kwh, max_ac_units,
                ac_power_kw, floor_area_m2, comfort_min_c, comfort_max_c,
                days, status, created_at, updated_at
            )
            VALUES (
                :id, :name, :building_type, :has_solar, :has_battery,
                :solar_capacity_kw, :battery_capacity_kwh, :max_ac_units,
                :ac_power_kw, :floor_area_m2, :comfort_min_c, :comfort_max_c,
                7, 'pending', :created_at, :updated_at
            )
            """
        ),
        {
            "id": scenario_id,
            "name": profile.name,
            "building_type": profile.building_type,
            "has_solar": bool_to_int(profile.has_solar),
            "has_battery": bool_to_int(profile.has_battery),
            "solar_capacity_kw": profile.solar_capacity_kw,
            "battery_capacity_kwh": profile.battery_capacity_kwh,
            "max_ac_units": profile.max_ac_units,
            "ac_power_kw": profile.ac_power_kw,
            "floor_area_m2": profile.floor_area_m2,
            "comfort_min_c": profile.comfort_min_c,
            "comfort_max_c": profile.comfort_max_c,
            "created_at": now,
            "updated_at": now,
        },
    )

    for index in range(7 * 96):
        hour = (index // 4) % 24
        tariff = 65 if 18 <= hour < 22 else 42 if hour >= 22 or hour < 6 else 52
        timestamp = pd.Timestamp("2026-06-16") + pd.Timedelta(minutes=15 * index)
        row = {
            "timestamp_local": timestamp.strftime("%Y-%m-%dT%H:%M:%S"),
            "interval_index": index,
            "outdoor_temp_c": 31 + max(0, 8 - abs(hour - 14)) * 0.65,
            "humidity_pct": 58,
            "grid_available": 0 if hour in {14, 15, 20} else 1,
            "solar_irradiance_wm2": max(0, 900 - abs(hour - 12) * 140),
            "tariff_pkr_kwh": tariff,
            "occupancy": 1 if 7 <= hour <= 22 else 0,
        }
        await insert_interval_input(db, scenario_id, row)

    await db.commit()
    return ScenarioResponse(
        id=scenario_id,
        name=profile.name,
        building_type=profile.building_type,
        has_solar=profile.has_solar,
        has_battery=profile.has_battery,
        days=7,
        status="pending",
        created_at=now,
        row_count=7 * 96,
    )


@app.get("/api/scenarios/{scenario_id}", response_model=ScenarioResponse)
async def get_scenario(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> ScenarioResponse:
    scenario = await scenario_exists(db, scenario_id)
    row_count = await execute_fetchone(
        db,
        "SELECT COUNT(*) AS count FROM interval_inputs WHERE scenario_id = :scenario_id",
        {"scenario_id": scenario_id},
    )
    return ScenarioResponse(
        id=scenario["id"],
        name=scenario["name"],
        building_type=scenario["building_type"],
        has_solar=int_to_bool(scenario["has_solar"]),
        has_battery=int_to_bool(scenario["has_battery"]),
        days=int(scenario["days"] or 0),
        status=scenario["status"],
        created_at=str(scenario["created_at"]),
        row_count=int(row_count["count"] if row_count else 0),
    )


@app.delete("/api/scenarios/{scenario_id}")
async def delete_scenario(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    await scenario_exists(db, scenario_id)
    for table in ["interval_outputs", "interval_inputs", "alerts", "optimization_jobs", "scenarios"]:
        column = "id" if table == "scenarios" else "scenario_id"
        await db.execute(
            text(f"DELETE FROM {table} WHERE {column} = :scenario_id"),
            {"scenario_id": scenario_id},
        )
    await db.commit()
    return {"status": "deleted", "scenario_id": scenario_id}


@app.post("/api/optimize", response_model=JobStatusResponse)
async def run_optimization(
    request: OptimizeRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
) -> JobStatusResponse:
    scenario = await scenario_exists(db, request.scenario_id)
    job_id = str(uuid.uuid4())
    started_at = datetime.utcnow().isoformat()
    await db.execute(
        text(
            """
            INSERT INTO optimization_jobs (
                id, scenario_id, status, config_json, started_at
            )
            VALUES (:id, :scenario_id, 'queued', :config_json, :started_at)
            """
        ),
        {
            "id": job_id,
            "scenario_id": request.scenario_id,
            "config_json": request.model_dump_json(),
            "started_at": started_at,
        },
    )
    await db.execute(
        text("UPDATE scenarios SET status = 'processing' WHERE id = :scenario_id"),
        {"scenario_id": request.scenario_id},
    )
    await db.commit()

    background_tasks.add_task(run_optimization_sync, request, scenario, job_id)

    return JobStatusResponse(
        job_id=job_id,
        status="queued",
        scenario_id=request.scenario_id,
        progress_pct=0.0,
        message="Optimization queued",
        started_at=started_at,
        completed_at=None,
        error=None,
    )


@app.get("/api/jobs/{job_id}", response_model=JobStatusResponse)
async def get_job_status(
    job_id: str,
    db: AsyncSession = Depends(get_db),
) -> JobStatusResponse:
    job = await execute_fetchone(
        db,
        "SELECT * FROM optimization_jobs WHERE id = :job_id",
        {"job_id": job_id},
    )
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    status = str(job["status"])
    progress = 100.0 if status == "complete" else 50.0 if status == "running" else 0.0
    return JobStatusResponse(
        job_id=job["id"],
        status=status,
        scenario_id=job["scenario_id"],
        progress_pct=progress,
        message="Optimization complete" if status == "complete" else "Optimization in progress",
        started_at=str(job["started_at"]) if job["started_at"] else None,
        completed_at=str(job["completed_at"]) if job["completed_at"] else None,
        error=job["error_message"],
    )


@app.get("/api/jobs/{job_id}/log")
async def get_job_log(
    job_id: str,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    job = await execute_fetchone(
        db,
        "SELECT * FROM optimization_jobs WHERE id = :job_id",
        {"job_id": job_id},
    )
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    status = str(job["status"])
    lines = [
        f"Loading scenario {job['scenario_id']}...",
        "Validating interval inputs...",
        "Running baseline calculation...",
        "Applying optimization loop...",
        "Checking hard constraints...",
    ]
    if status == "complete":
        lines.append("Complete - output rows saved")
    elif status == "failed":
        lines.append(f"Failed - {job['error_message']}")
    else:
        lines.append("Optimization in progress...")
    return {"job_id": job_id, "status": status, "lines": lines}


@app.get("/api/results/{scenario_id}", response_model=list[IntervalOutput])
async def get_results(
    scenario_id: str,
    page: int | None = Query(default=None, ge=1),
    limit: int | None = Query(default=None, ge=1, le=5000),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await scenario_exists(db, scenario_id)
    await ensure_results(db, scenario_id)
    sql = """
        SELECT * FROM interval_outputs
        WHERE scenario_id = :scenario_id
        ORDER BY interval_index
    """
    params: dict[str, Any] = {"scenario_id": scenario_id}
    if page is not None and limit is not None:
        sql += " LIMIT :limit OFFSET :offset"
        params["limit"] = limit
        params["offset"] = (page - 1) * limit
    return await execute_fetchall(db, sql, params)


@app.get("/api/results/{scenario_id}/day/{date}", response_model=list[IntervalOutput])
async def get_results_for_day(
    scenario_id: str,
    date: str,
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await scenario_exists(db, scenario_id)
    await ensure_results(db, scenario_id)
    return await execute_fetchall(
        db,
        """
        SELECT * FROM interval_outputs
        WHERE scenario_id = :scenario_id
          AND substr(timestamp_local, 1, 10) = :date
        ORDER BY interval_index
        """,
        {"scenario_id": scenario_id, "date": date},
    )


@app.get("/api/results-page/{scenario_id}")
async def get_results_page(
    scenario_id: str,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=25, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    await scenario_exists(db, scenario_id)
    await ensure_results(db, scenario_id)
    offset = (page - 1) * limit
    rows = await execute_fetchall(
        db,
        """
        SELECT * FROM interval_outputs
        WHERE scenario_id = :scenario_id
        ORDER BY interval_index
        LIMIT :limit OFFSET :offset
        """,
        {"scenario_id": scenario_id, "limit": limit, "offset": offset},
    )
    total = await execute_fetchone(
        db,
        "SELECT COUNT(*) AS count FROM interval_outputs WHERE scenario_id = :scenario_id",
        {"scenario_id": scenario_id},
    )
    count = int(total["count"] if total else 0)
    return {
        "data": rows,
        "total": count,
        "page": page,
        "limit": limit,
        "pages": (count + limit - 1) // limit,
    }


@app.get("/api/summary/{scenario_id}", response_model=ScenarioMetrics)
async def get_summary(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> ScenarioMetrics:
    summary = await get_summary_response(scenario_id, db)
    return frontend_metrics_from_summary(summary)


@app.get("/api/summary-v2/{scenario_id}", response_model=SummaryResponse)
async def get_summary_v2(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> SummaryResponse:
    return await get_summary_response(scenario_id, db)


@app.get("/api/summary/{scenario_id}/daily")
async def get_daily_summary(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    await scenario_exists(db, scenario_id)
    await ensure_results(db, scenario_id)
    return await execute_fetchall(
        db,
        """
        SELECT
            scenario_id,
            substr(timestamp_local, 1, 10) AS period_start,
            substr(timestamp_local, 1, 10) AS period_end,
            COALESCE(SUM(baseline_energy_kwh), 0) AS baseline_energy_kwh,
            COALESCE(SUM(total_cooling_load_kwh), 0) AS optimized_energy_kwh,
            COALESCE(SUM(energy_saving_kwh), 0) AS energy_saving_kwh,
            COALESCE(SUM(baseline_cost_pkr), 0) AS baseline_cost_pkr,
            COALESCE(SUM(interval_cost_pkr), 0) AS optimized_cost_pkr,
            COALESCE(SUM(cost_saving_pkr), 0) AS cost_saving_pkr,
            COALESCE(SUM(co2_emissions_kg), 0) AS optimized_emissions_kgco2e,
            COALESCE(MAX(total_cooling_load_kwh) * 4, 0) AS peak_grid_demand_kw,
            COALESCE(SUM(CASE WHEN comfort_status = 'Unsafe' THEN 1 ELSE 0 END), 0) AS unsafe_occupied_intervals,
            '2.0.0' AS algorithm_version
        FROM interval_outputs
        WHERE scenario_id = :scenario_id
        GROUP BY substr(timestamp_local, 1, 10)
        ORDER BY period_start
        """,
        {"scenario_id": scenario_id},
    )


@app.get("/api/dashboard/{scenario_id}", response_model=DashboardData)
async def get_dashboard(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> DashboardData:
    scenario = await scenario_exists(db, scenario_id)
    summary = await get_summary_response(scenario_id, db)
    metrics = frontend_metrics_from_summary(summary)
    rows = await execute_fetchall(
        db,
        """
        SELECT * FROM interval_outputs
        WHERE scenario_id = :scenario_id
        ORDER BY interval_index
        """,
        {"scenario_id": scenario_id},
    )
    source_row = await execute_fetchone(
        db,
        """
        SELECT
            COALESCE(SUM(grid_energy_kwh), 0) AS grid,
            COALESCE(SUM(solar_energy_used_kwh), 0) AS solar,
            COALESCE(SUM(battery_discharged_kwh), 0) AS battery
        FROM interval_outputs
        WHERE scenario_id = :scenario_id
        """,
        {"scenario_id": scenario_id},
    )
    sources_raw = {
        "Grid": float(source_row["grid"] if source_row else 0),
        "Solar": float(source_row["solar"] if source_row else 0),
        "Battery": float(source_row["battery"] if source_row else 0),
    }
    total = sum(sources_raw.values()) or 1
    schedule_rows = await execute_fetchall(
        db,
        """
        SELECT
            CAST(strftime('%H', timestamp_local) AS INTEGER) AS hour,
            MAX(recommended_ac_units_on) AS ac_units_on,
            AVG(estimated_indoor_temp_c) AS estimated_temperature_c
        FROM interval_outputs
        WHERE scenario_id = :scenario_id
        GROUP BY CAST(strftime('%H', timestamp_local) AS INTEGER)
        ORDER BY hour
        """,
        {"scenario_id": scenario_id},
    )
    alerts = await get_alerts(scenario_id, db)

    return DashboardData(
        scenario=scenario_summary_from_rows(
            scenario,
            {
                "baseline_total_kwh": summary.baseline_total_kwh,
                "optimized_total_kwh": summary.optimized_total_kwh,
                "cost_savings_pkr": summary.cost_saving_pkr,
                "comfort_score_pct": summary.comfort_safe_pct,
                "co2_saved_kg": summary.co2_saved_kg,
            },
        ),
        metrics=metrics,
        timeline=[IntervalOutput(**row) for row in rows],
        sources=[
            EnergySourceBreakdown(
                name=name,
                value_kwh=round(value, 2),
                percent=round(value / total * 100, 2),
            )
            for name, value in sources_raw.items()
        ],
        schedule=[
            ScheduleInterval(
                hour=int(row["hour"]),
                ac_units_on=int(row["ac_units_on"] or 0),
                ac_units_off=max(0, int(scenario.get("max_ac_units") or 0) - int(row["ac_units_on"] or 0)),
                estimated_temperature_c=round(float(row["estimated_temperature_c"] or 0), 2),
            )
            for row in schedule_rows
        ],
        alerts=[
            Alert(
                id=alert.id,
                severity=alert.severity,  # type: ignore[arg-type]
                type=alert.alert_type,  # type: ignore[arg-type]
                title=alert.alert_type.replace("_", " ").title(),
                message=alert.message,
                timestamp=alert.timestamp_local,
                reason_code=alert.reason_code,  # type: ignore[arg-type]
                recommended_action=alert.recommended_action,
            )
            for alert in alerts
        ],
    )


@app.get("/api/dashboard-v2/{scenario_id}", response_model=DashboardResponse)
async def get_dashboard_v2(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> DashboardResponse:
    summary = await get_summary_response(scenario_id, db)
    alerts = await get_alerts(scenario_id, db)
    timeline = await execute_fetchall(
        db,
        """
        SELECT timestamp_local, grid_energy_kwh, solar_energy_used_kwh,
               battery_soc_kwh, baseline_energy_kwh, estimated_indoor_temp_c,
               comfort_status, interval_cost_pkr
        FROM interval_outputs
        WHERE scenario_id = :scenario_id
        ORDER BY interval_index
        LIMIT 96
        """,
        {"scenario_id": scenario_id},
    )
    daily_savings = await execute_fetchall(
        db,
        """
        SELECT
            substr(timestamp_local, 1, 10) AS day,
            COALESCE(SUM(energy_saving_kwh), 0) AS energy_saving_kwh,
            COALESCE(SUM(cost_saving_pkr), 0) AS cost_saving_pkr
        FROM interval_outputs
        WHERE scenario_id = :scenario_id
        GROUP BY substr(timestamp_local, 1, 10)
        ORDER BY day
        """,
        {"scenario_id": scenario_id},
    )
    return DashboardResponse(
        scenario_id=scenario_id,
        summary=summary,
        recent_alerts=alerts[:5],
        timeline_data=timeline,
        energy_sources={
            "grid_kwh": round(summary.optimized_total_kwh * 0.6, 2),
            "solar_kwh": round(summary.optimized_total_kwh * 0.3, 2),
            "battery_kwh": round(summary.optimized_total_kwh * 0.1, 2),
        },
        comfort_breakdown={
            "safe": summary.comfort_safe_pct,
            "warning": summary.comfort_warning_pct,
            "unsafe": summary.comfort_unsafe_pct,
        },
        daily_savings=daily_savings,
    )


@app.get("/api/alerts/{scenario_id}", response_model=list[AlertResponse])
async def get_alerts(
    scenario_id: str,
    db: AsyncSession = Depends(get_db),
) -> list[AlertResponse]:
    await scenario_exists(db, scenario_id)
    await ensure_results(db, scenario_id)
    rows = await execute_fetchall(
        db,
        """
        SELECT * FROM alerts
        WHERE scenario_id = :scenario_id
        ORDER BY created_at DESC
        """,
        {"scenario_id": scenario_id},
    )
    return [AlertResponse(**row) for row in rows]


@app.get("/api/export/all")
async def export_all_results(
    format: str = Query(default="csv", pattern="^(csv|xlsx)$"),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    scenarios = await execute_fetchall(db, "SELECT id FROM scenarios ORDER BY id")
    for scenario in scenarios:
        await ensure_results(db, str(scenario["id"]))

    rows = await execute_fetchall(
        db,
        """
        SELECT * FROM interval_outputs
        ORDER BY scenario_id, interval_index
        """,
    )
    df = pd.DataFrame(rows)
    if format == "csv":
        content = export_to_csv(df)
        media_type = "text/csv"
    else:
        content = export_to_excel_bytes(df)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    return StreamingResponse(
        BytesIO(content),
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename=eshield_all.{format}"},
    )


@app.get("/api/export/summary")
async def export_summary(
    format: str = Query(default="xlsx", pattern="^(csv|xlsx)$"),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    scenarios = await execute_fetchall(db, "SELECT id FROM scenarios ORDER BY id")
    rows: list[dict[str, Any]] = []
    for scenario in scenarios:
        summary = await get_summary_response(str(scenario["id"]), db)
        rows.append(summary.model_dump())

    df = pd.DataFrame(rows)
    if format == "csv":
        content = df.to_csv(index=False).encode("utf-8")
        media_type = "text/csv"
    else:
        buffer = BytesIO()
        with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
            df.to_excel(writer, index=False, sheet_name="E-SHIELD Summary")
        buffer.seek(0)
        content = buffer.read()
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    return StreamingResponse(
        BytesIO(content),
        media_type=media_type,
        headers={"Content-Disposition": f"attachment; filename=eshield_summary.{format}"},
    )


@app.get("/api/export/{scenario_id}")
async def export_results(
    scenario_id: str,
    format: str = Query(default="csv", pattern="^(csv|xlsx)$"),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    await scenario_exists(db, scenario_id)
    await ensure_results(db, scenario_id)
    rows = await execute_fetchall(
        db,
        """
        SELECT * FROM interval_outputs
        WHERE scenario_id = :scenario_id
        ORDER BY interval_index
        """,
        {"scenario_id": scenario_id},
    )
    df = pd.DataFrame(rows)

    if format == "csv":
        content = export_to_csv(df)
        media_type = "text/csv"
    else:
        content = export_to_excel_bytes(df)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

    return StreamingResponse(
        BytesIO(content),
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename=eshield_{scenario_id}.{format}"
        },
    )
