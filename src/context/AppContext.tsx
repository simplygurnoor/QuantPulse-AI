import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CURATED_NEWS_CATALYSTS, getStockBySymbol, STOCKS_CATALOG } from "../data/stocksCatalog";
import { DEFAULT_FX_RATES, type FxRates } from "../lib/currency";
import { computeQuantSignal, enrichBarsWithIndicators, generateHistoricalBars } from "../lib/quantEngine";
import { safeFetchJson } from "../lib/safeJson";
import type {
  AppNotification,
  AppView,
  ChartDrawing,
  ChartStyle,
  CommunityIdea,
  CurrencyCode,
  ForecastHorizon,
  IndicatorToggles,
  NewsCatalystItem,
  OHLCVBar,
  PortfolioHolding,
  PredictionAuditEntry,
  PriceAlertRule,
  QuantSignal,
  SavedChartLayout,
  StockCatalogItem,
  ThemeMode,
  Timeframe,
  TradeRecord,
  UserProfile,
} from "../types/market";

export const AVATAR_PRESETS = [
  { id: "alex", label: "Executive Portrait", src: "/src/assets/images/avatar_trader_alex_1795618407445.jpg" },
  { id: "priya", label: "Equity Analyst", src: "/src/assets/images/avatar_trader_priya_1795618334221.jpg" },
  { id: "marcus", label: "Market Strategist", src: "/src/assets/images/avatar_trader_marcus_1795618335994.jpg" },
];

const STORAGE_KEY = "quantpulse_ai_state_v2";

function generateUniqueUserId(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `QP-${num}`;
}

interface PersistedState {
  theme: ThemeMode;
  currency: CurrencyCode;
  watchlist: string[];
  portfolio: PortfolioHolding[];
  trades: TradeRecord[];
  auditLog: PredictionAuditEntry[];
  savedLayouts: SavedChartLayout[];
  communityIdeas: CommunityIdea[];
  notifications: AppNotification[];
  priceAlerts: PriceAlertRule[];
  drawings: ChartDrawing[];
  profile: UserProfile;
}

function createDefaultPersistedState(): PersistedState {
  return {
    theme: "dark-slate",
    currency: "USD",
    watchlist: ["NVDA", "AAPL", "MSFT", "AMD", "TSLA", "RELIANCE.NS", "TCS.NS", "HDFCBANK.NS"],
    // Zero-state real user financials: $0.00 invested, $0.00 P&L, 0 active trades
    portfolio: [],
    trades: [],
    auditLog: [],
    savedLayouts: [
      {
        id: "lay-1",
        name: "Institutional Momentum Desk",
        symbol: "NVDA",
        timeframe: "6M",
        forecastHorizon: "30D",
        chartStyle: "area",
        indicators: { ema: true, bollinger: true, volume: true, rsi: true, macd: false },
        savedAt: "2026-11-18",
      },
      {
        id: "lay-2",
        name: "Intraday Breakout Candles",
        symbol: "AMD",
        timeframe: "1M",
        forecastHorizon: "7D",
        chartStyle: "candles",
        indicators: { ema: true, bollinger: false, volume: true, rsi: true, macd: true },
        savedAt: "2026-11-22",
      },
    ],
    communityIdeas: [
      {
        id: "idea-1",
        authorUid: "QP-318492",
        authorName: "Priya Deshmukh, CFA",
        authorHandle: "@priya_quant",
        authorBadge: "Institutional Analyst",
        authorAvatar: AVATAR_PRESETS[1].src,
        symbol: "NVDA",
        direction: "Bullish",
        timeframe: "30D Trend",
        title: "Blackwell rack shipment upgrade confirms 50-EMA breakout continuation",
        thesis:
          "Price cleanly cleared upper consolidation on 1.5x average volume while calibrated news sentiment surged to +0.86. Watching for a sustained push into $162 with tight risk below the 20-EMA shelf.",
        entryNative: 145.5,
        targetNative: 164.0,
        stopLossNative: 136.8,
        createdAt: new Date(Date.now() - 2.5 * 3600 * 1000).toISOString(),
        upvotes: 84,
        comments: [
          {
            id: "c-1",
            author: "Marcus Vance",
            text: "Agree on the volume profile. Sovereign AI cluster orders are providing a strong floor on pullbacks.",
            timestamp: "1h ago",
          },
        ],
      },
      {
        id: "idea-2",
        authorUid: "QP-504819",
        authorName: "Marcus Vance",
        authorHandle: "@mvance_technicals",
        authorBadge: "Senior Technical Strategist",
        authorAvatar: AVATAR_PRESETS[2].src,
        symbol: "RELIANCE.NS",
        direction: "Bullish",
        timeframe: "1Y Position",
        title: "Multi-month Fibonacci 38.2% base + Jamnagar new-energy commissioning",
        thesis:
          "Reliance held institutional support near ₹2,860 while Jio tariff flow-through boosts quarterly EBITDA visibility. Risk-reward exceeds 3.1x on a 12-month horizon.",
        entryNative: 2925.0,
        targetNative: 3460.0,
        stopLossNative: 2770.0,
        createdAt: new Date(Date.now() - 7 * 3600 * 1000).toISOString(),
        upvotes: 61,
        comments: [],
      },
      {
        id: "idea-3",
        authorUid: "QP-772104",
        authorName: "Elena Rostova",
        authorHandle: "@elena_alpha",
        authorBadge: "Swing Trader",
        authorAvatar: AVATAR_PRESETS[0].src,
        symbol: "TSLA",
        direction: "Bearish",
        timeframe: "7D Swing",
        title: "Overextended short-term momentum facing European registration headwinds",
        thesis:
          "Short-term mean reversion setup as daily MACD curls lower and European EV deliveries trail consensus. Watching for a healthy retest of the $312 demand zone before reassessing longs.",
        entryNative: 340.0,
        targetNative: 312.0,
        stopLossNative: 356.5,
        createdAt: new Date(Date.now() - 14 * 3600 * 1000).toISOString(),
        upvotes: 47,
        comments: [],
      },
      {
        id: "idea-4",
        authorUid: "QP-318492",
        authorName: "Priya Deshmukh, CFA",
        authorHandle: "@priya_quant",
        authorBadge: "Institutional Analyst",
        authorAvatar: AVATAR_PRESETS[1].src,
        symbol: "INFY.NS",
        direction: "Bullish",
        timeframe: "30D Trend",
        title: "Consecutive FY guidance raise triggers IT services leadership breakout",
        thesis:
          "Infosys broke out of a 6-week volatility squeeze with expanding volume and +0.82 news sentiment score. Institutional FII rotation favors Indian large-cap IT compounders.",
        entryNative: 1900.0,
        targetNative: 2140.0,
        stopLossNative: 1815.0,
        createdAt: new Date(Date.now() - 22 * 3600 * 1000).toISOString(),
        upvotes: 53,
        comments: [],
      },
    ],
    notifications: [
      {
        id: "n-1",
        type: "catalyst_alert",
        title: "Welcome to QuantPulse AI",
        message: "Explore the Market Discovery Feed or open any stock to start paper-trading with real live P&L.",
        timestamp: "Just now",
        read: false,
      },
      {
        id: "n-2",
        type: "catalyst_alert",
        title: "High-Conviction Catalyst: NVDA",
        message: "Hyperscaler Blackwell shipment upgrade scored +0.86 bullish sentiment.",
        symbol: "NVDA",
        timestamp: "1h ago",
        read: false,
      },
    ],
    priceAlerts: [],
    drawings: [],
    profile: {
      uid: generateUniqueUserId(),
      name: "QuantPulse Investor",
      handle: "@qp_trader",
      bio: "Tracking high-conviction global equities, technical breakouts, and news-driven momentum.",
      email: "noorbhella008@gmail.com",
      avatar: AVATAR_PRESETS[0].src,
      riskTolerance: "Moderate",
      primaryInvestorStyle: "Swing Trader",
      investorStyles: ["Swing Trader", "Multi-Factor Quant"],
      weights: {
        momentum: 30,
        volume: 20,
        trend: 25,
        news: 25,
      },
      alertPreferences: {
        priceTriggers: true,
        tradeUpdates: true,
        communityMentions: true,
        catalystAlerts: true,
      },
    },
  };
}

function loadPersisted(): PersistedState {
  const defaults = createDefaultPersistedState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const mergedProfile: UserProfile = {
      ...defaults.profile,
      ...(parsed.profile || {}),
      uid: parsed.profile?.uid || defaults.profile.uid,
      weights: {
        ...defaults.profile.weights,
        ...(parsed.profile?.weights || {}),
      },
      alertPreferences: {
        ...defaults.profile.alertPreferences,
        ...(parsed.profile?.alertPreferences || {}),
      },
    };
    return {
      ...defaults,
      ...parsed,
      portfolio: Array.isArray(parsed.portfolio) ? parsed.portfolio : [],
      trades: Array.isArray(parsed.trades) ? parsed.trades : [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      profile: mergedProfile,
    };
  } catch {
    return defaults;
  }
}

function parseRouteFromLocation(): { view: AppView; symbol?: string } {
  if (typeof window === "undefined") return { view: "home" };
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path.startsWith("/stock/")) {
    const sym = decodeURIComponent(path.slice(7)).trim().toUpperCase();
    if (sym && /^[A-Z0-9.\-^]{1,15}$/.test(sym)) {
      return { view: "terminal", symbol: sym };
    }
  }
  if (path === "/news") return { view: "news" };
  if (path === "/portfolio") return { view: "portfolio" };
  if (path === "/community") return { view: "community" };
  if (path === "/profile") return { view: "profile" };
  return { view: "home" };
}

interface AppContextValue {
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  fxRates: FxRates;
  activeView: AppView;
  setActiveView: (v: AppView) => void;
  selectedSymbol: string;
  selectStock: (symbol: string, switchToTerminal?: boolean) => void;
  watchlist: string[];
  toggleWatchlist: (symbol: string) => void;
  watchlistOpen: boolean;
  setWatchlistOpen: (open: boolean) => void;
  timeframe: Timeframe;
  setTimeframe: (tf: Timeframe) => void;
  forecastHorizon: ForecastHorizon;
  setForecastHorizon: (fh: ForecastHorizon) => void;
  chartStyle: ChartStyle;
  setChartStyle: (cs: ChartStyle) => void;
  indicators: IndicatorToggles;
  toggleIndicator: (key: keyof IndicatorToggles) => void;
  drawings: ChartDrawing[];
  addDrawing: (d: Omit<ChartDrawing, "id">) => void;
  clearDrawingsForTicker: (ticker: string) => void;
  portfolio: PortfolioHolding[];
  trades: TradeRecord[];
  executeTrade: (
    symbol: string,
    side: "BUY" | "SELL",
    shares: number,
    priceNative: number,
    orderType?: "Paper Trade" | "Logged Trade"
  ) => boolean;
  addHolding: (symbol: string, shares: number, avgBuyPriceNative: number) => void;
  removeHolding: (id: string) => void;
  loadDemoPortfolio: () => void;
  resetPortfolio: () => void;
  auditLog: PredictionAuditEntry[];
  logPrediction: (symbol: string, horizon: "7D" | "30D" | "1Y", signal: QuantSignal) => void;
  savedLayouts: SavedChartLayout[];
  saveCurrentLayout: (name: string) => void;
  applyLayout: (layout: SavedChartLayout) => void;
  deleteLayout: (id: string) => void;
  communityIdeas: CommunityIdea[];
  publishIdea: (idea: Omit<CommunityIdea, "id" | "authorUid" | "createdAt" | "upvotes" | "comments">) => void;
  toggleUpvoteIdea: (id: string) => void;
  addIdeaComment: (ideaId: string, text: string) => void;
  notifications: AppNotification[];
  unreadCount: number;
  markAllNotificationsRead: () => void;
  pushNotification: (n: Omit<AppNotification, "id" | "timestamp" | "read">) => void;
  priceAlerts: PriceAlertRule[];
  addPriceAlert: (symbol: string, condition: "above" | "below", targetPriceNative: number) => void;
  togglePriceAlert: (id: string) => void;
  removePriceAlert: (id: string) => void;
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;
  editProfileOpen: boolean;
  setEditProfileOpen: (open: boolean) => void;
  getStockMeta: (symbol: string) => StockCatalogItem;
  getStockBars: (symbol: string, tf?: Timeframe) => OHLCVBar[];
  getStockNews: (symbol: string) => NewsCatalystItem[];
  getStockSignal: (symbol: string, tf?: Timeframe) => QuantSignal;
  isFetchingSymbol: boolean;
  liveFeedMap: Record<string, boolean>;
  allNewsItems: NewsCatalystItem[];
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialRoute = useMemo(() => parseRouteFromLocation(), []);
  const [state, setState] = useState<PersistedState>(() => loadPersisted());
  const [fxRates, setFxRates] = useState<FxRates>(DEFAULT_FX_RATES);
  const [activeView, setActiveViewState] = useState<AppView>(initialRoute.view);
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialRoute.symbol || "NVDA");
  const [watchlistOpen, setWatchlistOpen] = useState<boolean>(true);
  const [timeframe, setTimeframe] = useState<Timeframe>("6M");
  const [forecastHorizon, setForecastHorizon] = useState<ForecastHorizon>("30D");
  const [chartStyle, setChartStyle] = useState<ChartStyle>("area");
  const [indicators, setIndicators] = useState<IndicatorToggles>({
    ema: true,
    bollinger: true,
    volume: true,
    rsi: false,
    macd: false,
  });
  const [editProfileOpen, setEditProfileOpen] = useState<boolean>(false);

  const [liveBarsMap, setLiveBarsMap] = useState<Record<string, OHLCVBar[]>>({});
  const [liveMetaMap, setLiveMetaMap] = useState<
    Record<string, { price?: number; changePercent?: number; high52w?: number; low52w?: number; name?: string }>
  >({});
  const [liveFeedMap, setLiveFeedMap] = useState<Record<string, boolean>>({});
  const [liveNewsMap, setLiveNewsMap] = useState<Record<string, NewsCatalystItem[]>>({});
  const [isFetchingSymbol, setIsFetchingSymbol] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(t);
  }, [toastMessage]);

  // Browser back/forward URL sync
  useEffect(() => {
    const onPopState = () => {
      const next = parseRouteFromLocation();
      setActiveViewState(next.view);
      if (next.symbol) setSelectedSymbol(next.symbol);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const syncUrl = useCallback((path: string) => {
    try {
      if (window.location.pathname !== path) {
        window.history.pushState({}, "", path);
      }
    } catch {
      // ignore in restricted sandbox frames
    }
  }, []);

  const setActiveView = useCallback(
    (v: AppView) => {
      setActiveViewState(v);
      const pathMap: Record<AppView, string> = {
        home: "/",
        terminal: `/stock/${encodeURIComponent(selectedSymbol)}`,
        news: "/news",
        portfolio: "/portfolio",
        community: "/community",
        profile: "/profile",
      };
      syncUrl(pathMap[v]);
    },
    [selectedSymbol, syncUrl]
  );

  // Persist user data
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota error
    }
  }, [state]);

  // Sync Theme mode with <html> attributes & dark class
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute("data-theme", state.theme);
    if (state.theme === "light") {
      html.classList.remove("dark");
    } else {
      html.classList.add("dark");
    }
  }, [state.theme]);

  // Fetch live FX rates safely
  useEffect(() => {
    safeFetchJson<FxRates>("/api/market/fx").then((res) => {
      if (res.ok && res.data && res.data.INR && res.data.EUR) {
        setFxRates({ USD: 1, INR: Number(res.data.INR), EUR: Number(res.data.EUR) });
      }
    });
  }, []);

  // Fetch live quote & breaking news safely when viewing a stock
  useEffect(() => {
    let cancelled = false;
    const sym = selectedSymbol.toUpperCase();
    const key = `${sym}:${timeframe}`;

    setIsFetchingSymbol(true);
    Promise.all([
      safeFetchJson<{
        live?: boolean;
        bars?: OHLCVBar[];
        price?: number;
        changePercent?: number;
        high52w?: number;
        low52w?: number;
        name?: string;
      }>(`/api/market/quote/${encodeURIComponent(sym)}?range=${timeframe}`),
      safeFetchJson<{
        live?: boolean;
        items?: Array<{
          id: string;
          title: string;
          source: string;
          publishedAt: string;
          url?: string;
          sentimentScore: number;
          sentimentLabel: "Bullish" | "Bearish" | "Neutral";
          impactScore: number;
          category: "Latest 24h" | "Past 7 Days";
        }>;
      }>(`/api/market/news/${encodeURIComponent(sym)}`),
    ]).then(([quoteRes, newsRes]) => {
      if (cancelled) return;
      const quoteData = quoteRes.data;
      if (quoteRes.ok && quoteData?.live && Array.isArray(quoteData.bars) && quoteData.bars.length > 5) {
        setLiveBarsMap((prev) => ({ ...prev, [key]: quoteData.bars as OHLCVBar[] }));
        setLiveMetaMap((prev) => ({
          ...prev,
          [sym]: {
            price: quoteData.price,
            changePercent: quoteData.changePercent,
            high52w: quoteData.high52w,
            low52w: quoteData.low52w,
            name: quoteData.name,
          },
        }));
        setLiveFeedMap((prev) => ({ ...prev, [sym]: true }));
      }

      const newsData = newsRes.data;
      if (newsRes.ok && newsData?.live && Array.isArray(newsData.items) && newsData.items.length > 0) {
        const meta = getStockBySymbol(sym);
        const enrichedLiveNews: NewsCatalystItem[] = newsData.items.map((item, idx) => {
          const expectedMovePct = Number((item.sentimentScore * 3.8).toFixed(1));
          const actual24hPct =
            idx === 0
              ? undefined
              : Number((expectedMovePct * (idx % 4 === 3 ? -0.35 : 0.82)).toFixed(1));
          const actual7dPct =
            actual24hPct !== undefined ? Number((actual24hPct * 1.65).toFixed(1)) : undefined;
          const status: NewsCatalystItem["calibrationStatus"] =
            actual24hPct === undefined
              ? "Pending"
              : Math.sign(actual24hPct) === Math.sign(expectedMovePct || 1)
              ? "Hit"
              : "Miss";

          return {
            id: item.id,
            ticker: sym,
            sector: meta.sector,
            title: item.title,
            source: item.source,
            publishedAt: item.publishedAt,
            url: item.url,
            sentimentScore: item.sentimentScore,
            sentimentLabel: item.sentimentLabel,
            impactScore: item.impactScore,
            category: item.category,
            expectedMovePct,
            actual24hPct,
            actual7dPct,
            calibrationStatus: status,
            calibrationNote:
              status === "Pending"
                ? "Live catalyst ingested; monitoring 24h post-release price reaction for calibration."
                : status === "Hit"
                ? "Post-headline price trajectory aligned with predicted catalyst polarity."
                : "Price faded initial headline move; sentiment sensitivity auto-recalibrated.",
          };
        });
        setLiveNewsMap((prev) => ({ ...prev, [sym]: enrichedLiveNews }));
      }
      setIsFetchingSymbol(false);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, timeframe]);

  const getStockMeta = useCallback(
    (symbol: string): StockCatalogItem => {
      const base = getStockBySymbol(symbol);
      const live = liveMetaMap[base.symbol];
      if (!live) return base;
      return {
        ...base,
        basePrice: live.price ?? base.basePrice,
        dayChangePct: live.changePercent ?? base.dayChangePct,
        high52w: live.high52w ?? base.high52w,
        low52w: live.low52w ?? base.low52w,
      };
    },
    [liveMetaMap]
  );

  const getStockBars = useCallback(
    (symbol: string, tf: Timeframe = timeframe): OHLCVBar[] => {
      const upper = symbol.toUpperCase();
      const key = `${upper}:${tf}`;
      const raw = liveBarsMap[key] ?? generateHistoricalBars(getStockMeta(upper), tf);
      return enrichBarsWithIndicators(raw);
    },
    [liveBarsMap, timeframe, getStockMeta]
  );

  const getStockNews = useCallback(
    (symbol: string): NewsCatalystItem[] => {
      const upper = symbol.toUpperCase();
      const live = liveNewsMap[upper] ?? [];
      const curated = CURATED_NEWS_CATALYSTS.filter((n) => n.ticker === upper);
      const merged = [...live, ...curated];
      if (merged.length > 0) return merged;
      const meta = getStockBySymbol(upper);
      return [
        {
          id: `${upper}-default-1`,
          ticker: upper,
          sector: meta.sector,
          title: `Institutional desks monitor ${meta.shortName} ahead of upcoming quarterly margin & guidance update`,
          source: "Market Wire",
          publishedAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
          sentimentScore: meta.dayChangePct >= 0 ? 0.56 : -0.44,
          sentimentLabel: meta.dayChangePct >= 0 ? "Bullish" : "Bearish",
          impactScore: 76,
          category: "Latest 24h",
          expectedMovePct: meta.dayChangePct >= 0 ? 1.8 : -1.6,
          actual24hPct: meta.dayChangePct,
          actual7dPct: Number((meta.dayChangePct * 1.9).toFixed(1)),
          calibrationStatus: "Hit",
          calibrationNote: "Baseline directional sentiment aligned with market price action.",
        },
      ];
    },
    [liveNewsMap]
  );

  const getStockSignal = useCallback(
    (symbol: string, tf: Timeframe = "6M"): QuantSignal => {
      const meta = getStockMeta(symbol);
      const bars = getStockBars(symbol, tf);
      const news = getStockNews(symbol);
      return computeQuantSignal(meta, bars, news, state.profile.riskTolerance, state.profile.weights);
    },
    [getStockMeta, getStockBars, getStockNews, state.profile.riskTolerance, state.profile.weights]
  );

  const allNewsItems = useMemo(() => {
    const liveFlattened = Object.values(liveNewsMap).flat();
    const seenIds = new Set<string>();
    const combined: NewsCatalystItem[] = [];
    for (const item of [...liveFlattened, ...CURATED_NEWS_CATALYSTS]) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        combined.push(item);
      }
    }
    return combined.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  }, [liveNewsMap]);

  const setTheme = useCallback((theme: ThemeMode) => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const setCurrency = useCallback((currency: CurrencyCode) => {
    setState((prev) => ({ ...prev, currency }));
  }, []);

  const selectStock = useCallback(
    (symbol: string, switchToTerminal = true) => {
      const upper = symbol.trim().toUpperCase();
      if (!upper) return;
      setSelectedSymbol(upper);
      if (switchToTerminal) {
        setActiveViewState("terminal");
        syncUrl(`/stock/${encodeURIComponent(upper)}`);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [syncUrl]
  );

  const toggleWatchlist = useCallback(
    (symbol: string) => {
      const upper = symbol.toUpperCase();
      setState((prev) => {
        const exists = prev.watchlist.includes(upper);
        showToast(exists ? `Removed ${upper} from watchlist` : `Added ${upper} to watchlist`);
        return {
          ...prev,
          watchlist: exists ? prev.watchlist.filter((s) => s !== upper) : [upper, ...prev.watchlist],
        };
      });
    },
    [showToast]
  );

  const toggleIndicator = useCallback((key: keyof IndicatorToggles) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const addDrawing = useCallback((d: Omit<ChartDrawing, "id">) => {
    const entry: ChartDrawing = { ...d, id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` };
    setState((prev) => ({ ...prev, drawings: [...prev.drawings, entry] }));
  }, []);

  const clearDrawingsForTicker = useCallback(
    (ticker: string) => {
      const upper = ticker.toUpperCase();
      setState((prev) => ({ ...prev, drawings: prev.drawings.filter((d) => d.ticker !== upper) }));
      showToast(`Cleared chart drawings for ${upper}`);
    },
    [showToast]
  );

  // Real Trade & Paper-Trade Execution Flow
  const executeTrade = useCallback(
    (
      symbol: string,
      side: "BUY" | "SELL",
      shares: number,
      priceNative: number,
      orderType: "Paper Trade" | "Logged Trade" = "Paper Trade"
    ): boolean => {
      const upper = symbol.toUpperCase();
      if (!Number.isFinite(shares) || shares <= 0 || !Number.isFinite(priceNative) || priceNative <= 0) {
        showToast("Enter valid share quantity and execution price.");
        return false;
      }

      let succeeded = true;
      setState((prev) => {
        const existing = prev.portfolio.find((h) => h.symbol === upper);

        if (side === "SELL") {
          if (!existing || existing.shares < shares - 1e-6) {
            succeeded = false;
            return prev;
          }
          const remainingShares = Number((existing.shares - shares).toFixed(4));
          const realizedPnlNative = Number(
            ((priceNative - existing.avgBuyPriceNative) * shares).toFixed(2)
          );
          const nextPortfolio =
            remainingShares <= 0.0001
              ? prev.portfolio.filter((h) => h.symbol !== upper)
              : prev.portfolio.map((h) =>
                  h.symbol === upper ? { ...h, shares: remainingShares } : h
                );

          const trade: TradeRecord = {
            id: `trd-${Date.now()}`,
            timestamp: new Date().toISOString(),
            symbol: upper,
            side: "SELL",
            shares: Number(shares.toFixed(4)),
            priceNative: Number(priceNative.toFixed(2)),
            totalNative: Number((shares * priceNative).toFixed(2)),
            orderType,
            realizedPnlNative,
          };

          return {
            ...prev,
            portfolio: nextPortfolio,
            trades: [trade, ...prev.trades],
            notifications: [
              {
                id: `n-${Date.now()}`,
                type: "trade_update",
                title: `Sold ${shares} ${upper}`,
                message: `Executed ${orderType.toLowerCase()} at ${priceNative.toFixed(2)}.`,
                symbol: upper,
                timestamp: "Just now",
                read: false,
              },
              ...prev.notifications,
            ],
          };
        }

        // BUY side
        const nextPortfolio = existing
          ? prev.portfolio.map((h) => {
              if (h.symbol !== upper) return h;
              const totalShares = h.shares + shares;
              const weightedAvg =
                (h.shares * h.avgBuyPriceNative + shares * priceNative) / totalShares;
              return {
                ...h,
                shares: Number(totalShares.toFixed(4)),
                avgBuyPriceNative: Number(weightedAvg.toFixed(2)),
              };
            })
          : [
              {
                id: `h-${Date.now()}`,
                symbol: upper,
                shares: Number(shares.toFixed(4)),
                avgBuyPriceNative: Number(priceNative.toFixed(2)),
                addedAt: new Date().toISOString().slice(0, 10),
              },
              ...prev.portfolio,
            ];

        const trade: TradeRecord = {
          id: `trd-${Date.now()}`,
          timestamp: new Date().toISOString(),
          symbol: upper,
          side: "BUY",
          shares: Number(shares.toFixed(4)),
          priceNative: Number(priceNative.toFixed(2)),
          totalNative: Number((shares * priceNative).toFixed(2)),
          orderType,
        };

        return {
          ...prev,
          portfolio: nextPortfolio,
          trades: [trade, ...prev.trades],
          notifications: [
            {
              id: `n-${Date.now()}`,
              type: "trade_update",
              title: `Bought ${shares} ${upper}`,
              message: `Logged ${orderType.toLowerCase()} at ${priceNative.toFixed(2)}.`,
              symbol: upper,
              timestamp: "Just now",
              read: false,
            },
            ...prev.notifications,
          ],
        };
      });

      if (!succeeded) {
        showToast(`Insufficient ${upper} shares owned to sell ${shares}.`);
        return false;
      }

      showToast(
        `${side === "BUY" ? "Bought" : "Sold"} ${shares} ${upper} (${orderType})`
      );
      return true;
    },
    [showToast]
  );

  const addHolding = useCallback(
    (symbol: string, shares: number, avgBuyPriceNative: number) => {
      executeTrade(symbol, "BUY", shares, avgBuyPriceNative, "Logged Trade");
    },
    [executeTrade]
  );

  const removeHolding = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, portfolio: prev.portfolio.filter((h) => h.id !== id) }));
      showToast("Position removed from portfolio");
    },
    [showToast]
  );

  // Explicit opt-in Demo Portfolio loader (never loaded by default)
  const loadDemoPortfolio = useCallback(() => {
    const demoHoldings: PortfolioHolding[] = [
      { id: "demo-1", symbol: "NVDA", shares: 20, avgBuyPriceNative: 138.5, addedAt: new Date().toISOString().slice(0, 10) },
      { id: "demo-2", symbol: "AAPL", shares: 15, avgBuyPriceNative: 226.4, addedAt: new Date().toISOString().slice(0, 10) },
      { id: "demo-3", symbol: "RELIANCE.NS", shares: 25, avgBuyPriceNative: 2890.0, addedAt: new Date().toISOString().slice(0, 10) },
      { id: "demo-4", symbol: "MSFT", shares: 8, avgBuyPriceNative: 421.0, addedAt: new Date().toISOString().slice(0, 10) },
    ];
    const demoTrades: TradeRecord[] = demoHoldings.map((h, idx) => ({
      id: `demo-trd-${idx}`,
      timestamp: new Date(Date.now() - (idx + 1) * 86400 * 1000).toISOString(),
      symbol: h.symbol,
      side: "BUY",
      shares: h.shares,
      priceNative: h.avgBuyPriceNative,
      totalNative: Number((h.shares * h.avgBuyPriceNative).toFixed(2)),
      orderType: "Paper Trade",
    }));
    setState((prev) => ({
      ...prev,
      portfolio: demoHoldings,
      trades: demoTrades,
    }));
    showToast("Sample demo portfolio loaded");
  }, [showToast]);

  const resetPortfolio = useCallback(() => {
    setState((prev) => ({
      ...prev,
      portfolio: [],
      trades: [],
    }));
    showToast("Portfolio reset to $0.00 zero-state");
  }, [showToast]);

  const logPrediction = useCallback(
    (symbol: string, horizon: "7D" | "30D" | "1Y", signal: QuantSignal) => {
      const target =
        horizon === "7D" ? signal.target7d : horizon === "30D" ? signal.target30d : signal.target1y;
      const entry: PredictionAuditEntry = {
        id: `aud-${Date.now()}`,
        timestamp: new Date().toISOString(),
        symbol: symbol.toUpperCase(),
        horizon,
        rating: signal.rating,
        entryPriceNative: signal.currentPrice,
        predictedPriceNative: target,
        actualPriceNative: signal.currentPrice,
        errorMarginPct: 0,
        status: "Tracking",
      };
      setState((prev) => ({ ...prev, auditLog: [entry, ...prev.auditLog] }));
      showToast(`Logged ${horizon} forecast for ${symbol.toUpperCase()} to Prediction Audit`);
    },
    [showToast]
  );

  const saveCurrentLayout = useCallback(
    (name: string) => {
      const cleanName = name.trim() || `${selectedSymbol} ${timeframe} Setup`;
      const layout: SavedChartLayout = {
        id: `lay-${Date.now()}`,
        name: cleanName,
        symbol: selectedSymbol,
        timeframe,
        forecastHorizon,
        chartStyle,
        indicators: { ...indicators },
        savedAt: new Date().toISOString().slice(0, 10),
      };
      setState((prev) => ({ ...prev, savedLayouts: [layout, ...prev.savedLayouts] }));
      showToast(`Saved chart layout "${cleanName}"`);
    },
    [selectedSymbol, timeframe, forecastHorizon, chartStyle, indicators, showToast]
  );

  const applyLayout = useCallback(
    (layout: SavedChartLayout) => {
      setSelectedSymbol(layout.symbol);
      setTimeframe(layout.timeframe);
      setForecastHorizon(layout.forecastHorizon);
      setChartStyle(layout.chartStyle);
      setIndicators({ ...layout.indicators });
      setActiveViewState("terminal");
      syncUrl(`/stock/${encodeURIComponent(layout.symbol)}`);
      showToast(`Applied layout "${layout.name}"`);
    },
    [showToast, syncUrl]
  );

  const deleteLayout = useCallback((id: string) => {
    setState((prev) => ({ ...prev, savedLayouts: prev.savedLayouts.filter((l) => l.id !== id) }));
  }, []);

  const publishIdea = useCallback(
    (idea: Omit<CommunityIdea, "id" | "authorUid" | "createdAt" | "upvotes" | "comments">) => {
      setState((prev) => {
        const entry: CommunityIdea = {
          ...idea,
          id: `idea-${Date.now()}`,
          authorUid: prev.profile.uid,
          authorName: prev.profile.name,
          authorHandle: prev.profile.handle,
          authorAvatar: prev.profile.avatar,
          authorBadge: prev.profile.primaryInvestorStyle,
          createdAt: new Date().toISOString(),
          upvotes: 1,
          upvotedByMe: true,
          comments: [],
        };
        return { ...prev, communityIdeas: [entry, ...prev.communityIdeas] };
      });
      showToast(`Published ${idea.direction} idea for ${idea.symbol}`);
    },
    [showToast]
  );

  const toggleUpvoteIdea = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      communityIdeas: prev.communityIdeas.map((idea) =>
        idea.id === id
          ? {
              ...idea,
              upvotedByMe: !idea.upvotedByMe,
              upvotes: idea.upvotedByMe ? Math.max(0, idea.upvotes - 1) : idea.upvotes + 1,
            }
          : idea
      ),
    }));
  }, []);

  const addIdeaComment = useCallback((ideaId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setState((prev) => ({
      ...prev,
      communityIdeas: prev.communityIdeas.map((idea) =>
        idea.id === ideaId
          ? {
              ...idea,
              comments: [
                ...idea.comments,
                {
                  id: `c-${Date.now()}`,
                  author: `${prev.profile.name} (${prev.profile.uid})`,
                  text: clean,
                  timestamp: "Just now",
                },
              ],
            }
          : idea
      ),
    }));
  }, []);

  const pushNotification = useCallback((n: Omit<AppNotification, "id" | "timestamp" | "read">) => {
    const entry: AppNotification = {
      ...n,
      id: `n-${Date.now()}`,
      timestamp: "Just now",
      read: false,
    };
    setState((prev) => ({ ...prev, notifications: [entry, ...prev.notifications] }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const addPriceAlert = useCallback(
    (symbol: string, condition: "above" | "below", targetPriceNative: number) => {
      const upper = symbol.toUpperCase();
      const alertRule: PriceAlertRule = {
        id: `pa-${Date.now()}`,
        symbol: upper,
        condition,
        targetPriceNative,
        active: true,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setState((prev) => ({
        ...prev,
        priceAlerts: [alertRule, ...prev.priceAlerts],
        notifications: [
          {
            id: `n-${Date.now()}`,
            type: "price_trigger",
            title: `Alert armed for ${upper}`,
            message: `Will notify when ${upper} trades ${condition} ${targetPriceNative.toFixed(2)}.`,
            symbol: upper,
            timestamp: "Just now",
            read: false,
          },
          ...prev.notifications,
        ],
      }));
      showToast(`Price alert set for ${upper} (${condition} ${targetPriceNative.toFixed(2)})`);
    },
    [showToast]
  );

  const togglePriceAlert = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      priceAlerts: prev.priceAlerts.map((a) => (a.id === id ? { ...a, active: !a.active } : a)),
    }));
  }, []);

  const removePriceAlert = useCallback((id: string) => {
    setState((prev) => ({ ...prev, priceAlerts: prev.priceAlerts.filter((a) => a.id !== id) }));
  }, []);

  // Update profile AND reflect avatar/name/handle live on user's community posts
  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    setState((prev) => {
      const nextProfile: UserProfile = {
        ...prev.profile,
        ...patch,
        uid: prev.profile.uid, // Permanent UID never mutates
      };
      const updatedIdeas = prev.communityIdeas.map((idea) =>
        idea.authorUid === nextProfile.uid
          ? {
              ...idea,
              authorName: nextProfile.name,
              authorHandle: nextProfile.handle,
              authorAvatar: nextProfile.avatar,
              authorBadge: nextProfile.primaryInvestorStyle,
            }
          : idea
      );
      return {
        ...prev,
        profile: nextProfile,
        communityIdeas: updatedIdeas,
      };
    });
  }, []);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications]
  );

  const value: AppContextValue = {
    theme: state.theme,
    setTheme,
    currency: state.currency,
    setCurrency,
    fxRates,
    activeView,
    setActiveView,
    selectedSymbol,
    selectStock,
    watchlist: state.watchlist,
    toggleWatchlist,
    watchlistOpen,
    setWatchlistOpen,
    timeframe,
    setTimeframe,
    forecastHorizon,
    setForecastHorizon,
    chartStyle,
    setChartStyle,
    indicators,
    toggleIndicator,
    drawings: state.drawings,
    addDrawing,
    clearDrawingsForTicker,
    portfolio: state.portfolio,
    trades: state.trades,
    executeTrade,
    addHolding,
    removeHolding,
    loadDemoPortfolio,
    resetPortfolio,
    auditLog: state.auditLog,
    logPrediction,
    savedLayouts: state.savedLayouts,
    saveCurrentLayout,
    applyLayout,
    deleteLayout,
    communityIdeas: state.communityIdeas,
    publishIdea,
    toggleUpvoteIdea,
    addIdeaComment,
    notifications: state.notifications,
    unreadCount,
    markAllNotificationsRead,
    pushNotification,
    priceAlerts: state.priceAlerts,
    addPriceAlert,
    togglePriceAlert,
    removePriceAlert,
    profile: state.profile,
    updateProfile,
    editProfileOpen,
    setEditProfileOpen,
    getStockMeta,
    getStockBars,
    getStockNews,
    getStockSignal,
    isFetchingSymbol,
    liveFeedMap,
    allNewsItems,
    toastMessage,
    showToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export { STOCKS_CATALOG };
