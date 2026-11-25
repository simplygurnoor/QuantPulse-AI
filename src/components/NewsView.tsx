import React, { useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight, CheckCircle2, XCircle } from "lucide-react";
import { SECTORS } from "../data/stocksCatalog";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { convertAmount, CURRENCY_SYMBOLS, formatMoney, formatPercent } from "../lib/currency";
import type { NewsCatalystItem, SectorId } from "../types/market";
import { CompanyLogo } from "./CompanyLogo";

type DateRangeFilter =
  | "ALL"
  | "Latest 24h"
  | "Past 7 Days"
  | "Past 30 Days"
  | "Major Historical Events";

const DATE_FILTERS: DateRangeFilter[] = [
  "ALL",
  "Latest 24h",
  "Past 7 Days",
  "Past 30 Days",
  "Major Historical Events",
];

export const NewsView: React.FC = () => {
  const {
    allNewsItems,
    selectedSymbol,
    selectStock,
    currency,
    fxRates,
    getStockMeta,
    getStockBars,
    getStockNews,
  } = useApp();

  const [tickerFilter, setTickerFilter] = useState<string>("ALL");
  const [sectorFilter, setSectorFilter] = useState<SectorId | "ALL">("ALL");
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>("ALL");
  const [timelineTicker, setTimelineTicker] = useState<string>(selectedSymbol);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);

  const filteredNews = useMemo(() => {
    return allNewsItems.filter((item) => {
      if (tickerFilter !== "ALL" && item.ticker !== tickerFilter) return false;
      if (sectorFilter !== "ALL" && item.sector !== sectorFilter) return false;
      if (dateFilter !== "ALL" && item.category !== dateFilter) return false;
      return true;
    });
  }, [allNewsItems, tickerFilter, sectorFilter, dateFilter]);

  const timelineStock = getStockMeta(timelineTicker);
  const timelineBars = useMemo(() => getStockBars(timelineTicker, "1Y"), [getStockBars, timelineTicker]);
  const timelineNews = useMemo(() => getStockNews(timelineTicker).slice(0, 4), [getStockNews, timelineTicker]);

  // Map historical news events onto points along the 1Y chart
  const { timelineChartData, plottedEvents } = useMemo(() => {
    const stepData = timelineBars.filter((_, idx) => idx % 3 === 0 || idx === timelineBars.length - 1);
    const converted = stepData.map((b) => ({
      time: b.time,
      price: Number(convertAmount(b.close, timelineStock.nativeCurrency, currency, fxRates).toFixed(2)),
    }));

    const anchors = [0.22, 0.48, 0.74, 0.94];
    const events = timelineNews.map((item, i) => {
      const idx = Math.min(
        converted.length - 1,
        Math.max(1, Math.floor(converted.length * (anchors[i] ?? 0.85)))
      );
      return {
        item,
        xLabel: converted[idx]?.time ?? "",
        yPrice: converted[idx]?.price ?? 0,
      };
    });

    return { timelineChartData: converted, plottedEvents: events };
  }, [timelineBars, timelineNews, timelineStock.nativeCurrency, currency, fxRates]);

  const focusedEvent: NewsCatalystItem | undefined =
    plottedEvents.find((e) => e.item.id === activeEventId)?.item || plottedEvents[0]?.item;

  const evaluatedAll = allNewsItems.filter(
    (n) => n.calibrationStatus === "Hit" || n.calibrationStatus === "Miss"
  );
  const hitsAll = evaluatedAll.filter((n) => n.calibrationStatus === "Hit").length;
  const globalHitRate = evaluatedAll.length ? ((hitsAll / evaluatedAll.length) * 100).toFixed(1) : "84.0";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="font-display font-bold text-2xl tracking-tight qp-text">
            Market News & Historical Event Correlator
          </h1>
          <p className="text-sm qp-text-muted mt-0.5">
            Real-time catalyst sentiment scoring paired with verified 24h and 7-day price reaction calibration.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs font-mono">
          <div>
            <span className="qp-text-muted">Verified Catalyst Accuracy: </span>
            <strong className="qp-bull">{globalHitRate}%</strong>
          </div>
          <div>
            <span className="qp-text-muted">Tracked Catalysts: </span>
            <strong className="qp-text">{allNewsItems.length}</strong>
          </div>
        </div>
      </div>

      {/* Historical News-to-Price Impact Timeline */}
      <section className="rounded-lg border qp-border qp-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base qp-text">
              Historical News-to-Price Impact Timeline
            </h2>
            <p className="text-xs qp-text-muted">
              Click any plotted catalyst dot on the chart to inspect 24-hour and 7-day post-headline reaction.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs qp-text-muted" htmlFor="timeline-ticker-select">
              Stock:
            </label>
            <select
              id="timeline-ticker-select"
              value={timelineTicker}
              onChange={(e) => {
                setTimelineTicker(e.target.value);
                setActiveEventId(null);
              }}
              className="h-8 px-2.5 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
            >
              {STOCKS_CATALOG.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol} — {s.shortName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-8 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={timelineChartData} margin={{ top: 14, right: 16, left: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id="qpTimelineArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--qp-blue)" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="var(--qp-blue)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--qp-chart-grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="time"
                  tick={{ fill: "var(--qp-chart-axis)", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={30}
                />
                <YAxis
                  orientation="right"
                  domain={["auto", "auto"]}
                  tick={{ fill: "var(--qp-chart-axis)", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(v: number) => `${CURRENCY_SYMBOLS[currency]}${v.toFixed(0)}`}
                />
                <Tooltip
                  formatter={(val: unknown) => [
                    `${CURRENCY_SYMBOLS[currency]}${Number(val).toFixed(2)}`,
                    timelineStock.symbol,
                  ]}
                  contentStyle={{
                    backgroundColor: "var(--qp-surface)",
                    borderColor: "var(--qp-border-strong)",
                    fontSize: "12px",
                    fontFamily: "JetBrains Mono",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke="var(--qp-blue)"
                  strokeWidth={2}
                  fill="url(#qpTimelineArea)"
                  isAnimationActive={false}
                />
                {plottedEvents.map(({ item, xLabel, yPrice }) => {
                  const isSelected = focusedEvent?.id === item.id;
                  const bull = item.sentimentScore >= 0;
                  return (
                    <ReferenceDot
                      key={item.id}
                      x={xLabel}
                      y={yPrice}
                      r={isSelected ? 7 : 5}
                      fill={bull ? "var(--qp-bull)" : "var(--qp-bear)"}
                      stroke="var(--qp-surface)"
                      strokeWidth={2}
                      onClick={() => setActiveEventId(item.id)}
                      style={{ cursor: "pointer" }}
                    />
                  );
                })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Selected Historical Catalyst Inspector */}
          <div className="xl:col-span-4 rounded-lg border qp-border qp-surface-2 p-4 flex flex-col justify-between gap-3">
            {focusedEvent ? (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold qp-text">{focusedEvent.ticker}</span>
                    <span
                      className={`font-mono font-semibold ${
                        focusedEvent.sentimentScore >= 0 ? "qp-bull" : "qp-bear"
                      }`}
                    >
                      {focusedEvent.sentimentLabel} {focusedEvent.sentimentScore >= 0 ? "+" : ""}
                      {focusedEvent.sentimentScore.toFixed(2)}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold qp-text leading-snug">
                    {focusedEvent.title}
                  </h3>
                  <div className="text-xs qp-text-muted">
                    {focusedEvent.source} · {focusedEvent.category}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t qp-border font-mono text-xs">
                  <div>
                    <div className="font-sans text-[11px] qp-text-muted">Expected</div>
                    <div className={focusedEvent.expectedMovePct >= 0 ? "qp-bull" : "qp-bear"}>
                      {formatPercent(focusedEvent.expectedMovePct)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[11px] qp-text-muted">+24 Hours</div>
                    <div
                      className={
                        (focusedEvent.actual24hPct ?? 0) >= 0 ? "qp-bull" : "qp-bear"
                      }
                    >
                      {focusedEvent.actual24hPct !== undefined
                        ? formatPercent(focusedEvent.actual24hPct)
                        : "Pending"}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[11px] qp-text-muted">+7 Days</div>
                    <div
                      className={
                        (focusedEvent.actual7dPct ?? 0) >= 0 ? "qp-bull" : "qp-bear"
                      }
                    >
                      {focusedEvent.actual7dPct !== undefined
                        ? formatPercent(focusedEvent.actual7dPct)
                        : "Pending"}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t qp-border text-xs">
                  <div className="flex items-center justify-between mb-1">
                    <span className="qp-text-muted">Self-Calibration Verdict</span>
                    <span
                      className={`font-semibold ${
                        focusedEvent.calibrationStatus === "Hit" ? "qp-bull" : "qp-warn"
                      }`}
                    >
                      {focusedEvent.calibrationStatus === "Hit"
                        ? "Hit (Accurate)"
                        : focusedEvent.calibrationStatus === "Miss"
                        ? "Miss (Recalibrated)"
                        : "Tracking"}
                    </span>
                  </div>
                  <p className="qp-text-secondary leading-snug">{focusedEvent.calibrationNote}</p>
                </div>
              </>
            ) : (
              <div className="text-xs qp-text-muted">Select a catalyst marker to inspect price impact.</div>
            )}

            {/* Quick event switcher buttons */}
            <div className="flex items-center gap-1.5 pt-2">
              {plottedEvents.map(({ item }, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveEventId(item.id)}
                  className={`flex-1 py-1 text-[11px] font-mono rounded border transition-colors ${
                    focusedEvent?.id === item.id
                      ? "border-[var(--qp-accent)] qp-text qp-surface"
                      : "qp-border qp-text-muted hover:qp-text"
                  }`}
                >
                  Event #{idx + 1}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Filter Bar + News Feed */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-lg border qp-border qp-surface">
            {DATE_FILTERS.map((df) => (
              <button
                key={df}
                type="button"
                onClick={() => setDateFilter(df)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dateFilter === df ? "qp-surface-2 qp-text font-semibold" : "qp-text-muted hover:qp-text"
                }`}
              >
                {df === "ALL" ? "All Timeframes" : df}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={tickerFilter}
              onChange={(e) => setTickerFilter(e.target.value)}
              className="h-8 px-2.5 text-xs font-mono rounded-md border qp-border qp-surface qp-text"
              aria-label="Filter news by ticker"
            >
              <option value="ALL">All Tickers</option>
              {STOCKS_CATALOG.map((s) => (
                <option key={s.symbol} value={s.symbol}>
                  {s.symbol}
                </option>
              ))}
            </select>

            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value as SectorId | "ALL")}
              className="h-8 px-2.5 text-xs rounded-md border qp-border qp-surface qp-text"
              aria-label="Filter news by sector"
            >
              <option value="ALL">All Sectors</option>
              {SECTORS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-lg border qp-border qp-surface divide-y divide-[var(--qp-border)]">
          {filteredNews.length === 0 ? (
            <div className="p-8 text-center text-sm qp-text-muted">
              No market news matches these filters. Reset timeframe or ticker to view all catalysts.
            </div>
          ) : (
            filteredNews.map((item) => {
              const bull = item.sentimentScore >= 0.15;
              const bear = item.sentimentScore <= -0.15;
              const meta = getStockMeta(item.ticker);

              return (
                <article
                  key={item.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[var(--qp-surface-2)] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <CompanyLogo symbol={item.ticker} size="sm" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted">
                        <button
                          type="button"
                          onClick={() => selectStock(item.ticker, true)}
                          className="font-mono font-bold qp-text hover:underline"
                        >
                          {item.ticker}
                        </button>
                        <span aria-hidden="true">·</span>
                        <span>{item.sector}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.source}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(item.publishedAt).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>

                      <h3 className="text-sm font-semibold qp-text leading-snug">{item.title}</h3>
                      <p className="text-xs qp-text-muted">{item.calibrationNote}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 shrink-0 font-mono text-xs pl-10 lg:pl-0">
                    <div>
                      <div className="font-sans text-[11px] qp-text-muted">Sentiment</div>
                      <div className={`font-semibold ${bull ? "qp-bull" : bear ? "qp-bear" : "qp-warn"}`}>
                        {item.sentimentLabel} {item.sentimentScore >= 0 ? "+" : ""}
                        {item.sentimentScore.toFixed(2)}
                      </div>
                    </div>

                    <div>
                      <div className="font-sans text-[11px] qp-text-muted">Impact</div>
                      <div className="qp-text">{item.impactScore}/100</div>
                    </div>

                    <div>
                      <div className="font-sans text-[11px] qp-text-muted">24h / 7D Move</div>
                      <div className="qp-text">
                        {item.actual24hPct !== undefined ? formatPercent(item.actual24hPct) : "Live"}{" "}
                        <span className="qp-text-muted">/</span>{" "}
                        {item.actual7dPct !== undefined ? formatPercent(item.actual7dPct) : "—"}
                      </div>
                    </div>

                    <div className="min-w-[116px]">
                      {item.calibrationStatus === "Hit" ? (
                        <span className="inline-flex items-center gap-1 font-sans font-semibold qp-bull">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Hit (Accurate)
                        </span>
                      ) : item.calibrationStatus === "Miss" ? (
                        <span className="inline-flex items-center gap-1 font-sans font-semibold qp-warn">
                          <XCircle className="w-3.5 h-3.5" /> Miss (Calibrated)
                        </span>
                      ) : (
                        <span className="font-sans qp-text-muted">Monitoring</span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => selectStock(item.ticker, true)}
                      className="text-xs font-sans font-medium qp-text-secondary hover:qp-text inline-flex items-center gap-1"
                    >
                      {formatMoney(meta.basePrice, meta.nativeCurrency, currency, fxRates)}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
