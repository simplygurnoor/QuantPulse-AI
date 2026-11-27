import type {
  CurrencyCode,
  PortfolioHolding,
  PriceAlertRule,
  SavedChartLayout,
  TradeRecord,
  UserProfile,
} from "../types/market";

/**
 * Neutralize spreadsheet formula injection and apply RFC-4180 CSV quoting.
 */
function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportPortfolioAndTradesCsv(
  profile: UserProfile,
  holdings: PortfolioHolding[],
  trades: TradeRecord[]
): void {
  const lines: string[] = [];
  lines.push(["Section", "Timestamp / Added", "Ticker", "Side / Status", "Shares", "Price (Native)", "Total / Cost (Native)", "Order Type", "Realized P&L (Native)"].map(escapeCsvCell).join(","));

  for (const h of holdings) {
    lines.push(
      [
        "HOLDING",
        h.addedAt,
        h.symbol,
        "OPEN",
        h.shares,
        h.avgBuyPriceNative.toFixed(2),
        (h.shares * h.avgBuyPriceNative).toFixed(2),
        "Position",
        "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  for (const t of trades) {
    lines.push(
      [
        "TRADE",
        t.timestamp,
        t.symbol,
        t.side,
        t.shares,
        t.priceNative.toFixed(2),
        t.totalNative.toFixed(2),
        t.orderType,
        t.realizedPnlNative !== undefined ? t.realizedPnlNative.toFixed(2) : "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const safeUid = profile.uid.replace(/[^A-Za-z0-9\-]/g, "");
  triggerFileDownload(lines.join("\n"), `quantpulse_${safeUid}_portfolio_trades_${stamp}.csv`, "text/csv;charset=utf-8");
}

export function exportAccountBackupJson(payload: {
  exportedAt: string;
  profile: UserProfile;
  currency: CurrencyCode;
  timezone: string;
  watchlist: string[];
  portfolio: PortfolioHolding[];
  trades: TradeRecord[];
  priceAlerts: PriceAlertRule[];
  savedLayouts: SavedChartLayout[];
}): void {
  const stamp = new Date().toISOString().slice(0, 10);
  const safeUid = payload.profile.uid.replace(/[^A-Za-z0-9\-]/g, "");
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    `quantpulse_${safeUid}_backup_${stamp}.json`,
    "application/json;charset=utf-8"
  );
}
