import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  Layers,
  LogOut,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  UserCog,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { STOCKS_CATALOG, useApp } from "../context/AppContext";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import { formatMoney, formatPercent } from "../lib/currency";
import { formatClockInTz } from "../lib/localization";
import {
  getExchangeGroupForSymbol,
  getMarketSessionStatus,
  getPrimaryExchangeForTimezone,
} from "../lib/marketHours";
import { safeFetchJson } from "../lib/safeJson";
import type { AppView, CurrencyCode, ThemeMode } from "../types/market";
import { CompanyLogo } from "./CompanyLogo";
import { NotificationDrawer } from "./NotificationDrawer";
import { PWAInstallButton } from "./PWAInstallButton";

const NAV_ITEMS: Array<{ id: AppView; label: string }> = [
  { id: "home", label: "Market Feed" },
  { id: "compare", label: "Compare" },
  { id: "news", label: "News" },
  { id: "portfolio", label: "Portfolio" },
  { id: "community", label: "Community" },
];

const THEMES: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
  { id: "dark-slate", label: "Dark Slate", icon: <Moon className="w-3.5 h-3.5" /> },
  { id: "midnight-oled", label: "Midnight OLED", icon: <Monitor className="w-3.5 h-3.5" /> },
  { id: "tv-dark", label: "TradingView Dark+", icon: <Layers className="w-3.5 h-3.5" /> },
  { id: "light", label: "Light Mode", icon: <Sun className="w-3.5 h-3.5" /> },
];

const CURRENCIES: Array<{ code: CurrencyCode; label: string }> = [
  { code: "USD", label: "$ USD" },
  { code: "INR", label: "₹ INR" },
  { code: "EUR", label: "€ EUR" },
];

interface RemoteQuoteHit {
  symbol: string;
  name: string;
  exchange: string;
}

export const TopBar: React.FC = () => {
  const {
    theme,
    setTheme,
    currency,
    setCurrency,
    fxRates,
    timezone,
    timeFormat,
    marketNow,
    connectionStatus,
    activeView,
    setActiveView,
    selectedSymbol,
    selectStock,
    watchlistOpen,
    setWatchlistOpen,
    unreadCount,
    profile,
    authUser,
    signOutUser,
    setEditProfileOpen,
    getStockMeta,
  } = useApp();

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [remoteHits, setRemoteHits] = useState<RemoteQuoteHit[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const navIndicatorKey = NAV_ITEMS.some((n) => n.id === activeView) ? activeView : "";
  const {
    containerRef: navContainerRef,
    setItemRef: setNavItemRef,
    indicator: navIndicator,
  } = useSlidingIndicator(navIndicatorKey);
  const {
    containerRef: currContainerRef,
    setItemRef: setCurrItemRef,
    indicator: currIndicator,
  } = useSlidingIndicator<CurrencyCode>(currency);

  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchFocused(false);
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) setThemeOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileMenuOpen(false);
    };
    const onCloseOverlays = () => {
      setSearchFocused(false);
      setMobileSearchOpen(false);
      setThemeOpen(false);
      setNotifOpen(false);
      setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("qp:close-overlays", onCloseOverlays);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("qp:close-overlays", onCloseOverlays);
    };
  }, []);

  useEffect(() => {
    if (mobileSearchOpen) {
      setTimeout(() => mobileSearchInputRef.current?.focus(), 40);
    }
  }, [mobileSearchOpen]);

  // Safe debounced live search proxy
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setRemoteHits([]);
      setRemoteLoading(false);
      return;
    }
    let cancelled = false;
    setRemoteLoading(true);
    const timer = setTimeout(() => {
      safeFetchJson<{ live?: boolean; quotes?: RemoteQuoteHit[] }>(
        `/api/market/search?q=${encodeURIComponent(trimmed)}`
      ).then((res) => {
        if (!cancelled) {
          if (res.ok && Array.isArray(res.data?.quotes)) {
            setRemoteHits(res.data.quotes);
          }
          setRemoteLoading(false);
        }
      });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const localResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return STOCKS_CATALOG.slice(0, 8);
    return STOCKS_CATALOG.filter(
      (s) =>
        s.symbol.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.exchange.toLowerCase().includes(q) ||
        s.sector.toLowerCase().includes(q)
    ).slice(0, 8);
  }, [query]);

  const extraRemoteHits = useMemo(() => {
    const localSyms = new Set(localResults.map((s) => s.symbol));
    return remoteHits.filter((h) => !localSyms.has(h.symbol)).slice(0, 4);
  }, [localResults, remoteHits]);

  const activeExchange =
    activeView === "terminal"
      ? getExchangeGroupForSymbol(selectedSymbol)
      : getPrimaryExchangeForTimezone(timezone);

  const marketSession = useMemo(
    () => getMarketSessionStatus(activeExchange, timezone, timeFormat, marketNow),
    [activeExchange, timezone, timeFormat, marketNow]
  );

  const localClockText = useMemo(
    () => formatClockInTz(marketNow, timezone, timeFormat),
    [marketNow, timezone, timeFormat]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = query.trim().toUpperCase();
    if (!cleaned) return;
    if (localResults.length > 0) {
      selectStock(localResults[0].symbol, true);
    } else if (extraRemoteHits.length > 0) {
      selectStock(extraRemoteHits[0].symbol, true);
    } else if (/^[A-Z0-9.\-^]{1,15}$/.test(cleaned)) {
      selectStock(cleaned, true);
    }
    setQuery("");
    setSearchFocused(false);
    setMobileSearchOpen(false);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b qp-border qp-surface max-w-full">
        {/* Strictly Mobile Header (< 768px): Logo + Search Icon + Notification Bell only */}
        <div className="flex md:hidden h-14 items-center justify-between gap-3 px-4">
          <button
            type="button"
            onClick={() => setActiveView("home")}
            className="font-display font-bold text-base tracking-tight qp-text whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: "var(--qp-accent)" }}
              aria-hidden="true"
            />
            QuantPulse AI
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              className="qp-tactile h-11 w-11 rounded-lg border qp-border qp-surface-2 flex items-center justify-center qp-text-secondary"
              aria-label={mobileSearchOpen ? "Close ticker search" : "Search stocks"}
            >
              {mobileSearchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="qp-tactile relative h-11 w-11 rounded-lg border qp-border qp-surface-2 flex items-center justify-center qp-text-secondary"
              aria-label="Open Watchlist Notification Center"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-emerald-500 text-[#04130d] font-mono text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Expandable Search Sheet (< 768px) */}
        <div className="md:hidden qp-accordion" data-open={mobileSearchOpen ? "true" : "false"}>
          <div className="qp-accordion-inner">
            <div className="border-t qp-border qp-surface px-4 py-3 space-y-2.5">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-4 h-4 qp-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={mobileSearchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search NVDA, AAPL, RELIANCE.NS..."
                className="w-full h-10 pl-9 pr-8 text-sm rounded-lg border qp-border qp-surface-2 qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)]"
                aria-label="Mobile stock search"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 qp-text-muted"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </form>

            <div className="max-h-72 overflow-y-auto divide-y divide-[var(--qp-border)] rounded-lg border qp-border qp-surface-2">
              {localResults.slice(0, 6).map((stock) => {
                const live = getStockMeta(stock.symbol);
                const up = live.dayChangePct >= 0;
                return (
                  <button
                    key={stock.symbol}
                    type="button"
                    onClick={() => {
                      selectStock(stock.symbol, true);
                      setQuery("");
                      setMobileSearchOpen(false);
                    }}
                    className="w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left active:bg-[var(--qp-surface-hover)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CompanyLogo symbol={stock.symbol} size="sm" />
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-xs qp-text">{stock.symbol}</div>
                        <div className="text-[11px] qp-text-muted truncate">{stock.name}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-medium qp-text">
                        {formatMoney(live.basePrice, live.nativeCurrency, currency, fxRates)}
                      </div>
                      <div className={`font-mono text-[11px] ${up ? "qp-bull" : "qp-bear"}`}>
                        {formatPercent(live.dayChangePct)}
                      </div>
                    </div>
                  </button>
                );
              })}

              {extraRemoteHits.map((hit) => (
                <button
                  key={hit.symbol}
                  type="button"
                  onClick={() => {
                    selectStock(hit.symbol, true);
                    setQuery("");
                    setMobileSearchOpen(false);
                  }}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-xs qp-text">{hit.symbol}</div>
                    <div className="text-[11px] qp-text-muted truncate">{hit.name}</div>
                  </div>
                  <span className="text-[11px] qp-bull shrink-0">Open →</span>
                </button>
              ))}
            </div>
          </div>
          </div>
        </div>

        {/* Desktop & Tablet Header (>= 768px) */}
        <div className="hidden md:flex h-15 items-center justify-between gap-4 px-5 lg:px-8">
          {/* Left Zone: Brand + Watchlist toggle + Workspace Navigation */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setWatchlistOpen(!watchlistOpen)}
                className="p-1.5 rounded-md qp-text-muted hover:qp-text hover:bg-[var(--qp-surface-hover)] transition-colors"
                title={watchlistOpen ? "Collapse watchlist" : "Expand watchlist"}
                aria-label={watchlistOpen ? "Collapse watchlist" : "Expand watchlist"}
              >
                {watchlistOpen ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveView("home")}
                className="font-display font-bold text-base tracking-tight qp-text whitespace-nowrap shrink-0 flex items-center gap-2"
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: "var(--qp-accent)" }}
                  aria-hidden="true"
                />
                QuantPulse AI
              </button>
            </div>

            <nav
              ref={navContainerRef}
              className="relative hidden lg:flex items-center gap-5 text-sm font-medium h-15"
            >
              {NAV_ITEMS.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    ref={setNavItemRef(item.id)}
                    type="button"
                    onClick={() => setActiveView(item.id)}
                    className={`qp-tactile relative py-1 whitespace-nowrap shrink-0 ${
                      active ? "qp-text font-semibold" : "qp-text-muted hover:qp-text"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              {/* GPU-composited sliding active tab underline (transform + opacity only) */}
              <span
                aria-hidden="true"
                className="qp-sliding-indicator pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] rounded-full"
                style={{
                  backgroundColor: "var(--qp-accent)",
                  transform: `translate3d(${navIndicator.left}px, 0, 0) scaleX(${navIndicator.ready ? navIndicator.scaleX : 0})`,
                  opacity: navIndicator.ready ? 1 : 0,
                }}
              />
            </nav>
          </div>

          {/* Center Zone: Global Ticker Search Bar */}
          <div ref={searchRef} className="relative flex-1 max-w-sm min-w-[160px]">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="w-4 h-4 qp-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search ticker, NSE / NASDAQ..."
                className="w-full h-9 pl-9 pr-8 text-xs sm:text-sm rounded-lg border qp-border qp-surface-2 qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)] transition-colors"
                aria-label="Search stocks and exchanges"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 qp-text-muted hover:qp-text"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {searchFocused && (
              <div className="qp-popover-enter absolute left-0 right-0 top-11 rounded-xl border qp-border-strong qp-surface shadow-2xl overflow-hidden z-50">
                <div className="px-3.5 py-2 border-b qp-border text-[11px] qp-text-muted flex items-center justify-between">
                  {remoteLoading ? (
                    <span className="qp-gemini-shimmer-text font-medium">
                      Searching global exchanges...
                    </span>
                  ) : (
                    <span>{query ? "Matching equities" : "Active global tickers"}</span>
                  )}
                  <span>NASDAQ · NYSE · NSE · BSE</span>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-[var(--qp-border)]">
                  {localResults.map((stock) => {
                    const live = getStockMeta(stock.symbol);
                    const up = live.dayChangePct >= 0;
                    return (
                      <button
                        key={stock.symbol}
                        type="button"
                        onClick={() => {
                          selectStock(stock.symbol, true);
                          setQuery("");
                          setSearchFocused(false);
                        }}
                        className="w-full px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--qp-surface-hover)] transition-colors text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CompanyLogo symbol={stock.symbol} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-xs qp-text">
                                {stock.symbol}
                              </span>
                              <span className="text-[11px] qp-text-muted">{stock.exchange}</span>
                            </div>
                            <div className="text-xs qp-text-muted truncate">{stock.name}</div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono text-xs font-medium qp-text">
                            {formatMoney(live.basePrice, live.nativeCurrency, currency, fxRates)}
                          </div>
                          <div className={`font-mono text-[11px] ${up ? "qp-bull" : "qp-bear"}`}>
                            {formatPercent(live.dayChangePct)}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {extraRemoteHits.map((hit) => (
                    <button
                      key={hit.symbol}
                      type="button"
                      onClick={() => {
                        selectStock(hit.symbol, true);
                        setQuery("");
                        setSearchFocused(false);
                      }}
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--qp-surface-hover)] transition-colors text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CompanyLogo symbol={hit.symbol} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-xs qp-text">
                              {hit.symbol}
                            </span>
                            <span className="text-[11px] qp-text-muted">{hit.exchange}</span>
                          </div>
                          <div className="text-xs qp-text-muted truncate">{hit.name}</div>
                        </div>
                      </div>
                      <span className="text-[11px] qp-bull shrink-0">Open →</span>
                    </button>
                  ))}

                  {query.trim().length > 0 &&
                    !localResults.some((s) => s.symbol === query.trim().toUpperCase()) &&
                    !extraRemoteHits.some((h) => h.symbol === query.trim().toUpperCase()) && (
                      <button
                        type="button"
                        onClick={() => {
                          selectStock(query.trim().toUpperCase(), true);
                          setQuery("");
                          setSearchFocused(false);
                        }}
                        className="w-full px-3 py-2.5 text-left text-xs qp-text hover:bg-[var(--qp-surface-hover)] flex items-center justify-between"
                      >
                        <span>
                          Load live chart for{" "}
                          <strong className="font-mono">{query.trim().toUpperCase()}</strong>
                        </span>
                        <span className="qp-text-muted">Press Enter</span>
                      </button>
                    )}
                </div>
              </div>
            )}
          </div>

          {/* Right Zone: Live Market Status + Currency + Theme + Bell Drawer + User Profile */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Live Market Open/Closed Indicator & Local Clock */}
            <div
              className="hidden xl:flex items-center gap-2 h-9 px-2.5 rounded-lg border qp-border qp-surface-2 text-[11px]"
              title={marketSession.nextEventBanner}
            >
              <span className="relative flex h-2 w-2 shrink-0">
                {marketSession.isOpen && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    marketSession.isOpen ? "bg-emerald-500" : "bg-amber-400"
                  }`}
                />
              </span>
              <span className="font-semibold qp-text whitespace-nowrap">
                {marketSession.exchangeGroup}:{" "}
                <span className={marketSession.isOpen ? "qp-bull" : "qp-warn"}>
                  {marketSession.statusLabel}
                </span>
              </span>
              <span className="qp-text-muted">·</span>
              <span className="font-mono qp-text-secondary inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="w-3 h-3 qp-text-muted" />
                {localClockText}
              </span>
            </div>

            {/* Connection Status Icon (Live / Cached / Offline) */}
            <div
              className="hidden md:flex items-center justify-center h-9 px-2 rounded-lg border qp-border qp-surface-2 text-[11px] font-mono"
              title={
                connectionStatus === "offline"
                  ? "Offline — using local cache"
                  : connectionStatus === "cached"
                  ? "Connected — 60s rate-limit cache active"
                  : "Connected — live feed active"
              }
            >
              {connectionStatus === "offline" ? (
                <WifiOff className="w-3.5 h-3.5 qp-bear" />
              ) : (
                <Wifi
                  className={`w-3.5 h-3.5 ${
                    connectionStatus === "live" ? "qp-bull" : "qp-warn"
                  }`}
                />
              )}
            </div>

            <div
              ref={currContainerRef}
              className="relative hidden sm:flex items-center p-0.5 rounded-lg border qp-border qp-surface-2"
              role="group"
              aria-label="Currency selector"
            >
              {/* GPU-composited sliding pill background */}
              <span
                aria-hidden="true"
                className="qp-sliding-indicator pointer-events-none absolute top-0.5 bottom-0.5 left-0 right-0 rounded-md qp-surface shadow-xs"
                style={{
                  transform: `translate3d(${currIndicator.left}px, 0, 0) scaleX(${currIndicator.ready ? currIndicator.scaleX : 0})`,
                  opacity: currIndicator.ready ? 1 : 0,
                }}
              />
              {CURRENCIES.map((c) => {
                const active = currency === c.code;
                return (
                  <button
                    key={c.code}
                    ref={setCurrItemRef(c.code)}
                    type="button"
                    onClick={() => setCurrency(c.code)}
                    className={`qp-tactile relative z-10 px-2.5 py-1 text-[11px] font-mono font-medium rounded-md whitespace-nowrap shrink-0 ${
                      active ? "qp-text font-semibold" : "qp-text-muted hover:qp-text"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>

            {/* Theme Switcher */}
            <div ref={themeRef} className="relative">
              <button
                type="button"
                onClick={() => setThemeOpen(!themeOpen)}
                className="h-9 px-2.5 rounded-lg border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs qp-text-secondary flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                aria-label="Switch theme"
              >
                {THEMES.find((t) => t.id === theme)?.icon}
                <ChevronDown className="w-3 h-3 qp-text-muted" />
              </button>

              {themeOpen && (
                <div className="qp-popover-enter absolute right-0 top-11 w-48 rounded-xl border qp-border-strong qp-surface shadow-xl py-1 z-50">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setTheme(t.id);
                        setThemeOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-xs flex items-center justify-between hover:bg-[var(--qp-surface-hover)] transition-colors duration-150 qp-text"
                    >
                      <span className="flex items-center gap-2">
                        {t.icon}
                        {t.label}
                      </span>
                      {theme === t.id && <Check className="w-3.5 h-3.5 qp-bull" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* PWA Install Trigger (only visible when installable) */}
            <PWAInstallButton compact />

            {/* Watchlist Notification Center Bell Trigger */}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative h-9 w-9 rounded-lg border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] flex items-center justify-center qp-text-secondary transition-colors"
              aria-label="Open Watchlist Notification Center"
              title="Watchlist Notification Center"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-emerald-500 text-[#04130d] font-mono text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {/* User Profile Dropdown + Log Out */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                className={`h-9 pl-1.5 pr-2.5 rounded-lg border transition-colors flex items-center gap-2 shrink-0 ${
                  activeView === "profile"
                    ? "border-[var(--qp-accent)] qp-surface-2"
                    : "qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)]"
                }`}
                aria-label="Open user menu"
              >
                <img
                  src={profile.avatar}
                  alt={profile.name}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover bg-[var(--qp-surface-hover)]"
                />
                <div className="hidden md:flex flex-col text-left leading-tight">
                  <span className="text-xs font-semibold qp-text whitespace-nowrap max-w-[104px] truncate">
                    {profile.name}
                  </span>
                  <span className="text-[10px] font-mono qp-text-muted">{profile.uid}</span>
                </div>
                <ChevronDown className="w-3 h-3 qp-text-muted hidden md:block" />
              </button>

              {profileMenuOpen && (
                <div className="qp-popover-enter absolute right-0 top-11 w-64 rounded-xl border qp-border-strong qp-surface shadow-2xl overflow-hidden z-50">
                  <div className="p-3 border-b qp-border qp-surface-2 flex items-center gap-2.5">
                    <img
                      src={profile.avatar}
                      alt={profile.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold qp-text truncate">{profile.name}</div>
                      <div className="text-[11px] font-mono qp-text-muted truncate">
                        {profile.handle} · {profile.uid}
                      </div>
                      <div className="text-[10px] qp-bull mt-0.5">
                        {authUser?.provider === "firebase-google"
                          ? "Google Cloud Sync Active"
                          : authUser?.provider === "firebase-email"
                          ? "Firebase Email Account"
                          : "Isolated Local Account"}
                      </div>
                    </div>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView("profile");
                        setProfileMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs qp-text hover:bg-[var(--qp-surface-hover)] transition-colors"
                    >
                      View Full Profile & Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditProfileOpen(true);
                        setProfileMenuOpen(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs qp-text hover:bg-[var(--qp-surface-hover)] transition-colors flex items-center gap-2"
                    >
                      <UserCog className="w-3.5 h-3.5 qp-bull" />
                      Edit Profile, Avatar & Timezone
                    </button>
                    <div className="my-1 border-t qp-border" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void signOutUser();
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs qp-bear hover:bg-[var(--qp-surface-hover)] transition-colors flex items-center gap-2 font-medium"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Log Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Slide-Out Watchlist Notification Center Drawer */}
      <NotificationDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />
    </>
  );
};
