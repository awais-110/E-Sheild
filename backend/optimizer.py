from typing import Any

import pandas as pd

from models import OptimizeRequest


class CoolShiftOptimizer:
    def __init__(
        self,
        df: pd.DataFrame,
        scenario: dict[str, Any],
        config: OptimizeRequest,
    ):
        self.df = df.copy()
        self.scenario = scenario
        self.config = config
        self.results: list[dict[str, Any]] = []
        self.alerts: list[dict[str, Any]] = []
        self.battery_soc = float(scenario.get("battery_capacity_kwh", 0) or 0) * 0.5

    def run(self) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
        self._validate_inputs()
        self._normalize_inputs()
        self._compute_baseline()
        self._run_optimization_loop()
        self._compute_energy_balance()
        self._generate_alerts()
        return pd.DataFrame(self.results), self.alerts

    def _validate_inputs(self) -> None:
        required = [
            "timestamp_local",
            "outdoor_temp_c",
            "grid_available",
            "tariff_pkr_kwh",
        ]
        for column in required:
            if column not in self.df.columns:
                raise ValueError(f"Missing required column: {column}")

        if self.config.comfort_min_c > self.config.comfort_max_c:
            raise ValueError("comfort_min_c cannot exceed comfort_max_c")

    def _normalize_inputs(self) -> None:
        defaults: dict[str, float | int] = {
            "humidity_pct": 50.0,
            "solar_irradiance_wm2": 0.0,
            "occupancy": 1,
        }
        for column, default in defaults.items():
            if column not in self.df.columns:
                self.df[column] = default

        numeric_columns = [
            "outdoor_temp_c",
            "humidity_pct",
            "grid_available",
            "solar_irradiance_wm2",
            "tariff_pkr_kwh",
            "occupancy",
        ]
        for column in numeric_columns:
            self.df[column] = pd.to_numeric(self.df[column], errors="coerce")

        self.df["outdoor_temp_c"] = self.df["outdoor_temp_c"].fillna(30.0)
        self.df["humidity_pct"] = self.df["humidity_pct"].fillna(50.0)
        self.df["grid_available"] = self.df["grid_available"].fillna(1).astype(int)
        self.df["solar_irradiance_wm2"] = self.df["solar_irradiance_wm2"].fillna(0.0)
        self.df["tariff_pkr_kwh"] = self.df["tariff_pkr_kwh"].fillna(52.0)
        self.df["occupancy"] = self.df["occupancy"].fillna(1).astype(int)
        self.df = self.df.reset_index(drop=True)

    def _compute_baseline(self) -> None:
        ac_power = float(self.scenario.get("ac_power_kw", 1.5) or 1.5)
        max_units = int(self.scenario.get("max_ac_units", 2) or 2)
        self.df["baseline_energy_kwh"] = ac_power * max_units * 0.25
        self.df["baseline_cost_pkr"] = (
            self.df["baseline_energy_kwh"] * self.df["tariff_pkr_kwh"]
        )

    def _run_optimization_loop(self) -> None:
        for index, row in self.df.iterrows():
            result = self._optimize_interval(int(index), row)
            self.results.append(result)

            self.battery_soc += result["battery_charged_kwh"]
            self.battery_soc -= result["battery_discharged_kwh"]
            self.battery_soc = max(
                0.0,
                min(
                    self.battery_soc,
                    float(self.scenario.get("battery_capacity_kwh", 0) or 0),
                ),
            )

    def _optimize_interval(self, index: int, row: pd.Series) -> dict[str, Any]:
        ac_power_kw = float(self.scenario.get("ac_power_kw", 1.5) or 1.5)
        max_units = int(self.scenario.get("max_ac_units", 2) or 2)
        battery_capacity = float(self.scenario.get("battery_capacity_kwh", 0) or 0)
        battery_reserve = battery_capacity * (self.config.battery_reserve_pct / 100)
        solar_capacity_kw = float(self.scenario.get("solar_capacity_kw", 0) or 0)

        timestamp = pd.to_datetime(row["timestamp_local"])
        hour = int(timestamp.hour)
        outdoor_temp = float(row["outdoor_temp_c"])
        indoor_temp = self._estimate_indoor_temp(outdoor_temp, hour)
        heat_risk = indoor_temp > self.config.comfort_max_c
        peak_hour = hour in self.config.peak_tariff_hours
        grid_on = int(row.get("grid_available", 1) or 1) == 1

        irradiance = float(row.get("solar_irradiance_wm2", 0) or 0)
        solar_gen_kwh = min(
            solar_capacity_kw * (irradiance / 1000) * 0.25 * 0.85,
            solar_capacity_kw * 0.25,
        )
        has_solar = bool(self.scenario.get("has_solar", False))
        solar_available_kwh = solar_gen_kwh if has_solar else 0.0

        if not grid_on and self.battery_soc <= battery_reserve:
            ac_units = 0
            reason = "GRID_OUTAGE"
            explanation = "Grid unavailable and battery reserve reached. AC off."
        elif heat_risk:
            ac_units = max_units
            reason = "HEAT_RISK"
            explanation = (
                f"Indoor temp {indoor_temp:.1f}°C exceeds comfort max. Full cooling."
            )
        elif peak_hour and self.config.priority in ["cost", "balanced"] and not heat_risk:
            ac_units = max(0, max_units - 1)
            reason = "PEAK_TARIFF"
            explanation = "Peak tariff hour. Reduced AC to save cost."
        elif solar_available_kwh > 0.3 and self.config.priority != "cost":
            ac_units = max_units
            reason = "SOLAR_AVAILABLE"
            explanation = "Free solar energy available. Running full AC."
        elif indoor_temp < self.config.comfort_min_c:
            ac_units = 0
            reason = "VENTILATION_WINDOW"
            explanation = "Outdoor and indoor conditions permit low-energy ventilation."
        else:
            ac_units = min(1, max_units)
            reason = "COMFORT_REQUIRED"
            explanation = "Occupied period requires active comfort control."

        setpoint = (
            self.config.comfort_min_c
            if heat_risk
            else max(self.config.comfort_min_c, self.config.comfort_max_c - 1)
        )

        cooling_load = ac_units * ac_power_kw * 0.25
        solar_used = min(solar_available_kwh, cooling_load)
        remaining_load = max(0.0, cooling_load - solar_used)

        has_battery = bool(self.scenario.get("has_battery", False))
        battery_discharged = 0.0
        battery_charged = 0.0

        if has_battery:
            if remaining_load > 0 and self.battery_soc > battery_reserve:
                battery_discharged = min(remaining_load, self.battery_soc - battery_reserve)
                remaining_load -= battery_discharged
            elif solar_available_kwh > cooling_load and self.battery_soc < battery_capacity:
                excess_solar = solar_available_kwh - cooling_load
                battery_charged = min(excess_solar, battery_capacity - self.battery_soc)

        grid_energy = max(0.0, remaining_load) if grid_on else 0.0
        tariff = float(row.get("tariff_pkr_kwh", 52.0) or 52.0)
        cost = grid_energy * tariff
        co2 = grid_energy * 0.46

        if self.config.comfort_min_c <= indoor_temp <= self.config.comfort_max_c:
            comfort = "Safe"
        elif abs(indoor_temp - self.config.comfort_max_c) <= 2:
            comfort = "Warning"
        else:
            comfort = "Unsafe"

        baseline_energy = float(row.get("baseline_energy_kwh", cooling_load * 1.3) or 0)
        baseline_cost = float(row.get("baseline_cost_pkr", baseline_energy * tariff) or 0)

        return {
            "timestamp_local": str(row["timestamp_local"]),
            "scenario_id": str(self.scenario.get("id", "")),
            "interval_index": index,
            "recommended_ac_units_on": int(ac_units),
            "recommended_ac_setpoint_c": round(float(setpoint), 2),
            "grid_energy_kwh": round(float(grid_energy), 4),
            "solar_energy_used_kwh": round(float(solar_used), 4),
            "battery_soc_kwh": round(float(self.battery_soc), 4),
            "battery_charged_kwh": round(float(battery_charged), 4),
            "battery_discharged_kwh": round(float(battery_discharged), 4),
            "total_cooling_load_kwh": round(float(cooling_load), 4),
            "comfort_status": comfort,
            "estimated_indoor_temp_c": round(float(indoor_temp), 2),
            "interval_cost_pkr": round(float(cost), 2),
            "co2_emissions_kg": round(float(co2), 4),
            "reason_code": reason,
            "explanation": explanation,
            "baseline_energy_kwh": round(float(baseline_energy), 4),
            "baseline_cost_pkr": round(float(baseline_cost), 2),
            "energy_saving_kwh": round(float(baseline_energy - cooling_load), 4),
            "cost_saving_pkr": round(float(baseline_cost - cost), 2),
        }

    def _estimate_indoor_temp(self, outdoor_temp: float, hour: int) -> float:
        solar_gain = max(0.0, (outdoor_temp - 20) * 0.4 * (1 - abs(hour - 14) / 14))
        base_indoor = outdoor_temp * 0.6 + 18 * 0.4 + solar_gain
        return round(base_indoor, 2)

    def _compute_energy_balance(self) -> None:
        df = pd.DataFrame(self.results)
        if df.empty:
            return

        total_supply = (
            df["grid_energy_kwh"]
            + df["solar_energy_used_kwh"]
            + df["battery_discharged_kwh"]
        )
        total_demand = df["total_cooling_load_kwh"]
        unmet_outage = df.loc[df["reason_code"] == "GRID_OUTAGE", "total_cooling_load_kwh"]
        imbalance = abs((total_supply - total_demand).sum() + unmet_outage.sum())

        if imbalance > 1.0:
            raise ValueError(
                f"Energy balance violated: {imbalance:.2f} kWh discrepancy"
            )

    def _generate_alerts(self) -> None:
        df = pd.DataFrame(self.results)
        if df.empty:
            return

        scenario_id = str(self.scenario.get("id", ""))

        heat = df[df["comfort_status"] == "Unsafe"]
        if len(heat) > 0:
            self.alerts.append(
                {
                    "id": f"ALT-HEAT-{scenario_id}",
                    "scenario_id": scenario_id,
                    "severity": "critical",
                    "alert_type": "HEAT_RISK",
                    "message": (
                        f"{len(heat)} intervals with unsafe indoor temperature detected"
                    ),
                    "timestamp_local": str(heat.iloc[0]["timestamp_local"]),
                    "reason_code": "HEAT_RISK",
                    "recommended_action": (
                        "Increase AC units or lower setpoint during peak heat hours"
                    ),
                }
            )

        if self.scenario.get("has_battery"):
            low_threshold = float(self.scenario.get("battery_capacity_kwh", 0) or 0) * 0.15
            low_battery = df[df["battery_soc_kwh"] < low_threshold]
            if len(low_battery) > 0:
                self.alerts.append(
                    {
                        "id": f"ALT-BAT-{scenario_id}",
                        "scenario_id": scenario_id,
                        "severity": "warning",
                        "alert_type": "LOW_BATTERY",
                        "message": f"Battery critically low in {len(low_battery)} intervals",
                        "timestamp_local": str(low_battery.iloc[0]["timestamp_local"]),
                        "reason_code": "BATTERY_DISCHARGE",
                        "recommended_action": (
                            "Increase battery reserve % or reduce AC load at night"
                        ),
                    }
                )

        outage = df[df["reason_code"] == "GRID_OUTAGE"]
        if len(outage) > 0:
            self.alerts.append(
                {
                    "id": f"ALT-OUT-{scenario_id}",
                    "scenario_id": scenario_id,
                    "severity": "warning",
                    "alert_type": "GRID_OUTAGE",
                    "message": f"Grid outage detected in {len(outage)} intervals",
                    "timestamp_local": str(outage.iloc[0]["timestamp_local"]),
                    "reason_code": "GRID_OUTAGE",
                    "recommended_action": (
                        "Ensure battery is charged before typical outage hours"
                    ),
                }
            )

        solar = df[df["reason_code"] == "SOLAR_AVAILABLE"]
        if len(solar) > 5:
            self.alerts.append(
                {
                    "id": f"ALT-SOL-{scenario_id}",
                    "scenario_id": scenario_id,
                    "severity": "success",
                    "alert_type": "SOLAR_AVAILABLE",
                    "message": (
                        f"Solar energy utilized in {len(solar)} intervals - great savings!"
                    ),
                    "timestamp_local": str(solar.iloc[0]["timestamp_local"]),
                    "reason_code": "SOLAR_AVAILABLE",
                    "recommended_action": (
                        "Consider increasing solar panel capacity for more savings"
                    ),
                }
            )
