import type { CurrencyCode, Timeframe } from "../types/market";

export type TimeFormatMode = "12h" | "24h";

export interface TimezoneOption {
  id: string;
  label: string;
  shortLabel: string;
  defaultCurrency: CurrencyCode;
}

export const TIMEZONE_OPTIONS: TimezoneOption[] = [
  { id: "Asia/Kolkata", label: "India Standard Time (Asia/Kolkata)", shortLabel: "IST", defaultCurrency: "INR" },
  { id: "America/New_York", label: "US Eastern Time (America/New_York)", shortLabel: "ET", defaultCurrency: "USD" },
  { id: "America/Los_Angeles", label: "US Pacific Time (America/Los_Angeles)", shortLabel: "PT", defaultCurrency: "USD" },
  { id: "Europe/London", label: "United Kingdom (Europe/London)", shortLabel: "GMT/BST", defaultCurrency: "EUR" },
  { id: "Europe/Berlin", label: "Central European (Europe/Berlin)", shortLabel: "CET", defaultCurrency: "EUR" },
  { id: "Asia/Singapore", label: "Singapore Time (Asia/Singapore)", shortLabel: "SGT", defaultCurrency: "USD" },
  { id: "Asia/Tokyo", label: "Japan Standard Time (Asia/Tokyo)", shortLabel: "JST", defaultCurrency: "USD" },
  { id: "UTC", label: "Coordinated Universal Time (UTC)", shortLabel: "UTC", defaultCurrency: "USD" },
];

const EUROZONE_PREFIXES = [
  "Europe/Berlin",
  "Europe/Paris",
  "Europe/Rome",
  "Europe/Madrid",
  "Europe/Amsterdam",
  "Europe/Brussels",
  "Europe/Vienna",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Europe/Helsinki",
  "Europe/Athens",
];

export function detectUserRegion(): {
  timezone: string;
  locale: string;
  currency: CurrencyCode;
  timeFormat: TimeFormatMode;
} {
  let timezone = "America/New_York";
  let locale = "en-US";
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions();
    if (resolved.timeZone) {
      timezone = resolved.timeZone === "Asia/Calcutta" ? "Asia/Kolkata" : resolved.timeZone;
    }
    if (typeof navigator !== "undefined" && navigator.language) {
      locale = navigator.language;
    } else if (resolved.locale) {
      locale = resolved.locale;
    }
  } catch {
    // Keep safe defaults
  }

  let currency: CurrencyCode = "USD";
  let timeFormat: TimeFormatMode = "12h";

  if (timezone === "Asia/Kolkata" || locale.toLowerCase().endsWith("-in")) {
    currency = "INR";
    timeFormat = "12h";
  } else if (EUROZONE_PREFIXES.some((p) => timezone.startsWith(p))) {
    currency = "EUR";
    timeFormat = "24h";
  } else if (timezone.startsWith("Europe/")) {
    timeFormat = "24h";
  }

  return { timezone, locale, currency, timeFormat };
}

export function getShortTimezoneLabel(timezone: string, date: Date = new Date()): string {
  if (timezone === "Asia/Kolkata" || timezone === "Asia/Calcutta") return "IST";
  if (timezone === "UTC") return "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      timeZoneName: "short",
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === "timeZoneName")?.value;
    if (tzPart) return tzPart;
  } catch {
    // fallback
  }
  return TIMEZONE_OPTIONS.find((t) => t.id === timezone)?.shortLabel || timezone;
}

export function formatClockInTz(
  date: Date,
  timezone: string,
  timeFormat: TimeFormatMode = "12h"
): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: timeFormat === "12h",
    }).format(date);
    return `${formatted} ${getShortTimezoneLabel(timezone, date)}`;
  } catch {
    return date.toLocaleTimeString();
  }
}

export function formatDateTimeInTz(
  isoOrTs: string | number | Date,
  timezone: string,
  timeFormat: TimeFormatMode = "12h",
  includeTz = true
): string {
  const dt = isoOrTs instanceof Date ? isoOrTs : new Date(isoOrTs);
  if (Number.isNaN(dt.getTime())) return String(isoOrTs);
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: timeFormat === "12h",
    }).format(dt);
    return includeTz ? `${formatted} ${getShortTimezoneLabel(timezone, dt)}` : formatted;
  } catch {
    return dt.toLocaleString();
  }
}

export function formatDateInTz(
  isoOrTs: string | number | Date,
  timezone: string,
  withYear = false
): string {
  const dt = isoOrTs instanceof Date ? isoOrTs : new Date(isoOrTs);
  if (Number.isNaN(dt.getTime())) return String(isoOrTs);
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      month: "short",
      day: "numeric",
      year: withYear ? "2-digit" : undefined,
    }).format(dt);
  } catch {
    return dt.toLocaleDateString();
  }
}

export function formatChartAxisTime(
  timestamp: number,
  range: Timeframe,
  timezone: string,
  timeFormat: TimeFormatMode = "12h"
): string {
  const dt = new Date(timestamp);
  if (Number.isNaN(dt.getTime())) return "";
  try {
    if (range === "1D") {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "2-digit",
        minute: "2-digit",
        hour12: timeFormat === "12h",
      }).format(dt);
    }
    if (range === "1W") {
      const dateStr = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        month: "short",
        day: "numeric",
      }).format(dt);
      const timeStr = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "numeric",
        hour12: timeFormat === "12h",
      }).format(dt);
      return `${dateStr} ${timeStr}`;
    }
    return new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      month: "short",
      day: "numeric",
      year: range === "3Y" || range === "5Y" || range === "MAX" ? "2-digit" : undefined,
    }).format(dt);
  } catch {
    return dt.toLocaleDateString();
  }
}
