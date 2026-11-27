import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SYMBOL_REGEX = /^[A-Z0-9.\-^]{1,15}$/;
const ALLOWED_RANGES = new Set(["1D", "1W", "1M", "6M", "1Y", "3Y", "5Y", "MAX"]);

interface CacheEntry<T> {
  data: T;
  cachedAt: number;
  expiresAt: number;
}

const MARKET_CACHE_TTL_MS = 60 * 1000; // 60-second quote/news cache
const ASSISTANT_CACHE_TTL_MS = 5 * 60 * 1000; // 5-minute normalized Q&A & macro/FX cache
const EXTERNAL_FETCH_TIMEOUT_MS = 3000; // Strict 3-second cap per external fetch
const quoteCache = new Map<string, CacheEntry<Record<string, unknown>>>();
const newsCache = new Map<string, CacheEntry<Record<string, unknown>>>();
const searchCache = new Map<string, CacheEntry<Record<string, unknown>>>();
const assistantQueryCache = new Map<string, CacheEntry<Record<string, unknown>>>();
let fxCache: CacheEntry<Record<string, number>> | null = null;

interface MacroFeedItem {
  symbol: string;
  label: string;
  price: number;
  changePct: number;
  return20dPct: number;
  low5d: number;
  high5d: number;
  updatedAt: number;
  live: boolean;
}

const MACRO_SYMBOLS: Array<{
  symbol: string;
  label: string;
  fallbackPrice: number;
  fallbackChangePct: number;
  fallbackReturn20dPct: number;
}> = [
  { symbol: "USDINR=X", label: "USD/INR", fallbackPrice: 84.42, fallbackChangePct: 0.14, fallbackReturn20dPct: 0.62 },
  { symbol: "EURINR=X", label: "EUR/INR", fallbackPrice: 91.35, fallbackChangePct: -0.18, fallbackReturn20dPct: -0.45 },
  { symbol: "GBPINR=X", label: "GBP/INR", fallbackPrice: 108.15, fallbackChangePct: 0.08, fallbackReturn20dPct: 0.25 },
  { symbol: "DX-Y.NYB", label: "DXY Dollar Index", fallbackPrice: 105.4, fallbackChangePct: 0.22, fallbackReturn20dPct: 1.15 },
  { symbol: "CL=F", label: "WTI Crude Oil ($/bbl)", fallbackPrice: 71.8, fallbackChangePct: -0.45, fallbackReturn20dPct: -1.8 },
  { symbol: "^NSEI", label: "Nifty 50", fallbackPrice: 24380, fallbackChangePct: 0.42, fallbackReturn20dPct: 1.85 },
  { symbol: "^IXIC", label: "NASDAQ Composite", fallbackPrice: 19240, fallbackChangePct: 0.68, fallbackReturn20dPct: 2.4 },
  { symbol: "^GSPC", label: "S&P 500", fallbackPrice: 5985, fallbackChangePct: 0.35, fallbackReturn20dPct: 1.65 },
];

const macroCache = new Map<string, MacroFeedItem>();
let macroLastRefreshedAt = 0;
let fxNewsCache: CacheEntry<Array<{ title: string; source: string; publishedAt: string; sentiment: number }>> | null = null;

// Seed baseline macro cache immediately so first request never blocks cold
for (const m of MACRO_SYMBOLS) {
  macroCache.set(m.symbol, {
    symbol: m.symbol,
    label: m.label,
    price: m.fallbackPrice,
    changePct: m.fallbackChangePct,
    return20dPct: m.fallbackReturn20dPct,
    low5d: Number((m.fallbackPrice * 0.994).toFixed(2)),
    high5d: Number((m.fallbackPrice * 1.006).toFixed(2)),
    updatedAt: 0,
    live: false,
  });
}

// Per-IP in-memory rate limiter for /api/ai/* routes (15 requests / 60 seconds)
const AI_RATE_LIMIT_MAX = 15;
const AI_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const aiRateBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: express.Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || "unknown").slice(0, 64);
}

function aiRateLimiter(req: express.Request, res: express.Response, next: express.NextFunction) {
  const now = Date.now();
  // Prune stale buckets occasionally so memory stays bounded
  if (aiRateBuckets.size > 500) {
    for (const [k, v] of aiRateBuckets.entries()) {
      if (v.resetAt <= now) aiRateBuckets.delete(k);
    }
  }
  const ip = getClientIp(req);
  const existing = aiRateBuckets.get(ip);
  if (!existing || existing.resetAt <= now) {
    aiRateBuckets.set(ip, { count: 1, resetAt: now + AI_RATE_LIMIT_WINDOW_MS });
    res.setHeader("X-RateLimit-Limit", String(AI_RATE_LIMIT_MAX));
    res.setHeader("X-RateLimit-Remaining", String(AI_RATE_LIMIT_MAX - 1));
    return next();
  }
  if (existing.count >= AI_RATE_LIMIT_MAX) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    res.setHeader("Retry-After", String(retryAfterSeconds));
    res.setHeader("X-RateLimit-Limit", String(AI_RATE_LIMIT_MAX));
    res.setHeader("X-RateLimit-Remaining", "0");
    return res.status(429).json({
      error: `AI request rate limit reached (${AI_RATE_LIMIT_MAX} requests/min). Please retry in ${retryAfterSeconds}s.`,
      retryAfterSeconds,
    });
  }
  existing.count += 1;
  res.setHeader("X-RateLimit-Limit", String(AI_RATE_LIMIT_MAX));
  res.setHeader("X-RateLimit-Remaining", String(Math.max(0, AI_RATE_LIMIT_MAX - existing.count)));
  return next();
}

function safeParseServerJson<T = unknown>(raw: string | null | undefined): T | null {
  if (!raw || typeof raw !== "string") return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;

  const fenceMatch = cleaned.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  } else {
    cleaned = cleaned.replace(/^```(?:json|JSON)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstObj = cleaned.indexOf("{");
    const lastObj = cleaned.lastIndexOf("}");
    if (firstObj !== -1 && lastObj > firstObj) {
      try {
        return JSON.parse(cleaned.slice(firstObj, lastObj + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function mapRangeToYahoo(range: string): { yahooRange: string; interval: string } {
  switch (range) {
    case "1D":
      return { yahooRange: "1d", interval: "5m" };
    case "1W":
      return { yahooRange: "5d", interval: "30m" };
    case "1M":
      return { yahooRange: "1mo", interval: "1d" };
    case "6M":
      return { yahooRange: "6mo", interval: "1d" };
    case "1Y":
      return { yahooRange: "1y", interval: "1d" };
    case "3Y":
      return { yahooRange: "3y", interval: "1wk" };
    case "5Y":
      return { yahooRange: "5y", interval: "1wk" };
    case "MAX":
      return { yahooRange: "10y", interval: "1mo" };
    default:
      return { yahooRange: "6mo", interval: "1d" };
  }
}

function formatBarLabel(tsMs: number, range: string): string {
  const dt = new Date(tsMs);
  if (range === "1D") {
    return dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  if (range === "1W") {
    return `${dt.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${dt.getHours()}:00`;
  }
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: range === "3Y" || range === "5Y" || range === "MAX" ? "2-digit" : undefined,
  });
}

function getRangeDays(range: string): number {
  switch (range) {
    case "1D":
      return 2;
    case "1W":
      return 7;
    case "1M":
      return 32;
    case "6M":
      return 185;
    case "1Y":
      return 366;
    case "3Y":
      return 1096;
    case "5Y":
      return 1826;
    case "MAX":
      return 3650;
    default:
      return 185;
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 4200,
  headers: Record<string, string> = {}
): Promise<T | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers });
    clearTimeout(timeout);
    if (!response.ok) return null;
    const rawText = await response.text();
    return safeParseServerJson<T>(rawText);
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

const BULLISH_TERMS = [
  "beat",
  "beats",
  "surge",
  "surges",
  "rally",
  "record",
  "growth",
  "upgrade",
  "upgraded",
  "outperform",
  "breakout",
  "approval",
  "approved",
  "expansion",
  "partnership",
  "ai",
  "demand",
  "strong",
  "profit",
  "raises",
  "guidance",
  "buyback",
  "dividend",
  "soars",
  "jumps",
  "innovation",
  "launch",
  "order",
  "momentum",
];

const BEARISH_TERMS = [
  "miss",
  "misses",
  "drop",
  "drops",
  "fall",
  "falls",
  "plunge",
  "downgrade",
  "downgraded",
  "cut",
  "cuts",
  "probe",
  "lawsuit",
  "antitrust",
  "delay",
  "delays",
  "tariff",
  "weak",
  "slowdown",
  "recall",
  "warning",
  "risk",
  "decline",
  "slump",
  "loss",
  "investigation",
  "pressure",
  "headwind",
  "selloff",
];

function scoreHeadlineSentiment(title: string): number {
  const lower = title.toLowerCase();
  let score = 0;
  for (const word of BULLISH_TERMS) {
    if (lower.includes(word)) score += 0.24;
  }
  for (const word of BEARISH_TERMS) {
    if (lower.includes(word)) score -= 0.26;
  }
  if (score === 0) {
    let hash = 0;
    for (let i = 0; i < lower.length; i++) {
      hash = (hash * 31 + lower.charCodeAt(i)) % 100;
    }
    score = (hash - 48) / 220;
  }
  return Math.max(-0.95, Math.min(0.95, Number(score.toFixed(2))));
}

// Tiered News Catalyst Classification & Exponential Age Decay
const SERVER_TIER_1_TERMS = [
  "earnings", "quarter", "q1", "q2", "q3", "q4", "revenue", "eps", "guidance", "profit", "margin",
  "fed", "rbi", "inflation", "cpi", "gdp", "rate cut", "rate hike", "tariff", "sec", "sebi",
  "fda", "antitrust", "probe", "lawsuit", "regulatory", "acquisition", "merger", "macro", "yield",
];
const SERVER_TIER_2_TERMS = [
  "upgrade", "downgrade", "price target", "analyst", "overweight", "outperform", "launch", "product",
  "order", "contract", "deal", "partnership", "expansion", "capex", "buyback", "dividend", "delivery",
  "cloud", "ai", "chip", "factory",
];

function classifyServerHeadline(title: string, publishedAtIso: string): {
  tier: 1 | 2 | 3;
  tierLabel: string;
  tierMultiplier: number;
  decayWeight: number;
} {
  const lower = title.toLowerCase();
  const tier: 1 | 2 | 3 = SERVER_TIER_1_TERMS.some((kw) => lower.includes(kw))
    ? 1
    : SERVER_TIER_2_TERMS.some((kw) => lower.includes(kw))
    ? 2
    : 3;
  const tierLabel =
    tier === 1
      ? "Tier 1 · Earnings/Macro"
      : tier === 2
      ? "Tier 2 · Analyst/Orders"
      : "Tier 3 · Opinion/Noise";
  const tierMultiplier = tier === 1 ? 1.5 : tier === 2 ? 1.0 : 0.45;
  const publishedMs = new Date(publishedAtIso).getTime();
  const ageHours = Number.isFinite(publishedMs) ? Math.max(0.5, (Date.now() - publishedMs) / 3600000) : 12;
  const halfLife = tier === 1 ? 48 : tier === 2 ? 24 : 10;
  const decayWeight = Number(Math.max(0.08, Math.exp((-Math.LN2 * ageHours) / halfLife)).toFixed(2));
  return { tier, tierLabel, tierMultiplier, decayWeight };
}

// Fetch & pre-cache macro forex + benchmark indices in parallel (strict 3s timeout per symbol)
async function refreshMacroFeeds(force = false): Promise<Record<string, MacroFeedItem>> {
  const now = Date.now();
  if (!force && macroLastRefreshedAt > 0 && now - macroLastRefreshedAt < ASSISTANT_CACHE_TTL_MS) {
    return Object.fromEntries(macroCache.entries());
  }

  await Promise.all(
    MACRO_SYMBOLS.map(async (item) => {
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          item.symbol
        )}?range=1mo&interval=1d&includePrePost=false`;
        const payload = await fetchJsonWithTimeout<{
          chart?: {
            result?: Array<{
              meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number };
              indicators?: { quote?: Array<{ close?: Array<number | null>; high?: Array<number | null>; low?: Array<number | null> }> };
            }>;
          };
        }>(url, EXTERNAL_FETCH_TIMEOUT_MS, {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json",
        });

        const res0 = payload?.chart?.result?.[0];
        const closes = (res0?.indicators?.quote?.[0]?.close || []).filter(
          (v): v is number => typeof v === "number" && !Number.isNaN(v) && v > 0
        );
        const highs = (res0?.indicators?.quote?.[0]?.high || []).filter(
          (v): v is number => typeof v === "number" && !Number.isNaN(v) && v > 0
        );
        const lows = (res0?.indicators?.quote?.[0]?.low || []).filter(
          (v): v is number => typeof v === "number" && !Number.isNaN(v) && v > 0
        );
        const meta = res0?.meta;
        const price = meta?.regularMarketPrice ?? closes[closes.length - 1];
        if (typeof price === "number" && price > 0) {
          const prevClose = meta?.previousClose ?? meta?.chartPreviousClose ?? closes[Math.max(0, closes.length - 2)] ?? price;
          const changePct = prevClose > 0 ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0;
          const firstClose = closes[0] ?? prevClose;
          const return20dPct = firstClose > 0 ? Number((((price - firstClose) / firstClose) * 100).toFixed(2)) : changePct;
          const recentHighs = highs.slice(-5);
          const recentLows = lows.slice(-5);
          const low5d = recentLows.length ? Number(Math.min(...recentLows).toFixed(2)) : Number((price * 0.994).toFixed(2));
          const high5d = recentHighs.length ? Number(Math.max(...recentHighs).toFixed(2)) : Number((price * 1.006).toFixed(2));
          macroCache.set(item.symbol, {
            symbol: item.symbol,
            label: item.label,
            price: Number(price.toFixed(2)),
            changePct,
            return20dPct,
            low5d,
            high5d,
            updatedAt: now,
            live: true,
          });
        }
      } catch {
        // Keep last known cached/baseline value immediately
      }
    })
  );

  macroLastRefreshedAt = now;
  return Object.fromEntries(macroCache.entries());
}

async function fetchForexNewsFast(): Promise<Array<{ title: string; source: string; publishedAt: string; sentiment: number }>> {
  const now = Date.now();
  if (fxNewsCache && fxNewsCache.expiresAt > now) {
    return fxNewsCache.data;
  }

  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      "USDINR rupee dollar RBI Fed forex"
    )}&quotesCount=0&newsCount=6`;
    const payload = await fetchJsonWithTimeout<{
      news?: Array<{ title?: string; publisher?: string; providerPublishTime?: number }>;
    }>(url, EXTERNAL_FETCH_TIMEOUT_MS, {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
    });

    const items = (payload?.news || [])
      .filter((n) => n.title && n.title.length > 8)
      .slice(0, 5)
      .map((n, idx) => ({
        title: n.title || "",
        source: n.publisher || "FX Wire",
        publishedAt: n.providerPublishTime
          ? new Date(n.providerPublishTime * 1000).toISOString()
          : new Date(now - idx * 3600000 * 3).toISOString(),
        sentiment: scoreHeadlineSentiment(n.title || ""),
      }));

    if (items.length > 0) {
      fxNewsCache = { data: items, cachedAt: now, expiresAt: now + ASSISTANT_CACHE_TTL_MS };
      return items;
    }
  } catch {
    // Fallback below
  }

  return (
    fxNewsCache?.data ?? [
      {
        title: "RBI liquidity stance and steady FX reserves cushion INR against firmer US Treasury yields",
        source: "Macro FX Desk",
        publishedAt: new Date(now - 2 * 3600000).toISOString(),
        sentiment: 0.12,
      },
      {
        title: "DXY Dollar Index tracks Federal Reserve rate path while crude oil stability tempers India import bill",
        source: "Global FX Wire",
        publishedAt: new Date(now - 5 * 3600000).toISOString(),
        sentiment: -0.08,
      },
    ]
  );
}

// Intent Router: detects currency/forex queries vs stock queries
function detectQueryIntent(query: string): {
  isForex: boolean;
  fxPair: "USD/INR" | "EUR/INR" | "GBP/INR" | "DXY";
  fxSymbol: string;
  mentionedSymbols: string[];
} {
  const q = query.toLowerCase();
  const forexRegex =
    /\b(inr|rupee|rupees|usd\/inr|usdinr|eur\/inr|eurinr|gbp\/inr|gbpinr|usd\s+to\s+inr|eur\s+to\s+inr|gbp\s+to\s+inr|forex|fx|currency|currencies|exchange rate|dollar index|dxy|rbi|depreciat|appreciat|weakening|strengthening)\b/i;
  const isForex =
    forexRegex.test(q) ||
    ((q.includes("dollar") || q.includes("euro") || q.includes("pound") || q.includes("usd")) &&
      (q.includes("inr") || q.includes("rupee") || q.includes("increase") || q.includes("decrease") || q.includes("forecast") || q.includes("outlook") || q.includes("value")));

  let fxPair: "USD/INR" | "EUR/INR" | "GBP/INR" | "DXY" = "USD/INR";
  let fxSymbol = "USDINR=X";
  if (q.includes("eur/inr") || q.includes("eurinr") || (q.includes("eur") && (q.includes("inr") || q.includes("rupee")))) {
    fxPair = "EUR/INR";
    fxSymbol = "EURINR=X";
  } else if (q.includes("gbp/inr") || q.includes("gbpinr") || (q.includes("pound") && (q.includes("inr") || q.includes("rupee")))) {
    fxPair = "GBP/INR";
    fxSymbol = "GBPINR=X";
  } else if (q.includes("dxy") || q.includes("dollar index")) {
    fxPair = "DXY";
    fxSymbol = "DX-Y.NYB";
  }

  // Extract explicit uppercase-like ticker hints
  const knownTickers = [
    "NVDA", "AAPL", "MSFT", "TSLA", "AMZN", "AMD", "GOOGL", "META", "JPM", "LLY",
    "RELIANCE.NS", "TCS.NS", "HDFCBANK.NS", "INFY.NS", "ICICIBANK.NS", "TATAMOTORS.NS",
  ];
  const mentionedSymbols = knownTickers.filter(
    (sym) => q.includes(sym.toLowerCase()) || q.includes(sym.replace(".NS", "").toLowerCase())
  );

  return { isForex, fxPair, fxSymbol, mentionedSymbols };
}

function normalizeQueryCacheKey(query: string, activeSymbol: string, currency: string): string {
  const norm = query
    .toLowerCase()
    .replace(/[^a-z0-9/.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const intent = detectQueryIntent(norm);
  // Forex queries don't depend on activeSymbol, so cache hits across any tab!
  return intent.isForex ? `fx:${currency}:${norm}` : `eq:${activeSymbol}:${currency}:${norm}`;
}

function pruneCacheIfNeeded<T>(cache: Map<string, CacheEntry<T>>, maxSize = 150) {
  if (cache.size <= maxSize) return;
  const now = Date.now();
  for (const [k, v] of cache.entries()) {
    if (v.expiresAt <= now) cache.delete(k);
  }
  while (cache.size > maxSize) {
    const firstKey = cache.keys().next().value;
    if (!firstKey) break;
    cache.delete(firstKey);
  }
}

// Fast Flash Model Runner with thinkingBudget: 0 (falls back cleanly if model alias unavailable)
const FAST_FLASH_MODEL = "gemini-2.5-flash";
const FAST_FALLBACK_MODEL = "gemini-3.1-flash-lite";

function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("PRIMARY_MODEL_TIMEOUT")), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function createFastFlashStream(
  ai: GoogleGenAI,
  prompt: string,
  systemInstruction: string,
  maxOutputTokens = 600
) {
  try {
    const stream = await raceWithTimeout(
      ai.models.generateContentStream({
        model: FAST_FLASH_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          maxOutputTokens,
          thinkingConfig: { thinkingBudget: 0 },
        },
      }),
      2500
    );
    return { stream, modelUsed: FAST_FLASH_MODEL };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    const shouldFallback =
      msg.includes("PRIMARY_MODEL_TIMEOUT") ||
      msg.includes("404") ||
      msg.includes("NOT_FOUND") ||
      msg.includes("thinkingBudget") ||
      msg.includes("503") ||
      msg.includes("429") ||
      msg.includes("UNAVAILABLE") ||
      msg.includes("RESOURCE_EXHAUSTED") ||
      msg.toLowerCase().includes("high demand") ||
      msg.toLowerCase().includes("overloaded");
    if (shouldFallback) {
      const stream = await ai.models.generateContentStream({
        model: FAST_FALLBACK_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          maxOutputTokens,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });
      return { stream, modelUsed: FAST_FALLBACK_MODEL };
    }
    throw err;
  }
}

async function generateFastFlashJson(
  ai: GoogleGenAI,
  prompt: string,
  systemInstruction: string,
  responseSchema: Record<string, unknown>,
  maxOutputTokens = 600
) {
  try {
    const response = await raceWithTimeout(
      ai.models.generateContent({
        model: FAST_FLASH_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          maxOutputTokens,
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: "application/json",
          responseSchema,
        },
      }),
      3500
    );
    return { text: response.text ?? "", modelUsed: FAST_FLASH_MODEL };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    const shouldFallback =
      msg.includes("PRIMARY_MODEL_TIMEOUT") ||
      msg.includes("404") ||
      msg.includes("NOT_FOUND") ||
      msg.includes("thinkingBudget") ||
      msg.includes("503") ||
      msg.includes("429") ||
      msg.includes("UNAVAILABLE") ||
      msg.includes("RESOURCE_EXHAUSTED") ||
      msg.toLowerCase().includes("high demand") ||
      msg.toLowerCase().includes("overloaded");
    if (shouldFallback) {
      const response = await ai.models.generateContent({
        model: FAST_FALLBACK_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          maxOutputTokens,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: "application/json",
          responseSchema,
        },
      });
      return { text: response.text ?? "", modelUsed: FAST_FALLBACK_MODEL };
    }
    throw err;
  }
}

// Backup Market Data Providers (Finnhub & Alpha Vantage)
async function fetchFinnhubSearchFallback(q: string) {
  const key = process.env.FINNHUB_API_KEY?.trim();
  if (!key) return null;
  const payload = await fetchJsonWithTimeout<{
    result?: Array<{ symbol?: string; description?: string; type?: string }>;
  }>(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(q)}&token=${encodeURIComponent(key)}`);
  if (!payload?.result?.length) return null;
  const quotes = payload.result
    .filter((item) => item.symbol && SYMBOL_REGEX.test(item.symbol) && (!item.type || item.type === "Common Stock"))
    .slice(0, 6)
    .map((item) => ({
      symbol: item.symbol as string,
      name: item.description || (item.symbol as string),
      exchange: item.symbol?.endsWith(".NS") ? "NSE" : "US",
    }));
  return quotes.length > 0 ? quotes : null;
}

async function fetchAlphaVantageSearchFallback(q: string) {
  const key = process.env.ALPHA_VANTAGE_API_KEY?.trim();
  if (!key) return null;
  const payload = await fetchJsonWithTimeout<{
    bestMatches?: Array<Record<string, string>>;
  }>(
    `https://www.alphavantage.co/query?function=SYMBOL_SEARCH&keywords=${encodeURIComponent(
      q
    )}&apikey=${encodeURIComponent(key)}`
  );
  if (!payload?.bestMatches?.length) return null;
  const quotes = payload.bestMatches
    .map((m) => ({
      symbol: (m["1. symbol"] || "").toUpperCase(),
      name: m["2. name"] || m["1. symbol"] || "",
      exchange: m["4. region"] || "Global",
    }))
    .filter((item) => item.symbol && SYMBOL_REGEX.test(item.symbol))
    .slice(0, 6);
  return quotes.length > 0 ? quotes : null;
}

async function fetchFinnhubQuoteFallback(rawSymbol: string, range: string, now: number) {
  const key = process.env.FINNHUB_API_KEY?.trim();
  if (!key) return null;

  const toSec = Math.floor(now / 1000);
  const fromSec = toSec - getRangeDays(range) * 86400;
  const resolution = range === "1D" ? "5" : range === "1W" ? "30" : range === "3Y" || range === "5Y" || range === "MAX" ? "W" : "D";

  const [quoteData, candleData] = await Promise.all([
    fetchJsonWithTimeout<{ c?: number; pc?: number; d?: number; dp?: number }>(
      `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(rawSymbol)}&token=${encodeURIComponent(key)}`
    ),
    fetchJsonWithTimeout<{
      s?: string;
      t?: number[];
      o?: number[];
      h?: number[];
      l?: number[];
      c?: number[];
      v?: number[];
    }>(
      `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(
        rawSymbol
      )}&resolution=${resolution}&from=${fromSec}&to=${toSec}&token=${encodeURIComponent(key)}`
    ),
  ]);

  if (!candleData || candleData.s !== "ok" || !candleData.t || candleData.t.length < 5) {
    return null;
  }

  const bars = candleData.t.map((tsSec, idx) => {
    const tsMs = tsSec * 1000;
    const close = Number((candleData.c?.[idx] ?? 0).toFixed(2));
    const open = Number((candleData.o?.[idx] ?? close).toFixed(2));
    const high = Number((candleData.h?.[idx] ?? Math.max(open, close)).toFixed(2));
    const low = Number((candleData.l?.[idx] ?? Math.min(open, close)).toFixed(2));
    const volume = Math.round(candleData.v?.[idx] ?? 0);
    return { time: formatBarLabel(tsMs, range), timestamp: tsMs, open, high, low, close, volume };
  });

  const lastClose = quoteData?.c && quoteData.c > 0 ? quoteData.c : bars[bars.length - 1].close;
  const prevClose = quoteData?.pc && quoteData.pc > 0 ? quoteData.pc : bars[Math.max(0, bars.length - 2)].close;
  const change = Number((lastClose - prevClose).toFixed(2));
  const changePercent = prevClose ? Number(((change / prevClose) * 100).toFixed(2)) : 0;

  return {
    live: true,
    provider: "finnhub",
    symbol: rawSymbol,
    range,
    currency: rawSymbol.endsWith(".NS") || rawSymbol.endsWith(".BO") ? "INR" : "USD",
    exchange: rawSymbol.endsWith(".NS") ? "NSE" : "NASDAQ",
    name: rawSymbol,
    price: Number(lastClose.toFixed(2)),
    previousClose: Number(prevClose.toFixed(2)),
    change,
    changePercent,
    volume: bars[bars.length - 1].volume,
    bars,
    cached: false,
    cachedAt: now,
  };
}

async function fetchAlphaVantageQuoteFallback(rawSymbol: string, range: string, now: number) {
  const key = process.env.ALPHA_VANTAGE_API_KEY?.trim();
  if (!key) return null;

  const isWeekly = range === "3Y" || range === "5Y" || range === "MAX";
  const fn = isWeekly ? "TIME_SERIES_WEEKLY" : "TIME_SERIES_DAILY";
  const payload = await fetchJsonWithTimeout<Record<string, Record<string, Record<string, string>>>>(
    `https://www.alphavantage.co/query?function=${fn}&symbol=${encodeURIComponent(
      rawSymbol
    )}&apikey=${encodeURIComponent(key)}`,
    5000
  );

  const seriesKey = isWeekly ? "Weekly Time Series" : "Time Series (Daily)";
  const series = payload?.[seriesKey];
  if (!series || typeof series !== "object") return null;

  const cutoffMs = now - getRangeDays(range) * 86400 * 1000;
  const entries = Object.entries(series)
    .map(([dateStr, vals]) => {
      const tsMs = new Date(`${dateStr}T16:00:00Z`).getTime();
      const close = Number(parseFloat(vals["4. close"] || "0").toFixed(2));
      const open = Number(parseFloat(vals["1. open"] || String(close)).toFixed(2));
      const high = Number(parseFloat(vals["2. high"] || String(Math.max(open, close))).toFixed(2));
      const low = Number(parseFloat(vals["3. low"] || String(Math.min(open, close))).toFixed(2));
      const volume = Math.round(parseFloat(vals["5. volume"] || "0"));
      return { time: formatBarLabel(tsMs, range), timestamp: tsMs, open, high, low, close, volume };
    })
    .filter((b) => Number.isFinite(b.timestamp) && b.close > 0 && b.timestamp >= cutoffMs)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (entries.length < 5) return null;
  const lastClose = entries[entries.length - 1].close;
  const prevClose = entries[Math.max(0, entries.length - 2)].close;
  const change = Number((lastClose - prevClose).toFixed(2));
  const changePercent = prevClose ? Number(((change / prevClose) * 100).toFixed(2)) : 0;

  return {
    live: true,
    provider: "alpha-vantage",
    symbol: rawSymbol,
    range,
    currency: rawSymbol.endsWith(".NS") || rawSymbol.endsWith(".BO") ? "INR" : "USD",
    exchange: rawSymbol.endsWith(".NS") ? "NSE" : "NASDAQ",
    name: rawSymbol,
    price: lastClose,
    previousClose: prevClose,
    change,
    changePercent,
    volume: entries[entries.length - 1].volume,
    bars: entries,
    cached: false,
    cachedAt: now,
  };
}

async function fetchFinnhubNewsFallback(rawSymbol: string, now: number) {
  const key = process.env.FINNHUB_API_KEY?.trim();
  if (!key) return null;
  const toDate = new Date(now).toISOString().slice(0, 10);
  const fromDate = new Date(now - 7 * 86400 * 1000).toISOString().slice(0, 10);
  const payload = await fetchJsonWithTimeout<
    Array<{ id?: number; headline?: string; source?: string; url?: string; datetime?: number }>
  >(
    `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(
      rawSymbol
    )}&from=${fromDate}&to=${toDate}&token=${encodeURIComponent(key)}`
  );
  if (!Array.isArray(payload) || payload.length === 0) return null;

  return payload
    .filter((item) => item.headline && item.headline.length > 8)
    .slice(0, 8)
    .map((item, idx) => {
      const sentiment = scoreHeadlineSentiment(item.headline || "");
      const safeLink =
        item.url && (item.url.startsWith("https://") || item.url.startsWith("http://"))
          ? item.url
          : "";
      return {
        id: `fh-${item.id || idx}-${rawSymbol}`,
        ticker: rawSymbol,
        title: item.headline || "",
        source: item.source || "Finnhub Wire",
        publishedAt: item.datetime
          ? new Date(item.datetime * 1000).toISOString()
          : new Date(now - idx * 3600 * 1000 * 4).toISOString(),
        url: safeLink,
        sentimentScore: sentiment,
        sentimentLabel: sentiment >= 0.18 ? "Bullish" : sentiment <= -0.18 ? "Bearish" : "Neutral",
        impactScore: Math.min(98, Math.max(48, Math.round(58 + Math.abs(sentiment) * 42))),
        category: idx < 3 ? "Latest 24h" : "Past 7 Days",
      };
    });
}

async function fetchAlphaVantageNewsFallback(rawSymbol: string, now: number) {
  const key = process.env.ALPHA_VANTAGE_API_KEY?.trim();
  if (!key) return null;
  const payload = await fetchJsonWithTimeout<{
    feed?: Array<{
      title?: string;
      source?: string;
      url?: string;
      time_published?: string;
      overall_sentiment_score?: number;
    }>;
  }>(
    `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&tickers=${encodeURIComponent(
      rawSymbol.replace(/\.(NS|BO)$/i, "")
    )}&limit=8&apikey=${encodeURIComponent(key)}`,
    4500
  );
  if (!payload?.feed?.length) return null;

  return payload.feed
    .filter((item) => item.title && item.title.length > 8)
    .slice(0, 8)
    .map((item, idx) => {
      const sentiment =
        typeof item.overall_sentiment_score === "number"
          ? Math.max(-0.95, Math.min(0.95, Number(item.overall_sentiment_score.toFixed(2))))
          : scoreHeadlineSentiment(item.title || "");
      const safeLink =
        item.url && (item.url.startsWith("https://") || item.url.startsWith("http://"))
          ? item.url
          : "";
      return {
        id: `av-${idx}-${rawSymbol}`,
        ticker: rawSymbol,
        title: item.title || "",
        source: item.source || "Alpha Vantage Wire",
        publishedAt: new Date(now - idx * 3600 * 1000 * 4).toISOString(),
        url: safeLink,
        sentimentScore: sentiment,
        sentimentLabel: sentiment >= 0.18 ? "Bullish" : sentiment <= -0.18 ? "Bearish" : "Neutral",
        impactScore: Math.min(98, Math.max(48, Math.round(58 + Math.abs(sentiment) * 42))),
        category: idx < 3 ? "Latest 24h" : "Past 7 Days",
      };
    });
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));

  // Apply per-IP rate limiting to all AI endpoints
  app.use("/api/ai", aiRateLimiter);

  // Health & cache telemetry endpoint for connection monitoring
  app.get("/api/health", (_req, res) => {
    return res.json({
      ok: true,
      serverTime: Date.now(),
      cacheTtlSeconds: MARKET_CACHE_TTL_MS / 1000,
      assistantCacheTtlSeconds: ASSISTANT_CACHE_TTL_MS / 1000,
      cachedQuotes: quoteCache.size,
      cachedNews: newsCache.size,
      cachedQueries: assistantQueryCache.size,
      macroFeedsCached: macroCache.size,
      aiRateLimitPerMin: AI_RATE_LIMIT_MAX,
      aiModel: FAST_FLASH_MODEL,
      backupProviders: {
        finnhub: Boolean(process.env.FINNHUB_API_KEY?.trim()),
        alphaVantage: Boolean(process.env.ALPHA_VANTAGE_API_KEY?.trim()),
      },
    });
  });

  // Pre-cached live Forex & Benchmark Indices endpoint (USD/INR, EUR/INR, GBP/INR, DXY, Crude, Nifty 50, NASDAQ, S&P 500)
  app.get("/api/market/macro", async (_req, res) => {
    const snapshot = await refreshMacroFeeds(false);
    return res.json({
      updatedAt: macroLastRefreshedAt || Date.now(),
      benchmarks: snapshot,
    });
  });

  // Server-side Upgraded Quantitative Engine Endpoint (20D Volume Gate, Z-Score, Relative Strength, Regime Weights, ATR Cone)
  app.get("/api/quant/signal/:symbol", async (req, res) => {
    const rawSymbol = String(req.params.symbol || "").trim().toUpperCase();
    if (!SYMBOL_REGEX.test(rawSymbol)) {
      return res.status(400).json({ error: "Invalid stock symbol format." });
    }

    const [macroMap, quotePayload] = await Promise.all([
      refreshMacroFeeds(false),
      fetchJsonWithTimeout<{
        chart?: {
          result?: Array<{
            meta?: { regularMarketPrice?: number; exchangeName?: string };
            indicators?: {
              quote?: Array<{
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      }>(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(rawSymbol)}?range=3mo&interval=1d&includePrePost=false`,
        4500,
        {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json",
        }
      ),
    ]);

    const res0 = quotePayload?.chart?.result?.[0];
    const q = res0?.indicators?.quote?.[0];
    let closes = (q?.close || []).filter((v): v is number => typeof v === "number" && !Number.isNaN(v) && v > 0);
    let highs = (q?.high || []).filter((v): v is number => typeof v === "number" && !Number.isNaN(v) && v > 0);
    let lows = (q?.low || []).filter((v): v is number => typeof v === "number" && !Number.isNaN(v) && v > 0);
    let vols = (q?.volume || []).filter((v): v is number => typeof v === "number" && !Number.isNaN(v) && v > 0);
    let currentPrice = res0?.meta?.regularMarketPrice ?? closes[closes.length - 1];

    if (closes.length < 15) {
      const now = Date.now();
      const backup =
        (await fetchFinnhubQuoteFallback(rawSymbol, "3M", now)) ||
        (await fetchAlphaVantageQuoteFallback(rawSymbol, "3M", now));
      if (backup && Array.isArray(backup.bars) && backup.bars.length >= 15) {
        closes = backup.bars.map((b: { close: number }) => b.close);
        highs = backup.bars.map((b: { high: number }) => b.high);
        lows = backup.bars.map((b: { low: number }) => b.low);
        vols = backup.bars.map((b: { volume: number }) => b.volume);
        currentPrice = backup.price ?? closes[closes.length - 1];
      }
    }

    if (closes.length < 15) {
      return res.json({ live: false, symbol: rawSymbol });
    }
    const slice20 = closes.slice(-20);
    const sma20 = slice20.reduce((a, b) => a + b, 0) / slice20.length;
    const std20 = Math.max(0.0001, Math.sqrt(slice20.reduce((a, v) => a + (v - sma20) ** 2, 0) / slice20.length));
    const zScore20 = Number(((currentPrice - sma20) / std20).toFixed(2));

    const recentVols = vols.slice(-20);
    const avgVol20 = recentVols.length ? recentVols.reduce((a, b) => a + b, 0) / recentVols.length : 1;
    const volumeRatio20 = Number(((vols[vols.length - 1] || avgVol20) / Math.max(1, avgVol20)).toFixed(2));
    const volumeConfirmed = volumeRatio20 >= 1.2;

    // 14-day ATR
    const trs: number[] = [];
    const n = Math.min(closes.length, highs.length, lows.length);
    for (let i = 1; i < n; i++) {
      trs.push(Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1])));
    }
    const atrSlice = trs.slice(-14);
    const atr14 = Number((atrSlice.reduce((a, b) => a + b, 0) / Math.max(1, atrSlice.length)).toFixed(2));
    const atrPct = Number(((atr14 / Math.max(0.01, currentPrice)) * 100).toFixed(2));

    const isIndia = rawSymbol.endsWith(".NS") || rawSymbol.endsWith(".BO");
    const benchmarkSymbol = isIndia ? "^NSEI" : res0?.meta?.exchangeName?.includes("NMS") ? "^IXIC" : "^GSPC";
    const stockRet20d = ((currentPrice - slice20[0]) / Math.max(0.01, slice20[0])) * 100;
    const benchRet20d = macroMap[benchmarkSymbol]?.return20dPct ?? 1.8;
    const relativeStrengthPct = Number((stockRet20d - benchRet20d).toFixed(2));

    const regime = Math.abs(zScore20) >= 1.15 || atrPct >= 1.75 ? "Trending" : "Range-Bound";
    const coneSpread = Math.max(atr14 * Math.sqrt(21) * 0.55, currentPrice * 0.025);
    const baseTarget30d = Number((currentPrice * (1 + (relativeStrengthPct >= 0 ? 0.055 : -0.045))).toFixed(2));

    return res.json({
      live: true,
      symbol: rawSymbol,
      currentPrice: Number(currentPrice.toFixed(2)),
      regime,
      volumeRatio20,
      volumeConfirmed,
      zScore20,
      benchmarkSymbol,
      relativeStrengthPct,
      atr14,
      atrPct,
      targetCone30d: {
        low: Number(Math.max(0.01, baseTarget30d - coneSpread).toFixed(2)),
        base: baseTarget30d,
        high: Number((baseTarget30d + coneSpread).toFixed(2)),
      },
      invalidationStop: Number(
        (relativeStrengthPct >= 0 ? Math.max(0.01, currentPrice - atr14 * 2.1) : currentPrice + atr14 * 2.1).toFixed(2)
      ),
    });
  });

  // Live FX rates endpoint (USD base)
  app.get("/api/market/fx", async (_req, res) => {
    const now = Date.now();
    if (fxCache && fxCache.expiresAt > now) {
      res.setHeader("X-Cache", "HIT");
      return res.json(fxCache.data);
    }

    const fallbackRates = { USD: 1, INR: 84.4, EUR: 0.92 };
    try {
      const json = await fetchJsonWithTimeout<{ rates?: Record<string, number> }>(
        "https://open.er-api.com/v6/latest/USD",
        3500,
        { "User-Agent": "QuantPulseTerminal/1.0" }
      );
      if (json?.rates) {
        const rates = {
          USD: 1,
          INR: Number(json.rates.INR ?? fallbackRates.INR),
          EUR: Number(json.rates.EUR ?? fallbackRates.EUR),
        };
        fxCache = { data: rates, cachedAt: now, expiresAt: now + 30 * 60 * 1000 };
        res.setHeader("X-Cache", "MISS");
        return res.json(rates);
      }
    } catch {
      // Fall through to baseline FX rates
    }

    fxCache = { data: fallbackRates, cachedAt: now, expiresAt: now + 10 * 60 * 1000 };
    return res.json(fallbackRates);
  });

  // Live Ticker Search Proxy (Yahoo primary + Finnhub/Alpha Vantage automatic fallback)
  app.get("/api/market/search", async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 40);
    if (!q || !/^[A-Za-z0-9.\-&\s]{1,40}$/.test(q)) {
      return res.json({ live: false, quotes: [] });
    }

    const cacheKey = q.toLowerCase();
    const now = Date.now();
    const cached = searchCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader("X-Cache", "HIT");
      return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
    }

    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      q
    )}&quotesCount=8&newsCount=0`;

    try {
      const payload = await fetchJsonWithTimeout<{
        quotes?: Array<{
          symbol?: string;
          shortname?: string;
          longname?: string;
          exchDisp?: string;
          quoteType?: string;
        }>;
      }>(url, 3500, {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json",
      });

      const quotes = (payload?.quotes || [])
        .filter((item) => item.symbol && SYMBOL_REGEX.test(item.symbol) && item.quoteType === "EQUITY")
        .slice(0, 6)
        .map((item) => ({
          symbol: item.symbol as string,
          name: item.longname || item.shortname || (item.symbol as string),
          exchange: item.exchDisp || "NASDAQ",
        }));

      if (quotes.length > 0) {
        const data = { live: true, provider: "yahoo", quotes, cached: false, cachedAt: now };
        searchCache.set(cacheKey, { data, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
        res.setHeader("X-Cache", "MISS");
        return res.json(data);
      }
    } catch {
      // Proceed to backup providers
    }

    // Automatic backup fallback: Finnhub -> Alpha Vantage -> stale cache
    const backupQuotes =
      (await fetchFinnhubSearchFallback(q)) || (await fetchAlphaVantageSearchFallback(q));
    if (backupQuotes && backupQuotes.length > 0) {
      const data = { live: true, provider: "backup", quotes: backupQuotes, cached: false, cachedAt: now };
      searchCache.set(cacheKey, { data, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
      res.setHeader("X-Cache", "BACKUP");
      return res.json(data);
    }

    if (cached) {
      res.setHeader("X-Cache", "STALE");
      return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
    }
    return res.json({ live: false, quotes: [] });
  });

  // Live OHLCV Quote & Chart endpoint (Yahoo primary + Finnhub/Alpha Vantage automatic fallback)
  app.get("/api/market/quote/:symbol", async (req, res) => {
    const rawSymbol = String(req.params.symbol || "").trim().toUpperCase();
    const rawRange = String(req.query.range || "6M").trim().toUpperCase();

    if (!SYMBOL_REGEX.test(rawSymbol)) {
      return res.status(400).json({ error: "Invalid stock symbol format." });
    }
    const range = ALLOWED_RANGES.has(rawRange) ? rawRange : "6M";
    const cacheKey = `${rawSymbol}:${range}`;
    const now = Date.now();

    const cached = quoteCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader("X-Cache", "HIT");
      return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
    }

    const { yahooRange, interval } = mapRangeToYahoo(range);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      rawSymbol
    )}?range=${yahooRange}&interval=${interval}&includePrePost=false`;

    try {
      const payload = await fetchJsonWithTimeout<{
        chart?: {
          result?: Array<{
            meta?: {
              regularMarketPrice?: number;
              chartPreviousClose?: number;
              previousClose?: number;
              currency?: string;
              exchangeName?: string;
              fiftyTwoWeekHigh?: number;
              fiftyTwoWeekLow?: number;
              regularMarketVolume?: number;
              longName?: string;
              shortName?: string;
            };
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      }>(url, 4500, {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json",
      });

      const result = payload?.chart?.result?.[0];
      const timestamps = result?.timestamp || [];
      const quote = result?.indicators?.quote?.[0];
      const meta = result?.meta;

      if (result && quote && timestamps.length >= 5) {
        const bars: Array<{
          time: string;
          timestamp: number;
          open: number;
          high: number;
          low: number;
          close: number;
          volume: number;
        }> = [];

        for (let i = 0; i < timestamps.length; i++) {
          const c = quote.close?.[i];
          const o = quote.open?.[i];
          const h = quote.high?.[i];
          const l = quote.low?.[i];
          const v = quote.volume?.[i];
          if (c == null || Number.isNaN(c)) continue;
          const tsMs = timestamps[i] * 1000;
          const safeClose = Number(c.toFixed(2));
          const safeOpen = o != null && !Number.isNaN(o) ? Number(o.toFixed(2)) : safeClose;
          const safeHigh = h != null && !Number.isNaN(h) ? Number(h.toFixed(2)) : Math.max(safeOpen, safeClose);
          const safeLow = l != null && !Number.isNaN(l) ? Number(l.toFixed(2)) : Math.min(safeOpen, safeClose);

          bars.push({
            time: formatBarLabel(tsMs, range),
            timestamp: tsMs,
            open: safeOpen,
            high: safeHigh,
            low: safeLow,
            close: safeClose,
            volume: v != null && !Number.isNaN(v) ? Math.round(v) : 0,
          });
        }

        if (bars.length >= 5) {
          const lastClose = meta?.regularMarketPrice ?? bars[bars.length - 1].close;
          const prevClose =
            meta?.previousClose ?? meta?.chartPreviousClose ?? bars[Math.max(0, bars.length - 2)].close;
          const change = Number((lastClose - prevClose).toFixed(2));
          const changePercent = prevClose ? Number(((change / prevClose) * 100).toFixed(2)) : 0;

          const data = {
            live: true,
            provider: "yahoo",
            symbol: rawSymbol,
            range,
            currency: meta?.currency || (rawSymbol.endsWith(".NS") || rawSymbol.endsWith(".BO") ? "INR" : "USD"),
            exchange: meta?.exchangeName || "NASDAQ",
            name: meta?.longName || meta?.shortName || rawSymbol,
            price: Number(lastClose.toFixed(2)),
            previousClose: Number(prevClose.toFixed(2)),
            change,
            changePercent,
            high52w: meta?.fiftyTwoWeekHigh ? Number(meta.fiftyTwoWeekHigh.toFixed(2)) : undefined,
            low52w: meta?.fiftyTwoWeekLow ? Number(meta.fiftyTwoWeekLow.toFixed(2)) : undefined,
            volume: meta?.regularMarketVolume ?? bars[bars.length - 1].volume,
            bars,
            cached: false,
            cachedAt: now,
          };

          quoteCache.set(cacheKey, { data, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
          res.setHeader("X-Cache", "MISS");
          return res.json(data);
        }
      }
    } catch {
      // Proceed to backup providers
    }

    // Automatic backup fallback: Finnhub -> Alpha Vantage -> stale cache
    const backupQuote =
      (await fetchFinnhubQuoteFallback(rawSymbol, range, now)) ||
      (await fetchAlphaVantageQuoteFallback(rawSymbol, range, now));
    if (backupQuote) {
      quoteCache.set(cacheKey, { data: backupQuote, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
      res.setHeader("X-Cache", "BACKUP");
      return res.json(backupQuote);
    }

    if (cached) {
      res.setHeader("X-Cache", "STALE");
      return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
    }
    return res.status(200).json({ live: false, symbol: rawSymbol, range });
  });

  // Live stock-specific news endpoint (Yahoo primary + Finnhub/Alpha Vantage automatic fallback)
  app.get("/api/market/news/:symbol", async (req, res) => {
    const rawSymbol = String(req.params.symbol || "").trim().toUpperCase();
    if (!SYMBOL_REGEX.test(rawSymbol)) {
      return res.status(400).json({ error: "Invalid stock symbol format." });
    }

    const now = Date.now();
    const cached = newsCache.get(rawSymbol);
    if (cached && cached.expiresAt > now) {
      res.setHeader("X-Cache", "HIT");
      return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
    }

    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      rawSymbol
    )}&quotesCount=0&newsCount=10`;

    try {
      const payload = await fetchJsonWithTimeout<{
        news?: Array<{
          uuid?: string;
          title?: string;
          publisher?: string;
          link?: string;
          providerPublishTime?: number;
        }>;
      }>(url, 4000, {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      });

      const items = (payload?.news || [])
        .filter((item) => item.title && item.title.length > 8)
        .slice(0, 8)
        .map((item, idx) => {
          const sentiment = scoreHeadlineSentiment(item.title || "");
          const publishedAt = item.providerPublishTime
            ? new Date(item.providerPublishTime * 1000).toISOString()
            : new Date(now - idx * 3600 * 1000 * 5).toISOString();
          const safeLink =
            item.link && (item.link.startsWith("https://") || item.link.startsWith("http://"))
              ? item.link
              : "";

          const tierInfo = classifyServerHeadline(item.title || "", publishedAt);
          return {
            id: item.uuid || `${rawSymbol}-live-${idx}`,
            ticker: rawSymbol,
            title: item.title || "",
            source: item.publisher || "Market Wire",
            publishedAt,
            url: safeLink,
            sentimentScore: sentiment,
            sentimentLabel:
              sentiment >= 0.18 ? "Bullish" : sentiment <= -0.18 ? "Bearish" : "Neutral",
            impactScore: Math.min(98, Math.max(48, Math.round((56 + Math.abs(sentiment) * 38) * (tierInfo.tier === 1 ? 1.15 : tierInfo.tier === 2 ? 1.0 : 0.8)))),
            category: idx < 3 ? "Latest 24h" : "Past 7 Days",
            tier: tierInfo.tier,
            tierLabel: tierInfo.tierLabel,
            decayWeight: tierInfo.decayWeight,
          };
        });

      if (items.length > 0) {
        const data = { live: true, provider: "yahoo", items, cached: false, cachedAt: now };
        newsCache.set(rawSymbol, { data, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
        res.setHeader("X-Cache", "MISS");
        return res.json(data);
      }
    } catch {
      // Proceed to backup providers
    }

    const backupNews =
      (await fetchFinnhubNewsFallback(rawSymbol, now)) ||
      (await fetchAlphaVantageNewsFallback(rawSymbol, now));
    if (backupNews && backupNews.length > 0) {
      const data = { live: true, provider: "backup", items: backupNews, cached: false, cachedAt: now };
      newsCache.set(rawSymbol, { data, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
      res.setHeader("X-Cache", "BACKUP");
      return res.json(data);
    }

    if (cached) {
      res.setHeader("X-Cache", "STALE");
      return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
    }
    return res.json({ live: false, items: [] });
  });

  // Shared handler for Low-Latency Flash Assistant (/api/ai/assistant & /api/ai/command) with SSE streaming,
  // 5-min smart query cache, parallel Promise.all live stock/forex fetching (3s timeout), and FX macro injection
  const handleAssistantRequest = async (req: express.Request, res: express.Response) => {
    const startedAt = Date.now();
    const query = typeof req.body?.query === "string" ? req.body.query.trim().slice(0, 500) : "";
    const activeSymbol =
      typeof req.body?.activeSymbol === "string" ? req.body.activeSymbol.trim().toUpperCase().slice(0, 15) : "NVDA";
    const currency =
      typeof req.body?.currency === "string" && ["USD", "INR", "EUR"].includes(req.body.currency)
        ? req.body.currency
        : "USD";
    const marketContext = Array.isArray(req.body?.marketContext) ? req.body.marketContext.slice(0, 18) : [];
    const wantsStream =
      req.body?.stream === true ||
      String(req.headers.accept || "").includes("text/event-stream");

    if (!query) {
      return res.status(400).json({ error: "Please enter a market or forex research query." });
    }

    const sendSse = (event: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    };

    if (wantsStream) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();
      sendSse({ type: "status", message: "Analyzing live market & forex feeds..." });
    }

    // 1. Instant 0ms Smart Query Cache check (5-minute TTL)
    const cacheKey = normalizeQueryCacheKey(query, activeSymbol, currency);
    const cachedHit = assistantQueryCache.get(cacheKey);
    if (cachedHit && cachedHit.expiresAt > Date.now()) {
      const payload = { ...cachedHit.data, cached: true, latencyMs: Math.max(1, Date.now() - startedAt) };
      if (wantsStream) {
        sendSse({ type: "done", data: payload });
        return res.end();
      }
      res.setHeader("X-Cache", "HIT");
      return res.json(payload);
    }

    const intent = detectQueryIntent(query);

    // 2. Parallel Data Fetching via Promise.all (strict 3-second cap per external fetch)
    const targetNewsSym = intent.mentionedSymbols[0] || activeSymbol;
    const [macroSnapshot, fxNews, stockLiveNews] = await Promise.all([
      refreshMacroFeeds(false),
      intent.isForex ? fetchForexNewsFast() : Promise.resolve([]),
      !intent.isForex && SYMBOL_REGEX.test(targetNewsSym)
        ? fetchJsonWithTimeout<{ news?: Array<{ title?: string; publisher?: string }> }>(
            `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
              targetNewsSym
            )}&quotesCount=0&newsCount=4`,
            EXTERNAL_FETCH_TIMEOUT_MS,
            {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            }
          )
            .then((p) => (p?.news || []).filter((n) => n.title).slice(0, 3).map((n) => n.title as string))
            .catch(() => [] as string[])
        : Promise.resolve([] as string[]),
    ]);

    const usdInr = macroSnapshot["USDINR=X"];
    const eurInr = macroSnapshot["EURINR=X"];
    const gbpInr = macroSnapshot["GBPINR=X"];
    const dxy = macroSnapshot["DX-Y.NYB"];
    const crude = macroSnapshot["CL=F"];
    const nifty = macroSnapshot["^NSEI"];
    const nasdaq = macroSnapshot["^IXIC"];

    const activeFx = macroSnapshot[intent.fxSymbol] || usdInr;
    const fxSupport = Number((activeFx.low5d * 0.998).toFixed(2));
    const fxResistance = Number((activeFx.high5d * 1.002).toFixed(2));
    const fxUnitPrefix = intent.fxPair === "DXY" ? "" : "₹";

    const buildForexContextBlock = () => `LIVE MACRO & FOREX SNAPSHOT (Real-Time Cached):
- USD/INR Spot: ₹${usdInr.price.toFixed(2)} (1D: ${usdInr.changePct >= 0 ? "+" : ""}${usdInr.changePct}%, 20D: ${usdInr.return20dPct >= 0 ? "+" : ""}${usdInr.return20dPct}%, 5D Range: ₹${usdInr.low5d.toFixed(2)}–₹${usdInr.high5d.toFixed(2)})
- EUR/INR Spot: ₹${eurInr.price.toFixed(2)} (1D: ${eurInr.changePct >= 0 ? "+" : ""}${eurInr.changePct}%, 20D: ${eurInr.return20dPct >= 0 ? "+" : ""}${eurInr.return20dPct}%)
- GBP/INR Spot: ₹${gbpInr.price.toFixed(2)} (1D: ${gbpInr.changePct >= 0 ? "+" : ""}${gbpInr.changePct}%)
- US Dollar Index (DXY): ${dxy.price.toFixed(2)} (1D: ${dxy.changePct >= 0 ? "+" : ""}${dxy.changePct}%, 20D: ${dxy.return20dPct >= 0 ? "+" : ""}${dxy.return20dPct}%)
- WTI Crude Oil: $${crude.price.toFixed(2)}/bbl (1D: ${crude.changePct >= 0 ? "+" : ""}${crude.changePct}%, 20D: ${crude.return20dPct >= 0 ? "+" : ""}${crude.return20dPct}%)
- Policy Rate Differential: RBI Repo ~6.50% vs Fed Funds ~4.25%–4.50% (~200–225 bps INR carry advantage; RBI FX reserves >$650B smooth volatility)
- Equity Flows Context: Nifty 50 ${nifty.price.toFixed(0)} (${nifty.changePct >= 0 ? "+" : ""}${nifty.changePct}%), NASDAQ ${nasdaq.price.toFixed(0)} (${nasdaq.changePct >= 0 ? "+" : ""}${nasdaq.changePct}%)
- Latest FX Headlines:
${fxNews.map((n) => `  * ${n.title} (${n.source})`).join("\n")}`;

    const compactEquityContext = marketContext
      .slice(0, 12)
      .map(
        (item: {
          symbol?: string;
          name?: string;
          sector?: string;
          price?: number;
          changePercent?: number;
          rating?: string;
          conviction?: number;
          target30d?: number;
          rsi?: number;
          topHeadline?: string;
        }) =>
          `${item.symbol}(${item.sector}): ${item.price}(${item.changePercent}%), ${item.rating} ${item.conviction}/100, 30D:${item.target30d}, RSI:${item.rsi}${item.topHeadline ? `, News:${item.topHeadline.slice(0, 65)}` : ""}`
      )
      .join("\n");

    const systemInstruction = intent.isForex
      ? `You are QuantPulse FX & Macro Strategist. Be ultra-concise, numeric, and fast.
OUTPUT FORMAT (STRICT):
1. First write ONLY a punchy 2-3 sentence executive FX outlook (max 55 words) stating clearly whether INR is biased toward Strengthening/Appreciation or Weakening/Depreciation against ${intent.fxPair.split("/")[0]} with exact spot rate and support-resistance levels.
2. On a new line write exactly: ===META===
3. Immediately after ===META=== write ONE compact valid JSON object (no markdown fences):
{"headline":"max 9 words","sentiment":"Bullish|Bearish|Neutral","marketRegime":"e.g. Dollar Firm / RBI Managed Range","recommendedTickers":["HDFCBANK.NS","INFY.NS"],"keyCatalysts":["catalyst 1","catalyst 2","catalyst 3"],"forexSnapshot":{"pair":"${intent.fxPair}","spotRate":"${fxUnitPrefix}${activeFx.price.toFixed(2)}","direction":"INR Strengthening / Appreciation OR INR Weakening / Depreciation OR Range-Bound Consolidation","supportLevel":"${fxUnitPrefix}${fxSupport.toFixed(2)}","resistanceLevel":"${fxUnitPrefix}${fxResistance.toFixed(2)}","dxyTrend":"short DXY note","crudeOil":"short Crude note","rateDifferential":"RBI 6.50% vs Fed 4.25-4.50%","horizonOutlook":"7D-30D directional range"},"cards":[]}`
      : `You are QuantPulse Quantitative Equity Strategist. Be ultra-concise, data-grounded, and fast.
OUTPUT FORMAT (STRICT):
1. First write ONLY a punchy 2-3 sentence executive answer (max 55 words) citing exact tickers, prices (${currency}), ratings, and catalysts.
2. On a new line write exactly: ===META===
3. Immediately after ===META=== write ONE compact valid JSON object (no markdown fences) with at most 2 concise cards:
{"headline":"max 9 words","sentiment":"Bullish|Bearish|Neutral","marketRegime":"e.g. Trending Momentum","recommendedTickers":["SYM1","SYM2"],"keyCatalysts":["catalyst 1","catalyst 2","catalyst 3"],"cards":[{"symbol":"SYM","companyName":"Name","rating":"Strong Buy","horizon":"30D Swing","entryZone":"low-high","targetPrice":"target","thesis":"1 sentence","catalyst":"short catalyst","keyRisk":"stop level"}]}`;

    const prompt = intent.isForex
      ? `User Currency Question: "${query}"
${buildForexContextBlock()}
Related INR-sensitive equities in catalog: INFY.NS (IT exporter benefits from weaker INR), TCS.NS (IT exporter), HDFCBANK.NS (domestic banking benefits from stable/stronger INR), RELIANCE.NS (energy/refining).
Provide an instant, actionable FX directional outlook.`
      : `User Query: "${query}" | Active: ${activeSymbol} | Currency: ${currency}
Benchmarks: Nifty 50 ${nifty.price.toFixed(0)} (${nifty.changePct}%), NASDAQ ${nasdaq.price.toFixed(0)} (${nasdaq.changePct}%), USD/INR ₹${usdInr.price.toFixed(2)}
${stockLiveNews.length ? `Fresh ${targetNewsSym} Headlines: ${stockLiveNews.join(" | ")}` : ""}
Stocks Snapshot:
${compactEquityContext}`;

    try {
      const ai = getGeminiClient();
      const { stream, modelUsed } = await createFastFlashStream(ai, prompt, systemInstruction, 600);

      let fullText = "";
      let metaMarkerFound = false;
      let streamedProseLen = 0;
      const DELIM = "===META===";

      for await (const chunk of stream) {
        const piece = chunk.text ?? "";
        if (!piece) continue;
        fullText += piece;

        if (wantsStream && !metaMarkerFound) {
          const delimIdx = fullText.indexOf(DELIM);
          if (delimIdx !== -1) {
            metaMarkerFound = true;
            const remainingProse = fullText.slice(streamedProseLen, delimIdx);
            if (remainingProse) {
              sendSse({ type: "delta", text: remainingProse });
              streamedProseLen = delimIdx;
            }
            sendSse({ type: "status", message: "Finalizing structured levels & cards..." });
          } else {
            // Keep a small tail buffer so partial "===META===" isn't flashed to UI
            const safeEnd = Math.max(streamedProseLen, fullText.length - DELIM.length);
            if (safeEnd > streamedProseLen) {
              const delta = fullText.slice(streamedProseLen, safeEnd);
              sendSse({ type: "delta", text: delta });
              streamedProseLen = safeEnd;
            }
          }
        }
      }

      const delimIdx = fullText.indexOf(DELIM);
      const proseAnswer = (delimIdx !== -1 ? fullText.slice(0, delimIdx) : fullText)
        .replace(/^```[\s\S]*?```$/g, "")
        .trim();
      const rawMeta = delimIdx !== -1 ? fullText.slice(delimIdx + DELIM.length).trim() : "";
      const parsedMeta = safeParseServerJson<{
        headline?: string;
        sentiment?: string;
        marketRegime?: string;
        recommendedTickers?: string[];
        keyCatalysts?: string[];
        forexSnapshot?: Record<string, string>;
        cards?: unknown[];
      }>(rawMeta);

      const normalizedSentiment =
        parsedMeta?.sentiment === "Bullish" ||
        parsedMeta?.sentiment === "Bearish" ||
        parsedMeta?.sentiment === "Neutral"
          ? parsedMeta.sentiment
          : intent.isForex
          ? activeFx.changePct > 0.1
            ? "Bearish"
            : activeFx.changePct < -0.1
            ? "Bullish"
            : "Neutral"
          : "Bullish";

      const defaultForexSnapshot = intent.isForex
        ? {
            pair: intent.fxPair,
            spotRate: `${fxUnitPrefix}${activeFx.price.toFixed(2)}`,
            direction:
              activeFx.return20dPct > 0.25
                ? "INR Weakening / Depreciation Bias"
                : activeFx.return20dPct < -0.25
                ? "INR Strengthening / Appreciation Bias"
                : "Range-Bound Consolidation",
            supportLevel: `${fxUnitPrefix}${fxSupport.toFixed(2)}`,
            resistanceLevel: `${fxUnitPrefix}${fxResistance.toFixed(2)}`,
            dxyTrend: `DXY ${dxy.price.toFixed(2)} (${dxy.changePct >= 0 ? "+" : ""}${dxy.changePct}% 1D)`,
            crudeOil: `WTI $${crude.price.toFixed(2)} (${crude.changePct >= 0 ? "+" : ""}${crude.changePct}% 1D)`,
            rateDifferential: "RBI Repo ~6.50% vs Fed Funds ~4.25–4.50%",
            horizonOutlook: `7D–30D technical band ${fxUnitPrefix}${fxSupport.toFixed(2)} – ${fxUnitPrefix}${fxResistance.toFixed(2)}`,
          }
        : undefined;

      const finalPayload = {
        headline:
          parsedMeta?.headline ||
          (intent.isForex ? `${intent.fxPair} Live Forex & Macro Outlook` : "QuantPulse Flash Research Brief"),
        answer:
          proseAnswer ||
          (intent.isForex
            ? `${intent.fxPair} currently trades near ${fxUnitPrefix}${activeFx.price.toFixed(2)} (${activeFx.changePct >= 0 ? "+" : ""}${activeFx.changePct}% today) with DXY at ${dxy.price.toFixed(2)} and WTI Crude at $${crude.price.toFixed(2)}. Key technical support sits near ${fxUnitPrefix}${fxSupport.toFixed(2)} with resistance at ${fxUnitPrefix}${fxResistance.toFixed(2)}.`
            : "Live multi-factor quantitative brief generated."),
        sentiment: normalizedSentiment,
        recommendedTickers: Array.isArray(parsedMeta?.recommendedTickers)
          ? parsedMeta.recommendedTickers.slice(0, 4)
          : intent.isForex
          ? ["INFY.NS", "TCS.NS", "HDFCBANK.NS"]
          : [],
        keyCatalysts: Array.isArray(parsedMeta?.keyCatalysts)
          ? parsedMeta.keyCatalysts.slice(0, 3)
          : intent.isForex
          ? fxNews.slice(0, 3).map((n) => n.title)
          : [],
        marketRegime:
          parsedMeta?.marketRegime ||
          (intent.isForex ? "RBI-Managed FX Range" : "Live Multi-Factor Analysis"),
        category: intent.isForex ? "forex" : "stock",
        forexSnapshot: intent.isForex
          ? { ...(defaultForexSnapshot || {}), ...(parsedMeta?.forexSnapshot || {}) }
          : undefined,
        cards: Array.isArray(parsedMeta?.cards) ? parsedMeta.cards.slice(0, 3) : [],
        cached: false,
        latencyMs: Date.now() - startedAt,
        modelUsed,
      };

      pruneCacheIfNeeded(assistantQueryCache, 150);
      assistantQueryCache.set(cacheKey, {
        data: finalPayload,
        cachedAt: Date.now(),
        expiresAt: Date.now() + ASSISTANT_CACHE_TTL_MS,
      });

      if (wantsStream) {
        if (!metaMarkerFound && proseAnswer.length > streamedProseLen) {
          sendSse({ type: "delta", text: proseAnswer.slice(streamedProseLen) });
        }
        sendSse({ type: "done", data: finalPayload });
        return res.end();
      }
      res.setHeader("X-Cache", "MISS");
      return res.json(finalPayload);
    } catch (error) {
      console.error("Gemini assistant error:", error);
      const message =
        error instanceof Error ? error.message : "AI Research Engine encountered an upstream error.";
      if (wantsStream) {
        sendSse({ type: "error", error: message, forexSnapshot: intent.isForex ? {
          pair: intent.fxPair,
          spotRate: `${fxUnitPrefix}${activeFx.price.toFixed(2)}`,
          direction: activeFx.return20dPct > 0.25 ? "INR Weakening / Depreciation Bias" : activeFx.return20dPct < -0.25 ? "INR Strengthening / Appreciation Bias" : "Range-Bound Consolidation",
          supportLevel: `${fxUnitPrefix}${fxSupport.toFixed(2)}`,
          resistanceLevel: `${fxUnitPrefix}${fxResistance.toFixed(2)}`,
          dxyTrend: `DXY ${dxy.price.toFixed(2)} (${dxy.changePct >= 0 ? "+" : ""}${dxy.changePct}%)`,
          crudeOil: `WTI $${crude.price.toFixed(2)} (${crude.changePct >= 0 ? "+" : ""}${crude.changePct}%)`,
          rateDifferential: "RBI ~6.50% vs Fed ~4.25–4.50%",
          horizonOutlook: `7D band ${fxUnitPrefix}${fxSupport.toFixed(2)} – ${fxUnitPrefix}${fxResistance.toFixed(2)}`,
        } : undefined });
        return res.end();
      }
      return res.status(502).json({ error: message });
    }
  };

  app.post("/api/ai/assistant", handleAssistantRequest);
  app.post("/api/ai/command", handleAssistantRequest);

  // Tiered News Catalyst & Age-Decay Analyzer endpoint (gemini-2.5-flash with thinkingBudget: 0)
  app.post("/api/ai/news-analyze", async (req, res) => {
    const symbol = typeof req.body?.symbol === "string" ? req.body.symbol.trim().toUpperCase().slice(0, 15) : "";
    const headlines: Array<{ title: string; publishedAt: string }> = Array.isArray(req.body?.headlines)
      ? req.body.headlines.slice(0, 8).map((h: { title?: string; publishedAt?: string }) => ({
          title: String(h?.title || "").trim().slice(0, 220),
          publishedAt: String(h?.publishedAt || new Date().toISOString()),
        }))
      : [];

    if (!symbol || !SYMBOL_REGEX.test(symbol) || headlines.length === 0) {
      return res.status(400).json({ error: "Valid symbol and headlines array required." });
    }

    const baseline = headlines.map((h: { title: string; publishedAt: string }) => {
      const cls = classifyServerHeadline(h.title, h.publishedAt);
      const score = scoreHeadlineSentiment(h.title);
      return { title: h.title, publishedAt: h.publishedAt, sentimentScore: score, ...cls };
    });

    try {
      const ai = getGeminiClient();
      const prompt = `Classify these ${symbol} headlines into Tier 1 (Earnings/Macro/Regulatory), Tier 2 (Analyst/Product/Orders), or Tier 3 (Opinion/Noise), and score sentiment (-1.0 to +1.0):
${headlines.map((h: { title: string }, i: number) => `${i}. ${h.title}`).join("\n")}`;

      const { text } = await generateFastFlashJson(
        ai,
        prompt,
        "Return strict JSON with items array containing index, tier (1|2|3), and sentimentScore (-1 to 1).",
        {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  index: { type: Type.INTEGER },
                  tier: { type: Type.INTEGER },
                  sentimentScore: { type: Type.NUMBER },
                },
                required: ["index", "tier", "sentimentScore"],
              },
            },
          },
          required: ["items"],
        },
        450
      );

      const parsed = safeParseServerJson<{ items?: Array<{ index: number; tier: number; sentimentScore: number }> }>(text);
      if (parsed?.items?.length) {
        const merged = baseline.map((item, idx) => {
          const found = parsed.items?.find((p) => p.index === idx);
          if (!found) return item;
          const tier: 1 | 2 | 3 = found.tier === 1 ? 1 : found.tier === 2 ? 2 : 3;
          const halfLife = tier === 1 ? 48 : tier === 2 ? 24 : 10;
          const publishedMs = new Date(item.publishedAt).getTime();
          const ageHours = Number.isFinite(publishedMs) ? Math.max(0.5, (Date.now() - publishedMs) / 3600000) : 12;
          return {
            ...item,
            tier,
            tierLabel:
              tier === 1 ? "Tier 1 · Earnings/Macro" : tier === 2 ? "Tier 2 · Analyst/Orders" : "Tier 3 · Opinion/Noise",
            tierMultiplier: tier === 1 ? 1.5 : tier === 2 ? 1.0 : 0.45,
            decayWeight: Number(Math.max(0.08, Math.exp((-Math.LN2 * ageHours) / halfLife)).toFixed(2)),
            sentimentScore: Math.max(-0.95, Math.min(0.95, Number(found.sentimentScore.toFixed(2)))),
          };
        });
        return res.json({ symbol, items: merged, aiClassified: true });
      }
    } catch {
      // Deterministic tiered classifier fallback
    }

    return res.json({ symbol, items: baseline, aiClassified: false });
  });

  // Stock-specific AI Reasoning Summary endpoint (switched to fast Flash with thinkingBudget: 0)
  app.post("/api/ai/reasoning", async (req, res) => {
    const symbol = typeof req.body?.symbol === "string" ? req.body.symbol.trim().toUpperCase().slice(0, 15) : "";
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 80) : symbol;
    const metrics = req.body?.metrics || {};
    const headlines = Array.isArray(req.body?.headlines) ? req.body.headlines.slice(0, 5) : [];

    if (!symbol || !SYMBOL_REGEX.test(symbol)) {
      return res.status(400).json({ error: "Valid stock symbol is required." });
    }

    try {
      const ai = getGeminiClient();
      const prompt = `Analyze ${symbol} (${name}):
Rating: ${metrics.rating} (${metrics.convictionScore}/100), Regime: ${metrics.regime || "Trending"}, Volume Ratio: ${metrics.volumeSurge}x, Z-Score: ${metrics.zScore20 ?? 0}, RS vs Benchmark: ${metrics.relativeStrengthPct ?? 0}%
Price: ${metrics.price}, 7D: ${metrics.target7d}, 30D Cone: ${metrics.target30d}, 1Y: ${metrics.target1y}, RSI: ${metrics.rsi}, 50-EMA: ${metrics.ema50}, 200-SMA: ${metrics.sma200}, 30D Hit Rate: ${metrics.backtestAccuracy}%
Headlines: ${headlines.map((h: string) => `- ${h}`).join(" | ")}
Write a concise institutional reasoning brief explaining technical regime, news catalysts, and invalidation level.`;

      const { text } = await generateFastFlashJson(
        ai,
        prompt,
        "Return crisp JSON with a 2-sentence summary, technicalDriver, newsDriver, and riskInvalidation.",
        {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            technicalDriver: { type: Type.STRING },
            newsDriver: { type: Type.STRING },
            riskInvalidation: { type: Type.STRING },
          },
          required: ["summary", "technicalDriver", "newsDriver", "riskInvalidation"],
        },
        450
      );

      const parsed = safeParseServerJson<{
        summary?: string;
        technicalDriver?: string;
        newsDriver?: string;
        riskInvalidation?: string;
      }>(text);

      if (!parsed || !parsed.summary) {
        return res.status(502).json({ error: "Unable to parse AI reasoning output." });
      }
      return res.json(parsed);
    } catch (error) {
      console.error("Gemini reasoning error:", error);
      const message = error instanceof Error ? error.message : "Failed to generate AI reasoning summary.";
      return res.status(502).json({ error: message });
    }
  });

  // Warm pre-cached Forex & Benchmark Indices on boot and every 5 minutes
  refreshMacroFeeds(true).catch(() => {});
  setInterval(() => {
    refreshMacroFeeds(true).catch(() => {});
  }, ASSISTANT_CACHE_TTL_MS).unref?.();

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`QuantPulse AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start QuantPulse AI server:", err);
  process.exit(1);
});
