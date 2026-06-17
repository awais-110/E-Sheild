from io import BytesIO, StringIO

import pandas as pd
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter


INTERVAL_EXPORT_COLUMNS = [
    "scenario_id",
    "run_id",
    "timestamp_local",
    "interval_minutes",
    "recommended_ac_units_on",
    "recommended_ac_setpoint_c",
    "recommended_fan_units_on",
    "other_cooling_kw",
    "grid_energy_kwh",
    "solar_energy_used_kwh",
    "battery_soc_kwh",
    "battery_charged_kwh",
    "battery_discharged_kwh",
    "non_cooling_load_kwh",
    "total_grid_draw_kwh",
    "comfort_status",
    "estimated_indoor_temp_c",
    "heat_index_estimated",
    "interval_cost_pkr",
    "co2_emissions_kgco2e",
    "baseline_energy_kwh",
    "baseline_cost_pkr",
    "baseline_emissions_kgco2e",
    "energy_saving_kwh",
    "cost_saving_pkr",
    "emissions_saving_kgco2e",
    "reason_code",
    "explanation",
    "constraint_flags",
    "algorithm_version",
]


def prepare_interval_export(df: pd.DataFrame) -> pd.DataFrame:
    export_df = df.copy()

    if "co2_emissions_kg" in export_df.columns:
        export_df["co2_emissions_kgco2e"] = export_df["co2_emissions_kg"]
    if "grid_energy_kwh" in export_df.columns:
        export_df["total_grid_draw_kwh"] = export_df["grid_energy_kwh"]
    if "estimated_indoor_temp_c" in export_df.columns:
        export_df["heat_index_estimated"] = export_df["estimated_indoor_temp_c"]
    if "baseline_energy_kwh" in export_df.columns:
        export_df["baseline_emissions_kgco2e"] = export_df["baseline_energy_kwh"] * 0.46
    if {"baseline_emissions_kgco2e", "co2_emissions_kgco2e"}.issubset(export_df.columns):
        export_df["emissions_saving_kgco2e"] = (
            export_df["baseline_emissions_kgco2e"] - export_df["co2_emissions_kgco2e"]
        )

    defaults = {
        "run_id": "latest",
        "interval_minutes": 15,
        "recommended_fan_units_on": 0,
        "other_cooling_kw": 0.0,
        "non_cooling_load_kwh": 0.0,
        "constraint_flags": "",
        "algorithm_version": "2.0.0",
    }
    for column, value in defaults.items():
        if column not in export_df.columns:
            export_df[column] = value

    for column in INTERVAL_EXPORT_COLUMNS:
        if column not in export_df.columns:
            export_df[column] = 0.0

    return export_df[INTERVAL_EXPORT_COLUMNS]


def export_to_csv(df: pd.DataFrame) -> bytes:
    df = prepare_interval_export(df)
    buffer = StringIO()
    df.to_csv(buffer, index=False)
    return buffer.getvalue().encode("utf-8")


def export_to_excel_bytes(df: pd.DataFrame) -> bytes:
    df = prepare_interval_export(df)
    buffer = BytesIO()

    with pd.ExcelWriter(buffer, engine="openpyxl") as writer:
        df.to_excel(writer, index=False, sheet_name="E-SHIELD Output")
        worksheet = writer.sheets["E-SHIELD Output"]

        header_fill = PatternFill("solid", fgColor="0F6CBD")
        header_font = Font(color="FFFFFF", bold=True)

        for cell in worksheet[1]:
            cell.fill = header_fill
            cell.font = header_font

        for column_cells in worksheet.columns:
            max_length = 0
            column_letter = get_column_letter(column_cells[0].column)

            for cell in column_cells:
                value = "" if cell.value is None else str(cell.value)
                max_length = max(max_length, len(value))

            worksheet.column_dimensions[column_letter].width = min(
                max(max_length + 2, 12),
                42,
            )

        worksheet.freeze_panes = "A2"
        worksheet.auto_filter.ref = worksheet.dimensions

    buffer.seek(0)
    return buffer.read()


def export_to_excel(df: pd.DataFrame) -> bytes:
    return export_to_excel_bytes(df)


def export_csv(df: pd.DataFrame) -> bytes:
    return export_to_csv(df)


def export_xlsx(df: pd.DataFrame) -> bytes:
    return export_to_excel_bytes(df)
