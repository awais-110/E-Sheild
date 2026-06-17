import {
  Bell,
  FileDown,
  LayoutDashboard,
  Settings,
  Upload,
  Zap,
} from "lucide-react";

import type { AlertType, OptimizationPriority, ReasonCode } from "@/lib/types";

export const APP_NAME = "E-SHIELD";

export const APP_TAGLINE = "Smart Energy Protection";

export const APP_FOOTER =
  "E-SHIELD © 2026 | CoolShift Rapid Forge | SDG 7 + SDG 13";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export const KARACHI_LOCATION = {
  name: "Karachi",
  latitude: 24.8607,
  longitude: 67.0011,
  timezone: "Asia/Karachi",
} as const;

export const NEPRA_TARIFF_SCHEDULE = {
  currency: "PKR",
  unit: "kWh",
  timezone: KARACHI_LOCATION.timezone,
  rates: {
    peak: {
      label: "Peak",
      startHour: 18,
      endHour: 22,
      tariffPkrKwh: 65,
    },
    offPeak: {
      label: "Off-Peak",
      startHour: 22,
      endHour: 6,
      tariffPkrKwh: 42,
    },
    normal: {
      label: "Normal",
      startHour: 6,
      endHour: 18,
      tariffPkrKwh: 52,
    },
  },
} as const;

export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024;

export const ACCEPTED_UPLOAD_EXTENSIONS = [".xlsx", ".xls", ".csv"] as const;

export const SIDEBAR_WIDTH_PX = 240;

export const NAVBAR_HEIGHT_PX = 64;

export const NAVIGATION_ITEMS = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Upload Data",
    href: "/upload",
    icon: Upload,
  },
  {
    label: "Optimizer",
    href: "/optimizer",
    icon: Zap,
  },
  {
    label: "Results",
    href: "/results",
    icon: FileDown,
  },
  {
    label: "Alerts",
    href: "/alerts",
    icon: Bell,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
  },
] as const;

export const BRAND_COLORS = {
  primary: "#0F6CBD",
  primaryDark: "#0c5a9e",
  secondary: "#107C41",
  accent: "#F7630C",
  background: "#F5F5F5",
  surface: "#FFFFFF",
  border: "#E0E0E0",
  textPrimary: "#1A1A1A",
  textSecondary: "#616161",
  success: "#107C41",
  warning: "#F7A827",
  danger: "#D13438",
  info: "#0F6CBD",
} as const;

export const CHART_COLORS = {
  baseline: "#8A8A8A",
  optimized: BRAND_COLORS.primary,
  solar: "#F7A827",
  battery: BRAND_COLORS.secondary,
  grid: BRAND_COLORS.primary,
  danger: BRAND_COLORS.danger,
  warning: BRAND_COLORS.warning,
  safe: BRAND_COLORS.success,
} as const;

export const DEFAULT_SCENARIO_ID = "PUB-A";

export const SCENARIO_TABS = ["PUB-A", "PUB-B", "PUB-C", "Custom"] as const;

export const OPTIMIZER_DEFAULTS = {
  comfort_min_c: 22,
  comfort_max_c: 26,
  peak_tariff_hours: [18, 19, 20, 21],
  battery_reserve_pct: 20,
  priority: "balanced" satisfies OptimizationPriority,
} as const;

export const OPTIMIZER_BOUNDS = {
  comfortMin: {
    min: 18,
    max: 26,
  },
  comfortMax: {
    min: 24,
    max: 32,
  },
  batteryReservePct: {
    min: 0,
    max: 50,
  },
  hour: {
    min: 0,
    max: 23,
  },
} as const;

export const PRIORITY_LABELS: Record<OptimizationPriority, string> = {
  cost: "Cost",
  comfort: "Comfort",
  balanced: "Balanced",
};

export const REASON_CODE_LABELS: Record<ReasonCode, string> = {
  HEAT_RISK: "Heat Risk",
  COMFORT_REQUIRED: "Comfort Required",
  SOLAR_AVAILABLE: "Solar Available",
  BATTERY_CHARGE: "Battery Charge",
  BATTERY_DISCHARGE: "Battery Discharge",
  PEAK_TARIFF: "Peak Tariff",
  GRID_OUTAGE: "Grid Outage",
  PRE_COOL: "Pre-Cool",
  VENTILATION_WINDOW: "Ventilation Window",
  UNOCCUPIED: "Unoccupied",
  BUDGET_LIMIT: "Budget Limit",
  DEMAND_LIMIT: "Demand Limit",
  INSUFFICIENT_CAPACITY: "Insufficient Capacity",
  MISSING_DATA: "Missing Data",
};

export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  HEAT_RISK: "Heat Risk",
  GRID_OUTAGE: "Grid Outage",
  LOW_BATTERY: "Low Battery",
  BATTERY_DISCHARGE: "Low Battery",
  BUDGET_LIMIT: "Budget",
  DEMAND_LIMIT: "Demand",
  INSUFFICIENT_CAPACITY: "Comfort",
  MISSING_DATA: "Missing Data",
  SOLAR_AVAILABLE: "Solar",
  BUDGET_WARNING: "Budget",
};

export const ALERT_FILTERS = [
  "All",
  "Heat Risk",
  "Grid Outage",
  "Low Battery",
  "Budget",
  "Comfort",
  "Missing Data",
  "Solar",
  "Demand",
] as const;

export const OUTPUT_PAGE_SIZE = 25;

export const DASHBOARD_TIMELINE_HEIGHT = 320;

export const SECONDARY_CHART_HEIGHT = 280;

export const DATA_REFRESH_INTERVAL_MS = 60_000;
