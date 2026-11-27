export type CurrencyCode = "USD" | "INR" | "EUR";

export type ThemeMode = "dark-slate" | "midnight-oled" | "tv-dark" | "light";

export type AppView = "home" | "terminal" | "compare" | "news" | "portfolio" | "community" | "profile";

export type Timeframe = "1D" | "1W" | "1M" | "6M" | "1Y" | "3Y" | "5Y" | "MAX";

export type ForecastHorizon = "OFF" | "7D" | "30D" | "1Y";

export type ChartStyle = "area" | "candles";

export type DrawingTool =
  | "cursor"
  | "trendline"
  | "horizontal"
  | "fibonacci"
  | "range"
  | "text"
  | "brush";

export type ConvictionRating = "Strong Buy" | "Accumulate" | "Trim / Sell" | "Strong Sell";

export type RiskTolerance = "Conservative" | "Moderate" | "Aggressive";

export type PrimaryInvestorStyle = "Long-Term Investor" | "Swing Trader" | "Intraday";

export type SectorId =
  | "AI & Semiconductors"
  | "Banking & Finance"
  | "EV & Clean Energy"
  | "Healthcare"
  | "IT Services"
  | "Consumer Tech";

export interface OHLCVBar {
  time: string;
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema20?: number;
  ema50?: number;
  sma200?: number;
  bbUpper?: number;
  bbLower?: number;
  bbMid?: number;
  rsi?: number;
  macd?: number;
  macdSignal?: number;
  macdHist?: number;
  forecastPrice?: number;
  forecastUpper?: number;
  forecastLower?: number;
  isForecast?: boolean;
  newsEventId?: string;
  newsEventTitle?: string;
}

export interface StockCatalogItem {
  symbol: string;
  name: string;
  shortName: string;
  exchange: "NASDAQ" | "NYSE" | "NSE" | "BSE";
  nativeCurrency: CurrencyCode;
  sector: SectorId;
  brandColor: string;
  monogram: string;
  basePrice: number;
  dayChangePct: number;
  marketCapBillionsUSD: number;
  peRatio: number;
  dividendYield: number;
  beta: number;
  high52w: number;
  low52w: number;
  avgVolumeM: number;
  annualDrift: number;
  annualVol: number;
  discoveryCategory: "compounder" | "breakout" | "core";
  moatSummary: string;
}

export interface NewsCatalystItem {
  id: string;
  ticker: string;
  sector: SectorId;
  title: string;
  source: string;
  publishedAt: string;
  url?: string;
  sentimentScore: number; // -1 to +1
  sentimentLabel: "Bullish" | "Bearish" | "Neutral";
  impactScore: number; // 0 to 100
  category: "Latest 24h" | "Past 7 Days" | "Past 30 Days" | "Past 1 Year" | "Major Historical Events";
  expectedMovePct: number;
  actual24hPct?: number;
  actual7dPct?: number;
  calibrationStatus: "Hit" | "Miss" | "Pending";
  calibrationNote: string;
  tier?: 1 | 2 | 3;
  tierLabel?: string;
  decayWeight?: number;
}

export interface QuantSignal {
  symbol: string;
  currentPrice: number;
  rating: ConvictionRating;
  convictionScore: number;
  directionalBias: "Bullish" | "Bearish";
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  target7d: number;
  target30d: number;
  target1y: number;
  expectedReturn7d: number;
  expectedReturn30d: number;
  expectedReturn1y: number;
  riskRewardRatio: number;
  backtestAccuracy: number;
  volatilityAnnual: number;
  rsi14: number;
  ema50: number;
  sma200: number;
  macdValue: number;
  macdSignal: number;
  macdTrend: "Bullish Crossover" | "Bearish Divergence" | "Positive Momentum" | "Negative Momentum";
  bollingerPosition: "Upper Band Breakout" | "Upper Channel" | "Mid-Channel" | "Lower Channel" | "Oversold Support";
  volumeSurge: number;
  factors: {
    momentumBreakout: number;
    volumeSurgeScore: number;
    institutionalTrend: number;
    newsCatalystScore: number;
  };
  newsSentimentAggregate: number;
  calibratedSentimentWeight: number;
  newsHitRate: number;
  regime: "Trending" | "Range-Bound";
  volumeRatio20: number;
  volumeConfirmed: boolean;
  zScore20: number;
  relativeStrengthPct: number;
  benchmarkSymbol: "^NSEI" | "^IXIC" | "^GSPC";
  atr14: number;
  atrPct: number;
  targetCone30d: {
    low: number;
    base: number;
    high: number;
  };
  rolling30dHitRate: number;
  effectiveWeights: IndicatorWeights;
  reasoningSummary: string;
  forecast7d: OHLCVBar[];
  forecast30d: OHLCVBar[];
  forecast1y: OHLCVBar[];
}

export interface IndicatorToggles {
  ema: boolean;
  bollinger: boolean;
  volume: boolean;
  rsi: boolean;
  macd: boolean;
}

export interface ChartDrawing {
  id: string;
  ticker: string;
  type: Exclude<DrawingTool, "cursor">;
  points: Array<{ x: number; y: number }>;
  priceStart?: number;
  priceEnd?: number;
  label?: string;
  color: string;
}

export interface PortfolioHolding {
  id: string;
  symbol: string;
  shares: number;
  avgBuyPriceNative: number;
  addedAt: string;
}

export interface TradeRecord {
  id: string;
  timestamp: string;
  symbol: string;
  side: "BUY" | "SELL";
  shares: number;
  priceNative: number;
  totalNative: number;
  orderType: "Paper Trade" | "Logged Trade";
  realizedPnlNative?: number;
}

export interface PredictionAuditEntry {
  id: string;
  timestamp: string;
  symbol: string;
  horizon: "7D" | "30D" | "1Y";
  rating: ConvictionRating;
  entryPriceNative: number;
  predictedPriceNative: number;
  actualPriceNative: number;
  errorMarginPct: number;
  status: "Hit" | "Tracking" | "Recalibrated";
}

export interface SavedChartLayout {
  id: string;
  name: string;
  symbol: string;
  timeframe: Timeframe;
  forecastHorizon: ForecastHorizon;
  chartStyle: ChartStyle;
  indicators: IndicatorToggles;
  savedAt: string;
}

export interface CommunityIdea {
  id: string;
  authorAuthId?: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorBadge: string;
  authorAvatar: string;
  symbol: string;
  direction: "Bullish" | "Bearish";
  timeframe: "7D Swing" | "30D Trend" | "1Y Position";
  title: string;
  thesis: string;
  entryNative: number;
  targetNative: number;
  stopLossNative: number;
  createdAt: string;
  upvotes: number;
  upvoterIds?: string[];
  upvotedByMe?: boolean;
  comments: Array<{
    id: string;
    authorAuthId?: string;
    author: string;
    text: string;
    timestamp: string;
  }>;
}

export interface AppNotification {
  id: string;
  type: "daily_brief" | "price_trigger" | "trade_update" | "community_mention" | "catalyst_alert";
  title: string;
  message: string;
  symbol?: string;
  timestamp: string;
  read: boolean;
}

export interface PriceAlertRule {
  id: string;
  symbol: string;
  condition: "above" | "below";
  targetPriceNative: number;
  active: boolean;
  createdAt: string;
}

export interface IndicatorWeights {
  momentum: number;
  volume: number;
  trend: number;
  news: number;
}

export type ConnectionStatus = "live" | "cached" | "offline";

export type AuthProviderType = "firebase-google" | "firebase-email" | "local";

export interface AuthUserSession {
  authId: string;
  email: string;
  displayName: string;
  photoURL?: string;
  provider: AuthProviderType;
  emailVerified: boolean;
}

export interface UserProfile {
  uid: string;
  name: string;
  handle: string;
  bio: string;
  email: string;
  avatar: string;
  riskTolerance: RiskTolerance;
  primaryInvestorStyle: PrimaryInvestorStyle;
  investorStyles: string[];
  weights: IndicatorWeights;
  alertPreferences: {
    dailyBriefs: boolean;
    priceTriggers: boolean;
    tradeUpdates: boolean;
    communityMentions: boolean;
    catalystAlerts: boolean;
  };
}

export interface AICommandCard {
  symbol: string;
  companyName: string;
  rating: string;
  horizon: string;
  entryZone: string;
  targetPrice: string;
  thesis: string;
  catalyst: string;
  keyRisk: string;
}

export interface ForexOutlookSnapshot {
  pair: string;
  spotRate: string;
  direction: string;
  supportLevel: string;
  resistanceLevel: string;
  dxyTrend: string;
  crudeOil: string;
  rateDifferential: string;
  horizonOutlook: string;
}

export interface MacroBenchmarkMap {
  [symbol: string]: {
    symbol: string;
    label: string;
    price: number;
    changePct: number;
    return20dPct: number;
    updatedAt: number;
  };
}

export interface AICommandResponse {
  headline: string;
  answer: string;
  sentiment: "Bullish" | "Bearish" | "Neutral";
  recommendedTickers: string[];
  keyCatalysts: string[];
  marketRegime: string;
  cards: AICommandCard[];
  category?: "forex" | "stock" | "macro";
  forexSnapshot?: ForexOutlookSnapshot;
  isFallback?: boolean;
  cached?: boolean;
  latencyMs?: number;
  modelUsed?: string;
}
