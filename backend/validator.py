from dataclasses import dataclass
from io import BytesIO
from typing import Any

import pandas as pd

from models import ValidationErrorItem

REQUIRED_COLUMNS = [
    "timestamp_local",
    "outdoor_temp_c",
    "grid_available",
    "tariff_pkr_kwh",
]

OPTIONAL_DEFAULTS: dict[str, float | int] = {
    "humidity_pct": 50.0,
    "solar_irradiance_wm2": 0.0,
    "occupancy": 1,
}

NUMERIC_COLUMNS = [
    "outdoor_temp_c",
    "humidity_pct",
    "grid_available",
    "solar_irradiance_wm2",
    "tariff_pkr_kwh",
    "occupancy",
]


@dataclass(slots=True)
class UploadValidationResult:
    success: bool
    rows: list[dict[str, Any]]
    errors: list[ValidationErrorItem]
    days: int
    scenario_profiles: list[dict[str, Any]] | None = None
    energy_assets: list[dict[str, Any]] | None = None
    appliances: list[dict[str, Any]] | None = None
    baseline_schedule: list[dict[str, Any]] | None = None


def read_upload_bytes(file_name: str, content: bytes) -> pd.DataFrame:
    suffix = file_name.lower().rsplit(".", maxsplit=1)[-1]
    buffer = BytesIO(content)

    if suffix == "csv":
        return pd.read_csv(buffer)

    if suffix in {"xlsx", "xls"}:
        workbook = pd.ExcelFile(buffer)
        if "Interval_Inputs" in workbook.sheet_names:
            return workbook.parse("Interval_Inputs")
        return workbook.parse(workbook.sheet_names[0])

    raise ValueError("Unsupported file format.")


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    normalized = df.copy()
    normalized.columns = [
        str(column).strip().lower().replace(" ", "_") for column in normalized.columns
    ]

    aliases = {
        "timestamp": "timestamp_local",
        "time": "timestamp_local",
        "date_time": "timestamp_local",
        "datetime": "timestamp_local",
        "temperature": "outdoor_temp_c",
        "temp_c": "outdoor_temp_c",
        "temperature_c": "outdoor_temp_c",
        "relative_humidity_pct": "humidity_pct",
        "grid": "grid_available",
        "tariff": "tariff_pkr_kwh",
        "tariff_pkr_per_kwh": "tariff_pkr_kwh",
        "solar_irradiance": "solar_irradiance_wm2",
        "solar_wm2": "solar_irradiance_wm2",
        "solar_irradiance_w_m2": "solar_irradiance_wm2",
        "solar_available_kw": "solar_generation_kwh",
        "occupancy_count": "occupancy",
    }

    return normalized.rename(columns=aliases)


def _validate_required_columns(df: pd.DataFrame) -> list[ValidationErrorItem]:
    errors: list[ValidationErrorItem] = []
    for column in REQUIRED_COLUMNS:
        if column not in df.columns:
            errors.append(
                ValidationErrorItem(
                    row=0,
                    column=column,
                    message="Required column missing.",
                )
            )
    return errors


def _validate_timestamps(df: pd.DataFrame) -> list[ValidationErrorItem]:
    parsed = pd.to_datetime(df["timestamp_local"], errors="coerce")
    invalid_rows = df.index[parsed.isna()].tolist()

    return [
        ValidationErrorItem(
            row=int(row_index),
            column="timestamp_local",
            message="Timestamp must be parseable.",
        )
        for row_index in invalid_rows[:50]
    ]


def _validate_numeric_columns(df: pd.DataFrame) -> list[ValidationErrorItem]:
    errors: list[ValidationErrorItem] = []

    for column in NUMERIC_COLUMNS:
        if column not in df.columns:
            continue

        invalid_mask = pd.to_numeric(df[column], errors="coerce").isna()
        for row_index in df.index[invalid_mask].tolist()[:50]:
            errors.append(
                ValidationErrorItem(
                    row=int(row_index),
                    column=column,
                    message="Value must be numeric.",
                )
            )

    return errors


def _apply_defaults(df: pd.DataFrame) -> pd.DataFrame:
    normalized = df.copy()
    for column, default in OPTIONAL_DEFAULTS.items():
        if column not in normalized.columns:
            normalized[column] = default

    if "interval_index" not in normalized.columns:
        normalized["interval_index"] = range(len(normalized))

    return normalized


def _coerce_rows(df: pd.DataFrame) -> list[dict[str, Any]]:
    coerced = df.copy()
    coerced["timestamp_local"] = pd.to_datetime(
        coerced["timestamp_local"], errors="coerce"
    ).dt.strftime("%Y-%m-%dT%H:%M:%S")

    for column in NUMERIC_COLUMNS:
        coerced[column] = pd.to_numeric(coerced[column], errors="coerce")

    if "solar_generation_kwh" in coerced.columns:
        coerced["solar_generation_kwh"] = pd.to_numeric(
            coerced["solar_generation_kwh"], errors="coerce"
        ).fillna(0.0)

    coerced["grid_available"] = coerced["grid_available"].fillna(1).astype(int)
    coerced["occupancy"] = coerced["occupancy"].fillna(1).astype(int)
    coerced["interval_index"] = pd.to_numeric(
        coerced["interval_index"], errors="coerce"
    ).fillna(0).astype(int)

    return coerced.where(pd.notna(coerced), None).to_dict(orient="records")


def _records_from_sheet(
    workbook: pd.ExcelFile,
    sheet_name: str,
    normalize: bool = True,
) -> list[dict[str, Any]]:
    if sheet_name not in workbook.sheet_names:
        return []

    df = workbook.parse(sheet_name)
    if normalize:
        df = _normalize_columns(df)

    return df.where(pd.notna(df), None).to_dict(orient="records")


def _validate_workbook_upload(content: bytes) -> UploadValidationResult:
    workbook = pd.ExcelFile(BytesIO(content))
    required_sheets = [
        "Interval_Inputs",
        "Scenario_Profiles",
        "Energy_Assets",
        "Appliances",
        "Baseline_Schedule",
    ]
    missing_sheets = [
        sheet_name for sheet_name in required_sheets if sheet_name not in workbook.sheet_names
    ]
    if missing_sheets:
        return UploadValidationResult(
            success=False,
            rows=[],
            errors=[
                ValidationErrorItem(
                    row=0,
                    column="workbook",
                    message=f"Missing required sheet: {sheet_name}",
                )
                for sheet_name in missing_sheets
            ],
            days=0,
        )

    interval_df = _normalize_columns(workbook.parse("Interval_Inputs"))
    interval_df = _apply_defaults(interval_df)
    errors = [
        *_validate_required_columns(interval_df),
        *(
            []
            if "timestamp_local" not in interval_df.columns
            else _validate_timestamps(interval_df)
        ),
        *_validate_numeric_columns(interval_df),
    ]

    if errors:
        return UploadValidationResult(
            success=False,
            rows=[],
            errors=errors,
            days=0,
        )

    rows = _coerce_rows(interval_df)
    return UploadValidationResult(
        success=True,
        rows=rows,
        errors=[],
        days=_calculate_days(len(rows)),
        scenario_profiles=_records_from_sheet(workbook, "Scenario_Profiles"),
        energy_assets=_records_from_sheet(workbook, "Energy_Assets"),
        appliances=_records_from_sheet(workbook, "Appliances"),
        baseline_schedule=_records_from_sheet(workbook, "Baseline_Schedule"),
    )


def _calculate_days(row_count: int) -> int:
    if row_count == 0:
        return 0
    return max(1, (row_count + 95) // 96)


def validate_excel_upload(content: bytes, file_name: str) -> UploadValidationResult:
    suffix = file_name.lower().rsplit(".", maxsplit=1)[-1]
    if suffix in {"xlsx", "xls"}:
        try:
            workbook = pd.ExcelFile(BytesIO(content))
        except Exception as exc:
            return UploadValidationResult(
                success=False,
                rows=[],
                errors=[
                    ValidationErrorItem(
                        row=0,
                        column="file",
                        message=f"Unable to parse workbook: {exc}",
                    )
                ],
                days=0,
            )

        if "Interval_Inputs" in workbook.sheet_names:
            return _validate_workbook_upload(content)

    try:
        df = read_upload_bytes(file_name, content)
    except Exception as exc:
        return UploadValidationResult(
            success=False,
            rows=[],
            errors=[
                ValidationErrorItem(
                    row=0,
                    column="file",
                    message=f"Unable to parse file: {exc}",
                )
            ],
            days=0,
        )

    df = _normalize_columns(df)

    if df.empty:
        return UploadValidationResult(
            success=False,
            rows=[],
            errors=[
                ValidationErrorItem(
                    row=0,
                    column="file",
                    message="Uploaded file contains no rows.",
                )
            ],
            days=0,
        )

    df = _apply_defaults(df)
    errors = [
        *_validate_required_columns(df),
        *([] if "timestamp_local" not in df.columns else _validate_timestamps(df)),
        *_validate_numeric_columns(df),
    ]

    if errors:
        return UploadValidationResult(
            success=False,
            rows=[],
            errors=errors,
            days=0,
        )

    rows = _coerce_rows(df)
    return UploadValidationResult(
        success=True,
        rows=rows,
        errors=[],
        days=_calculate_days(len(rows)),
    )


def validate_energy_frame(df: pd.DataFrame) -> list[ValidationErrorItem]:
    normalized = _apply_defaults(_normalize_columns(df))
    return [
        *_validate_required_columns(normalized),
        *(
            []
            if "timestamp_local" not in normalized.columns
            else _validate_timestamps(normalized)
        ),
        *_validate_numeric_columns(normalized),
    ]
