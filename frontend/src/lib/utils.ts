import { format, isValid, parseISO } from "date-fns";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import {
  ACCEPTED_UPLOAD_EXTENSIONS,
  MAX_UPLOAD_SIZE_BYTES,
} from "@/lib/constants";
import type {
  AlertSeverity,
  AlertType,
  ComfortStatus,
  ScenarioStatus,
} from "@/lib/types";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  return value.toLocaleString("en-PK", {
    maximumFractionDigits,
  });
}

export function formatDecimal(value: number, digits = 2): string {
  return value.toLocaleString("en-PK", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatCurrency(value: number): string {
  return `PKR ${value.toLocaleString("en-PK", {
    maximumFractionDigits: 0,
  })}`;
}

export function formatPercent(value: number, digits = 0): string {
  return `${value.toLocaleString("en-PK", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

export function formatKilowattHours(value: number): string {
  return `${formatDecimal(value, 2)} kWh`;
}

export function formatKilograms(value: number): string {
  return `${formatDecimal(value, 2)} kg`;
}

export function formatTimestamp(value: string): string {
  const parsed = parseISO(value);

  if (!isValid(parsed)) {
    return value;
  }

  return format(parsed, "MMM d, yyyy h:mm a");
}

export function formatHour(hour: number): string {
  const normalizedHour = Math.max(0, Math.min(23, hour));
  const suffix = normalizedHour >= 12 ? "PM" : "AM";
  const displayHour = normalizedHour % 12 === 0 ? 12 : normalizedHour % 12;

  return `${displayHour} ${suffix}`;
}

export function getFileExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");

  if (dotIndex === -1) {
    return "";
  }

  return fileName.slice(dotIndex).toLowerCase();
}

export function validateUploadFile(file: File): string | null {
  const extension = getFileExtension(file.name);

  if (!ACCEPTED_UPLOAD_EXTENSIONS.includes(extension as never)) {
    return "Only .xlsx, .xls, and .csv files are supported.";
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return "File size must be 50MB or smaller.";
  }

  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB"] as const;
  const unitIndex = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const size = bytes / 1024 ** unitIndex;

  return `${formatDecimal(size, unitIndex === 0 ? 0 : 2)} ${units[unitIndex]}`;
}

export function getComfortStatusClass(status: ComfortStatus): string {
  const classes: Record<ComfortStatus, string> = {
    Safe: "border-green-200 bg-green-50 text-green-700",
    Warning: "border-amber-200 bg-amber-50 text-amber-700",
    Unsafe: "border-red-200 bg-red-50 text-red-700",
  };

  return classes[status];
}

export function getScenarioStatusClass(status: ScenarioStatus): string {
  const classes: Record<ScenarioStatus, string> = {
    pending: "border-slate-200 bg-slate-50 text-slate-700",
    processing: "border-blue-200 bg-blue-50 text-blue-700",
    complete: "border-green-200 bg-green-50 text-green-700",
    error: "border-red-200 bg-red-50 text-red-700",
  };

  return classes[status];
}

export function getAlertSeverityClass(severity: AlertSeverity): string {
  const classes: Record<AlertSeverity, string> = {
    critical: "border-red-200 bg-red-50 text-red-700",
    warning: "border-amber-200 bg-amber-50 text-amber-700",
    info: "border-blue-200 bg-blue-50 text-blue-700",
    success: "border-green-200 bg-green-50 text-green-700",
  };

  return classes[severity];
}

export function getAlertBorderClass(type: AlertType): string {
  const classes: Record<AlertType, string> = {
    HEAT_RISK: "border-l-red-600",
    GRID_OUTAGE: "border-l-blue-600",
    LOW_BATTERY: "border-l-amber-500",
    BATTERY_DISCHARGE: "border-l-amber-500",
    BUDGET_LIMIT: "border-l-orange-500",
    DEMAND_LIMIT: "border-l-orange-500",
    INSUFFICIENT_CAPACITY: "border-l-red-600",
    MISSING_DATA: "border-l-slate-500",
    SOLAR_AVAILABLE: "border-l-green-600",
    BUDGET_WARNING: "border-l-orange-500",
  };

  return classes[type];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function calculatePercentChange(
  baseline: number,
  optimized: number,
): number {
  if (baseline === 0) {
    return 0;
  }

  return ((optimized - baseline) / baseline) * 100;
}

export function paginate<T>(items: T[], page: number, pageSize: number): T[] {
  const start = Math.max(0, page - 1) * pageSize;

  return items.slice(start, start + pageSize);
}

export function getPageCount(totalItems: number, pageSize: number): number {
  return Math.max(1, Math.ceil(totalItems / pageSize));
}

export function sortByKey<T>(
  items: T[],
  key: keyof T,
  direction: "asc" | "desc",
): T[] {
  return [...items].sort((first, second) => {
    const firstValue = first[key];
    const secondValue = second[key];

    if (firstValue === secondValue) {
      return 0;
    }

    const comparison = firstValue > secondValue ? 1 : -1;

    return direction === "asc" ? comparison : -comparison;
  });
}

export function includesSearch(value: unknown, searchTerm: string): boolean {
  return String(value).toLowerCase().includes(searchTerm.toLowerCase().trim());
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.click();

  URL.revokeObjectURL(objectUrl);
}
