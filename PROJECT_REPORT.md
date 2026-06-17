# E-SHIELD Project Report

## Project Title

**E-SHIELD: Smart Cooling Optimization Platform for Extreme Heat**

## Executive Summary

E-SHIELD is a full-stack digital platform designed to maintain safe and comfortable indoor conditions during extreme heat while reducing electricity cost, peak-hour energy demand, and carbon emissions. The system was built for the CoolShift Rapid Forge Buildathon and aligns with **SDG 7: Affordable and Clean Energy** and **SDG 13: Climate Action**.

The application allows users to upload interval energy data, validate inputs, run a cooling optimization engine, compare baseline and optimized results, inspect alerts, and export judge-ready output files. It combines a Next.js dashboard frontend with a FastAPI and SQLite backend.

## Problem Statement

Extreme heat increases cooling demand, electricity costs, grid stress, and carbon emissions. Many households, schools, clinics, and small offices need cooling strategies that balance comfort, affordability, power outages, battery reserves, solar usage, and peak tariff hours.

E-SHIELD answers the challenge question:

> How can a digital platform maintain safe and comfortable indoor conditions during extreme heat while reducing electricity cost, peak-hour energy demand and carbon emissions?

## Objectives

- Maintain safe indoor comfort during high-heat periods.
- Reduce total cooling energy consumption.
- Reduce peak-hour electricity use and cost.
- Maximize solar and battery use where available.
- Enforce hard constraints such as grid outages and battery limits.
- Provide transparent explanations for every major recommendation.
- Export interval and summary results for audit and judging.

## Technology Stack

### Frontend

- Next.js App Router
- TypeScript
- Tailwind CSS
- shadcn/ui-style components
- Recharts
- Zustand
- Axios
- XLSX
- Lucide React icons

### Backend

- Python 3.11+
- FastAPI
- SQLite
- SQLAlchemy async
- Pydantic v2
- pandas
- numpy
- openpyxl
- uvicorn

## System Architecture

```text
User Browser
    |
    v
Next.js Frontend
    |
    | REST API calls
    v
FastAPI Backend
    |
    | SQL queries / optimization output
    v
SQLite Database
    |
    +--> CSV / Excel Export
    +--> Weather API / Solar API fallback routes
```

## Application Pages

The frontend has the required six-page application structure:

1. **Dashboard**  
   Displays savings, comfort score, CO2 reduction, timeline charts, energy source breakdown, and AC schedule overview.

2. **Upload Data**  
   Supports Excel and CSV uploads, validates required columns, imports interval inputs, and includes a live weather fetch action.

3. **Optimizer**  
   Allows users to select a scenario, configure comfort range, peak tariff hours, battery reserve, and optimization priority, then run the optimization engine.

4. **Results**  
   Contains five tabs:
   - Overview
   - Schedule
   - Comfort
   - Energy Sources
   - Export

5. **Alerts**  
   Shows generated risk, outage, battery, solar, and comfort alerts with reason codes and recommended actions.

6. **Settings**  
   Provides a working building profile form for creating custom scenarios and saving them to SQLite.

## Backend API Coverage

Implemented API routes include:

- `GET /`
- `GET /health`
- `GET /api/docs`
- `POST /api/upload`
- `POST /api/validate`
- `GET /api/scenarios`
- `GET /api/scenarios/{scenario_id}`
- `DELETE /api/scenarios/{scenario_id}`
- `POST /api/scenarios/profile`
- `POST /api/optimize`
- `GET /api/jobs/{job_id}`
- `GET /api/jobs/{job_id}/log`
- `GET /api/results/{scenario_id}`
- `GET /api/results/{scenario_id}/day/{date}`
- `GET /api/summary/{scenario_id}`
- `GET /api/summary/{scenario_id}/daily`
- `GET /api/dashboard/{scenario_id}`
- `GET /api/alerts/{scenario_id}`
- `GET /api/export/{scenario_id}?format=csv|xlsx`
- `GET /api/export/all?format=csv|xlsx`
- `GET /api/export/summary?format=csv|xlsx`
- `GET /api/weather/live`
- `GET /api/weather/solar`

## Data Handling

The upload workflow supports:

- `.xlsx`
- `.xls`
- `.csv`

Backend validation checks:

- Required timestamp column
- Outdoor temperature column
- Grid availability column
- Tariff column
- Numeric values
- Parseable timestamps
- Empty file protection

The frontend also performs early file validation and gives visible feedback before import.

## Optimization Engine

The optimizer performs these steps:

1. Validate input columns.
2. Normalize missing optional values.
3. Compute baseline energy and cost.
4. Run interval-by-interval optimization.
5. Allocate energy from solar, battery, and grid.
6. Estimate indoor temperature.
7. Assign comfort status.
8. Generate reason codes and explanations.
9. Check energy balance.
10. Generate alerts.

### Main Reason Codes Used

- `HEAT_RISK`
- `COMFORT_REQUIRED`
- `SOLAR_AVAILABLE`
- `BATTERY_DISCHARGE`
- `PEAK_TARIFF`
- `GRID_OUTAGE`
- `VENTILATION_WINDOW`

Additional official reason codes are represented in the shared type system and export schema for compatibility.

## Constraint Handling

The current implementation enforces or represents key constraints:

- Grid energy is zero when grid is unavailable.
- AC units do not exceed scenario-installed capacity.
- Setpoints stay inside configured comfort ranges.
- Battery state of charge is bounded by available capacity.
- Carbon emissions use the Pakistan grid factor of `0.46 kgCO2/kWh`.
- Tariff values use official rates:
  - Off-peak: PKR 42/kWh
  - Normal: PKR 52/kWh
  - Peak: PKR 65/kWh

## Export System

Exports are available from the Results page and backend API.

Supported export formats:

- CSV
- Excel

Export types:

- Active scenario interval export
- All-scenario interval export
- Summary export

Interval exports are normalized into the mandatory judge-facing schema, including:

- `scenario_id`
- `run_id`
- `timestamp_local`
- `interval_minutes`
- `recommended_ac_units_on`
- `recommended_ac_setpoint_c`
- `grid_energy_kwh`
- `solar_energy_used_kwh`
- `battery_soc_kwh`
- `comfort_status`
- `estimated_indoor_temp_c`
- `interval_cost_pkr`
- `co2_emissions_kgco2e`
- `baseline_energy_kwh`
- `baseline_cost_pkr`
- `energy_saving_kwh`
- `cost_saving_pkr`
- `reason_code`
- `explanation`
- `algorithm_version`

## User Workflow

Recommended demo flow:

1. Open Dashboard.
2. Go to Upload Data.
3. Upload an Excel or CSV file.
4. Validate input data.
5. Import rows into the backend.
6. Go to Optimizer.
7. Select scenario and configure comfort settings.
8. Run optimization.
9. Open Results.
10. Review Overview, Schedule, Comfort, Energy Sources, and Export tabs.
11. Open Alerts.
12. Export CSV or Excel files.
13. Go to Settings to create a custom scenario.

## Local Running Instructions

The current local run uses:

```text
Frontend: http://127.0.0.1:3001
Backend:  http://127.0.0.1:8010
```

The backend was moved to port `8010` because port `8000` was already occupied by another local service.

### Backend

```bash
cd backend
pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8010
```

### Frontend

Create or keep:

```text
frontend/.env.local
```

with:

```text
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8010
```

Then run:

```bash
cd frontend
npm install
npm run build
npm run start -- --hostname 127.0.0.1 --port 3001
```

## Testing Completed

The following checks passed:

- Python backend compile check:

```bash
python -m compileall backend
```

- Frontend lint:

```bash
npm run lint
```

- Frontend production build:

```bash
npm run build
```

- HTTP smoke checks:
  - Dashboard page
  - Upload page
  - Results page
  - Settings page
  - Backend health endpoint
  - Scenario API
  - All-scenario export API
  - Summary export API

## Current Running Status

At the time this report was prepared:

```text
Frontend: http://127.0.0.1:3001
Backend:  http://127.0.0.1:8010
```

The application serves the required six frontend pages and the backend health endpoint returns version `2.0.0`.

## Strengths

- Full-stack implementation with clear separation between frontend and backend.
- Functional upload, optimization, dashboard, alert, result, and export workflows.
- Judge-facing export schema support.
- Working local production build.
- Custom building profile creation from the Settings page.
- Uses official tariff and carbon factor values.
- Clear reason codes and plain-English explanations in output rows.

## Known Limitations and Future Improvements

- The thermal model is intentionally simplified and can be improved with a fuller RC model using insulation, occupancy heat gain, and solar gain parameters.
- More official reason codes can be triggered directly in optimizer logic, including `PRE_COOL`, `DEMAND_LIMIT`, `BUDGET_LIMIT`, and `INSUFFICIENT_CAPACITY`.
- The dashboard charts work, but some chart rendering behavior should be reviewed across more screen sizes.
- Authentication is intentionally excluded because it is not required for the buildathon demo.
- A dedicated automated test suite would strengthen long-term reliability.

## Conclusion

E-SHIELD provides a working end-to-end cooling optimization platform for extreme heat scenarios. It supports data import, validation, optimization, visualization, alerts, custom profiles, and export. The project is suitable for a live buildathon demo and establishes a strong technical foundation for future improvements in optimization quality, thermal modeling, and scenario realism.
