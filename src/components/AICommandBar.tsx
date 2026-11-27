import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Clock,
  Globe,
  History,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { convertAmount, formatMoney, formatPercent } from "../lib/currency";
import type { AICommandResponse } from "../types/market";
import { CompanyLogo } from "./CompanyLogo";

interface SessionQaEntry {
  key: string;
  query: string;
  savedAt: number;
  response: AICommandResponse;
}

const SESSION_HISTORY_KEY = "quantpulse_ai_qa_history_v1";
const MAX_SESSION_HISTORY = 10;

function normalizeClientKey(q: string, currency: string): string {
  return `${currency}:${q.toLowerCase().replace(/[^a-z0-9/.\s]/g, " ").replace(/\s+/g, " ").trim()}`;
}

function loadSessionHistory(): SessionQaEntry[] {
  try {
    const raw = sessionStorage.getItem(SESSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_SESSION_HISTORY) : [];
  } catch {
    return [];
  }
}

function saveSessionHistory(entries: SessionQaEntry[]) {
  try {
    sessionStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_SESSION_HISTORY)));
  } catch {
    // Ignore sessionStorage quota issues
  }
}

function isClientForexQuery(q: string): boolean {
  const lower = q.toLowerCase();
  return /\b(inr|rupee|rupees|usd\/inr|usdinr|eur\/inr|eurinr|gbp\/inr|gbpinr|forex|fx|currency|dollar index|dxy|rbi|exchange rate|depreciat|appreciat)\b/i.test(
    lower
  );
}

export const AICommandBar: React.FC = () => {
  const {
    selectedSymbol,
    currency,
    fxRates,
    macroBenchmarks,
    selectStock,
    getStockMeta,
    getStockSignal,
    getStockNews,
  } = useApp();

  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Analyzing live market & forex feeds...");
  const [streamedText, setStreamedText] = useState("");
  const [response, setResponse] = useState<AICommandResponse | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [history, setHistory] = useState<SessionQaEntry[]>(() => loadSessionHistory());

  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const onFocusSearch = () => {
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    const onCloseOverlays = () => {
      setDrawerOpen(false);
    };
    window.addEventListener("qp:focus-search", onFocusSearch);
    window.addEventListener("qp:close-overlays", onCloseOverlays);
    return () => {
      window.removeEventListener("qp:focus-search", onFocusSearch);
      window.removeEventListener("qp:close-overlays", onCloseOverlays);
      abortRef.current?.abort();
    };
  }, []);

  const quickPrompts = useMemo(
    () => [
      { label: "Will INR increase or decrease?", kind: "fx" as const },
      { label: "USD/INR 7-day outlook", kind: "fx" as const },
      { label: "EUR/INR forecast", kind: "fx" as const },
      { label: "Top NSE momentum stocks", kind: "eq" as const },
      { label: "Best stocks for this week", kind: "eq" as const },
      { label: `Why is ${selectedSymbol} moving?`, kind: "eq" as const },
    ],
    [selectedSymbol]
  );

  // Instant graceful local fallback (supports both Forex & Equity questions with live cached snapshots)
  const buildLocalFallbackResponse = (userQuery: string): AICommandResponse => {
    const q = userQuery.toLowerCase();

    if (isClientForexQuery(userQuery)) {
      const isEur = q.includes("eur");
      const isGbp = q.includes("gbp") || q.includes("pound");
      const sym = isEur ? "EURINR=X" : isGbp ? "GBPINR=X" : "USDINR=X";
      const pair = isEur ? "EUR/INR" : isGbp ? "GBP/INR" : "USD/INR";
      const fx = macroBenchmarks[sym];
      const dxy = macroBenchmarks["DX-Y.NYB"];
      const crude = macroBenchmarks["CL=F"];
      const spot = fx?.price ?? (isEur ? fxRates.INR / fxRates.EUR : isGbp ? fxRates.INR * 1.28 : fxRates.INR);
      const chg = fx?.changePct ?? 0.12;
      const ret20 = fx?.return20dPct ?? 0.45;
      const support = (spot * 0.994).toFixed(2);
      const resistance = (spot * 1.006).toFixed(2);
      const weakening = ret20 > 0.2 || chg > 0.12;

      return {
        headline: `${pair} Live Macro & Technical Outlook`,
        answer: `${pair} trades near ₹${spot.toFixed(2)} (${chg >= 0 ? "+" : ""}${chg.toFixed(
          2
        )}% today), pointing toward ${
          weakening ? "mild INR weakening / depreciation" : "INR stabilization / gradual appreciation"
        } within a ₹${support} – ₹${resistance} RBI-managed range. Watch US Dollar Index (${
          dxy ? `${dxy.price.toFixed(2)} (${dxy.changePct >= 0 ? "+" : ""}${dxy.changePct}%)` : "firm"
        }) and WTI crude ($${crude ? crude.price.toFixed(2) : "71.80"}/bbl) for breakout direction.`,
        sentiment: weakening ? "Bearish" : "Bullish",
        recommendedTickers: ["INFY.NS", "TCS.NS", "HDFCBANK.NS"],
        keyCatalysts: [
          `DXY Dollar Index at ${dxy ? dxy.price.toFixed(2) : "105.40"} sets USD/INR directional pressure`,
          `WTI Crude Oil near $${crude ? crude.price.toFixed(2) : "71.80"}/bbl moderates India's energy import bill`,
          "RBI Repo (~6.50%) vs Fed Funds (~4.25–4.50%) rate carry and >$650B FX reserves cushion sharp INR swings",
        ],
        marketRegime: "RBI-Managed FX Band",
        category: "forex",
        forexSnapshot: {
          pair,
          spotRate: `₹${spot.toFixed(2)}`,
          direction: weakening
            ? "INR Weakening / Depreciation Bias"
            : "INR Strengthening / Appreciation Bias",
          supportLevel: `₹${support}`,
          resistanceLevel: `₹${resistance}`,
          dxyTrend: dxy
            ? `DXY ${dxy.price.toFixed(2)} (${dxy.changePct >= 0 ? "+" : ""}${dxy.changePct}% 1D)`
            : "DXY 105.40 (Firm)",
          crudeOil: crude
            ? `WTI $${crude.price.toFixed(2)} (${crude.changePct >= 0 ? "+" : ""}${crude.changePct}% 1D)`
            : "WTI $71.80/bbl",
          rateDifferential: "RBI ~6.50% vs Fed ~4.25–4.50%",
          horizonOutlook: `7D–30D technical band ₹${support} – ₹${resistance}`,
        },
        cards: [],
        isFallback: true,
        latencyMs: 1,
      };
    }

    const enriched = STOCKS_CATALOG.map((s) => {
      const meta = getStockMeta(s.symbol);
      const sig = getStockSignal(s.symbol, "6M");
      const topNews = getStockNews(s.symbol)[0];
      return { meta, sig, topNews };
    });

    const mentioned = enriched.filter(
      ({ meta }) =>
        q.includes(meta.symbol.toLowerCase()) ||
        q.includes(meta.shortName.toLowerCase()) ||
        q.includes(meta.symbol.replace(".NS", "").toLowerCase())
    );

    let chosen = mentioned;
    if (chosen.length === 0) {
      if (q.includes("india") || q.includes("nse") || q.includes("bse")) {
        chosen = enriched
          .filter(({ meta }) => meta.exchange === "NSE" || meta.exchange === "BSE")
          .sort((a, b) => b.sig.convictionScore - a.sig.convictionScore)
          .slice(0, 3);
      } else if (q.includes("short") || q.includes("breakout") || q.includes("week") || q.includes("momentum")) {
        chosen = enriched
          .filter(({ sig }) => sig.volumeConfirmed || sig.regime === "Trending")
          .sort((a, b) => b.sig.convictionScore - a.sig.convictionScore)
          .slice(0, 3);
      } else {
        chosen = [...enriched]
          .sort((a, b) => b.sig.convictionScore - a.sig.convictionScore)
          .slice(0, 3);
      }
    } else {
      chosen = chosen.slice(0, 3);
    }

    const bullCount = chosen.filter((c) => c.sig.directionalBias === "Bullish").length;
    const sentiment: "Bullish" | "Bearish" | "Neutral" =
      bullCount > chosen.length / 2 ? "Bullish" : bullCount === 0 ? "Bearish" : "Neutral";
    const lead = chosen[0];

    return {
      headline:
        mentioned.length > 0 && lead
          ? `${lead.meta.symbol} Live Multi-Factor Brief`
          : "QuantPulse Live Conviction Screening",
      answer:
        mentioned.length > 0 && lead
          ? `${lead.meta.name} (${lead.meta.symbol}) registers ${lead.sig.rating} (${lead.sig.convictionScore}/100) in ${lead.sig.regime} regime at ${formatMoney(
              lead.meta.basePrice,
              lead.meta.nativeCurrency,
              currency,
              fxRates
            )} (${formatPercent(lead.meta.dayChangePct)} today). ${lead.sig.reasoningSummary}`
          : `Top quantitative picks matching your query are ${chosen
              .map((c) => `${c.meta.symbol} (${c.sig.rating}, RS ${formatPercent(c.sig.relativeStrengthPct)})`)
              .join(", ")} based on regime-adapted momentum, 20D volume confirmation, and tiered news decay.`,
      sentiment,
      recommendedTickers: chosen.map((c) => c.meta.symbol),
      keyCatalysts: chosen.map((c) => `${c.meta.symbol}: ${c.topNews?.title || c.meta.moatSummary}`),
      marketRegime: lead ? `${lead.sig.regime} Regime` : "Multi-Factor Momentum",
      category: "stock",
      isFallback: true,
      latencyMs: 1,
      cards: chosen.map(({ meta, sig, topNews }) => ({
        symbol: meta.symbol,
        companyName: meta.name,
        rating: sig.rating,
        horizon: "30D ATR Cone",
        entryZone: `${formatMoney(sig.entryLow, meta.nativeCurrency, currency, fxRates)} – ${formatMoney(
          sig.entryHigh,
          meta.nativeCurrency,
          currency,
          fxRates
        )}`,
        targetPrice: `${formatMoney(sig.targetCone30d.base, meta.nativeCurrency, currency, fxRates)} (${formatPercent(
          sig.expectedReturn30d
        )})`,
        thesis: sig.reasoningSummary,
        catalyst: topNews?.title || meta.moatSummary,
        keyRisk: `Invalidates on daily close ${
          sig.directionalBias === "Bullish" ? "below" : "above"
        } ${formatMoney(sig.stopLoss, meta.nativeCurrency, currency, fxRates)}.`,
      })),
    };
  };

  const persistToSessionHistory = (userQuery: string, resultData: AICommandResponse) => {
    const key = normalizeClientKey(userQuery, currency);
    setHistory((prev) => {
      const next = [
        { key, query: userQuery, savedAt: Date.now(), response: resultData },
        ...prev.filter((item) => item.key !== key),
      ].slice(0, MAX_SESSION_HISTORY);
      saveSessionHistory(next);
      return next;
    });
  };

  const runCommand = async (promptText: string, bypassSessionCache = false) => {
    const clean = promptText.trim();
    if (!clean) return;

    setQuery(clean);
    setDrawerOpen(true);

    // 1. Instant 0ms SessionStorage Cache Hit
    const clientKey = normalizeClientKey(clean, currency);
    if (!bypassSessionCache) {
      const hit = history.find((h) => h.key === clientKey);
      if (hit) {
        abortRef.current?.abort();
        setLoading(false);
        setStreamedText("");
        setResponse({ ...hit.response, cached: true, latencyMs: 0 });
        return;
      }
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setStreamedText("");
    setResponse(null);
    setStatusMessage("Analyzing live market & forex feeds...");

    const startedAt = performance.now();

    const snapshot = STOCKS_CATALOG.slice(0, 12).map((s) => {
      const meta = getStockMeta(s.symbol);
      const sig = getStockSignal(s.symbol, "6M");
      const topHeadline = getStockNews(s.symbol)[0]?.title ?? "";
      return {
        symbol: s.symbol,
        name: s.name,
        sector: s.sector,
        price: Number(convertAmount(meta.basePrice, meta.nativeCurrency, currency, fxRates).toFixed(2)),
        changePercent: meta.dayChangePct,
        rating: sig.rating,
        conviction: sig.convictionScore,
        target30d: Number(convertAmount(sig.target30d, meta.nativeCurrency, currency, fxRates).toFixed(2)),
        rsi: sig.rsi14,
        topHeadline,
      };
    });

    try {
      const res = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          query: clean,
          activeSymbol: selectedSymbol,
          currency,
          stream: true,
          marketContext: snapshot,
        }),
        signal: controller.signal,
      });

      const contentType = res.headers.get("content-type") || "";

      // Handle SSE Streaming Response (< 1s first token!)
      if (res.ok && contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedDone = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            try {
              const evt = JSON.parse(jsonStr) as {
                type?: string;
                message?: string;
                text?: string;
                data?: AICommandResponse;
                error?: string;
              };

              if (evt.type === "status" && evt.message) {
                setStatusMessage(evt.message);
              } else if (evt.type === "delta" && evt.text) {
                setStreamedText((prev) => prev + evt.text);
              } else if (evt.type === "done" && evt.data) {
                receivedDone = true;
                const normalized: AICommandResponse = {
                  ...evt.data,
                  recommendedTickers: Array.isArray(evt.data.recommendedTickers)
                    ? evt.data.recommendedTickers
                    : [],
                  keyCatalysts: Array.isArray(evt.data.keyCatalysts) ? evt.data.keyCatalysts : [],
                  cards: Array.isArray(evt.data.cards) ? evt.data.cards : [],
                  latencyMs: evt.data.latencyMs ?? Math.round(performance.now() - startedAt),
                  isFallback: false,
                };
                setResponse(normalized);
                setStreamedText("");
                persistToSessionHistory(clean, normalized);
              } else if (evt.type === "error") {
                const fb = buildLocalFallbackResponse(clean);
                setResponse(fb);
                setStreamedText("");
                receivedDone = true;
              }
            } catch {
              // Skip partial/malformed SSE event safely
            }
          }
        }

        if (!receivedDone && !controller.signal.aborted) {
          const fb = buildLocalFallbackResponse(clean);
          setResponse(fb);
        }
      } else if (res.ok) {
        const rawText = await res.text();
        const data = JSON.parse(rawText) as AICommandResponse;
        if (data && typeof data.answer === "string") {
          const normalized: AICommandResponse = {
            ...data,
            recommendedTickers: Array.isArray(data.recommendedTickers) ? data.recommendedTickers : [],
            keyCatalysts: Array.isArray(data.keyCatalysts) ? data.keyCatalysts : [],
            cards: Array.isArray(data.cards) ? data.cards : [],
            latencyMs: data.latencyMs ?? Math.round(performance.now() - startedAt),
            isFallback: false,
          };
          setResponse(normalized);
          persistToSessionHistory(clean, normalized);
        } else {
          setResponse(buildLocalFallbackResponse(clean));
        }
      } else {
        setResponse(buildLocalFallbackResponse(clean));
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        setResponse(buildLocalFallbackResponse(clean));
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runCommand(query);
  };

  const getRatingColor = (rating: string) => {
    const r = rating.toLowerCase();
    if (
      r.includes("strong buy") ||
      r.includes("accumulate") ||
      r.includes("buy") ||
      r === "bullish" ||
      r.includes("strengthen") ||
      r.includes("appreciat")
    ) {
      return "qp-bull";
    }
    if (
      r.includes("sell") ||
      r.includes("trim") ||
      r === "bearish" ||
      r.includes("weaken") ||
      r.includes("depreciat")
    ) {
      return "qp-bear";
    }
    return "qp-warn";
  };

  const usdInrLive = macroBenchmarks["USDINR=X"];
  const prevUsdInrRef = useRef<number | null>(null);
  const [fxTick, setFxTick] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    if (!usdInrLive) return;
    if (prevUsdInrRef.current !== null && prevUsdInrRef.current !== usdInrLive.price) {
      setFxTick(usdInrLive.price > prevUsdInrRef.current ? "up" : "down");
      const timer = setTimeout(() => setFxTick(null), 320);
      prevUsdInrRef.current = usdInrLive.price;
      return () => clearTimeout(timer);
    }
    prevUsdInrRef.current = usdInrLive.price;
  }, [usdInrLive]);

  return (
    <div className="border-b qp-border qp-surface-2 max-w-full overflow-x-clip">
      {/* Pinned Spotlight Bar */}
      <div className="max-w-[1440px] mx-auto px-5 sm:px-6 lg:px-10 py-2.5 flex flex-col gap-2 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 min-w-0">
          <form onSubmit={handleSubmit} className="flex-1 flex items-center gap-2 min-w-0 w-full">
            <div className="relative flex-1 flex items-center min-w-0">
              <Sparkles className="w-4 h-4 qp-bull absolute left-3.5 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Ask stocks or forex... e.g. "Will INR increase or decrease?" or "Why is ${selectedSymbol} moving?"`}
                className="w-full h-10 pl-10 pr-24 text-xs sm:text-sm rounded-lg border qp-border qp-surface qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)] transition-colors duration-150"
                aria-label="AI Command and Research Bar"
              />
              <div className="absolute right-2 flex items-center gap-1.5">
                <button
                  type="submit"
                  disabled={loading || !query.trim()}
                  className="qp-tactile h-7 px-3 rounded-md text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0 flex items-center gap-1"
                  style={{
                    backgroundColor: "var(--qp-accent)",
                    color: "var(--qp-accent-contrast)",
                  }}
                >
                  {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : "Ask AI"}
                </button>
              </div>
            </div>
          </form>

          {/* Live USD/INR Quick Ticker + History Button */}
          <div className="hidden lg:flex items-center gap-2 shrink-0 text-[11px]">
            {usdInrLive && (
              <button
                type="button"
                onClick={() => runCommand("USD/INR 7-day outlook")}
                className="qp-tactile px-3 py-1.5 rounded-lg border qp-border qp-surface hover:border-[var(--qp-border-strong)] font-mono flex items-center gap-1.5"
                title="Click for instant USD/INR AI forecast"
              >
                <Globe className="w-3 h-3 qp-bull" />
                <span className="qp-text-muted">USD/INR</span>
                <span
                  className={`font-semibold rounded px-1 -mx-0.5 ${
                    fxTick === "up"
                      ? "qp-tick-up"
                      : fxTick === "down"
                      ? "qp-tick-down"
                      : "qp-text"
                  }`}
                >
                  ₹{usdInrLive.price.toFixed(2)}
                </span>
                <span className={usdInrLive.changePct >= 0 ? "qp-bear" : "qp-bull"}>
                  {usdInrLive.changePct >= 0 ? "+" : ""}
                  {usdInrLive.changePct}%
                </span>
              </button>
            )}
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!response && history[0]) {
                    setQuery(history[0].query);
                    setResponse({ ...history[0].response, cached: true, latencyMs: 0 });
                  }
                  setDrawerOpen((prev) => !prev);
                }}
                className="qp-tactile px-2.5 py-1 rounded-md border qp-border qp-surface hover:border-[var(--qp-border-strong)] qp-text-secondary hover:qp-text flex items-center gap-1"
                title="Instant session Q&A history"
              >
                <History className="w-3 h-3" />
                <span>Recent ({history.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Instant Quick-Prompt Chips (Currency/Forex + Market) */}
        <div className="qp-scroll-snap flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full min-w-0">
          {quickPrompts.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => runCommand(p.label)}
              disabled={loading}
              className="qp-tactile snap-start min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 text-[11px] font-medium rounded-md border qp-border qp-surface qp-text-secondary hover:qp-text hover:border-[var(--qp-border-strong)] whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              {p.kind === "fx" && <Globe className="w-3 h-3 qp-bull" />}
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Expandable Structured Analyst Drawer (Smooth Accordion + Gemini Shimmer Skeleton) */}
      <div className="qp-accordion" data-open={drawerOpen ? "true" : "false"}>
        <div className="qp-accordion-inner">
          <div className="border-t qp-border qp-surface">
            <div className="max-w-[1440px] mx-auto px-5 sm:px-6 lg:px-10 py-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted">
                    <span className="font-semibold qp-bull inline-flex items-center gap-1">
                      <Zap className="w-3 h-3" />
                      QuantPulse Flash Research
                    </span>
                    <span aria-hidden="true">·</span>
                    {loading ? (
                      <span className="qp-gemini-shimmer-text font-medium">
                        {statusMessage || "Analyzing live market & macro signals..."}
                      </span>
                    ) : (
                      <span>{response?.marketRegime || "Live Multi-Factor Analysis"}</span>
                    )}
                    {response && !loading && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold ${getRatingColor(response.sentiment)}`}>
                          Sentiment: {response.sentiment}
                        </span>
                        {typeof response.latencyMs === "number" && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] inline-flex items-center gap-1 qp-text-secondary">
                              <Clock className="w-3 h-3" />
                              {response.cached
                                ? `${response.latencyMs}ms · Cached`
                                : `${(response.latencyMs / 1000).toFixed(2)}s · Live`}
                            </span>
                          </>
                        )}
                        {response.isFallback && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Local Live Snapshot</span>
                          </>
                        )}
                      </>
                    )}
                  </div>
                  <h3 className="font-display font-bold text-base sm:text-lg qp-text mt-1">
                    {loading
                      ? query || "Analyzing live market & macro signals..."
                      : response?.headline || "Research Output"}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!loading && query.trim() && (
                    <button
                      type="button"
                      onClick={() => runCommand(query, true)}
                      className="h-8 px-2.5 rounded-md border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-[11px] font-medium qp-text-secondary hover:qp-text inline-flex items-center gap-1 transition-colors duration-150"
                      title="Force fresh live query"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span className="hidden sm:inline">Refresh</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="p-1.5 rounded-md qp-text-muted hover:qp-text hover:bg-[var(--qp-surface-hover)] transition-colors duration-150"
                    aria-label="Close research brief"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Gemini-Style Shimmer & Live Token Streaming Preview */}
              {loading && (
                <div className="space-y-4">
                  {streamedText ? (
                    <p className="text-sm qp-text leading-relaxed max-w-4xl">
                      {streamedText}
                      <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-emerald-400 animate-pulse" />
                    </p>
                  ) : (
                    <div className="space-y-2.5 py-1">
                      <div className="flex items-center gap-2 text-xs">
                        <Sparkles className="w-3.5 h-3.5 qp-bull animate-pulse shrink-0" />
                        <span className="qp-gemini-shimmer-text font-medium">
                          Analyzing live market &amp; macro signals...
                        </span>
                      </div>
                      <div className="space-y-2 max-w-3xl">
                        <div className="h-3.5 w-full rounded qp-shimmer-block" />
                        <div className="h-3.5 w-5/6 rounded qp-shimmer-block" />
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="rounded-lg border qp-border qp-surface-2 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-md qp-shimmer-block" />
                            <div className="space-y-1.5">
                              <div className="h-3 w-16 rounded qp-shimmer-block" />
                              <div className="h-2.5 w-24 rounded qp-shimmer-block" />
                            </div>
                          </div>
                          <div className="h-3.5 w-14 rounded qp-shimmer-block" />
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t qp-border">
                          <div className="h-7 rounded qp-shimmer-block" />
                          <div className="h-7 rounded qp-shimmer-block" />
                        </div>
                        <div className="h-3 w-full rounded qp-shimmer-block" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Structured Final Output */}
              {response && !loading && (
                <div className="qp-view-enter space-y-4">
                <p className="text-sm qp-text-secondary leading-relaxed max-w-4xl">
                  {response.answer}
                </p>

                {/* Dedicated Forex / Currency Outlook Card */}
                {response.forexSnapshot && (
                  <div className="rounded-lg border border-emerald-500/30 qp-surface-2 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b qp-border">
                      <div className="flex items-center gap-2">
                        <Globe className="w-4 h-4 qp-bull" />
                        <span className="font-mono font-bold text-sm qp-text">
                          {response.forexSnapshot.pair}
                        </span>
                        <span className="font-mono font-bold text-base qp-text">
                          {response.forexSnapshot.spotRate}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${getRatingColor(
                          response.forexSnapshot.direction
                        )}`}
                      >
                        {response.forexSnapshot.direction.toLowerCase().includes("weaken") ||
                        response.forexSnapshot.direction.toLowerCase().includes("depreciat") ? (
                          <TrendingDown className="w-3.5 h-3.5" />
                        ) : (
                          <TrendingUp className="w-3.5 h-3.5" />
                        )}
                        {response.forexSnapshot.direction}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <div className="text-[11px] qp-text-muted">Support – Resistance</div>
                        <div className="font-mono font-semibold qp-text mt-0.5">
                          {response.forexSnapshot.supportLevel} – {response.forexSnapshot.resistanceLevel}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] qp-text-muted">US Dollar Index (DXY)</div>
                        <div className="font-mono font-semibold qp-text mt-0.5">
                          {response.forexSnapshot.dxyTrend}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] qp-text-muted">Crude Oil Trend</div>
                        <div className="font-mono font-semibold qp-text mt-0.5">
                          {response.forexSnapshot.crudeOil}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] qp-text-muted">RBI vs Fed Carry</div>
                        <div className="font-medium qp-text-secondary mt-0.5">
                          {response.forexSnapshot.rateDifferential}
                        </div>
                      </div>
                    </div>

                    {response.forexSnapshot.horizonOutlook && (
                      <div className="text-xs qp-text-muted pt-2 border-t qp-border">
                        <span className="font-semibold qp-text-secondary">Horizon Range: </span>
                        {response.forexSnapshot.horizonOutlook}
                      </div>
                    )}
                  </div>
                )}

                {/* Recommended Tickers + Key Catalysts Strip */}
                {(response.recommendedTickers.length > 0 || response.keyCatalysts.length > 0) && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t qp-border">
                    {response.recommendedTickers.length > 0 && (
                      <div className="lg:col-span-4 space-y-1.5">
                        <div className="text-[11px] font-medium qp-text-muted">
                          {response.category === "forex"
                            ? "FX-Sensitive Equities to Watch"
                            : "Recommended Tickers"}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {response.recommendedTickers.map((sym) => (
                            <button
                              key={sym}
                              type="button"
                              onClick={() => {
                                selectStock(sym, true);
                                setDrawerOpen(false);
                              }}
                              className="qp-tactile px-2.5 py-1 rounded border qp-border qp-surface-2 hover:border-[var(--qp-accent)] font-mono text-xs font-semibold qp-text"
                            >
                              {sym} →
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {response.keyCatalysts.length > 0 && (
                      <div className="lg:col-span-8 space-y-1">
                        <div className="text-[11px] font-medium qp-text-muted">Primary Catalysts</div>
                        <ul className="space-y-1 text-xs qp-text-secondary">
                          {response.keyCatalysts.slice(0, 3).map((cat, idx) => (
                            <li key={idx} className="leading-snug">
                              · {cat}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {response.cards.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {response.cards.map((card, idx) => (
                      <div
                        key={`${card.symbol}-${idx}`}
                        className="rounded-lg border qp-border qp-surface-2 p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <CompanyLogo symbol={card.symbol} size="sm" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-sm qp-text">
                                    {card.symbol}
                                  </span>
                                  <span className="text-xs qp-text-muted truncate">
                                    {card.horizon}
                                  </span>
                                </div>
                                <div className="text-xs qp-text-muted truncate">
                                  {card.companyName}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`font-display font-bold text-xs whitespace-nowrap shrink-0 ${getRatingColor(
                                card.rating
                              )}`}
                            >
                              {card.rating}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t qp-border text-xs">
                            <div>
                              <div className="qp-text-muted text-[11px]">Entry Zone</div>
                              <div className="font-mono font-semibold qp-text mt-0.5">
                                {card.entryZone}
                              </div>
                            </div>
                            <div>
                              <div className="qp-text-muted text-[11px]">Target Level</div>
                              <div className="font-mono font-semibold qp-bull mt-0.5">
                                {card.targetPrice}
                              </div>
                            </div>
                          </div>

                          <p className="text-xs qp-text-secondary mt-3 leading-relaxed">
                            {card.thesis}
                          </p>

                          <div className="mt-2.5 pt-2.5 border-t qp-border space-y-1 text-[11px]">
                            <div className="qp-text-muted">
                              <span className="font-semibold qp-text-secondary">Catalyst: </span>
                              {card.catalyst}
                            </div>
                            <div className="qp-text-muted">
                              <span className="font-semibold qp-bear">Risk: </span>
                              {card.keyRisk}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            selectStock(card.symbol, true);
                            setDrawerOpen(false);
                          }}
                          className="qp-tactile w-full min-h-[40px] sm:min-h-0 py-1.5 px-3 rounded-md border qp-border qp-surface hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text flex items-center justify-between"
                        >
                          <span>Open {card.symbol} Terminal</span>
                          <ArrowRight className="w-3.5 h-3.5 qp-text-muted" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Instant Session History Strip (Last 10 Q&A results in sessionStorage) */}
            {history.length > 1 && (
              <div className="pt-3 border-t qp-border flex items-center gap-2 overflow-x-auto">
                <span className="text-[11px] font-medium qp-text-muted shrink-0 inline-flex items-center gap-1">
                  <History className="w-3 h-3" /> Recent:
                </span>
                {history.slice(0, 8).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setQuery(item.query);
                      setResponse({ ...item.response, cached: true, latencyMs: 0 });
                    }}
                    className={`px-2.5 py-1 rounded border text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                      normalizeClientKey(query, currency) === item.key
                        ? "border-[var(--qp-accent)] qp-surface-2 qp-text font-medium"
                        : "qp-border qp-surface qp-text-muted hover:qp-text"
                    }`}
                  >
                    {item.query.length > 36 ? `${item.query.slice(0, 36)}…` : item.query}
                  </button>
                ))}
              </div>
            )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
