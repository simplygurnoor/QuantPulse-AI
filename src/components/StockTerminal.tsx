import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  BellPlus,
  BookmarkCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  GitCompareArrows,
  Loader2,
  RefreshCw,
  Star,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { convertAmount, CURRENCY_SYMBOLS, formatMoney, formatPercent } from "../lib/currency";
import { formatDateTimeInTz } from "../lib/localization";
import { getExchangeGroupForSymbol, getMarketSessionStatus } from "../lib/marketHours";
import { classifyNewsCatalyst } from "../lib/quantEngine";
import { safeFetchJson } from "../lib/safeJson";
import { CompanyLogo } from "./CompanyLogo";
import { InteractiveChart } from "./InteractiveChart";

interface DeepAIReasoning {
  summary: string;
  technicalDriver: string;
  newsDriver: string;
  riskInvalidation: string;
}

export const StockTerminal: React.FC = () => {
  const {
    selectedSymbol,
    currency,
    fxRates,
    timezone,
    timeFormat,
    marketNow,
    tickFlashMap,
    watchlist,
    toggleWatchlist,
    timeframe,
    setActiveView,
    navigationOrigin,
    goBackFromStock,
    setCompareSymbols,
    portfolio,
    executeTrade,
    getStockMeta,
    getStockBars,
    getStockNews,
    getStockSignal,
    addPriceAlert,
    logPrediction,
    isFetchingSymbol,
    showToast,
  } = useApp();

  const stock = getStockMeta(selectedSymbol);
  const bars = getStockBars(selectedSymbol, timeframe);
  const signal = getStockSignal(selectedSymbol, "6M");
  const stockNews = getStockNews(selectedSymbol);
  const inWatchlist = watchlist.includes(stock.symbol);
  const up = stock.dayChangePct >= 0;
  const isBullSignal = signal.directionalBias === "Bullish";
  const tickFlash = tickFlashMap[stock.symbol];

  const exchangeGroup = getExchangeGroupForSymbol(stock.symbol);
  const marketSession = useMemo(
    () => getMarketSessionStatus(exchangeGroup, timezone, timeFormat, marketNow),
    [exchangeGroup, timezone, timeFormat, marketNow]
  );

  // Owned position in this ticker (real user state)
  const ownedHolding = useMemo(
    () => portfolio.find((h) => h.symbol === stock.symbol),
    [portfolio, stock.symbol]
  );

  // Paper-Trade / Buy-Sell Action Panel state
  const [tradeSide, setTradeSide] = useState<"BUY" | "SELL">("BUY");
  const [tradeShares, setTradeShares] = useState("10");
  const [customPriceMode, setCustomPriceMode] = useState(false);
  const [customPriceInput, setCustomPriceInput] = useState("");
  const [orderType, setOrderType] = useState<"Paper Trade" | "Logged Trade">("Paper Trade");

  // Price Alert state
  const [showAlertForm, setShowAlertForm] = useState(false);
  const [alertCondition, setAlertCondition] = useState<"above" | "below">("above");
  const [alertPriceInput, setAlertPriceInput] = useState("");

  // AI Reasoning state
  const [deepReasoningMap, setDeepReasoningMap] = useState<Record<string, DeepAIReasoning>>({});
  const [reasoningLoading, setReasoningLoading] = useState(false);

  const deepReasoning = deepReasoningMap[stock.symbol];

  const handleRefreshDeepReasoning = async () => {
    setReasoningLoading(true);
    const result = await safeFetchJson<DeepAIReasoning>("/api/ai/reasoning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: stock.symbol,
        name: stock.name,
        metrics: {
          rating: signal.rating,
          convictionScore: signal.convictionScore,
          price: formatMoney(signal.currentPrice, stock.nativeCurrency, currency, fxRates),
          target7d: formatMoney(signal.target7d, stock.nativeCurrency, currency, fxRates),
          target30d: formatMoney(signal.target30d, stock.nativeCurrency, currency, fxRates),
          target1y: formatMoney(signal.target1y, stock.nativeCurrency, currency, fxRates),
          rsi: signal.rsi14,
          macd: signal.macdValue,
          ema50: formatMoney(signal.ema50, stock.nativeCurrency, currency, fxRates),
          sma200: formatMoney(signal.sma200, stock.nativeCurrency, currency, fxRates),
          volumeSurge: signal.volumeRatio20,
          regime: signal.regime,
          zScore20: signal.zScore20,
          relativeStrengthPct: signal.relativeStrengthPct,
          atrPct: signal.atrPct,
          backtestAccuracy: signal.rolling30dHitRate,
          newsSentiment: signal.newsSentimentAggregate,
          sentimentWeight: signal.calibratedSentimentWeight,
        },
        headlines: stockNews.slice(0, 4).map((n) => n.title),
      }),
    });

    if (result.ok && result.data?.summary) {
      setDeepReasoningMap((prev) => ({ ...prev, [stock.symbol]: result.data as DeepAIReasoning }));
    } else {
      // Graceful local synthesis fallback — never throws raw JSON error
      setDeepReasoningMap((prev) => ({
        ...prev,
        [stock.symbol]: {
          summary: signal.reasoningSummary,
          technicalDriver: `Price trades ${
            signal.currentPrice >= signal.ema50 ? "above" : "below"
          } 50-EMA (${formatMoney(signal.ema50, stock.nativeCurrency, currency, fxRates)}) with ${signal.macdTrend.toLowerCase()} and RSI at ${signal.rsi14.toFixed(1)}.`,
          newsDriver: `Calibrated news sentiment (${
            signal.newsSentimentAggregate >= 0 ? "+" : ""
          }${signal.newsSentimentAggregate.toFixed(2)}) weighted at ${signal.calibratedSentimentWeight}x across ${
            stockNews.length
          } tracked catalysts.`,
          riskInvalidation: `Thesis invalidates on a daily close ${
            isBullSignal ? "below" : "above"
          } ${formatMoney(signal.stopLoss, stock.nativeCurrency, currency, fxRates)}.`,
        },
      }));
    }
    setReasoningLoading(false);
  };

  const livePriceDisplay = convertAmount(stock.basePrice, stock.nativeCurrency, currency, fxRates);
  const parsedShares = parseFloat(tradeShares) || 0;
  const execPriceDisplay =
    customPriceMode && parseFloat(customPriceInput) > 0
      ? parseFloat(customPriceInput)
      : livePriceDisplay;
  const estimatedOrderDisplay = Math.max(0, parsedShares * execPriceDisplay);

  const handleExecuteTrade = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedShares) || parsedShares <= 0) {
      showToast("Enter a valid share quantity.");
      return;
    }
    const execPriceNative = convertAmount(execPriceDisplay, currency, stock.nativeCurrency, fxRates);
    const ok = executeTrade(
      stock.symbol,
      tradeSide,
      parsedShares,
      Number(execPriceNative.toFixed(2)),
      orderType
    );
    if (ok && tradeSide === "SELL") {
      setTradeShares("5");
    }
  };

  const handleAddAlertSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const displayTarget = parseFloat(alertPriceInput);
    if (!Number.isFinite(displayTarget) || displayTarget <= 0) {
      showToast("Enter a valid target price.");
      return;
    }
    const nativeTarget = convertAmount(displayTarget, currency, stock.nativeCurrency, fxRates);
    addPriceAlert(stock.symbol, alertCondition, Number(nativeTarget.toFixed(2)));
    setShowAlertForm(false);
    setAlertPriceInput("");
  };

  const factorRows = [
    { label: "Momentum Breakout", value: signal.factors.momentumBreakout },
    { label: "Volume Surge", value: signal.factors.volumeSurgeScore },
    { label: "Institutional Trend", value: signal.factors.institutionalTrend },
    { label: "Calibrated News Catalyst", value: signal.factors.newsCatalystScore },
  ];

  const evaluatedNews = stockNews.filter(
    (n) => n.calibrationStatus === "Hit" || n.calibrationStatus === "Miss"
  );
  const hitCount = evaluatedNews.filter((n) => n.calibrationStatus === "Hit").length;

  const ownedPnlDisplay = ownedHolding
    ? convertAmount(
        (stock.basePrice - ownedHolding.avgBuyPriceNative) * ownedHolding.shares,
        stock.nativeCurrency,
        currency,
        fxRates
      )
    : 0;
  const ownedPnlPct =
    ownedHolding && ownedHolding.avgBuyPriceNative > 0
      ? ((stock.basePrice - ownedHolding.avgBuyPriceNative) / ownedHolding.avgBuyPriceNative) * 100
      : 0;

  return (
    <div className="space-y-6">
      {/* Contextual Focus-Mode Back Navigation Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={goBackFromStock}
            className="qp-tactile min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-3.5 rounded-lg border qp-border qp-surface hover:border-[var(--qp-border-strong)] hover:bg-[var(--qp-surface-2)] inline-flex items-center gap-2 text-xs font-semibold qp-text whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 qp-bull" />
            <span>Back to {navigationOrigin.label}</span>
          </button>
          <span className="hidden sm:inline text-xs qp-text-muted">/</span>
          <span className="hidden sm:inline font-mono text-xs font-semibold qp-text-secondary truncate">
            {stock.symbol}
          </span>
        </div>
        <span className="text-[11px] qp-text-muted hidden sm:inline">
          Full-screen focus view
        </span>
      </div>

      {/* Live Exchange Open / Closed Status Banner */}
      <div
        className={`rounded-xl border px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
          marketSession.isOpen
            ? "border-emerald-500/25 bg-emerald-500/8"
            : "border-amber-500/25 bg-amber-500/8"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {marketSession.isOpen && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                marketSession.isOpen ? "bg-emerald-500" : "bg-amber-400"
              }`}
            />
          </span>
          <span className={`font-semibold ${marketSession.isOpen ? "qp-bull" : "qp-warn"}`}>
            {marketSession.exchangeGroup} · {marketSession.statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-2 qp-text-secondary">
          <Clock className="w-3.5 h-3.5 qp-text-muted shrink-0" />
          <span>{marketSession.nextEventBanner}</span>
        </div>
      </div>

      {/* Stock Terminal Identity Header */}
      <div className="rounded-xl border qp-border qp-surface p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <CompanyLogo symbol={stock.symbol} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <h1 className="qp-fluid-h1 font-display font-bold tracking-tight qp-text">
                  {stock.name}
                </h1>
                <span className="font-mono font-semibold text-sm qp-text-muted">{stock.symbol}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted mt-0.5">
                <span>{stock.exchange}</span>
                <span aria-hidden="true">·</span>
                <span>{stock.sector}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Mkt Cap{" "}
                  <span className="font-mono qp-text-secondary">
                    {formatMoney(stock.marketCapBillionsUSD * 1e9, "USD", currency, fxRates, {
                      compact: true,
                    })}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  P/E <span className="font-mono qp-text-secondary">{stock.peRatio.toFixed(1)}x</span>
                </span>
                {isFetchingSymbol && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 qp-bull">
                      <Loader2 className="w-3 h-3 animate-spin" /> Syncing quote
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-5">
            <div className="text-left lg:text-right">
              <div
                className={`qp-fluid-price font-mono font-bold tracking-tight rounded-md px-2 -mx-2 py-0.5 ${
                  tickFlash === "up"
                    ? "qp-tick-up"
                    : tickFlash === "down"
                    ? "qp-tick-down"
                    : "qp-text"
                }`}
              >
                {formatMoney(stock.basePrice, stock.nativeCurrency, currency, fxRates)}
              </div>
              <div className="flex items-center lg:justify-end gap-2 text-xs font-mono mt-0.5">
                <span className={`font-semibold inline-flex items-center gap-1 ${up ? "qp-bull" : "qp-bear"}`}>
                  {up ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                  {formatPercent(stock.dayChangePct)}
                </span>
                <span className="qp-text-muted">·</span>
                <span className="qp-text-muted">
                  52W {formatMoney(stock.low52w, stock.nativeCurrency, currency, fxRates)} –{" "}
                  {formatMoney(stock.high52w, stock.nativeCurrency, currency, fxRates)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => toggleWatchlist(stock.symbol)}
                className={`qp-tactile min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                  inWatchlist
                    ? "border-[var(--qp-accent)] qp-bull qp-surface-2"
                    : "qp-border qp-surface-2 qp-text-secondary hover:qp-text"
                }`}
              >
                {inWatchlist ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Star className="w-3.5 h-3.5" />}
                {inWatchlist ? "Watching" : "Watchlist"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setCompareSymbols([
                    stock.symbol,
                    stock.symbol === "NVDA" ? "AMD" : stock.symbol === "RELIANCE.NS" ? "TCS.NS" : "NVDA",
                  ]);
                  setActiveView("compare");
                }}
                className="qp-tactile min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-3 rounded-lg border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text flex items-center gap-1.5 whitespace-nowrap"
              >
                <GitCompareArrows className="w-3.5 h-3.5 qp-bull" />
                Compare
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowAlertForm(!showAlertForm);
                  setAlertPriceInput(
                    convertAmount(stock.basePrice * 1.03, stock.nativeCurrency, currency, fxRates).toFixed(2)
                  );
                }}
                className="qp-tactile min-h-[44px] sm:min-h-[36px] h-11 sm:h-9 px-3 rounded-lg border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text flex items-center gap-1.5 whitespace-nowrap"
              >
                <BellPlus className="w-3.5 h-3.5" />
                Set Alert
              </button>
            </div>
          </div>
        </div>

        {/* Inline Quick Price Alert Form */}
        {showAlertForm && (
          <form
            onSubmit={handleAddAlertSubmit}
            className="mt-4 pt-4 border-t qp-border flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block text-[11px] qp-text-muted mb-1">Trigger Condition</label>
              <select
                value={alertCondition}
                onChange={(e) => setAlertCondition(e.target.value as "above" | "below")}
                className="h-8 px-2.5 text-xs rounded border qp-border qp-surface-2 qp-text"
              >
                <option value="above">Price crosses above</option>
                <option value="below">Price drops below</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] qp-text-muted mb-1">
                Target Price ({CURRENCY_SYMBOLS[currency]})
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={alertPriceInput}
                onChange={(e) => setAlertPriceInput(e.target.value)}
                className="h-8 w-36 px-2.5 text-xs font-mono rounded border qp-border qp-surface-2 qp-text"
              />
            </div>
            <button
              type="submit"
              className="h-8 px-4 rounded text-xs font-semibold"
              style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
            >
              Arm Price Alert
            </button>
            <button
              type="button"
              onClick={() => setShowAlertForm(false)}
              className="h-8 px-3 text-xs qp-text-muted hover:qp-text"
            >
              Cancel
            </button>
          </form>
        )}
      </div>

      {/* Primary Focal Anchor: Interactive TradingView-Grade Chart */}
      <InteractiveChart stock={stock} bars={bars} signal={signal} />

      {/* Buy / Sell / Paper-Trade Action Panel + High-Conviction AI Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6">
        {/* Left 4 Cols: Real Buy / Sell / Paper-Trade Action Ticket */}
        <section className="xl:col-span-4 rounded-lg border qp-border qp-surface p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b qp-border">
              <div>
                <h2 className="font-display font-bold text-base qp-text">
                  Trade & Paper-Trade {stock.symbol}
                </h2>
                <p className="text-xs qp-text-muted">Updates your real portfolio & live P&L</p>
              </div>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value as "Paper Trade" | "Logged Trade")}
                className="h-7 px-2 text-[11px] rounded border qp-border qp-surface-2 qp-text"
                aria-label="Order mode"
              >
                <option value="Paper Trade">Paper Trade</option>
                <option value="Logged Trade">Log Real Trade</option>
              </select>
            </div>

            {/* Buy / Sell Segmented Toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border qp-border qp-surface-2">
              <button
                type="button"
                onClick={() => setTradeSide("BUY")}
                className={`qp-tactile min-h-[40px] sm:min-h-0 py-2 text-xs font-bold rounded-md ${
                  tradeSide === "BUY"
                    ? "bg-emerald-500 text-[#04130d]"
                    : "qp-text-muted hover:qp-text"
                }`}
              >
                Buy {stock.symbol}
              </button>
              <button
                type="button"
                onClick={() => setTradeSide("SELL")}
                className={`qp-tactile min-h-[40px] sm:min-h-0 py-2 text-xs font-bold rounded-md ${
                  tradeSide === "SELL"
                    ? "bg-red-500 text-white"
                    : "qp-text-muted hover:qp-text"
                }`}
              >
                Sell {stock.symbol}
              </button>
            </div>

            <form onSubmit={handleExecuteTrade} className="space-y-3.5">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label className="qp-text-secondary">Quantity (Shares)</label>
                  <span className="font-mono text-[11px] qp-text-muted">
                    Owned: {ownedHolding ? ownedHolding.shares : 0}
                  </span>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={tradeShares}
                  onChange={(e) => setTradeShares(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono rounded-md border qp-border qp-surface-2 qp-text focus:outline-none focus:border-[var(--qp-accent)]"
                />
                <div className="flex items-center gap-1.5 mt-2">
                  {[5, 10, 25, 50].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setTradeShares(String(q))}
                      className="qp-tactile min-h-[38px] sm:min-h-0 flex-1 py-1 text-[11px] font-mono rounded border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] qp-text-secondary"
                    >
                      {q}
                    </button>
                  ))}
                  {tradeSide === "SELL" && ownedHolding && (
                    <button
                      type="button"
                      onClick={() => setTradeShares(String(ownedHolding.shares))}
                      className="qp-tactile min-h-[38px] sm:min-h-0 px-2 py-1 text-[11px] font-mono rounded border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] qp-bull"
                    >
                      Max
                    </button>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label className="qp-text-secondary">
                    Execution Price ({CURRENCY_SYMBOLS[currency]})
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomPriceMode(!customPriceMode);
                      setCustomPriceInput(livePriceDisplay.toFixed(2));
                    }}
                    className="text-[11px] qp-bull hover:underline"
                  >
                    {customPriceMode ? "Use Market Price" : "Set Custom Price"}
                  </button>
                </div>
                {customPriceMode ? (
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    value={customPriceInput}
                    onChange={(e) => setCustomPriceInput(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono rounded-md border qp-border qp-surface-2 qp-text focus:outline-none focus:border-[var(--qp-accent)]"
                  />
                ) : (
                  <div className="w-full h-9 px-3 rounded-md border qp-border qp-surface-2 flex items-center justify-between text-xs font-mono">
                    <span className="qp-text-muted">Market</span>
                    <span className="font-semibold qp-text">
                      {formatMoney(stock.basePrice, stock.nativeCurrency, currency, fxRates)}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t qp-border flex items-center justify-between text-xs">
                <span className="qp-text-muted">Estimated Order Value</span>
                <span className="font-mono font-bold text-sm qp-text">
                  {formatMoney(estimatedOrderDisplay, currency, currency, fxRates)}
                </span>
              </div>

              <button
                type="submit"
                disabled={tradeSide === "SELL" && (!ownedHolding || ownedHolding.shares <= 0)}
                className={`qp-tactile w-full min-h-[44px] sm:min-h-[40px] h-11 sm:h-10 rounded-lg text-xs font-bold disabled:opacity-40 ${
                  tradeSide === "BUY"
                    ? "bg-emerald-500 text-[#04130d] hover:bg-emerald-400"
                    : "bg-red-500 text-white hover:bg-red-400"
                }`}
              >
                {tradeSide === "BUY"
                  ? `Buy ${parsedShares || 0} ${stock.symbol} (${orderType})`
                  : `Sell ${parsedShares || 0} ${stock.symbol} (${orderType})`}
              </button>
            </form>
          </div>

          {/* Current Position Summary in This Stock */}
          <div className="pt-3 border-t qp-border text-xs">
            {ownedHolding ? (
              <div className="flex items-center justify-between">
                <div>
                  <div className="qp-text-muted">Your Active Position</div>
                  <div className="font-mono font-semibold qp-text mt-0.5">
                    {ownedHolding.shares} sh @{" "}
                    {formatMoney(
                      ownedHolding.avgBuyPriceNative,
                      stock.nativeCurrency,
                      currency,
                      fxRates
                    )}
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className={ownedPnlDisplay >= 0 ? "qp-bull font-semibold" : "qp-bear font-semibold"}>
                    {formatMoney(ownedPnlDisplay, currency, currency, fxRates, { showSign: true })}
                  </div>
                  <div className={`text-[11px] ${ownedPnlPct >= 0 ? "qp-bull" : "qp-bear"}`}>
                    {formatPercent(ownedPnlPct)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between qp-text-muted">
                <span>Position in {stock.symbol}</span>
                <span className="font-mono">0 shares · $0.00</span>
              </div>
            )}
          </div>
        </section>

        {/* Right 8 Cols: High-Conviction Multi-Factor Signal Breakdown */}
        <section className="xl:col-span-8 rounded-lg border qp-border qp-surface p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b qp-border">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted">
                <span>Multi-Factor Conviction Rating</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold qp-text-secondary">
                  {signal.regime === "Trending"
                    ? "Trending Mode (EMA/MACD)"
                    : "Range-Bound Mode (RSI/BB)"}
                </span>
                <span aria-hidden="true">·</span>
                <span className={`font-mono font-semibold ${signal.volumeConfirmed ? "qp-bull" : "qp-warn"}`}>
                  {signal.volumeConfirmed
                    ? `Vol Confirmed (${signal.volumeRatio20}x)`
                    : `Vol ${signal.volumeRatio20}x (<1.2x caps Strong)`}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-3 mt-1">
                <h2
                  className={`font-display font-extrabold text-2xl tracking-tight ${
                    isBullSignal ? "qp-bull" : "qp-bear"
                  }`}
                >
                  {signal.rating}
                </h2>
                <span className="font-mono text-sm font-semibold qp-text">
                  {signal.convictionScore}/100 Conviction
                </span>
                <span className="text-xs qp-text-muted">
                  · {signal.rolling30dHitRate}% Rolling 30D Hit Rate
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => logPrediction(stock.symbol, "30D", signal)}
              className="h-8 px-3 rounded-md border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5 qp-bull" />
              Log Forecast to Audit
            </button>
          </div>

          {/* Horizon Price Targets & ATR Probability Cone */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <div className="text-xs qp-text-muted">7-Day Target</div>
              <div className="font-mono font-bold text-base qp-text mt-1">
                {formatMoney(signal.target7d, stock.nativeCurrency, currency, fxRates)}
              </div>
              <div className={`font-mono text-xs ${signal.expectedReturn7d >= 0 ? "qp-bull" : "qp-bear"}`}>
                {formatPercent(signal.expectedReturn7d)}
              </div>
            </div>
            <div>
              <div className="text-xs qp-text-muted">30D Base Target</div>
              <div className="font-mono font-bold text-base qp-text mt-1">
                {formatMoney(signal.targetCone30d.base, stock.nativeCurrency, currency, fxRates)}
              </div>
              <div className={`font-mono text-xs ${signal.expectedReturn30d >= 0 ? "qp-bull" : "qp-bear"}`}>
                {formatPercent(signal.expectedReturn30d)}
              </div>
            </div>
            <div>
              <div className="text-xs qp-text-muted">1-Year Target</div>
              <div className="font-mono font-bold text-base qp-text mt-1">
                {formatMoney(signal.target1y, stock.nativeCurrency, currency, fxRates)}
              </div>
              <div className={`font-mono text-xs ${signal.expectedReturn1y >= 0 ? "qp-bull" : "qp-bear"}`}>
                {formatPercent(signal.expectedReturn1y)}
              </div>
            </div>
            <div>
              <div className="text-xs qp-text-muted">Invalidation Stop / R:R</div>
              <div className="font-mono font-bold text-base qp-bear mt-1">
                {formatMoney(signal.stopLoss, stock.nativeCurrency, currency, fxRates)}
              </div>
              <div className="font-mono text-xs qp-text-secondary">
                R:R {signal.riskRewardRatio.toFixed(2)}x
              </div>
            </div>
          </div>

          {/* ATR 30-Day Probability Cone Strip (Low / Base / High) */}
          <div className="rounded-lg border qp-border qp-surface-2 px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="qp-text-muted">30D ATR Cone · Low: </span>
              <strong className="font-mono qp-bear">
                {formatMoney(signal.targetCone30d.low, stock.nativeCurrency, currency, fxRates)}
              </strong>
            </div>
            <div>
              <span className="qp-text-muted">Base Target: </span>
              <strong className="font-mono qp-text">
                {formatMoney(signal.targetCone30d.base, stock.nativeCurrency, currency, fxRates)}
              </strong>
            </div>
            <div>
              <span className="qp-text-muted">High Target: </span>
              <strong className="font-mono qp-bull">
                {formatMoney(signal.targetCone30d.high, stock.nativeCurrency, currency, fxRates)}
              </strong>
            </div>
          </div>

          <div className="pt-4 border-t qp-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="qp-text-muted">
              Actionable Entry Zone:{" "}
              <strong className="font-mono qp-text">
                {formatMoney(signal.entryLow, stock.nativeCurrency, currency, fxRates)} –{" "}
                {formatMoney(signal.entryHigh, stock.nativeCurrency, currency, fxRates)}
              </strong>
            </span>
            <span className="qp-text-muted">
              ATR (14):{" "}
              <strong className="font-mono qp-text">
                {formatMoney(signal.atr14, stock.nativeCurrency, currency, fxRates)} ({signal.atrPct}%)
              </strong>{" "}
              · Vol: <strong className="font-mono qp-text">{signal.volatilityAnnual}%</strong>
            </span>
          </div>

          {/* 4-Factor Conviction Attribution Bars */}
          <div className="pt-4 border-t qp-border space-y-3">
            <div className="text-xs font-semibold qp-text-secondary">
              Multi-Factor Signal Attribution
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              {factorRows.map((f) => {
                const pos = f.value >= 0;
                const pctWidth = Math.min(100, Math.max(8, Math.abs(f.value)));
                return (
                  <div key={f.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="qp-text-secondary">{f.label}</span>
                      <span className={`font-mono font-semibold ${pos ? "qp-bull" : "qp-bear"}`}>
                        {pos ? "+" : ""}
                        {f.value}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full qp-surface-2 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${pctWidth}%`,
                          backgroundColor: pos ? "var(--qp-bull)" : "var(--qp-bear)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Technical Metrics Table Grid */}
          <div className="pt-4 border-t qp-border grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="qp-text-muted">RSI (14)</div>
              <div className="font-mono font-semibold qp-text mt-0.5">
                {signal.rsi14.toFixed(1)}{" "}
                <span className="font-sans font-normal qp-text-muted">
                  ({signal.rsi14 > 70 ? "Overbought" : signal.rsi14 < 30 ? "Oversold" : "Balanced"})
                </span>
              </div>
            </div>
            <div>
              <div className="qp-text-muted">50-EMA / 200-SMA</div>
              <div className="font-mono font-semibold qp-text mt-0.5">
                {formatMoney(signal.ema50, stock.nativeCurrency, currency, fxRates)} /{" "}
                {formatMoney(signal.sma200, stock.nativeCurrency, currency, fxRates)}
              </div>
            </div>
            <div>
              <div className="qp-text-muted">MACD (12/26/9)</div>
              <div
                className={`font-mono font-semibold mt-0.5 ${
                  signal.macdValue >= signal.macdSignal ? "qp-bull" : "qp-bear"
                }`}
              >
                {signal.macdTrend}
              </div>
            </div>
            <div>
              <div className="qp-text-muted">20D Volume Ratio</div>
              <div className={`font-mono font-semibold mt-0.5 ${signal.volumeConfirmed ? "qp-bull" : "qp-text"}`}>
                {signal.volumeRatio20}x{" "}
                <span className="font-sans font-normal qp-text-muted">
                  ({signal.volumeConfirmed ? "Confirmed" : "Normal"})
                </span>
              </div>
            </div>
            <div>
              <div className="qp-text-muted">20D Price Z-Score</div>
              <div className="font-mono font-semibold qp-text mt-0.5">
                {signal.zScore20 >= 0 ? "+" : ""}
                {signal.zScore20}σ{" "}
                <span className="font-sans font-normal qp-text-muted">
                  ({Math.abs(signal.zScore20) > 1.8 ? "Stretched" : "Normal"})
                </span>
              </div>
            </div>
            <div>
              <div className="qp-text-muted">RS vs {signal.benchmarkSymbol}</div>
              <div
                className={`font-mono font-semibold mt-0.5 ${
                  signal.relativeStrengthPct >= 0 ? "qp-bull" : "qp-bear"
                }`}
              >
                {formatPercent(signal.relativeStrengthPct)}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* AI Reasoning Summary & Fundamental Moat */}
      <section className="rounded-lg border qp-border qp-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b qp-border">
          <div>
            <h2 className="font-display font-bold text-base qp-text">
              AI Reasoning Summary & Upside/Downside Catalysts
            </h2>
            <p className="text-xs qp-text-muted">
              Technical structure fused with calibrated breaking news catalysts for {stock.shortName}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshDeepReasoning}
            disabled={reasoningLoading}
            className="h-8 px-3 rounded-md border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {reasoningLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Deep AI Synthesis
          </button>
        </div>

        <p className="text-sm qp-text-secondary leading-relaxed">
          {deepReasoning?.summary || signal.reasoningSummary}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t qp-border text-xs">
          <div>
            <div className="font-semibold qp-text mb-1">Technical Driver</div>
            <p className="qp-text-secondary leading-relaxed">
              {deepReasoning?.technicalDriver ||
                `Price trades ${
                  signal.currentPrice >= signal.ema50 ? "above" : "below"
                } 50-EMA (${formatMoney(
                  signal.ema50,
                  stock.nativeCurrency,
                  currency,
                  fxRates
                )}) with ${signal.macdTrend.toLowerCase()} and ${signal.bollingerPosition.toLowerCase()}.`}
            </p>
          </div>
          <div>
            <div className="font-semibold qp-text mb-1">News & Moat Catalyst</div>
            <p className="qp-text-secondary leading-relaxed">
              {deepReasoning?.newsDriver || stock.moatSummary}
            </p>
          </div>
          <div>
            <div className="font-semibold qp-bear mb-1">Downside Invalidation</div>
            <p className="qp-text-secondary leading-relaxed">
              {deepReasoning?.riskInvalidation ||
                `Thesis invalidates on a daily close ${
                  isBullSignal ? "below" : "above"
                } ${formatMoney(signal.stopLoss, stock.nativeCurrency, currency, fxRates)}.`}
            </p>
          </div>
        </div>
      </section>

      {/* Stock-Specific Breaking News & Self-Learning Calibration Feedback Loop */}
      <section className="rounded-lg border qp-border qp-surface p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b qp-border">
          <div>
            <h2 className="font-display font-bold text-base qp-text">
              {stock.symbol} Live & Past News Feed · Self-Learning Calibration Loop
            </h2>
            <p className="text-xs qp-text-muted mt-0.5">
              Headlines specific to {stock.shortName} explain why the stock is moving and continuously calibrate sentiment weights.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono shrink-0">
            <div>
              <span className="qp-text-muted">Catalyst Hit Rate: </span>
              <strong className="qp-bull">
                {signal.newsHitRate}% ({hitCount}/{evaluatedNews.length || 1})
              </strong>
            </div>
            <div>
              <span className="qp-text-muted">Auto-Weight: </span>
              <strong className="qp-text">{signal.calibratedSentimentWeight}x</strong>
            </div>
          </div>
        </div>

        <div className="divide-y divide-[var(--qp-border)]">
          {stockNews.slice(0, 6).map((item) => {
            const bull = item.sentimentScore >= 0.15;
            const bear = item.sentimentScore <= -0.15;
            const tierMeta = classifyNewsCatalyst(item);
            const decayPct = Math.round((item.decayWeight ?? tierMeta.decayWeight) * 100);
            return (
              <div
                key={item.id}
                className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted">
                    <span
                      className={`font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded border qp-border ${
                        tierMeta.tier === 1
                          ? "qp-bull qp-surface-2"
                          : tierMeta.tier === 2
                          ? "qp-text-secondary qp-surface-2"
                          : "qp-text-muted"
                      }`}
                    >
                      {item.tierLabel || tierMeta.tierLabel}
                    </span>
                    <span className="font-medium qp-text-secondary">{item.source}</span>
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
                    <span className="font-mono">Decay {decayPct}%</span>
                  </div>

                  <h3 className="text-sm font-medium qp-text leading-snug">{item.title}</h3>
                  <p className="text-xs qp-text-muted">{item.calibrationNote}</p>
                </div>

                <div className="flex items-center gap-5 shrink-0 font-mono text-xs border-t lg:border-t-0 pt-2 lg:pt-0 qp-border">
                  <div>
                    <div className="text-[11px] font-sans qp-text-muted">Expected</div>
                    <div className={item.expectedMovePct >= 0 ? "qp-bull" : "qp-bear"}>
                      {formatPercent(item.expectedMovePct)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans qp-text-muted">Actual 24h</div>
                    <div
                      className={
                        item.actual24hPct === undefined
                          ? "qp-text-muted"
                          : item.actual24hPct >= 0
                          ? "qp-bull"
                          : "qp-bear"
                      }
                    >
                      {item.actual24hPct !== undefined ? formatPercent(item.actual24hPct) : "Tracking"}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-sans qp-text-muted">Actual 7D</div>
                    <div
                      className={
                        item.actual7dPct === undefined
                          ? "qp-text-muted"
                          : item.actual7dPct >= 0
                          ? "qp-bull"
                          : "qp-bear"
                      }
                    >
                      {item.actual7dPct !== undefined ? formatPercent(item.actual7dPct) : "—"}
                    </div>
                  </div>
                  <div className="min-w-[116px] text-right">
                    {item.calibrationStatus === "Hit" ? (
                      <span className="inline-flex items-center gap-1 font-sans font-semibold qp-bull">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Hit (Accurate)
                      </span>
                    ) : item.calibrationStatus === "Miss" ? (
                      <span className="inline-flex items-center gap-1 font-sans font-semibold qp-warn">
                        <XCircle className="w-3.5 h-3.5" /> Miss (Recalibrated)
                      </span>
                    ) : (
                      <span className="font-sans font-medium qp-text-muted">Monitoring 24h</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
