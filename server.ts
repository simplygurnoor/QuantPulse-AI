import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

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

const MARKET_CACHE_TTL_MS = 60 * 1000; // 60-second API rate-limit cache
const quoteCache = new Map<string, CacheEntry<Record<string, unknown>>>();
const newsCache = new Map<string, CacheEntry<Record<string, unknown>>>();
const searchCache = new Map<string, CacheEntry<Record<string, unknown>>>();
let fxCache: CacheEntry<Record<string, number>> | null = null;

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
  app.use(express.json({ limit: "1mb" }));

  // Health & cache telemetry endpoint for connection monitoring
  app.get("/api/health", (_req, res) => {
    return res.json({
      ok: true,
      serverTime: Date.now(),
      cacheTtlSeconds: MARKET_CACHE_TTL_MS / 1000,
      cachedQuotes: quoteCache.size,
      cachedNews: newsCache.size,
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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const response = await fetch("https://open.er-api.com/v6/latest/USD", {
        signal: controller.signal,
        headers: { "User-Agent": "QuantPulseTerminal/1.0" },
      });
      clearTimeout(timeout);

      if (response.ok) {
        const rawText = await response.text();
        const json = safeParseServerJson<{ rates?: Record<string, number> }>(rawText);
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
      }
    } catch {
      // Fall through to baseline FX rates
    }

    fxCache = { data: fallbackRates, cachedAt: now, expiresAt: now + 10 * 60 * 1000 };
    return res.json(fallbackRates);
  });

  // Live Ticker Search Proxy (60s rate-limit cache + safe JSON parsing)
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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
      });
      clearTimeout(timeout);

      if (!response.ok) {
        if (cached) {
          res.setHeader("X-Cache", "STALE");
          return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
        }
        return res.json({ live: false, quotes: [] });
      }

      const rawText = await response.text();
      const payload = safeParseServerJson<{
        quotes?: Array<{
          symbol?: string;
          shortname?: string;
          longname?: string;
          exchDisp?: string;
          quoteType?: string;
        }>;
      }>(rawText);

      const quotes = (payload?.quotes || [])
        .filter((item) => item.symbol && SYMBOL_REGEX.test(item.symbol) && item.quoteType === "EQUITY")
        .slice(0, 6)
        .map((item) => ({
          symbol: item.symbol as string,
          name: item.longname || item.shortname || (item.symbol as string),
          exchange: item.exchDisp || "NASDAQ",
        }));

      const data = { live: quotes.length > 0, quotes, cached: false, cachedAt: now };
      searchCache.set(cacheKey, { data, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
      res.setHeader("X-Cache", "MISS");
      return res.json(data);
    } catch {
      if (cached) {
        res.setHeader("X-Cache", "STALE");
        return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
      }
      return res.json({ live: false, quotes: [] });
    }
  });

  // Live OHLCV Quote & Chart endpoint via Yahoo Finance public chart API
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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
      });
      clearTimeout(timeout);

      if (!response.ok) {
        if (cached) {
          res.setHeader("X-Cache", "STALE");
          return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
        }
        return res.status(200).json({ live: false, symbol: rawSymbol, range });
      }

      const rawText = await response.text();
      const payload = safeParseServerJson<{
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
      }>(rawText);

      const result = payload?.chart?.result?.[0];
      const timestamps = result?.timestamp || [];
      const quote = result?.indicators?.quote?.[0];
      const meta = result?.meta;

      if (!result || !quote || timestamps.length < 5) {
        return res.status(200).json({ live: false, symbol: rawSymbol, range });
      }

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
        const dt = new Date(tsMs);
        const label =
          range === "1D"
            ? dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })
            : range === "1W"
            ? `${dt.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${dt.getHours()}:00`
            : dt.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: range === "3Y" || range === "5Y" || range === "MAX" ? "2-digit" : undefined,
              });

        const safeClose = Number(c.toFixed(2));
        const safeOpen = o != null && !Number.isNaN(o) ? Number(o.toFixed(2)) : safeClose;
        const safeHigh = h != null && !Number.isNaN(h) ? Number(h.toFixed(2)) : Math.max(safeOpen, safeClose);
        const safeLow = l != null && !Number.isNaN(l) ? Number(l.toFixed(2)) : Math.min(safeOpen, safeClose);

        bars.push({
          time: label,
          timestamp: tsMs,
          open: safeOpen,
          high: safeHigh,
          low: safeLow,
          close: safeClose,
          volume: v != null && !Number.isNaN(v) ? Math.round(v) : 0,
        });
      }

      if (bars.length < 5) {
        return res.status(200).json({ live: false, symbol: rawSymbol, range });
      }

      const lastClose = meta?.regularMarketPrice ?? bars[bars.length - 1].close;
      const prevClose = meta?.previousClose ?? meta?.chartPreviousClose ?? bars[Math.max(0, bars.length - 2)].close;
      const change = Number((lastClose - prevClose).toFixed(2));
      const changePercent = prevClose ? Number(((change / prevClose) * 100).toFixed(2)) : 0;

      const data = {
        live: true,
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
    } catch {
      if (cached) {
        res.setHeader("X-Cache", "STALE");
        return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
      }
      return res.status(200).json({ live: false, symbol: rawSymbol, range });
    }
  });

  // Live stock-specific news endpoint via Yahoo Finance search news feed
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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        },
      });
      clearTimeout(timeout);

      if (!response.ok) {
        if (cached) {
          res.setHeader("X-Cache", "STALE");
          return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
        }
        return res.json({ live: false, items: [] });
      }

      const rawText = await response.text();
      const payload = safeParseServerJson<{
        news?: Array<{
          uuid?: string;
          title?: string;
          publisher?: string;
          link?: string;
          providerPublishTime?: number;
        }>;
      }>(rawText);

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
            impactScore: Math.min(98, Math.max(48, Math.round(58 + Math.abs(sentiment) * 42))),
            category: idx < 3 ? "Latest 24h" : "Past 7 Days",
          };
        });

      const data = { live: items.length > 0, items, cached: false, cachedAt: now };
      newsCache.set(rawSymbol, { data, cachedAt: now, expiresAt: now + MARKET_CACHE_TTL_MS });
      res.setHeader("X-Cache", "MISS");
      return res.json(data);
    } catch {
      if (cached) {
        res.setHeader("X-Cache", "STALE");
        return res.json({ ...cached.data, cached: true, cachedAt: cached.cachedAt });
      }
      return res.json({ live: false, items: [] });
    }
  });

  // Top Command Bar AI Assistant endpoint with strict JSON schema + safe fence-stripping parser
  app.post("/api/ai/command", async (req, res) => {
    const query = typeof req.body?.query === "string" ? req.body.query.trim().slice(0, 500) : "";
    const activeSymbol =
      typeof req.body?.activeSymbol === "string" ? req.body.activeSymbol.trim().toUpperCase().slice(0, 15) : "NVDA";
    const currency =
      typeof req.body?.currency === "string" && ["USD", "INR", "EUR"].includes(req.body.currency)
        ? req.body.currency
        : "USD";
    const marketContext = Array.isArray(req.body?.marketContext) ? req.body.marketContext.slice(0, 18) : [];

    if (!query) {
      return res.status(400).json({ error: "Please enter a market research query." });
    }

    try {
      const ai = getGeminiClient();
      const contextSummary = marketContext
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
            target1y?: number;
            rsi?: number;
            topHeadline?: string;
          }) =>
            `${item.symbol} (${item.name}, ${item.sector}): Price ${item.price} (${item.changePercent}%), Rating ${item.rating} (${item.conviction}/100), 30D Target ${item.target30d}, 1Y Target ${item.target1y}, RSI ${item.rsi}, Catalyst: "${item.topHeadline || "N/A"}"`
        )
        .join("\n");

      const prompt = `User Query: "${query}"
Active Ticker Context: ${activeSymbol}
Display Currency: ${currency}

Live Multi-Factor Conviction Engine Snapshot:
${contextSummary}

Respond as a senior institutional quantitative equity strategist at QuantPulse AI. Ground every ticker, price level, and catalyst strictly in the live data provided above. Return valid JSON ONLY with answer, recommendedTickers, sentiment ("Bullish" | "Bearish" | "Neutral"), keyCatalysts, headline, marketRegime, and structured analyst cards in ${currency}.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are QuantPulse AI's institutional research analyst. Always return strict JSON matching the schema with concise, high-conviction, data-backed financial insights citing exact tickers, ratings, technical metrics, and news catalysts. Keep the executive answer under 70 words and include 2 to 4 relevant tickers from the live snapshot.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING, description: "Short institutional research headline (max 12 words)." },
              answer: {
                type: Type.STRING,
                description: "Concise 2-3 sentence data-backed answer addressing the user's exact query.",
              },
              sentiment: {
                type: Type.STRING,
                description: "Overall directional sentiment: Bullish, Bearish, or Neutral",
              },
              recommendedTickers: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Array of 2-4 exact ticker symbols from the live snapshot.",
              },
              keyCatalysts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 concise bullet-style catalyst statements driving the outlook.",
              },
              marketRegime: {
                type: Type.STRING,
                description: "Current regime label e.g. 'Risk-On Momentum', 'Selective Rotation', or 'Defensive Consolidation'.",
              },
              cards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    symbol: { type: Type.STRING },
                    companyName: { type: Type.STRING },
                    rating: { type: Type.STRING },
                    horizon: { type: Type.STRING },
                    entryZone: { type: Type.STRING },
                    targetPrice: { type: Type.STRING },
                    thesis: { type: Type.STRING },
                    catalyst: { type: Type.STRING },
                    keyRisk: { type: Type.STRING },
                  },
                  required: [
                    "symbol",
                    "companyName",
                    "rating",
                    "horizon",
                    "entryZone",
                    "targetPrice",
                    "thesis",
                    "catalyst",
                    "keyRisk",
                  ],
                },
              },
            },
            required: [
              "headline",
              "answer",
              "sentiment",
              "recommendedTickers",
              "keyCatalysts",
              "marketRegime",
              "cards",
            ],
          },
        },
      });

      const parsed = safeParseServerJson<{
        headline?: string;
        answer?: string;
        sentiment?: string;
        recommendedTickers?: string[];
        keyCatalysts?: string[];
        marketRegime?: string;
        cards?: unknown[];
      }>(response.text);

      if (!parsed || typeof parsed.answer !== "string") {
        return res.status(502).json({
          error: "AI response format could not be parsed cleanly.",
        });
      }

      const normalizedSentiment =
        parsed.sentiment === "Bullish" || parsed.sentiment === "Bearish" || parsed.sentiment === "Neutral"
          ? parsed.sentiment
          : "Bullish";

      return res.json({
        headline: parsed.headline || "QuantPulse Market Brief",
        answer: parsed.answer,
        sentiment: normalizedSentiment,
        recommendedTickers: Array.isArray(parsed.recommendedTickers) ? parsed.recommendedTickers : [],
        keyCatalysts: Array.isArray(parsed.keyCatalysts) ? parsed.keyCatalysts : [],
        marketRegime: parsed.marketRegime || "Live Multi-Factor Analysis",
        cards: Array.isArray(parsed.cards) ? parsed.cards : [],
      });
    } catch (error) {
      console.error("Gemini command error:", error);
      const message =
        error instanceof Error ? error.message : "AI Research Engine encountered an upstream error.";
      return res.status(502).json({
        error: message,
      });
    }
  });

  // Stock-specific AI Reasoning Summary endpoint with safe JSON parsing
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
Rating: ${metrics.rating} (Conviction ${metrics.convictionScore}/100)
Current Price: ${metrics.price}, 7D Target: ${metrics.target7d}, 30D Target: ${metrics.target30d}, 1Y Target: ${metrics.target1y}
Technical Indicators: RSI(14)=${metrics.rsi}, MACD=${metrics.macd}, 50-EMA=${metrics.ema50}, 200-SMA=${metrics.sma200}, Volume Surge=${metrics.volumeSurge}x, Historical Signal Accuracy=${metrics.backtestAccuracy}%
Calibrated News Sentiment: ${metrics.newsSentiment} (Weight Multiplier: ${metrics.sentimentWeight}x)
Latest Headlines:
${headlines.map((h: string) => `- ${h}`).join("\n")}

Write a crisp institutional reasoning brief explaining why the model issued this exact rating, connecting technical structure and breaking news catalysts.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "Return concise JSON with a 2-sentence summary, technicalDriver, newsDriver, and riskInvalidation.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              technicalDriver: { type: Type.STRING },
              newsDriver: { type: Type.STRING },
              riskInvalidation: { type: Type.STRING },
            },
            required: ["summary", "technicalDriver", "newsDriver", "riskInvalidation"],
          },
        },
      });

      const parsed = safeParseServerJson<{
        summary?: string;
        technicalDriver?: string;
        newsDriver?: string;
        riskInvalidation?: string;
      }>(response.text);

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

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`QuantPulse AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
