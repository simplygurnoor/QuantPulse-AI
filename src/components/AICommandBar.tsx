import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, Command, Loader2, Sparkles, X } from "lucide-react";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { convertAmount, formatMoney, formatPercent } from "../lib/currency";
import { safeFetchJson } from "../lib/safeJson";
import type { AICommandResponse } from "../types/market";
import { CompanyLogo } from "./CompanyLogo";

export const AICommandBar: React.FC = () => {
  const {
    selectedSymbol,
    currency,
    fxRates,
    selectStock,
    getStockMeta,
    getStockSignal,
    getStockNews,
  } = useApp();

  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<AICommandResponse | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === "Escape" && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const quickPrompts = [
    "What long-term stocks should I follow?",
    "Best short-term breakout stocks this week?",
    `Why is ${selectedSymbol} moving today?`,
    "Top Indian NSE compounders right now",
  ];

  // Builds a structured, user-friendly fallback card from cached/live multi-factor data
  // if the AI API fails, rate-limits, or returns invalid JSON
  const buildLocalFallbackResponse = (userQuery: string): AICommandResponse => {
    const q = userQuery.toLowerCase();
    const enriched = STOCKS_CATALOG.map((s) => {
      const meta = getStockMeta(s.symbol);
      const sig = getStockSignal(s.symbol, "6M");
      const topNews = getStockNews(s.symbol)[0];
      return { meta, sig, topNews };
    });

    // Detect if user asked about a specific stock, Indian stocks, breakouts, or long-term compounders
    const mentioned = enriched.filter(
      ({ meta }) =>
        q.includes(meta.symbol.toLowerCase()) ||
        q.includes(meta.shortName.toLowerCase()) ||
        q.includes(meta.symbol.replace(".NS", "").toLowerCase())
    );

    let chosen = mentioned;
    if (chosen.length === 0) {
      if (q.includes("india") || q.includes("nse") || q.includes("bse") || q.includes("inr")) {
        chosen = enriched
          .filter(({ meta }) => meta.exchange === "NSE" || meta.exchange === "BSE")
          .sort((a, b) => b.sig.convictionScore - a.sig.convictionScore)
          .slice(0, 3);
      } else if (q.includes("short") || q.includes("breakout") || q.includes("week") || q.includes("swing")) {
        chosen = enriched
          .filter(({ meta }) => meta.discoveryCategory === "breakout")
          .sort((a, b) => b.sig.convictionScore - a.sig.convictionScore)
          .slice(0, 3);
      } else if (q.includes("long") || q.includes("compounder") || q.includes("invest")) {
        chosen = enriched
          .filter(({ meta }) => meta.discoveryCategory === "compounder")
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
    const answer =
      mentioned.length > 0 && lead
        ? `${lead.meta.name} (${lead.meta.symbol}) currently registers a ${lead.sig.rating} rating (${lead.sig.convictionScore}/100 conviction) at ${formatMoney(
            lead.meta.basePrice,
            lead.meta.nativeCurrency,
            currency,
            fxRates
          )} (${formatPercent(lead.meta.dayChangePct)} today). ${lead.sig.reasoningSummary}`
        : `Based on QuantPulse AI's live multi-factor conviction model, top candidates matching your query are ${chosen
            .map((c) => `${c.meta.symbol} (${c.sig.rating})`)
            .join(", ")} with strongest alignment across momentum, institutional trend, and calibrated news catalysts.`;

    return {
      headline:
        mentioned.length > 0 && lead
          ? `${lead.meta.symbol} Live Multi-Factor Intelligence`
          : "QuantPulse Live Conviction Screening",
      answer,
      sentiment,
      recommendedTickers: chosen.map((c) => c.meta.symbol),
      keyCatalysts: chosen.map(
        (c) =>
          `${c.meta.symbol}: ${
            c.topNews?.title || c.meta.moatSummary
          }`
      ),
      marketRegime: sentiment === "Bullish" ? "Risk-On Momentum" : "Defensive Rotation",
      isFallback: true,
      cards: chosen.map(({ meta, sig, topNews }) => ({
        symbol: meta.symbol,
        companyName: meta.name,
        rating: sig.rating,
        horizon: q.includes("long") ? "12M Compounder" : "30D Swing",
        entryZone: `${formatMoney(sig.entryLow, meta.nativeCurrency, currency, fxRates)} – ${formatMoney(
          sig.entryHigh,
          meta.nativeCurrency,
          currency,
          fxRates
        )}`,
        targetPrice: `${formatMoney(
          q.includes("long") ? sig.target1y : sig.target30d,
          meta.nativeCurrency,
          currency,
          fxRates
        )} (${formatPercent(q.includes("long") ? sig.expectedReturn1y : sig.expectedReturn30d)})`,
        thesis: sig.reasoningSummary,
        catalyst: topNews?.title || meta.moatSummary,
        keyRisk: `Daily close ${
          sig.directionalBias === "Bullish" ? "below" : "above"
        } ${formatMoney(sig.stopLoss, meta.nativeCurrency, currency, fxRates)} stop level.`,
      })),
    };
  };

  const runCommand = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean) return;
    setQuery(clean);
    setLoading(true);
    setDrawerOpen(true);

    const snapshot = STOCKS_CATALOG.map((s) => {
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
        target1y: Number(convertAmount(sig.target1y, meta.nativeCurrency, currency, fxRates).toFixed(2)),
        rsi: sig.rsi14,
        topHeadline,
      };
    });

    const result = await safeFetchJson<AICommandResponse>("/api/ai/command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: clean,
        activeSymbol: selectedSymbol,
        currency,
        marketContext: snapshot,
      }),
    });

    if (result.ok && result.data && typeof result.data.answer === "string") {
      setResponse({
        ...result.data,
        recommendedTickers: Array.isArray(result.data.recommendedTickers)
          ? result.data.recommendedTickers
          : [],
        keyCatalysts: Array.isArray(result.data.keyCatalysts) ? result.data.keyCatalysts : [],
        cards: Array.isArray(result.data.cards) ? result.data.cards : [],
        isFallback: false,
      });
    } else {
      // Clean graceful fallback using local/cached stock analytics — never crashes with raw JSON error
      setResponse(buildLocalFallbackResponse(clean));
    }

    setLoading(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runCommand(query);
  };

  const getRatingColor = (rating: string) => {
    const r = rating.toLowerCase();
    if (r.includes("strong buy") || r.includes("accumulate") || r.includes("buy") || r === "bullish")
      return "qp-bull";
    if (r.includes("sell") || r.includes("trim") || r === "bearish") return "qp-bear";
    return "qp-warn";
  };

  return (
    <div className="border-b qp-border qp-surface-2">
      {/* Pinned Spotlight Bar */}
      <div className="px-4 py-2 flex flex-col xl:flex-row xl:items-center gap-2.5">
        <form onSubmit={handleSubmit} className="flex-1 flex items-center gap-2 min-w-0">
          <div className="relative flex-1 flex items-center">
            <Sparkles className="w-4 h-4 qp-bull absolute left-3 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Ask QuantPulse Research... e.g. "Why is ${selectedSymbol} moving today?" or "Best breakout stocks"`}
              className="w-full h-9 pl-9 pr-24 text-xs sm:text-sm rounded-lg border qp-border qp-surface qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)] transition-colors"
              aria-label="AI Command and Research Bar"
            />
            <div className="absolute right-2 flex items-center gap-1.5">
              <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono qp-text-muted border qp-border rounded">
                <Command className="w-2.5 h-2.5" />K
              </kbd>
              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="h-6 px-2.5 rounded text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 flex items-center gap-1"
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

        {/* Quick Research Prompt Triggers */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 xl:pb-0">
          {quickPrompts.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => runCommand(p)}
              disabled={loading}
              className="px-2.5 py-1 text-[11px] font-medium rounded-md border qp-border qp-surface qp-text-secondary hover:qp-text hover:border-[var(--qp-border-strong)] transition-colors whitespace-nowrap shrink-0"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Expandable Structured Analyst Drawer */}
      {drawerOpen && (
        <div className="border-t qp-border qp-surface px-4 py-4">
          <div className="max-w-[1440px] mx-auto">
            <div className="flex items-start justify-between gap-4 mb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted">
                  <span className="font-semibold qp-bull">QuantPulse Research Brief</span>
                  <span aria-hidden="true">·</span>
                  <span>{response?.marketRegime || "Live Multi-Factor Analysis"}</span>
                  {response && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${getRatingColor(response.sentiment)}`}>
                        Sentiment: {response.sentiment}
                      </span>
                    </>
                  )}
                  {response?.isFallback && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Local Live Snapshot</span>
                    </>
                  )}
                </div>
                <h3 className="font-display font-bold text-base qp-text mt-0.5">
                  {loading
                    ? "Synthesizing live technicals, conviction targets, and breaking news..."
                    : response?.headline || "Research Output"}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-md qp-text-muted hover:qp-text hover:bg-[var(--qp-surface-hover)]"
                aria-label="Close research brief"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loading && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 py-2">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-36 rounded-lg border qp-border qp-surface-2 animate-pulse p-4"
                  />
                ))}
              </div>
            )}

            {response && !loading && (
              <div className="space-y-4">
                <p className="text-sm qp-text-secondary leading-relaxed max-w-4xl">
                  {response.answer}
                </p>

                {/* Recommended Tickers + Key Catalysts Strip */}
                {(response.recommendedTickers.length > 0 || response.keyCatalysts.length > 0) && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t qp-border">
                    {response.recommendedTickers.length > 0 && (
                      <div className="lg:col-span-4 space-y-1.5">
                        <div className="text-[11px] font-medium qp-text-muted">
                          Recommended Tickers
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
                              className="px-2.5 py-1 rounded border qp-border qp-surface-2 hover:border-[var(--qp-accent)] font-mono text-xs font-semibold qp-text transition-colors"
                            >
                              {sym} →
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {response.keyCatalysts.length > 0 && (
                      <div className="lg:col-span-8 space-y-1">
                        <div className="text-[11px] font-medium qp-text-muted">Key Catalysts</div>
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
                          className="w-full py-1.5 px-3 rounded-md border qp-border qp-surface hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text flex items-center justify-between transition-colors"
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
          </div>
        </div>
      )}
    </div>
  );
};
