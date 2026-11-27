import React, { useMemo, useState } from "react";
import { Plus, Star, X } from "lucide-react";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { formatMoney, formatPercent } from "../lib/currency";
import { CompanyLogo } from "./CompanyLogo";

const MiniSparkline: React.FC<{ values: number[]; positive: boolean }> = ({ values, positive }) => {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.0001, max - min);
  const width = 52;
  const height = 20;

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
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

export const WatchlistSidebar: React.FC = () => {
  const {
    watchlist,
    toggleWatchlist,
    watchlistOpen,
    selectedSymbol,
    activeView,
    selectStock,
    currency,
    fxRates,
    tickFlashMap,
    getStockMeta,
    getStockBars,
    getStockSignal,
  } = useApp();

  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("");

  const addableStocks = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return STOCKS_CATALOG.filter(
      (s) =>
        !watchlist.includes(s.symbol) &&
        (!q || s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
    ).slice(0, 6);
  }, [watchlist, filter]);

  return (
    <aside
      aria-hidden={!watchlistOpen}
      className={`hidden md:block shrink-0 overflow-hidden qp-surface h-[calc(100dvh-60px)] sticky top-[60px] select-none ${
        watchlistOpen ? "border-r qp-border" : "border-r-0 pointer-events-none invisible"
      }`}
    >
      <div
        className={`qp-sidebar-content w-[260px] flex flex-col h-full ${
          watchlistOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
        style={{
          opacity: watchlistOpen ? 1 : 0,
          transform: watchlistOpen ? "translate3d(0, 0, 0)" : "translate3d(-18px, 0, 0)",
        }}
      >
        <div className="px-4 py-3.5 border-b qp-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="w-3.5 h-3.5 qp-warn" />
            <span className="font-display font-semibold text-xs tracking-tight qp-text">
              Watchlist
            </span>
            <span className="text-[11px] font-mono qp-text-muted">{watchlist.length}</span>
          </div>
          <button
            type="button"
            onClick={() => setAdding(!adding)}
            tabIndex={watchlistOpen ? 0 : -1}
            className="qp-tactile p-1.5 rounded-md hover:bg-[var(--qp-surface-hover)] qp-text-muted hover:qp-text"
            title="Add symbol to watchlist"
            aria-label="Add symbol to watchlist"
          >
            {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Smooth Accordion Add-to-Watchlist Panel */}
        <div className="qp-accordion" data-open={adding ? "true" : "false"}>
          <div className="qp-accordion-inner">
            <div className="p-3 border-b qp-border qp-surface-2 space-y-2">
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                tabIndex={watchlistOpen && adding ? 0 : -1}
                placeholder="Filter ticker to add..."
                className="w-full h-8 px-2.5 text-xs rounded-md border qp-border qp-surface qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)] transition-colors duration-150"
              />
              <div className="space-y-0.5 max-h-40 overflow-y-auto">
                {addableStocks.map((s) => (
                  <button
                    key={s.symbol}
                    type="button"
                    tabIndex={watchlistOpen && adding ? 0 : -1}
                    onClick={() => {
                      toggleWatchlist(s.symbol);
                      setFilter("");
                    }}
                    className="qp-tactile w-full px-2.5 py-1.5 rounded-md text-left hover:bg-[var(--qp-surface-hover)] flex items-center justify-between text-xs"
                  >
                    <span className="font-mono font-medium qp-text">{s.symbol}</span>
                    <span className="text-[11px] qp-bull">+ Add</span>
                  </button>
                ))}
                {addableStocks.length === 0 && (
                  <div className="text-[11px] qp-text-muted px-2 py-1">
                    All matching tickers tracked.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--qp-border)]">
          {watchlist.map((sym) => {
            const meta = getStockMeta(sym);
            const bars = getStockBars(sym, "1M");
            const sparkValues = bars.slice(-18).map((b) => b.close);
            const signal = getStockSignal(sym, "6M");
            const active = activeView === "terminal" && selectedSymbol === sym;
            const up = meta.dayChangePct >= 0;
            const flash = tickFlashMap[sym];

            return (
              <div
                key={sym}
                onClick={() => selectStock(sym, true, "Watchlist")}
                role="button"
                tabIndex={watchlistOpen ? 0 : -1}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectStock(sym, true, "Watchlist");
                  }
                }}
                className={`qp-tactile group px-4 py-3 cursor-pointer ${
                  active
                    ? "bg-[var(--qp-surface-hover)]"
                    : "hover:bg-[var(--qp-surface-2)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CompanyLogo symbol={sym} size="sm" />
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-xs qp-text truncate">
                        {sym}
                      </div>
                      <div className="text-[11px] qp-text-muted truncate">
                        {meta.exchange} · {signal.rating}
                      </div>
                    </div>
                  </div>

                  <MiniSparkline values={sparkValues} positive={up} />
                </div>

                <div className="mt-2 flex items-center justify-between text-xs">
                  <span
                    className={`font-mono font-medium rounded px-1.5 -mx-1.5 py-0.5 ${
                      flash === "up"
                        ? "qp-tick-up"
                        : flash === "down"
                        ? "qp-tick-down"
                        : "qp-text"
                    }`}
                  >
                    {formatMoney(meta.basePrice, meta.nativeCurrency, currency, fxRates)}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-[11px] font-medium ${up ? "qp-bull" : "qp-bear"}`}
                    >
                      {formatPercent(meta.dayChangePct)}
                    </span>
                    <button
                      type="button"
                      tabIndex={watchlistOpen ? 0 : -1}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleWatchlist(sym);
                      }}
                      className="opacity-0 group-hover:opacity-100 qp-text-muted hover:qp-bear transition-opacity duration-150"
                      title={`Remove ${sym}`}
                      aria-label={`Remove ${sym} from watchlist`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
