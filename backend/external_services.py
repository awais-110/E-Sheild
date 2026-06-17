import asyncio
import json
from datetime import date, datetime, timedelta
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


KARACHI_LATITUDE = 24.8607
KARACHI_LONGITUDE = 67.0011
KARACHI_TIMEZONE = "Asia/Karachi"

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
NASA_POWER_URL = "https://power.larc.nasa.gov/api/temporal/hourly/point"
WORLD_TIME_URL = "http://worldtimeapi.org/api/timezone/Asia/Karachi"

NEPRA_TARIFF_SCHEDULE = {
    "currency": "PKR",
    "unit": "kWh",
    "timezone": KARACHI_TIMEZONE,
    "rates": {
        "peak": {
            "label": "Peak",
            "start_hour": 18,
            "end_hour": 22,
            "tariff_pkr_kwh": 65,
        },
        "off_peak": {
            "label": "Off-Peak",
            "start_hour": 22,
            "end_hour": 6,
            "tariff_pkr_kwh": 42,
        },
        "normal": {
            "label": "Normal",
            "start_hour": 6,
            "end_hour": 18,
            "tariff_pkr_kwh": 52,
        },
    },
}


class ExternalServiceError(RuntimeError):
    pass


def tariff_band_for_hour(hour: int) -> dict[str, Any]:
    if hour < 0 or hour > 23:
        raise ValueError("hour must be between 0 and 23")

    rates = NEPRA_TARIFF_SCHEDULE["rates"]
    if 18 <= hour < 22:
        key = "peak"
    elif hour >= 22 or hour < 6:
        key = "off_peak"
    else:
        key = "normal"

    return {"band": key, **rates[key]}


async def fetch_open_meteo_weather(
    latitude: float = KARACHI_LATITUDE,
    longitude: float = KARACHI_LONGITUDE,
    past_days: int = 7,
    forecast_days: int = 1,
) -> dict[str, Any]:
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "hourly": "temperature_2m,relativehumidity_2m,direct_radiation",
        "timezone": KARACHI_TIMEZONE,
        "past_days": past_days,
        "forecast_days": forecast_days,
    }
    data = await fetch_json(OPEN_METEO_URL, params)
    hourly = data.get("hourly", {})

    return {
        "source": "Open-Meteo",
        "location": location_payload(latitude, longitude),
        "hourly_units": data.get("hourly_units", {}),
        "hourly": {
            "time": hourly.get("time", []),
            "temperature_2m": hourly.get("temperature_2m", []),
            "relativehumidity_2m": hourly.get("relativehumidity_2m", []),
            "direct_radiation": hourly.get("direct_radiation", []),
        },
    }


async def fetch_nasa_power_solar(
    latitude: float = KARACHI_LATITUDE,
    longitude: float = KARACHI_LONGITUDE,
    start: str | None = None,
    end: str | None = None,
) -> dict[str, Any]:
    if not start or not end:
        end_date = date.today()
        start_date = end_date - timedelta(days=6)
        start = start_date.strftime("%Y%m%d")
        end = end_date.strftime("%Y%m%d")

    params = {
        "parameters": "ALLSKY_SFC_SW_DWN",
        "community": "RE",
        "longitude": longitude,
        "latitude": latitude,
        "start": start,
        "end": end,
        "format": "JSON",
    }
    data = await fetch_json(NASA_POWER_URL, params)
    values = (
        data.get("properties", {})
        .get("parameter", {})
        .get("ALLSKY_SFC_SW_DWN", {})
    )

    return {
        "source": "NASA POWER",
        "location": location_payload(latitude, longitude),
        "parameter": "ALLSKY_SFC_SW_DWN",
        "unit": "kWh/m^2",
        "start": start,
        "end": end,
        "hourly": values,
    }


async def fetch_karachi_time() -> dict[str, Any]:
    try:
        data = await fetch_json(WORLD_TIME_URL, {}, timeout_seconds=8)
        return {
            "source": "WorldTimeAPI",
            "timezone": data.get("timezone", KARACHI_TIMEZONE),
            "datetime": data.get("datetime"),
            "utc_datetime": data.get("utc_datetime"),
            "utc_offset": data.get("utc_offset"),
            "day_of_week": data.get("day_of_week"),
        }
    except ExternalServiceError:
        now = datetime.now().astimezone()
        return {
            "source": "System clock fallback",
            "timezone": KARACHI_TIMEZONE,
            "datetime": now.isoformat(),
            "utc_datetime": datetime.utcnow().isoformat(),
            "utc_offset": now.strftime("%z"),
            "day_of_week": now.weekday(),
        }


async def fetch_json(url: str, params: dict[str, Any], timeout_seconds: int = 30) -> dict[str, Any]:
    return await asyncio.to_thread(fetch_json_sync, url, params, timeout_seconds)


def fetch_json_sync(url: str, params: dict[str, Any], timeout_seconds: int) -> dict[str, Any]:
    query = urlencode(params)
    request_url = f"{url}?{query}" if query else url
    request = Request(request_url, headers={"Accept": "application/json"})

    try:
        with urlopen(request, timeout=timeout_seconds) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        raise ExternalServiceError(f"Upstream service returned HTTP {exc.code}") from exc
    except URLError as exc:
        raise ExternalServiceError(f"Unable to reach upstream service: {exc.reason}") from exc
    except TimeoutError as exc:
        raise ExternalServiceError("Upstream service timed out") from exc
    except OSError as exc:
        raise ExternalServiceError(f"Upstream service connection failed: {exc}") from exc
    except json.JSONDecodeError as exc:
        raise ExternalServiceError("Upstream service returned invalid JSON") from exc


def location_payload(latitude: float, longitude: float) -> dict[str, Any]:
    return {
        "name": "Karachi",
        "latitude": latitude,
        "longitude": longitude,
        "timezone": KARACHI_TIMEZONE,
    }
