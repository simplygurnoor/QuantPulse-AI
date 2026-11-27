import React, { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  GitCompareArrows,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { formatMoney, formatPercent } from "../lib/currency";
import type { Timeframe } from "../types/market";

const PRESET_PAIRS: Array<{ label: string; pair: [string, string] }> = [
  { label: "NVDA vs AMD", pair: ["NVDA", "AMD"] },
  { label: "AAPL vs MSFT", pair: ["AAPL", "MSFT"] },
  { label: "RELIANCE.NS vs TCS.NS", pair: ["RELIANCE.NS", "TCS.NS"] },
  { label: "HDFCBANK.NS vs INFY.NS", pair: ["HDFCBANK.NS", "INFY.NS"] },
  { label: "TSLA vs AMZN", pair: ["TSLA", "AMZN"] },
];

const COMPARE_RANGES: Array<{ id: Timeframe; label: string }> = [
  { id: "1M", label: "1M" },
  { id: "6M", label: "6M" },
  { id: "1Y", label: "1Y" },
];

export const CompareView: React.FC = () => {
  const {
    compareSymbols,
    setCompareSymbols,
    getStockMeta,
    getStockBars,
    getStockSignal,
    selectStock,
    currency,
    fxRates,
  } = useApp();

  const [range, setRange] = useState<Timeframe>("6M");
  const [symA, symB] = compareSymbols;

  const metaA = getStockMeta(symA);
  const metaB = getStockMeta(symB);
  const signalA = useMemo(() => getStockSignal(symA, range), [getStockSignal, symA, range]);
  const signalB = useMemo(() => getStockSignal(symB, range), [getStockSignal, symB, range]);
  const barsA = useMemo(() => getStockBars(symA, range), [getStockBars, symA, range]);
  const barsB = useMemo(() => getStockBars(symB, range), [getStockBars, symB, range]);

  // Build aligned normalized % return series (0% baseline at start of range)
  const { chartData, totalReturnA, totalReturnB } = useMemo(() => {
    const len = Math.min(barsA.length, barsB.length);
    if (len === 0) return { chartData: [], totalReturnA: 0, totalReturnB: 0 };

    const sliceA = barsA.slice(barsA.length - len);
    const sliceB = barsB.slice(barsB.length - len);
    const baseA = sliceA[0]?.close || 1;
    const baseB = sliceB[0]?.close || 1;

    const points = sliceA.map((bar, idx) => {
      const bBar = sliceB[idx];
      const retA = Number((((bar.close - baseA) / baseA) * 100).toFixed(2));
      const retB = Number((((bBar.close - baseB) / baseB) * 100).toFixed(2));
      return {
        time: bar.time,
        returnA: retA,
        returnB: retB,
        priceA: bar.close,
        priceB: bBar.close,
      };
    });

    const last = points[points.length - 1];
    return {
      chartData: points,
      totalReturnA: last?.returnA ?? 0,
      totalReturnB: last?.returnB ?? 0,
    };
  }, [barsA, barsB]);

  const handleSwap = () => {
    setCompareSymbols([symB, symA]);
  };

  const convictionWinner =
    signalA.convictionScore === signalB.convictionScore
      ? "Tie"
      : signalA.convictionScore > signalB.convictionScore
      ? symA
      : symB;

  const comparisonRows = [
    {
      label: "Current Price",
      valA: formatMoney(signalA.currentPrice, metaA.nativeCurrency, currency, fxRates),
      valB: formatMoney(signalB.currentPrice, metaB.nativeCurrency, currency, fxRates),
      highlightA: false,
      highlightB: false,
    },
    {
      label: `${range} Normalized Return`,
      valA: formatPercent(totalReturnA),
      valB: formatPercent(totalReturnB),
      highlightA: totalReturnA > totalReturnB,
      highlightB: totalReturnB > totalReturnA,
    },
    {
      label: "AI Conviction Score",
      valA: `${signalA.convictionScore}/100 (${signalA.rating})`,
      valB: `${signalB.convictionScore}/100 (${signalB.rating})`,
      highlightA: signalA.convictionScore > signalB.convictionScore,
      highlightB: signalB.convictionScore > signalA.convictionScore,
    },
    {
      label: "7-Day Target (Return)",
      valA: `${formatMoney(signalA.target7d, metaA.nativeCurrency, currency, fxRates)} (${formatPercent(
        signalA.expectedReturn7d
      )})`,
      valB: `${formatMoney(signalB.target7d, metaB.nativeCurrency, currency, fxRates)} (${formatPercent(
        signalB.expectedReturn7d
      )})`,
      highlightA: signalA.expectedReturn7d > signalB.expectedReturn7d,
      highlightB: signalB.expectedReturn7d > signalA.expectedReturn7d,
    },
    {
      label: "30-Day Target (Return)",
      valA: `${formatMoney(signalA.target30d, metaA.nativeCurrency, currency, fxRates)} (${formatPercent(
        signalA.expectedReturn30d
      )})`,
      valB: `${formatMoney(signalB.target30d, metaB.nativeCurrency, currency, fxRates)} (${formatPercent(
        signalB.expectedReturn30d
      )})`,
      highlightA: signalA.expectedReturn30d > signalB.expectedReturn30d,
      highlightB: signalB.expectedReturn30d > signalA.expectedReturn30d,
    },
    {
      label: "1-Year Target (Return)",
      valA: `${formatMoney(signalA.target1y, metaA.nativeCurrency, currency, fxRates)} (${formatPercent(
        signalA.expectedReturn1y
      )})`,
      valB: `${formatMoney(signalB.target1y, metaB.nativeCurrency, currency, fxRates)} (${formatPercent(
        signalB.expectedReturn1y
      )})`,
      highlightA: signalA.expectedReturn1y > signalB.expectedReturn1y,
      highlightB: signalB.expectedReturn1y > signalA.expectedReturn1y,
    },
    {
      label: "RSI (14)",
      valA: signalA.rsi14.toFixed(1),
      valB: signalB.rsi14.toFixed(1),
      highlightA: false,
      highlightB: false,
    },
    {
      label: "Annualized Volatility",
      valA: `${signalA.volatilityAnnual.toFixed(1)}%`,
      valB: `${signalB.volatilityAnnual.toFixed(1)}%`,
      highlightA: signalA.volatilityAnnual < signalB.volatilityAnnual,
      highlightB: signalB.volatilityAnnual < signalA.volatilityAnnual,
    },
    {
      label: "Market Cap",
      valA: formatMoney(metaA.marketCapBillionsUSD * 1e9, "USD", currency, fxRates, {
        compact: true,
      }),
      valB: formatMoney(metaB.marketCapBillionsUSD * 1e9, "USD", currency, fxRates, {
        compact: true,
      }),
      highlightA: false,
      highlightB: false,
    },
    {
      label: "P/E Ratio",
      valA: `${metaA.peRatio.toFixed(1)}x`,
      valB: `${metaB.peRatio.toFixed(1)}x`,
      highlightA: metaA.peRatio < metaB.peRatio,
      highlightB: metaB.peRatio < metaA.peRatio,
    },
    {
      label: "Risk / Reward Ratio",
      valA: `${signalA.riskRewardRatio.toFixed(2)}x`,
      valB: `${signalB.riskRewardRatio.toFixed(2)}x`,
      highlightA: signalA.riskRewardRatio > signalB.riskRewardRatio,
      highlightB: signalB.riskRewardRatio > signalA.riskRewardRatio,
    },
    {
      label: "Historical Signal Accuracy",
      valA: `${signalA.backtestAccuracy.toFixed(1)}%`,
      valB: `${signalB.backtestAccuracy.toFixed(1)}%`,
      highlightA: signalA.backtestAccuracy > signalB.backtestAccuracy,
      highlightB: signalB.backtestAccuracy > signalA.backtestAccuracy,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header & Pair Selector */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <GitCompareArrows className="h-4 w-4" />
              <span>Head-to-Head Equity Comparison</span>
            </div>
            <h1 className="mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {symA} <span className="text-[var(--text-muted)]">vs</span> {symB}
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Normalized percentage return curve (0% baseline) alongside AI conviction, targets, RSI,
              volatility, and valuation metrics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={symA}
              onChange={(e) => setCompareSymbols([e.target.value, symB])}
              aria-label="Primary comparison stock"
              className="rounded-lg border border-emerald-500/40 bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-emerald-400"
            >
              {STOCKS_CATALOG.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol} — {s.shortName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleSwap}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition hover:border-emerald-500/40 hover:text-[var(--text-primary)]"
              title="Swap tickers"
              aria-label="Swap comparison tickers"
            >
              <ArrowLeftRight className="h-4 w-4" />
            </button>

            <select
              value={symB}
              onChange={(e) => setCompareSymbols([symA, e.target.value])}
              aria-label="Secondary comparison stock"
              className="rounded-lg border border-sky-500/40 bg-[var(--bg-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-sky-400"
            >
              {STOCKS_CATALOG.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol} — {s.shortName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Preset Matchups & Timeframe Bar */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Quick Pairs:
            </span>
            {PRESET_PAIRS.map((preset) => {
              const active = symA === preset.pair[0] && symB === preset.pair[1];
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCompareSymbols(preset.pair)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-400"
                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 self-start sm:self-auto">
            {COMPARE_RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                  range === r.id
                    ? "bg-emerald-600 text-white"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Summary Verdict Cards */}
      <div className="grid grid-cols-1 gap-5 sm:gap-6 md:grid-cols-3">
        {[
          {
            meta: metaA,
            signal: signalA,
            totalRet: totalReturnA,
            accent: "emerald",
            dotClass: "bg-emerald-400",
            borderClass: "border-emerald-500/30",
          },
          {
            meta: metaB,
            signal: signalB,
            totalRet: totalReturnB,
            accent: "sky",
            dotClass: "bg-sky-400",
            borderClass: "border-sky-500/30",
          },
        ].map(({ meta, signal, totalRet, dotClass, borderClass }) => (
          <div
            key={meta.symbol}
            className={`rounded-xl border ${borderClass} bg-[var(--bg-surface)] p-5 sm:p-6`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass}`} />
                  <span className="font-mono text-base font-bold text-[var(--text-primary)]">
                    {meta.symbol}
                  </span>
                  <span className="truncate text-xs text-[var(--text-muted)]">{meta.exchange}</span>
                </div>
                <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">{meta.name}</p>
              </div>
              <button
                type="button"
                onClick={() => selectStock(meta.symbol, true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-emerald-500/40 hover:text-[var(--text-primary)]"
              >
                Terminal
                <ArrowUpRight className="h-3 w-3" />
              </button>
            </div>

            <div className="mt-4 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold text-[var(--text-primary)]">
                {formatMoney(signal.currentPrice, meta.nativeCurrency, currency, fxRates)}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono text-sm font-bold ${
                  totalRet >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {totalRet >= 0 ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {formatPercent(totalRet)} ({range})
              </span>
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
              <span className="text-[var(--text-muted)]">AI Conviction</span>
              <span className="font-mono font-bold text-[var(--text-primary)]">
                {signal.convictionScore}/100 · {signal.rating}
              </span>
            </div>
          </div>
        ))}

        {/* Quant Edge Verdict Card */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <BarChart3 className="h-4 w-4" />
            <span>Model Edge Summary</span>
          </div>
          <div className="mt-3">
            <p className="text-xs text-[var(--text-muted)]">Higher Multi-Factor Conviction</p>
            <div className="mt-1 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <span className="font-mono text-xl font-bold text-[var(--text-primary)]">
                {convictionWinner === "Tie" ? "Even Split" : convictionWinner}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {convictionWinner === "Tie"
                ? `Both ${symA} and ${symB} carry identical ${signalA.convictionScore}/100 conviction scores. Compare volatility and 30D upside below.`
                : convictionWinner === symA
                ? `${symA} leads ${symB} by ${signalA.convictionScore - signalB.convictionScore} conviction points with a 30D forecast of ${formatPercent(
                    signalA.expectedReturn30d
                  )} vs ${formatPercent(signalB.expectedReturn30d)}.`
                : `${symB} leads ${symA} by ${signalB.convictionScore - signalA.convictionScore} conviction points with a 30D forecast of ${formatPercent(
                    signalB.expectedReturn30d
                  )} vs ${formatPercent(signalA.expectedReturn30d)}.`}
            </p>
          </div>
        </div>
      </div>

      {/* Overlaid Normalized Return Chart */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              Normalized Percentage Return Curve ({range})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Both assets indexed to 0.00% at period start for apples-to-apples performance comparison
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              {symA} ({formatPercent(totalReturnA)})
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-400">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              {symB} ({formatPercent(totalReturnB)})
            </span>
          </div>
        </div>

        <div className="h-[300px] w-full sm:h-[360px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                tickFormatter={(v) => `${v > 0 ? "+" : ""}${v}%`}
                tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <ReferenceLine y={0} stroke="rgba(148,163,184,0.35)" strokeDasharray="4 4" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "10px",
                  fontSize: "12px",
                  color: "var(--text-primary)",
                }}
                formatter={(value: unknown, name: unknown) => {
                  const num = Number(value);
                  const label = name === "returnA" ? symA : symB;
                  return [`${num >= 0 ? "+" : ""}${num.toFixed(2)}%`, label];
                }}
              />
              <Line
                type="monotone"
                dataKey="returnA"
                name="returnA"
                stroke="#10B981"
                strokeWidth={2.4}
                dot={false}
                activeDot={{ r: 4, fill: "#10B981" }}
              />
              <Line
                type="monotone"
                dataKey="returnB"
                name="returnB"
                stroke="#38BDF8"
                strokeWidth={2.4}
                dot={false}
                activeDot={{ r: 4, fill: "#38BDF8" }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Side-by-Side Quantitative Matrix Table */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <h2 className="mb-4 text-sm font-bold text-[var(--text-primary)]">
          Side-by-Side Factor & Valuation Breakdown
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-3 pr-4 font-semibold">Metric</th>
                <th className="py-3 px-4 font-mono font-bold text-emerald-400">{symA}</th>
                <th className="py-3 pl-4 font-mono font-bold text-sky-400">{symB}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {comparisonRows.map((row) => (
                <tr key={row.label} className="hover:bg-[var(--bg-elevated)]/50">
                  <td className="py-3 pr-4 font-medium text-[var(--text-secondary)]">{row.label}</td>
                  <td
                    className={`py-3 px-4 font-mono font-semibold ${
                      row.highlightA ? "text-emerald-400" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {row.valA}
                  </td>
                  <td
                    className={`py-3 pl-4 font-mono font-semibold ${
                      row.highlightB ? "text-sky-400" : "text-[var(--text-primary)]"
                    }`}
                  >
                    {row.valB}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
