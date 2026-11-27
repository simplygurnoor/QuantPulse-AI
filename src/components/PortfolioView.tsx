import React, { useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  Database,
  Download,
  FileJson,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { convertAmount, CURRENCY_SYMBOLS, formatMoney, formatPercent } from "../lib/currency";
import { exportAccountBackupJson, exportPortfolioAndTradesCsv } from "../lib/exportData";
import { formatDateTimeInTz } from "../lib/localization";
import { CompanyLogo } from "./CompanyLogo";

const DONUT_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#06b6d4", "#ec4899", "#f97316"];

export const PortfolioView: React.FC = () => {
  const {
    portfolio,
    trades,
    executeTrade,
    removeHolding,
    loadDemoPortfolio,
    resetPortfolio,
    profile,
    currency,
    fxRates,
    timezone,
    timeFormat,
    watchlist,
    priceAlerts,
    savedLayouts,
    selectStock,
    getStockMeta,
    getStockSignal,
    showToast,
  } = useApp();

  const [adding, setAdding] = useState(false);
  const [symbolInput, setSymbolInput] = useState("NVDA");
  const [sideInput, setSideInput] = useState<"BUY" | "SELL">("BUY");
  const [sharesInput, setSharesInput] = useState("10");
  const [buyPriceInput, setBuyPriceInput] = useState("");
  const [allocMode, setAllocMode] = useState<"holding" | "sector">("holding");

  const enrichedHoldings = useMemo(() => {
    return portfolio.map((h) => {
      const meta = getStockMeta(h.symbol);
      const signal = getStockSignal(h.symbol, "6M");
      const currentValDisplay = convertAmount(
        meta.basePrice * h.shares,
        meta.nativeCurrency,
        currency,
        fxRates
      );
      const investedValDisplay = convertAmount(
        h.avgBuyPriceNative * h.shares,
        meta.nativeCurrency,
        currency,
        fxRates
      );
      const pnlDisplay = currentValDisplay - investedValDisplay;
      const pnlPct = investedValDisplay > 0 ? (pnlDisplay / investedValDisplay) * 100 : 0;
      const dayChangeDisplay = (currentValDisplay * meta.dayChangePct) / (100 + meta.dayChangePct);

      return {
        holding: h,
        meta,
        signal,
        currentValDisplay,
        investedValDisplay,
        pnlDisplay,
        pnlPct,
        dayChangeDisplay,
      };
    });
  }, [portfolio, getStockMeta, getStockSignal, currency, fxRates]);

  const totals = useMemo(() => {
    const totalValue = enrichedHoldings.reduce((acc, r) => acc + r.currentValDisplay, 0);
    const totalInvested = enrichedHoldings.reduce((acc, r) => acc + r.investedValDisplay, 0);
    const unrealizedPnl = totalValue - totalInvested;
    const realizedPnl = trades.reduce((acc, t) => {
      if (t.realizedPnlNative === undefined) return acc;
      const meta = getStockMeta(t.symbol);
      return acc + convertAmount(t.realizedPnlNative, meta.nativeCurrency, currency, fxRates);
    }, 0);
    const totalPnl = unrealizedPnl + realizedPnl;
    const totalPnlPct = totalInvested > 0 ? (unrealizedPnl / totalInvested) * 100 : 0;
    const dayChange = enrichedHoldings.reduce((acc, r) => acc + r.dayChangeDisplay, 0);
    const dayChangePct =
      totalValue - dayChange > 0 ? (dayChange / (totalValue - dayChange)) * 100 : 0;

    return {
      totalValue,
      totalInvested,
      unrealizedPnl,
      realizedPnl,
      totalPnl,
      totalPnlPct,
      dayChange,
      dayChangePct,
    };
  }, [enrichedHoldings, trades, getStockMeta, currency, fxRates]);

  const allocationData = useMemo(() => {
    if (totals.totalValue <= 0) return [];
    if (allocMode === "holding") {
      return enrichedHoldings
        .map((r) => ({
          name: r.holding.symbol,
          value: Number(r.currentValDisplay.toFixed(2)),
          pct: Number(((r.currentValDisplay / totals.totalValue) * 100).toFixed(1)),
        }))
        .sort((a, b) => b.value - a.value);
    }

    const bySector = new Map<string, number>();
    for (const r of enrichedHoldings) {
      bySector.set(r.meta.sector, (bySector.get(r.meta.sector) ?? 0) + r.currentValDisplay);
    }
    return Array.from(bySector.entries())
      .map(([name, val]) => ({
        name,
        value: Number(val.toFixed(2)),
        pct: Number(((val / totals.totalValue) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.value - a.value);
  }, [enrichedHoldings, allocMode, totals.totalValue]);

  const rebalanceAlerts = useMemo(() => {
    const alerts: Array<{
      severity: "high" | "medium" | "positive";
      title: string;
      detail: string;
      symbol?: string;
    }> = [];
    if (totals.totalValue <= 0) return alerts;

    const sectorWeights = new Map<string, number>();
    for (const r of enrichedHoldings) {
      sectorWeights.set(
        r.meta.sector,
        (sectorWeights.get(r.meta.sector) ?? 0) + (r.currentValDisplay / totals.totalValue) * 100
      );
    }
    for (const [sector, pct] of sectorWeights.entries()) {
      if (pct >= 40) {
        alerts.push({
          severity: "medium",
          title: `Concentration Alert: ${sector} at ${pct.toFixed(1)}%`,
          detail: `Single-sector allocation exceeds 40%. Consider diversifying into uncorrelated sectors.`,
        });
      }
    }

    for (const r of enrichedHoldings) {
      if (r.signal.directionalBias === "Bearish") {
        alerts.push({
          severity: "high",
          title: `${r.holding.symbol} flagged ${r.signal.rating}`,
          detail: `Conviction flipped bearish (${r.signal.convictionScore}/100). Protective stop near ${formatMoney(
            r.signal.stopLoss,
            r.meta.nativeCurrency,
            currency,
            fxRates
          )}.`,
          symbol: r.holding.symbol,
        });
      }
    }

    const topWinner = [...enrichedHoldings].sort((a, b) => b.pnlPct - a.pnlPct)[0];
    if (topWinner && topWinner.pnlPct > 5) {
      alerts.push({
        severity: "positive",
        title: `${topWinner.holding.symbol} leads open positions at ${formatPercent(topWinner.pnlPct)}`,
        detail: `Current rating is ${topWinner.signal.rating} with 30D target at ${formatMoney(
          topWinner.signal.target30d,
          topWinner.meta.nativeCurrency,
          currency,
          fxRates
        )}.`,
        symbol: topWinner.holding.symbol,
      });
    }

    return alerts;
  }, [enrichedHoldings, totals.totalValue, currency, fxRates]);

  const handleLogTradeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const shares = parseFloat(sharesInput);
    const meta = getStockMeta(symbolInput);
    const displayPrice =
      parseFloat(buyPriceInput) ||
      convertAmount(meta.basePrice, meta.nativeCurrency, currency, fxRates);

    if (!Number.isFinite(shares) || shares <= 0 || !Number.isFinite(displayPrice) || displayPrice <= 0) {
      showToast("Please provide valid shares and trade price.");
      return;
    }

    const nativePrice = convertAmount(displayPrice, currency, meta.nativeCurrency, fxRates);
    const ok = executeTrade(
      meta.symbol,
      sideInput,
      shares,
      Number(nativePrice.toFixed(2)),
      "Paper Trade"
    );
    if (ok) {
      setAdding(false);
      setBuyPriceInput("");
    }
  };

  const sym = CURRENCY_SYMBOLS[currency];

  return (
    <div className="space-y-8">
      {/* Portfolio Header reflecting live user avatar, name, and Unique ID */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <img
            src={profile.avatar}
            alt={profile.name}
            referrerPolicy="no-referrer"
            className="w-11 h-11 rounded-full object-cover border qp-border shrink-0"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display font-bold text-2xl tracking-tight qp-text">
                {profile.name}'s Portfolio
              </h1>
              <span className="font-mono text-xs qp-text-muted">· {profile.uid}</span>
            </div>
            <p className="text-sm qp-text-muted mt-0.5">
              Real-time P&L computed strictly from trades you log or simulate — zero mock balances.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              exportPortfolioAndTradesCsv(profile, portfolio, trades);
              showToast("Exported portfolio & trade ledger as CSV");
            }}
            className="h-9 px-3 rounded-lg border qp-border qp-surface hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text-secondary flex items-center gap-1.5 whitespace-nowrap"
            title="Download Portfolio & Trade History as CSV"
          >
            <Download className="w-3.5 h-3.5 qp-bull" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => {
              exportAccountBackupJson({
                exportedAt: new Date().toISOString(),
                profile,
                currency,
                timezone,
                watchlist,
                portfolio,
                trades,
                priceAlerts,
                savedLayouts,
              });
              showToast("Downloaded full account backup JSON");
            }}
            className="h-9 px-3 rounded-lg border qp-border qp-surface hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text-secondary flex items-center gap-1.5 whitespace-nowrap"
            title="Download full JSON backup"
          >
            <FileJson className="w-3.5 h-3.5 qp-blue" />
            Backup JSON
          </button>

          {portfolio.length === 0 ? (
            <button
              type="button"
              onClick={loadDemoPortfolio}
              className="h-9 px-3.5 rounded-lg border qp-border qp-surface hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text-secondary flex items-center gap-1.5 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5 qp-blue" />
              Load Demo Portfolio
            </button>
          ) : (
            <button
              type="button"
              onClick={resetPortfolio}
              className="h-9 px-3 rounded-lg border qp-border qp-surface hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text-muted hover:qp-bear flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset to 0.00
            </button>
          )}

          <button
            type="button"
            onClick={() => setAdding(!adding)}
            className="h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
          >
            <Plus className="w-4 h-4" />
            Log / Simulate Trade
          </button>
        </div>
      </div>

      {/* Inline Log / Paper Trade Form */}
      {adding && (
        <form
          onSubmit={handleLogTradeSubmit}
          className="rounded-lg border qp-border qp-surface p-4 flex flex-wrap items-end gap-3.5"
        >
          <div>
            <label className="block text-[11px] qp-text-muted mb-1">Side</label>
            <select
              value={sideInput}
              onChange={(e) => setSideInput(e.target.value as "BUY" | "SELL")}
              className="h-9 px-2.5 text-xs font-semibold rounded-md border qp-border qp-surface-2 qp-text"
            >
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] qp-text-muted mb-1">Ticker</label>
            <select
              value={symbolInput}
              onChange={(e) => setSymbolInput(e.target.value)}
              className="h-9 px-3 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
            >
              {STOCKS_CATALOG.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol} — {s.shortName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] qp-text-muted mb-1">Quantity (Shares)</label>
            <input
              type="number"
              step="any"
              min="0.01"
              value={sharesInput}
              onChange={(e) => setSharesInput(e.target.value)}
              className="h-9 w-28 px-3 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
            />
          </div>
          <div>
            <label className="block text-[11px] qp-text-muted mb-1">Execution Price ({sym})</label>
            <input
              type="number"
              step="any"
              min="0.01"
              placeholder={convertAmount(
                getStockMeta(symbolInput).basePrice,
                getStockMeta(symbolInput).nativeCurrency,
                currency,
                fxRates
              ).toFixed(2)}
              value={buyPriceInput}
              onChange={(e) => setBuyPriceInput(e.target.value)}
              className="h-9 w-40 px-3 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
            />
          </div>
          <button
            type="submit"
            className="h-9 px-4 rounded-md text-xs font-semibold"
            style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
          >
            Execute Trade
          </button>
          <button
            type="button"
            onClick={() => setAdding(false)}
            className="h-9 px-3 text-xs qp-text-muted hover:qp-text"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Zero-State / Real KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
        <div className="rounded-lg border qp-border qp-surface p-5 sm:p-6">
          <div className="text-xs qp-text-muted">Total Invested</div>
          <div className="font-mono font-bold text-2xl qp-text mt-1">
            {formatMoney(totals.totalInvested, currency, currency, fxRates)}
          </div>
          <div className="text-xs qp-text-muted mt-1">
            Current Value: {formatMoney(totals.totalValue, currency, currency, fxRates)}
          </div>
        </div>

        <div className="rounded-lg border qp-border qp-surface p-5 sm:p-6">
          <div className="text-xs qp-text-muted">Total P&L</div>
          <div
            className={`font-mono font-bold text-2xl mt-1 ${
              totals.totalPnl > 0 ? "qp-bull" : totals.totalPnl < 0 ? "qp-bear" : "qp-text"
            }`}
          >
            {formatMoney(totals.totalPnl, currency, currency, fxRates, { showSign: totals.totalPnl !== 0 })}
          </div>
          <div
            className={`font-mono text-xs mt-1 ${
              totals.totalPnlPct > 0
                ? "qp-bull"
                : totals.totalPnlPct < 0
                ? "qp-bear"
                : "qp-text-muted"
            }`}
          >
            {formatPercent(totals.totalPnlPct, totals.totalPnlPct !== 0)} open return
          </div>
        </div>

        <div className="rounded-lg border qp-border qp-surface p-5 sm:p-6">
          <div className="text-xs qp-text-muted">Today's Live Change</div>
          <div
            className={`font-mono font-bold text-2xl mt-1 ${
              totals.dayChange > 0 ? "qp-bull" : totals.dayChange < 0 ? "qp-bear" : "qp-text"
            }`}
          >
            {formatMoney(totals.dayChange, currency, currency, fxRates, {
              showSign: totals.dayChange !== 0,
            })}
          </div>
          <div className="font-mono text-xs qp-text-muted mt-1">
            {formatPercent(totals.dayChangePct, totals.dayChangePct !== 0)} intraday
          </div>
        </div>

        <div className="rounded-lg border qp-border qp-surface p-5 sm:p-6">
          <div className="text-xs qp-text-muted">Active Trades & Positions</div>
          <div className="font-mono font-bold text-2xl qp-text mt-1">{trades.length}</div>
          <div className="text-xs qp-text-muted mt-1">
            {enrichedHoldings.length} open stock positions
          </div>
        </div>
      </div>

      {/* Allocation Donut + AI Risk & Rebalance Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        <section className="lg:col-span-5 rounded-lg border qp-border qp-surface p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base qp-text">Asset Allocation</h2>
            <div className="flex items-center p-0.5 rounded-md border qp-border qp-surface-2 text-[11px]">
              <button
                type="button"
                onClick={() => setAllocMode("holding")}
                className={`px-2 py-1 rounded ${
                  allocMode === "holding" ? "qp-surface qp-text font-semibold" : "qp-text-muted"
                }`}
              >
                By Stock
              </button>
              <button
                type="button"
                onClick={() => setAllocMode("sector")}
                className={`px-2 py-1 rounded ${
                  allocMode === "sector" ? "qp-surface qp-text font-semibold" : "qp-text-muted"
                }`}
              >
                By Sector
              </button>
            </div>
          </div>

          {allocationData.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center gap-2">
              <p className="text-xs qp-text-muted max-w-xs">
                Your portfolio starts at $0.00. Log a Buy trade on any stock or click below to test with a sample portfolio.
              </p>
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="text-xs font-semibold qp-bull hover:underline"
              >
                + Log First Trade
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={allocationData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={54}
                      outerRadius={80}
                      paddingAngle={2}
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {allocationData.map((_, idx) => (
                        <Cell key={idx} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => [
                        `${sym}${Number(value).toLocaleString()}`,
                        "Value",
                      ]}
                      contentStyle={{
                        backgroundColor: "var(--qp-surface)",
                        borderColor: "var(--qp-border-strong)",
                        fontSize: "12px",
                        fontFamily: "JetBrains Mono",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2">
                {allocationData.map((row, idx) => (
                  <div key={row.name} className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                      />
                      <span className="qp-text truncate">{row.name}</span>
                    </div>
                    <span className="font-mono font-semibold qp-text-secondary shrink-0">
                      {row.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* AI Risk & Rebalance Alerts */}
        <section className="lg:col-span-7 rounded-lg border qp-border qp-surface p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display font-bold text-base qp-text">
              AI Risk & Rebalance Alerts
            </h2>
            <p className="text-xs qp-text-muted">
              Live diagnostics generated strictly from your open holdings and model signals.
            </p>
          </div>

          <div className="divide-y divide-[var(--qp-border)]">
            {rebalanceAlerts.length === 0 ? (
              <div className="py-8 text-xs qp-text-muted">
                No active risk alerts. Once you buy or paper-trade equities, concentration checks and stop-loss warnings will appear here automatically.
              </div>
            ) : (
              rebalanceAlerts.map((al, i) => (
                <div key={i} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    {al.severity === "positive" ? (
                      <ShieldCheck className="w-4 h-4 qp-bull shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          al.severity === "high" ? "qp-bear" : "qp-warn"
                        }`}
                      />
                    )}
                    <div>
                      <div className="text-xs font-semibold qp-text">{al.title}</div>
                      <p className="text-xs qp-text-muted mt-0.5 leading-relaxed">{al.detail}</p>
                    </div>
                  </div>
                  {al.symbol && (
                    <button
                      type="button"
                      onClick={() => selectStock(al.symbol!, true)}
                      className="text-xs font-medium qp-bull hover:underline whitespace-nowrap shrink-0"
                    >
                      Inspect →
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Active Holdings Table */}
      <section className="rounded-lg border qp-border qp-surface overflow-hidden">
        <div className="px-4 py-3 border-b qp-border flex items-center justify-between">
          <h2 className="font-display font-semibold text-sm qp-text">
            Active Holdings ({enrichedHoldings.length})
          </h2>
          <span className="text-xs qp-text-muted">Currency: {currency}</span>
        </div>

        {enrichedHoldings.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm qp-text-secondary font-medium">
              0 Active Holdings · $0.00 Invested
            </p>
            <p className="text-xs qp-text-muted max-w-md mx-auto">
              Buy or paper-trade any stock from its Stock Terminal or click "Log / Simulate Trade" above to begin tracking real live P&L.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="px-4 py-2 rounded-md text-xs font-semibold"
                style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
              >
                Log First Trade
              </button>
              <button
                type="button"
                onClick={loadDemoPortfolio}
                className="px-4 py-2 rounded-md border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text-secondary"
              >
                Load Demo Portfolio
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b qp-border text-[11px] qp-text-muted">
                  <th className="py-2.5 px-4 font-medium">Stock</th>
                  <th className="py-2.5 px-3 font-medium text-right">Shares</th>
                  <th className="py-2.5 px-3 font-medium text-right">Avg Cost</th>
                  <th className="py-2.5 px-3 font-medium text-right">Live Price</th>
                  <th className="py-2.5 px-3 font-medium text-right">Market Value</th>
                  <th className="py-2.5 px-3 font-medium text-right">Unrealized P&L</th>
                  <th className="py-2.5 px-3 font-medium">AI Signal</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)] text-xs">
                {enrichedHoldings.map(
                  ({ holding, meta, signal, currentValDisplay, pnlDisplay, pnlPct }) => {
                    const pos = pnlDisplay >= 0;
                    const bull = signal.directionalBias === "Bullish";
                    return (
                      <tr key={holding.id} className="hover:bg-[var(--qp-surface-2)] transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => selectStock(holding.symbol, true)}
                            className="flex items-center gap-2.5 text-left"
                          >
                            <CompanyLogo symbol={holding.symbol} size="sm" />
                            <div>
                              <div className="font-mono font-semibold qp-text hover:underline">
                                {holding.symbol}
                              </div>
                              <div className="text-[11px] qp-text-muted">{meta.shortName}</div>
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono qp-text text-right">{holding.shares}</td>
                        <td className="py-3 px-3 font-mono qp-text-secondary text-right">
                          {formatMoney(holding.avgBuyPriceNative, meta.nativeCurrency, currency, fxRates)}
                        </td>
                        <td className="py-3 px-3 font-mono qp-text text-right">
                          {formatMoney(meta.basePrice, meta.nativeCurrency, currency, fxRates)}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold qp-text text-right">
                          {formatMoney(currentValDisplay, currency, currency, fxRates)}
                        </td>
                        <td
                          className={`py-3 px-3 font-mono font-semibold text-right ${
                            pos ? "qp-bull" : "qp-bear"
                          }`}
                        >
                          <div>
                            {formatMoney(pnlDisplay, currency, currency, fxRates, { showSign: true })}
                          </div>
                          <div className="text-[11px]">{formatPercent(pnlPct)}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className={`font-semibold ${bull ? "qp-bull" : "qp-bear"}`}>
                            {signal.rating}
                          </div>
                          <div className="font-mono text-[11px] qp-text-muted">
                            30D: {formatMoney(signal.target30d, meta.nativeCurrency, currency, fxRates)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => selectStock(holding.symbol, true)}
                              className="p-1.5 rounded hover:bg-[var(--qp-surface-hover)] qp-text-muted hover:qp-text"
                              title="Open Terminal"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeHolding(holding.id)}
                              className="p-1.5 rounded hover:bg-[var(--qp-surface-hover)] qp-text-muted hover:qp-bear"
                              title="Remove Holding"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Real User Trade & Paper-Trade Ledger */}
      <section className="rounded-lg border qp-border qp-surface overflow-hidden">
        <div className="px-4 py-3 border-b qp-border flex items-center justify-between">
          <h2 className="font-display font-semibold text-sm qp-text">
            Trade & Paper-Trade Ledger ({trades.length})
          </h2>
          <span className="text-xs qp-text-muted">Persisted per user ({profile.uid})</span>
        </div>

        {trades.length === 0 ? (
          <div className="p-6 text-center text-xs qp-text-muted">
            No trades recorded yet. Every buy or sell trade you execute will be logged here with timestamp and execution price.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b qp-border text-[11px] qp-text-muted">
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-3 font-medium">Ticker</th>
                  <th className="py-2.5 px-3 font-medium">Side</th>
                  <th className="py-2.5 px-3 font-medium">Type</th>
                  <th className="py-2.5 px-3 font-medium text-right">Shares</th>
                  <th className="py-2.5 px-3 font-medium text-right">Exec Price</th>
                  <th className="py-2.5 px-3 font-medium text-right">Order Value</th>
                  <th className="py-2.5 px-4 font-medium text-right">Realized P&L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)] text-xs">
                {trades.map((tr) => {
                  const meta = getStockMeta(tr.symbol);
                  return (
                    <tr key={tr.id} className="hover:bg-[var(--qp-surface-2)]">
                      <td className="py-2.5 px-4 font-mono qp-text-muted whitespace-nowrap">
                        {formatDateTimeInTz(tr.timestamp, timezone, timeFormat, true)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold qp-text">{tr.symbol}</td>
                      <td
                        className={`py-2.5 px-3 font-mono font-bold ${
                          tr.side === "BUY" ? "qp-bull" : "qp-bear"
                        }`}
                      >
                        {tr.side}
                      </td>
                      <td className="py-2.5 px-3 qp-text-secondary">{tr.orderType}</td>
                      <td className="py-2.5 px-3 font-mono qp-text text-right">{tr.shares}</td>
                      <td className="py-2.5 px-3 font-mono qp-text text-right">
                        {formatMoney(tr.priceNative, meta.nativeCurrency, currency, fxRates)}
                      </td>
                      <td className="py-2.5 px-3 font-mono qp-text text-right">
                        {formatMoney(tr.totalNative, meta.nativeCurrency, currency, fxRates)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right">
                        {tr.realizedPnlNative !== undefined ? (
                          <span className={tr.realizedPnlNative >= 0 ? "qp-bull" : "qp-bear"}>
                            {formatMoney(tr.realizedPnlNative, meta.nativeCurrency, currency, fxRates, {
                              showSign: true,
                            })}
                          </span>
                        ) : (
                          <span className="qp-text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
