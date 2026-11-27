import { getShortTimezoneLabel, type TimeFormatMode } from "./localization";

export type ExchangeGroup = "NSE/BSE" | "NYSE/NASDAQ";

export interface MarketSessionStatus {
  exchangeGroup: ExchangeGroup;
  exchangeTimezone: string;
  isOpen: boolean;
  statusLabel: string;
  countdownLabel: string;
  hoursInUserTz: string;
  nextEventBanner: string;
}

interface TzClockParts {
  weekday: number; // 0 = Sun .. 6 = Sat
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getClockPartsInTz(date: Date, tz: string): TzClockParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const getVal = (type: string) => parts.find((p) => p.type === type)?.value || "0";
  const rawHour = parseInt(getVal("hour"), 10);
  return {
    weekday: WEEKDAY_MAP[getVal("weekday")] ?? 1,
    year: parseInt(getVal("year"), 10),
    month: parseInt(getVal("month"), 10),
    day: parseInt(getVal("day"), 10),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: parseInt(getVal("minute"), 10),
  };
}

/**
 * Convert an exchange wall-clock time (e.g. 09:30 in America/New_York) on today's date
 * into the user's local timezone string for display.
 */
function formatExchangeSessionInUserTz(
  exchangeTz: string,
  openMin: number,
  closeMin: number,
  userTz: string,
  timeFormat: TimeFormatMode,
  now: Date
): string {
  try {
    // Determine offset difference between exchangeTz and UTC at `now`
    const exParts = getClockPartsInTz(now, exchangeTz);
    const utcNowMs = now.getTime();
    const exAsUtcMs = Date.UTC(exParts.year, exParts.month - 1, exParts.day, exParts.hour, exParts.minute);
    const exOffsetMs = exAsUtcMs - utcNowMs;

    const openUtc = new Date(
      Date.UTC(exParts.year, exParts.month - 1, exParts.day, Math.floor(openMin / 60), openMin % 60) -
        exOffsetMs
    );
    const closeUtc = new Date(
      Date.UTC(exParts.year, exParts.month - 1, exParts.day, Math.floor(closeMin / 60), closeMin % 60) -
        exOffsetMs
    );

    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: userTz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: timeFormat === "12h",
    });

    const tzShort = getShortTimezoneLabel(userTz, now);
    return `${fmt.format(openUtc)} – ${fmt.format(closeUtc)} ${tzShort}`;
  } catch {
    return exchangeTz === "Asia/Kolkata" ? "09:15 – 15:30 IST" : "09:30 – 16:00 ET";
  }
}

function formatDuration(totalMinutes: number): string {
  const safe = Math.max(1, Math.round(totalMinutes));
  const days = Math.floor(safe / (60 * 24));
  const hours = Math.floor((safe % (60 * 24)) / 60);
  const mins = safe % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function getExchangeGroupForSymbol(symbol: string): ExchangeGroup {
  const upper = symbol.trim().toUpperCase();
  return upper.endsWith(".NS") || upper.endsWith(".BO") ? "NSE/BSE" : "NYSE/NASDAQ";
}

export function getPrimaryExchangeForTimezone(timezone: string): ExchangeGroup {
  return timezone === "Asia/Kolkata" || timezone === "Asia/Calcutta" ? "NSE/BSE" : "NYSE/NASDAQ";
}

export function getMarketSessionStatus(
  exchangeGroup: ExchangeGroup,
  userTimezone: string,
  timeFormat: TimeFormatMode = "12h",
  now: Date = new Date()
): MarketSessionStatus {
  const isIndia = exchangeGroup === "NSE/BSE";
  const exchangeTimezone = isIndia ? "Asia/Kolkata" : "America/New_York";
  const openMinute = isIndia ? 9 * 60 + 15 : 9 * 60 + 30; // 09:15 IST / 09:30 ET
  const closeMinute = isIndia ? 15 * 60 + 30 : 16 * 60; // 15:30 IST / 16:00 ET

  const parts = getClockPartsInTz(now, exchangeTimezone);
  const currentMinute = parts.hour * 60 + parts.minute;
  const isWeekday = parts.weekday >= 1 && parts.weekday <= 5;
  const isOpen = isWeekday && currentMinute >= openMinute && currentMinute < closeMinute;

  const hoursInUserTz = formatExchangeSessionInUserTz(
    exchangeTimezone,
    openMinute,
    closeMinute,
    userTimezone,
    timeFormat,
    now
  );

  if (isOpen) {
    const minsToClose = closeMinute - currentMinute;
    const closeIn = formatDuration(minsToClose);
    return {
      exchangeGroup,
      exchangeTimezone,
      isOpen: true,
      statusLabel: "Market Open • Live",
      countdownLabel: `Closes in ${closeIn}`,
      hoursInUserTz,
      nextEventBanner: `${exchangeGroup} regular session is live (${hoursInUserTz}) · Closes in ${closeIn}. Intraday quotes & AI targets refresh automatically.`,
    };
  }

  // Compute exact minutes until next market open
  let daysUntilOpen = 0;
  if (isWeekday && currentMinute < openMinute) {
    daysUntilOpen = 0;
  } else if (parts.weekday === 5) {
    // Friday after close -> Monday
    daysUntilOpen = 3;
  } else if (parts.weekday === 6) {
    // Saturday -> Monday
    daysUntilOpen = 2;
  } else if (parts.weekday === 0) {
    // Sunday -> Monday
    daysUntilOpen = 1;
  } else {
    // Mon-Thu after close -> next weekday
    daysUntilOpen = 1;
  }

  const minsUntilOpen = daysUntilOpen * 24 * 60 + (openMinute - currentMinute);
  const opensIn = formatDuration(minsUntilOpen);

  return {
    exchangeGroup,
    exchangeTimezone,
    isOpen: false,
    statusLabel: `Market Closed • Opens in ${opensIn}`,
    countdownLabel: `Opens in ${opensIn}`,
    hoursInUserTz,
    nextEventBanner: `${exchangeGroup} is currently closed (Regular session: ${hoursInUserTz}) · Opens in ${opensIn}. Showing latest verified closing & after-hours levels.`,
  };
}
