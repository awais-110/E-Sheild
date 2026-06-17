from collections.abc import AsyncGenerator
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "eshield.db"
DATABASE_URL = f"sqlite+aiosqlite:///{DATABASE_PATH.as_posix()}"

engine: AsyncEngine = create_async_engine(
    DATABASE_URL,
    echo=False,
    future=True,
    connect_args={"check_same_thread": False},
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
    autocommit=False,
)


CREATE_SCENARIOS_TABLE = """
CREATE TABLE IF NOT EXISTS scenarios (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    building_type TEXT,
    has_solar INTEGER DEFAULT 0,
    has_battery INTEGER DEFAULT 0,
    solar_capacity_kw REAL DEFAULT 0,
    battery_capacity_kwh REAL DEFAULT 0,
    max_ac_units INTEGER DEFAULT 2,
    ac_power_kw REAL DEFAULT 1.5,
    floor_area_m2 REAL DEFAULT 0,
    comfort_min_c REAL DEFAULT 22,
    comfort_max_c REAL DEFAULT 28,
    days INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP,
    updated_at TIMESTAMP
);
"""

CREATE_INTERVAL_INPUTS_TABLE = """
CREATE TABLE IF NOT EXISTS interval_inputs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scenario_id TEXT NOT NULL,
    timestamp_local TEXT,
    interval_index INTEGER,
    outdoor_temp_c REAL,
    humidity_pct REAL,
    grid_available INTEGER DEFAULT 1,
    solar_irradiance_wm2 REAL DEFAULT 0,
    tariff_pkr_kwh REAL DEFAULT 52,
    occupancy INTEGER DEFAULT 1,
    raw_json TEXT,
    FOREIGN KEY (scenario_id) REFERENCES scenarios(id) ON DELETE CASCADE
);
"""

CREATE_INTERVAL_OUTPUTS_TABLE = """
CREATE TABLE IF NOT EXISTS interval_outputs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scenario_id TEXT NOT NULL,
    timestamp_local TEXT,
    interval_index INTEGER,
    recommended_ac_units_on INTEGER,
    recommended_ac_setpoint_c REAL,
    grid_energy_kwh REAL,
    solar_energy_used_kwh REAL,
    battery_soc_kwh REAL,
    battery_charged_kwh REAL,
    battery_discharged_kwh REAL,
    total_cooling_load_kwh REAL,
    comfort_status TEXT,
    estimated_indoor_temp_c REAL,
    interval_cost_pkr REAL,
    co2_emissions_kg REAL,
    reason_code TEXT,
    explanation TEXT,
    baseline_energy_kwh REAL,
    baseline_cost_pkr REAL,
    energy_saving_kwh REAL,
    cost_saving_pkr REAL,
    FOREIGN KEY (scenario_id) REFERENCES scenarios(id) ON DELETE CASCADE
);
"""

CREATE_ALERTS_TABLE = """
CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    severity TEXT,
    alert_type TEXT,
    message TEXT,
    timestamp_local TEXT,
    reason_code TEXT,
    recommended_action TEXT,
    created_at TIMESTAMP,
    FOREIGN KEY (scenario_id) REFERENCES scenarios(id) ON DELETE CASCADE
);
"""

CREATE_OPTIMIZATION_JOBS_TABLE = """
CREATE TABLE IF NOT EXISTS optimization_jobs (
    id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    status TEXT DEFAULT 'queued',
    config_json TEXT,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    error_message TEXT,
    FOREIGN KEY (scenario_id) REFERENCES scenarios(id) ON DELETE CASCADE
);
"""

CREATE_INDEXES = [
    "CREATE INDEX IF NOT EXISTS idx_interval_inputs_scenario ON interval_inputs(scenario_id);",
    "CREATE INDEX IF NOT EXISTS idx_interval_inputs_order ON interval_inputs(scenario_id, interval_index);",
    "CREATE INDEX IF NOT EXISTS idx_interval_outputs_scenario ON interval_outputs(scenario_id);",
    "CREATE INDEX IF NOT EXISTS idx_interval_outputs_order ON interval_outputs(scenario_id, interval_index);",
    "CREATE INDEX IF NOT EXISTS idx_alerts_scenario ON alerts(scenario_id);",
    "CREATE INDEX IF NOT EXISTS idx_jobs_scenario ON optimization_jobs(scenario_id);",
    "CREATE INDEX IF NOT EXISTS idx_jobs_status ON optimization_jobs(status);",
]


async def init_db() -> None:
    async with engine.begin() as connection:
        await connection.execute(text("PRAGMA foreign_keys = ON;"))
        await connection.execute(text(CREATE_SCENARIOS_TABLE))
        await connection.execute(text(CREATE_INTERVAL_INPUTS_TABLE))
        await connection.execute(text(CREATE_INTERVAL_OUTPUTS_TABLE))
        await connection.execute(text(CREATE_ALERTS_TABLE))
        await connection.execute(text(CREATE_OPTIMIZATION_JOBS_TABLE))

        for index_sql in CREATE_INDEXES:
            await connection.execute(text(index_sql))


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def close_db() -> None:
    await engine.dispose()
