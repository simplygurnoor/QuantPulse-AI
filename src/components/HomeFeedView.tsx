import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Briefcase,
  Clock,
  Flame,
  Newspaper,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { SECTORS } from "../data/stocksCatalog";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import { convertAmount, formatMoney, formatPercent } from "../lib/currency";
import { formatClockInTz, formatDateTimeInTz } from "../lib/localization";
import { getMarketSessionStatus } from "../lib/marketHours";
import type { SectorId } from "../types/market";
import { CompanyLogo } from "./CompanyLogo";

const CardSparkline: React.FC<{ values: number[]; positive: boolean }> = ({ values, positive }) => {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.0001, max - min);
  const width = 86;
  const height = 28;

  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((v - min) / span) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0">
      <polyline
        fill="none"
        stroke={positive ? "var(--qp-bull)" : "var(--qp-bear)"}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

type PickTab = "movers" | "high-conviction" | "compounder" | "breakout";

export const HomeFeedView: React.FC = () => {
  const {
    currency,
    fxRates,
    timezone,
    timeFormat,
    marketNow,
    tickFlashMap,
    selectStock,
    setActiveView,
    getStockMeta,
    getStockBars,
    getStockSignal,
    allNewsItems,
    portfolio,
    trades,
    profile,
  } = useApp();

  const [pickTab, setPickTab] = useState<PickTab>("movers");
  const [selectedSector, setSelectedSector] = useState<SectorId | "ALL">("ALL");
  const {
    containerRef: pickTabContainerRef,
    setItemRef: setPickTabItemRef,
    indicator: pickTabIndicator,
  } = useSlidingIndicator<PickTab>(pickTab);

  const indiaSession = useMemo(
    () => getMarketSessionStatus("NSE/BSE", timezone, timeFormat, marketNow),
    [timezone, timeFormat, marketNow]
  );
  const usSession = useMemo(
    () => getMarketSessionStatus("NYSE/NASDAQ", timezone, timeFormat, marketNow),
    [timezone, timeFormat, marketNow]
  );

  const enrichedStocks = useMemo(() => {
    return STOCKS_CATALOG.map((item) => {
      const meta = getStockMeta(item.symbol);
      const signal = getStockSignal(item.symbol, "6M");
      const spark = getStockBars(item.symbol, "1M")
        .slice(-20)
        .map((b) => b.close);
      return { meta, signal, spark };
    });
  }, [getStockMeta, getStockSignal, getStockBars]);

  // Real user portfolio totals (strictly $0.00 when user has 0 holdings)
  const portfolioSummary = useMemo(() => {
    let value = 0;
    let invested = 0;
    for (const h of portfolio) {
      const meta = getStockMeta(h.symbol);
      value += convertAmount(meta.basePrice * h.shares, meta.nativeCurrency, currency, fxRates);
      invested += convertAmount(
        h.avgBuyPriceNative * h.shares,
        meta.nativeCurrency,
        currency,
        fxRates
      );
    }
    const pnl = value - invested;
    const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;
    return { value, invested, pnl, pnlPct };
  }, [portfolio, getStockMeta, currency, fxRates]);

  const featuredCards = useMemo(() => {
    if (pickTab === "movers") {
      return [...enrichedStocks]
        .sort((a, b) => Math.abs(b.meta.dayChangePct) - Math.abs(a.meta.dayChangePct))
        .slice(0, 6);
    }
    if (pickTab === "high-conviction") {
      return [...enrichedStocks]
        .sort((a, b) => b.signal.convictionScore - a.signal.convictionScore)
        .slice(0, 6);
    }
    return enrichedStocks
      .filter(({ meta }) => meta.discoveryCategory === pickTab)
      .sort((a, b) => b.signal.convictionScore - a.signal.convictionScore)
      .slice(0, 6);
  }, [enrichedStocks, pickTab]);

  const sectorFilteredStocks = useMemo(() => {
    return enrichedStocks
      .filter(({ meta }) => selectedSector === "ALL" || meta.sector === selectedSector)
      .sort((a, b) => b.signal.convictionScore - a.signal.convictionScore);
  }, [enrichedStocks, selectedSector]);

  const latestNews = useMemo(() => allNewsItems.slice(0, 6), [allNewsItems]);

  return (
    <div className="space-y-8">
      {/* Market Discovery Header + Live User Portfolio Strip */}
      <section className="rounded-xl border qp-border qp-surface p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs qp-text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    indiaSession.isOpen ? "bg-emerald-500 animate-pulse" : "bg-amber-400"
                  }`}
                />
                <span className="font-medium qp-text-secondary">NSE/BSE:</span>{" "}
                <span className={indiaSession.isOpen ? "qp-bull font-medium" : "qp-warn"}>
                  {indiaSession.statusLabel}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    usSession.isOpen ? "bg-emerald-500 animate-pulse" : "bg-amber-400"
                  }`}
                />
                <span className="font-medium qp-text-secondary">NYSE/NASDAQ:</span>{" "}
                <span className={usSession.isOpen ? "qp-bull font-medium" : "qp-warn"}>
                  {usSession.statusLabel}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono inline-flex items-center gap-1 qp-text-secondary">
                <Clock className="w-3 h-3 qp-text-muted" />
                {formatClockInTz(marketNow, timezone, timeFormat)}
              </span>
            </div>
            <h1 className="qp-fluid-h1 font-display font-bold tracking-tight qp-text mt-2">
              Market Pulse &amp; AI Conviction Feed
            </h1>
            <p className="text-sm qp-text-muted mt-1.5 max-w-2xl">
              Select any equity to open full-screen charting, live quantitative signals, and paper-trade execution.
            </p>
          </div>

          {/* Real Zero-State / Live User Portfolio Card */}
          <button
            type="button"
            onClick={() => setActiveView("portfolio")}
            className="qp-card-lift text-left rounded-xl border qp-border qp-surface-2 px-5 py-4 w-full lg:w-auto lg:min-w-[272px]"
          >
            <div className="flex items-center justify-between gap-3 text-xs qp-text-muted">
              <span className="inline-flex items-center gap-1.5 font-medium qp-text-secondary">
                <Briefcase className="w-3.5 h-3.5 qp-bull" />
                {profile.name.split(" ")[0]}'s Portfolio
              </span>
              <span className="font-mono text-[11px]">{profile.uid}</span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-4 font-mono">
              <span className="text-lg font-bold qp-text">
                {formatMoney(portfolioSummary.value, currency, currency, fxRates)}
              </span>
              <span
                className={`text-xs font-semibold ${
                  portfolioSummary.pnl > 0
                    ? "qp-bull"
                    : portfolioSummary.pnl < 0
                    ? "qp-bear"
                    : "qp-text-muted"
                }`}
              >
                {formatMoney(portfolioSummary.pnl, currency, currency, fxRates, { showSign: true })}{" "}
                ({formatPercent(portfolioSummary.pnlPct)})
              </span>
            </div>
            <div className="mt-1 text-[11px] qp-text-muted flex items-center justify-between">
              <span>
                {portfolio.length} Holdings · {trades.length} Trades
              </span>
              <span className="qp-bull">Open Portfolio →</span>
            </div>
          </button>
        </div>
      </section>

      {/* Section 1: Top Movers & High-Conviction AI Picks */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display font-bold text-lg qp-text tracking-tight">
              Top Movers &amp; High-Conviction AI Picks
            </h2>
            <p className="text-xs qp-text-muted mt-0.5">
              Live multi-factor rankings across global exchanges.
            </p>
          </div>

          <div
            ref={pickTabContainerRef}
            className="qp-scroll-snap relative flex items-center gap-1 border-b qp-border self-start max-w-full overflow-x-auto"
          >
            {(
              [
                { id: "movers", label: "Top Movers" },
                { id: "high-conviction", label: "AI Conviction" },
                { id: "compounder", label: "Compounders", icon: <ShieldCheck className="w-3.5 h-3.5 qp-bull" /> },
                { id: "breakout", label: "Breakouts", icon: <Flame className="w-3.5 h-3.5 qp-warn" /> },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                ref={setPickTabItemRef(tab.id)}
                type="button"
                onClick={() => setPickTab(tab.id)}
                className={`qp-tactile snap-start min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  pickTab === tab.id ? "qp-text font-semibold" : "qp-text-muted hover:qp-text"
                }`}
              >
                {"icon" in tab && tab.icon}
                {tab.label}
              </button>
            ))}
            <span
              aria-hidden="true"
              className="qp-sliding-indicator pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] rounded-full"
              style={{
                backgroundColor: "var(--qp-accent)",
                transform: `translate3d(${pickTabIndicator.left}px, 0, 0) scaleX(${
                  pickTabIndicator.ready ? pickTabIndicator.scaleX : 0
                })`,
                opacity: pickTabIndicator.ready ? 1 : 0,
              }}
            />
          </div>
        </div>

        <div key={pickTab} className="qp-view-enter grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {featuredCards.map(({ meta, signal, spark }) => {
            const up = meta.dayChangePct >= 0;
            const bull = signal.directionalBias === "Bullish";
            const flash = tickFlashMap[meta.symbol];
            return (
              <button
                key={meta.symbol}
                type="button"
                onClick={() => selectStock(meta.symbol, true, "Market Feed")}
                className="qp-card-lift group text-left rounded-xl border qp-border qp-surface hover:bg-[var(--qp-surface-2)] p-6 flex flex-col justify-between gap-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyLogo symbol={meta.symbol} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm qp-text group-hover:underline">
                          {meta.symbol}
                        </span>
                        <span className="text-[11px] qp-text-muted">{meta.exchange}</span>
                      </div>
                      <div className="text-xs qp-text-muted truncate mt-0.5">{meta.name}</div>
                    </div>
                  </div>
                  <CardSparkline values={spark} positive={up} />
                </div>

                <div className="flex items-end justify-between gap-3 pt-1">
                  <div>
                    <div
                      className={`font-mono font-bold text-xl rounded px-1.5 -mx-1.5 py-0.5 ${
                        flash === "up"
                          ? "qp-tick-up"
                          : flash === "down"
                          ? "qp-tick-down"
                          : "qp-text"
                      }`}
                    >
                      {formatMoney(meta.basePrice, meta.nativeCurrency, currency, fxRates)}
                    </div>
                    <div
                      className={`font-mono text-xs font-semibold inline-flex items-center gap-1 mt-0.5 ${
                        up ? "qp-bull" : "qp-bear"
                      }`}
                    >
                      {up ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                      {formatPercent(meta.dayChangePct)}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className={`font-display font-bold text-xs ${bull ? "qp-bull" : "qp-bear"}`}>
                      {signal.rating} · {signal.convictionScore}/100
                    </div>
                    <div className="font-mono text-[11px] qp-text-muted mt-1">
                      30D{" "}
                      <span className="qp-text-secondary font-medium">
                        {formatMoney(signal.target30d, meta.nativeCurrency, currency, fxRates)}
                      </span>{" "}
                      ({formatPercent(signal.expectedReturn30d)})
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Trending Stocks & Sector Watch */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-lg qp-text">
              Trending Stocks & Sector Watch
            </h2>
            <p className="text-xs qp-text-muted">
              Filter by Tech, Semiconductors, Banking, Energy & EV, IT Services, or Healthcare.
            </p>
          </div>
          {selectedSector !== "ALL" && (
            <button
              type="button"
              onClick={() => setSelectedSector("ALL")}
              className="text-xs font-medium qp-bull hover:underline"
            >
              Show All Sectors
            </button>
          )}
        </div>

        {/* Sector Heatmap Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {SECTORS.map((sec) => {
            const active = selectedSector === sec.id;
            const up = sec.dayChangePct >= 0;
            const sectorStocks = STOCKS_CATALOG.filter((s) => s.sector === sec.id);
            const heatBg = up
              ? `rgba(16, 185, 129, ${Math.min(0.18, 0.05 + Math.abs(sec.dayChangePct) * 0.04)})`
              : `rgba(239, 68, 68, ${Math.min(0.18, 0.05 + Math.abs(sec.dayChangePct) * 0.04)})`;

            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSelectedSector(active ? "ALL" : sec.id)}
                className={`qp-card-lift text-left rounded-xl border p-6 ${
                  active
                    ? "border-[var(--qp-accent)] qp-surface-2"
                    : "qp-border qp-surface"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm qp-text">{sec.id}</h3>
                    <p className="text-xs qp-text-muted mt-0.5 line-clamp-1">{sec.description}</p>
                  </div>
                  <span
                    className="px-2 py-1 rounded font-mono text-xs font-semibold shrink-0"
                    style={{
                      backgroundColor: heatBg,
                      color: up ? "var(--qp-bull)" : "var(--qp-bear)",
                    }}
                  >
                    {formatPercent(sec.dayChangePct)}
                  </span>
                </div>

                <div className="mt-3 pt-3 border-t qp-border flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {sectorStocks.slice(0, 4).map((st) => (
                      <CompanyLogo key={st.symbol} symbol={st.symbol} size="sm" />
                    ))}
                  </div>
                  <div className="text-right text-[11px] qp-text-muted">
                    <div className="font-mono qp-bull">1M {formatPercent(sec.monthChangePct)}</div>
                    <div>{sec.leadMetric}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Clickable Sector Stocks Grid */}
        <div className="rounded-lg border qp-border qp-surface overflow-hidden">
          <div className="px-4 py-3 border-b qp-border flex items-center justify-between">
            <h3 className="font-display font-semibold text-sm qp-text">
              {selectedSector === "ALL" ? "All Market Equities" : `${selectedSector} Watchlist`} (
              {sectorFilteredStocks.length})
            </h3>
            <span className="text-xs qp-text-muted">Click any row for full chart & paper-trade</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b qp-border text-[11px] qp-text-muted">
                  <th className="py-2.5 px-4 font-medium">Stock</th>
                  <th className="py-2.5 px-3 font-medium">Sector</th>
                  <th className="py-2.5 px-3 font-medium">30D Trend</th>
                  <th className="py-2.5 px-3 font-medium text-right">Price ({currency})</th>
                  <th className="py-2.5 px-3 font-medium text-right">1D Change</th>
                  <th className="py-2.5 px-3 font-medium text-right">30D AI Target</th>
                  <th className="py-2.5 px-3 font-medium">Signal</th>
                  <th className="py-2.5 px-4 font-medium text-right">Terminal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)] text-xs">
                {sectorFilteredStocks.map(({ meta, signal, spark }) => {
                  const up = meta.dayChangePct >= 0;
                  const bull = signal.directionalBias === "Bullish";
                  return (
                    <tr
                      key={meta.symbol}
                      onClick={() => selectStock(meta.symbol, true)}
                      className="hover:bg-[var(--qp-surface-2)] cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <CompanyLogo symbol={meta.symbol} size="sm" />
                          <div>
                            <div className="font-mono font-semibold qp-text">{meta.symbol}</div>
                            <div className="text-[11px] qp-text-muted">
                              {meta.shortName} · {meta.exchange}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 qp-text-secondary">{meta.sector}</td>
                      <td className="py-2.5 px-3">
                        <CardSparkline values={spark} positive={up} />
                      </td>
                      <td className="py-3 px-3 font-mono font-medium text-right">
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            tickFlashMap[meta.symbol] === "up"
                              ? "qp-tick-up"
                              : tickFlashMap[meta.symbol] === "down"
                              ? "qp-tick-down"
                              : "qp-text"
                          }`}
                        >
                          {formatMoney(meta.basePrice, meta.nativeCurrency, currency, fxRates)}
                        </span>
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono text-right ${up ? "qp-bull" : "qp-bear"}`}
                      >
                        {formatPercent(meta.dayChangePct)}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-right">
                        <span className="qp-text">
                          {formatMoney(signal.target30d, meta.nativeCurrency, currency, fxRates)}
                        </span>
                        <span
                          className={`ml-1.5 text-[11px] ${
                            signal.expectedReturn30d >= 0 ? "qp-bull" : "qp-bear"
                          }`}
                        >
                          {formatPercent(signal.expectedReturn30d)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`font-semibold ${bull ? "qp-bull" : "qp-bear"}`}>
                          {signal.rating}
                        </span>
                        <span className="font-mono text-[11px] qp-text-muted ml-1.5">
                          {signal.convictionScore}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <span className="inline-flex items-center gap-1 qp-text-secondary hover:qp-text font-medium">
                          Open <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 3: Latest Market-Moving News Wire */}
      <section className="rounded-lg border qp-border qp-surface overflow-hidden">
        <div className="px-5 py-3.5 border-b qp-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Newspaper className="w-4 h-4 qp-bull" />
            <h2 className="font-display font-bold text-base qp-text">
              Latest Market-Moving News Wire
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setActiveView("news")}
            className="text-xs font-medium qp-bull hover:underline"
          >
            Full News & Impact Timeline →
          </button>
        </div>

        <div className="divide-y divide-[var(--qp-border)]">
          {latestNews.map((item) => {
            const bull = item.sentimentScore >= 0.15;
            const bear = item.sentimentScore <= -0.15;
            return (
              <div
                key={item.id}
                onClick={() => selectStock(item.ticker, true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") selectStock(item.ticker, true);
                }}
                className="px-5 py-3.5 hover:bg-[var(--qp-surface-2)] cursor-pointer transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <CompanyLogo symbol={item.ticker} size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted">
                      <span className="font-mono font-bold qp-text">{item.ticker}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTimeInTz(item.publishedAt, timezone, timeFormat, true)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-mono font-semibold ${
                          bull ? "qp-bull" : bear ? "qp-bear" : "qp-warn"
                        }`}
                      >
                        {item.sentimentLabel} {item.sentimentScore >= 0 ? "+" : ""}
                        {item.sentimentScore.toFixed(2)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Impact {item.impactScore}/100</span>
                    </div>
                    <h3 className="text-sm font-medium qp-text mt-0.5 leading-snug">
                      {item.title}
                    </h3>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0 pl-10 md:pl-0 font-mono text-xs">
                  {item.actual24hPct !== undefined && (
                    <span className={item.actual24hPct >= 0 ? "qp-bull" : "qp-bear"}>
                      24h {formatPercent(item.actual24hPct)}
                    </span>
                  )}
                  <span className="font-sans qp-text-secondary inline-flex items-center gap-1">
                    Analyze <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
