import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Cloud,
  MessageSquare,
  Plus,
  Send,
  ThumbsUp,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { convertAmount, CURRENCY_SYMBOLS, formatMoney } from "../lib/currency";
import { formatDateInTz, formatDateTimeInTz } from "../lib/localization";
import { CompanyLogo } from "./CompanyLogo";

export const CommunityView: React.FC = () => {
  const {
    communityIdeas,
    communityLiveSynced,
    publishIdea,
    toggleUpvoteIdea,
    addIdeaComment,
    deleteCommunityIdea,
    authUser,
    profile,
    currency,
    timezone,
    timeFormat,
    fxRates,
    selectStock,
    getStockMeta,
    showToast,
  } = useApp();

  const [dirFilter, setDirFilter] = useState<"ALL" | "Bullish" | "Bearish">("ALL");
  const [showPublish, setShowPublish] = useState(false);

  const [symbol, setSymbol] = useState("NVDA");
  const [direction, setDirection] = useState<"Bullish" | "Bearish">("Bullish");
  const [timeframe, setTimeframe] = useState<"7D Swing" | "30D Trend" | "1Y Position">("30D Trend");
  const [title, setTitle] = useState("");
  const [thesis, setThesis] = useState("");
  const [targetInput, setTargetInput] = useState("");
  const [stopInput, setStopInput] = useState("");

  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const filteredIdeas = useMemo(() => {
    return communityIdeas.filter((i) => dirFilter === "ALL" || i.direction === dirFilter);
  }, [communityIdeas, dirFilter]);

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !thesis.trim()) {
      showToast("Add a setup headline and thesis before publishing.");
      return;
    }
    const meta = getStockMeta(symbol);
    const currentDisplay = convertAmount(meta.basePrice, meta.nativeCurrency, currency, fxRates);
    const targetDisplay =
      parseFloat(targetInput) || currentDisplay * (direction === "Bullish" ? 1.12 : 0.9);
    const stopDisplay =
      parseFloat(stopInput) || currentDisplay * (direction === "Bullish" ? 0.94 : 1.06);

    publishIdea({
      authorName: profile.name,
      authorHandle: profile.handle,
      authorBadge: profile.primaryInvestorStyle,
      authorAvatar: profile.avatar,
      symbol: meta.symbol,
      direction,
      timeframe,
      title: title.trim(),
      thesis: thesis.trim(),
      entryNative: meta.basePrice,
      targetNative: Number(
        convertAmount(targetDisplay, currency, meta.nativeCurrency, fxRates).toFixed(2)
      ),
      stopLossNative: Number(
        convertAmount(stopDisplay, currency, meta.nativeCurrency, fxRates).toFixed(2)
      ),
    });

    setTitle("");
    setThesis("");
    setTargetInput("");
    setStopInput("");
    setShowPublish(false);
  };

  const sym = CURRENCY_SYMBOLS[currency];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display font-bold text-2xl tracking-tight qp-text">
              Community &amp; Trade Ideas
            </h1>
            {communityLiveSynced && (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold qp-bull">
                <Cloud className="w-3 h-3" />
                Live Cloud Feed
              </span>
            )}
          </div>
          <p className="text-sm qp-text-muted mt-0.5">
            Share chart setups, conviction targets, and catalyst breakdowns synced live with verified investor IDs.
          </p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <div className="flex items-center p-0.5 rounded-lg border qp-border qp-surface text-xs">
            {(["ALL", "Bullish", "Bearish"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setDirFilter(f)}
                className={`px-2.5 py-1.5 rounded-md font-medium transition-colors ${
                  dirFilter === f ? "qp-surface-2 qp-text font-semibold" : "qp-text-muted hover:qp-text"
                }`}
              >
                {f === "ALL" ? "All Ideas" : f}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowPublish(!showPublish)}
            className="h-9 px-3.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
          >
            <Plus className="w-4 h-4" />
            Publish Setup
          </button>
        </div>
      </div>

      {/* Publish New Trade Idea Form */}
      {showPublish && (
        <form
          onSubmit={handlePublish}
          className="rounded-lg border qp-border qp-surface p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="font-display font-bold text-sm qp-text">Publish New Trade Idea</div>
            <span className="text-xs font-mono qp-text-muted">
              Posting as {profile.name} · {profile.uid}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] qp-text-muted mb-1">Ticker</label>
              <select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
              >
                {STOCKS_CATALOG.map((s) => (
                  <option key={s.symbol} value={s.symbol}>
                    {s.symbol} — {s.shortName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] qp-text-muted mb-1">Directional Bias</label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as "Bullish" | "Bearish")}
                className="w-full h-9 px-2.5 text-xs rounded-md border qp-border qp-surface-2 qp-text"
              >
                <option value="Bullish">Bullish (Long)</option>
                <option value="Bearish">Bearish (Short / Trim)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] qp-text-muted mb-1">Horizon</label>
              <select
                value={timeframe}
                onChange={(e) =>
                  setTimeframe(e.target.value as "7D Swing" | "30D Trend" | "1Y Position")
                }
                className="w-full h-9 px-2.5 text-xs rounded-md border qp-border qp-surface-2 qp-text"
              >
                <option value="7D Swing">7D Swing</option>
                <option value="30D Trend">30D Trend</option>
                <option value="1Y Position">1Y Position</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] qp-text-muted mb-1">Target Price ({sym})</label>
              <input
                type="number"
                step="any"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="Auto +12%"
                className="w-full h-9 px-2.5 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
              />
            </div>
            <div>
              <label className="block text-[11px] qp-text-muted mb-1">Stop-Loss ({sym})</label>
              <input
                type="number"
                step="any"
                value={stopInput}
                onChange={(e) => setStopInput(e.target.value)}
                placeholder="Auto -6%"
                className="w-full h-9 px-2.5 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
              />
            </div>
          </div>

          <div className="space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Setup headline (e.g., Breakout above 50-EMA on accelerating data-center orders)"
              className="w-full h-9 px-3 text-xs sm:text-sm rounded-md border qp-border qp-surface-2 qp-text"
            />
            <textarea
              rows={3}
              value={thesis}
              onChange={(e) => setThesis(e.target.value)}
              placeholder="Describe your technical levels, risk/reward, and fundamental catalyst..."
              className="w-full p-3 text-xs sm:text-sm rounded-md border qp-border qp-surface-2 qp-text"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPublish(false)}
              className="h-8 px-3 text-xs qp-text-muted hover:qp-text"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-8 px-4 rounded-md text-xs font-semibold"
              style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
            >
              Publish to Feed
            </button>
          </div>
        </form>
      )}

      {/* Community Trade Ideas Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
        {filteredIdeas.map((idea) => {
          const meta = getStockMeta(idea.symbol);
          const bull = idea.direction === "Bullish";
          const rr =
            Math.abs(idea.entryNative - idea.stopLossNative) > 0
              ? (
                  Math.abs(idea.targetNative - idea.entryNative) /
                  Math.abs(idea.entryNative - idea.stopLossNative)
                ).toFixed(2)
              : "2.00";
          const showComments = !!expandedComments[idea.id];
          const isOwner =
            Boolean(authUser && idea.authorAuthId && idea.authorAuthId === authUser.authId) ||
            idea.authorUid === profile.uid;

          return (
            <article
              key={idea.id}
              className="rounded-lg border qp-border qp-surface p-5 sm:p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                {/* Author Header with Unique User ID */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={idea.authorAvatar}
                      alt={idea.authorName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover bg-[var(--qp-surface-2)] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-xs font-semibold qp-text truncate">
                          {idea.authorName}
                        </span>
                        <span className="text-[11px] font-mono qp-bull">{idea.authorUid}</span>
                      </div>
                      <div className="text-[11px] qp-text-muted truncate">
                        {idea.authorHandle} · {idea.authorBadge} ·{" "}
                        {formatDateInTz(idea.createdAt, timezone, false)}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => selectStock(idea.symbol, true)}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] transition-colors shrink-0"
                  >
                    <CompanyLogo symbol={idea.symbol} size="sm" />
                    <div className="text-left">
                      <div className="font-mono font-bold text-xs qp-text">{idea.symbol}</div>
                      <div
                        className={`text-[10px] font-semibold flex items-center gap-0.5 ${
                          bull ? "qp-bull" : "qp-bear"
                        }`}
                      >
                        {bull ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                        {idea.direction}
                      </div>
                    </div>
                  </button>
                </div>

                {/* Title & Thesis */}
                <div>
                  <div className="text-[11px] qp-text-muted mb-1">
                    {idea.timeframe} · Risk/Reward {rr}x
                  </div>
                  <h3 className="font-display font-bold text-base qp-text leading-snug">
                    {idea.title}
                  </h3>
                  <p className="text-xs sm:text-sm qp-text-secondary mt-1.5 leading-relaxed">
                    {idea.thesis}
                  </p>
                </div>

                {/* Trade Levels Grid */}
                <div className="grid grid-cols-3 gap-3 pt-3 border-t qp-border font-mono text-xs">
                  <div>
                    <div className="font-sans text-[11px] qp-text-muted">Entry</div>
                    <div className="font-semibold qp-text mt-0.5">
                      {formatMoney(idea.entryNative, meta.nativeCurrency, currency, fxRates)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[11px] qp-text-muted">Target</div>
                    <div className={`font-semibold mt-0.5 ${bull ? "qp-bull" : "qp-bear"}`}>
                      {formatMoney(idea.targetNative, meta.nativeCurrency, currency, fxRates)}
                    </div>
                  </div>
                  <div>
                    <div className="font-sans text-[11px] qp-text-muted">Stop-Loss</div>
                    <div className="font-semibold qp-text-secondary mt-0.5">
                      {formatMoney(idea.stopLossNative, meta.nativeCurrency, currency, fxRates)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Engagement Controls */}
              <div className="pt-3 border-t qp-border space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => toggleUpvoteIdea(idea.id)}
                      className={`inline-flex items-center gap-1.5 font-mono transition-colors ${
                        idea.upvotedByMe ? "qp-bull font-semibold" : "qp-text-muted hover:qp-text"
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {idea.upvotes}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedComments((prev) => ({ ...prev, [idea.id]: !prev[idea.id] }))
                      }
                      className="inline-flex items-center gap-1.5 qp-text-muted hover:qp-text transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {idea.comments.length} Comments
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => deleteCommunityIdea(idea.id)}
                        className="inline-flex items-center gap-1 qp-text-muted hover:qp-bear transition-colors"
                        title="Delete your trade idea"
                        aria-label="Delete your trade idea"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => selectStock(idea.symbol, true)}
                      className="inline-flex items-center gap-1 font-medium qp-text-secondary hover:qp-text"
                    >
                      Inspect Chart <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {showComments && (
                  <div className="pt-2 border-t qp-border space-y-2.5">
                    {idea.comments.map((c) => {
                      const isIso = /^\d{4}-\d{2}-\d{2}T/.test(c.timestamp);
                      const displayTime = isIso
                        ? formatDateTimeInTz(c.timestamp, timezone, timeFormat, false)
                        : c.timestamp;
                      return (
                        <div key={c.id} className="text-xs qp-surface-2 rounded-md p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold qp-text truncate">{c.author}</span>
                            <span className="text-[11px] qp-text-muted shrink-0">{displayTime}</span>
                          </div>
                          <p className="qp-text-secondary mt-1">{c.text}</p>
                        </div>
                      );
                    })}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const text = commentDrafts[idea.id] || "";
                        if (!text.trim()) return;
                        addIdeaComment(idea.id, text);
                        setCommentDrafts((prev) => ({ ...prev, [idea.id]: "" }));
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={commentDrafts[idea.id] || ""}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [idea.id]: e.target.value }))
                        }
                        placeholder="Add your analysis or question..."
                        className="flex-1 h-8 px-2.5 text-xs rounded border qp-border qp-surface-2 qp-text"
                      />
                      <button
                        type="submit"
                        className="h-8 px-2.5 rounded border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] qp-text"
                        aria-label="Post comment"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
