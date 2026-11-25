import type { CurrencyCode } from "../types/market";

export type FxRates = Record<CurrencyCode, number>; // Relative to USD = 1

export const DEFAULT_FX_RATES: FxRates = {
  USD: 1,
  INR: 84.4,
  EUR: 0.92,
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: "$",
  INR: "₹",
  EUR: "€",
};

export function convertAmount(
  amount: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: FxRates = DEFAULT_FX_RATES
): number {
  if (!Number.isFinite(amount)) return 0;
  if (fromCurrency === toCurrency) return amount;
  const fromRate = rates[fromCurrency] || 1;
  const toRate = rates[toCurrency] || 1;
  const inUsd = amount / fromRate;
  return inUsd * toRate;
}

export function formatMoney(
  amount: number,
  fromCurrency: CurrencyCode,
  displayCurrency: CurrencyCode,
  rates: FxRates = DEFAULT_FX_RATES,
  options?: { compact?: boolean; decimals?: number; showSign?: boolean }
): string {
  const converted = convertAmount(amount, fromCurrency, displayCurrency, rates);
  const symbol = CURRENCY_SYMBOLS[displayCurrency];
  const sign = options?.showSign ? (converted > 0 ? "+" : converted < 0 ? "-" : "") : converted < 0 ? "-" : "";
  const abs = Math.abs(converted);

  if (options?.compact) {
    if (displayCurrency === "INR" && abs >= 1e7) {
      return `${sign}${symbol}${(abs / 1e7).toFixed(2)} Cr`;
    }
    if (abs >= 1e12) return `${sign}${symbol}${(abs / 1e12).toFixed(2)}T`;
    if (abs >= 1e9) return `${sign}${symbol}${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}${symbol}${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}${symbol}${(abs / 1e3).toFixed(1)}K`;
  }

  const decimals = options?.decimals ?? (abs >= 1000 ? 2 : 2);
  const formatted = abs.toLocaleString(displayCurrency === "INR" ? "en-IN" : "en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return `${sign}${symbol}${formatted}`;
}

export function formatPercent(val: number, showPlus = true): string {
  if (!Number.isFinite(val)) return "0.00%";
  const sign = val > 0 && showPlus ? "+" : "";
  return `${sign}${val.toFixed(2)}%`;
}
