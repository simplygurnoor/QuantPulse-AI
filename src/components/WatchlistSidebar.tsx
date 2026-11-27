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
  const width = 54;
  const height = 22;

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

  if (!watchlistOpen) return null;

  return (
    <aside className="hidden md:flex flex-col w-[252px] shrink-0 border-r qp-border qp-surface h-[calc(100vh-108px)] sticky top-[108px] select-none">
      <div className="px-3.5 py-3 border-b qp-border flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Star className="w-3.5 h-3.5 qp-warn" />
          <span className="font-display font-semibold text-xs qp-text">Watchlist</span>
          <span className="text-[11px] font-mono qp-text-muted">({watchlist.length})</span>
        </div>
        <button
          type="button"
          onClick={() => setAdding(!adding)}
          className="p-1 rounded hover:bg-[var(--qp-surface-hover)] qp-text-muted hover:qp-text transition-colors"
          title="Add symbol to watchlist"
          aria-label="Add symbol to watchlist"
        >
          {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
        </button>
      </div>

      {adding && (
        <div className="p-2.5 border-b qp-border qp-surface-2 space-y-2">
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter ticker to add..."
            className="w-full h-8 px-2.5 text-xs rounded border qp-border qp-surface qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)]"
          />
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {addableStocks.map((s) => (
              <button
                key={s.symbol}
                type="button"
                onClick={() => {
                  toggleWatchlist(s.symbol);
                  setFilter("");
                }}
                className="w-full px-2 py-1.5 rounded text-left hover:bg-[var(--qp-surface-hover)] flex items-center justify-between text-xs"
              >
                <span className="font-mono font-medium qp-text">{s.symbol}</span>
                <span className="text-[11px] qp-bull">+ Add</span>
              </button>
            ))}
            {addableStocks.length === 0 && (
              <div className="text-[11px] qp-text-muted px-2 py-1">All matching tickers tracked.</div>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--qp-border)]">
        {watchlist.map((sym) => {
          const meta = getStockMeta(sym);
          const bars = getStockBars(sym, "1M");
          const sparkValues = bars.slice(-18).map((b) => b.close);
          const signal = getStockSignal(sym, "6M");
          const active = selectedSymbol === sym;
          const up = meta.dayChangePct >= 0;

          return (
            <div
              key={sym}
              onClick={() => selectStock(sym, true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") selectStock(sym, true);
              }}
              className={`group px-3 py-2.5 cursor-pointer transition-colors ${
                active
                  ? "bg-[var(--qp-surface-hover)]"
                  : "hover:bg-[var(--qp-surface-2)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CompanyLogo symbol={sym} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-xs qp-text truncate">
                        {sym}
                      </span>
                    </div>
                    <div className="text-[11px] qp-text-muted truncate">
                      {meta.exchange} · {signal.rating}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <MiniSparkline values={sparkValues} positive={up} />
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between text-xs">
                <span
                  className={`font-mono font-medium rounded px-1 -mx-1 transition-colors duration-500 ${
                    tickFlashMap[sym] === "up"
                      ? "bg-emerald-500/20 qp-bull"
                      : tickFlashMap[sym] === "down"
                      ? "bg-red-500/20 qp-bear"
                      : "qp-text"
                  }`}
                >
                  {formatMoney(meta.basePrice, meta.nativeCurrency, currency, fxRates)}
                </span>
                <div className="flex items-center gap-2">
                  <span className={`font-mono text-[11px] font-medium ${up ? "qp-bull" : "qp-bear"}`}>
                    {formatPercent(meta.dayChangePct)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleWatchlist(sym);
                    }}
                    className="opacity-0 group-hover:opacity-100 qp-text-muted hover:qp-bear transition-opacity"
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
    </aside>
  );
};
