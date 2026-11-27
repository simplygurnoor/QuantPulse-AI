import React, { useMemo, useRef, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import {
  BookmarkPlus,
  Crosshair,
  Eraser,
  GitCommitHorizontal,
  Minus,
  Pencil,
  Ruler,
  TrendingUp,
  Type as TypeIcon,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useSlidingIndicator } from "../hooks/useSlidingIndicator";
import { convertAmount, CURRENCY_SYMBOLS, formatMoney } from "../lib/currency";
import { getShortTimezoneLabel } from "../lib/localization";
import type {
  ChartDrawing,
  DrawingTool,
  ForecastHorizon,
  IndicatorToggles,
  OHLCVBar,
  QuantSignal,
  StockCatalogItem,
  Timeframe,
} from "../types/market";

interface InteractiveChartProps {
  stock: StockCatalogItem;
  bars: OHLCVBar[];
  signal: QuantSignal;
}

const TIMEFRAMES: Timeframe[] = ["1D", "1W", "1M", "6M", "1Y", "3Y", "5Y", "MAX"];
const FORECAST_OPTIONS: Array<{ id: ForecastHorizon; label: string }> = [
  { id: "OFF", label: "No Forecast" },
  { id: "7D", label: "7D Forecast" },
  { id: "30D", label: "30D Forecast" },
  { id: "1Y", label: "1Y Forecast" },
];

const DRAWING_TOOLS: Array<{ id: DrawingTool; label: string; icon: React.ReactNode }> = [
  { id: "cursor", label: "Crosshair / Inspect", icon: <Crosshair className="w-4 h-4" /> },
  { id: "trendline", label: "Trendline", icon: <TrendingUp className="w-4 h-4" /> },
  { id: "horizontal", label: "Horizontal Support / Resistance", icon: <Minus className="w-4 h-4" /> },
  { id: "fibonacci", label: "Fibonacci Retracement", icon: <GitCommitHorizontal className="w-4 h-4" /> },
  { id: "range", label: "Price Range / Target Box", icon: <Ruler className="w-4 h-4" /> },
  { id: "text", label: "Text Annotation", icon: <TypeIcon className="w-4 h-4" /> },
  { id: "brush", label: "Brush / Highlighter", icon: <Pencil className="w-4 h-4" /> },
];

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

interface ConvertedPoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ema50?: number;
  sma200?: number;
  bbUpper?: number;
  bbLower?: number;
  rsi?: number;
  macd?: number;
  macdSignal?: number;
  macdHist?: number;
  forecastPrice?: number;
  forecastUpper?: number;
  forecastLower?: number;
  forecastBand?: [number, number];
  candleRange?: [number, number];
  isForecast?: boolean;
  isUp?: boolean;
}

// Custom Candlestick shape rendered on Recharts Bar
const CandlestickShape = (props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ConvertedPoint;
}) => {
  const { x = 0, y = 0, width = 6, height = 0, payload } = props;
  if (!payload || payload.isForecast) return null;
  const { open, high, low, close } = payload;
  const span = Math.max(0.0001, high - low);
  const up = close >= open;
  const color = up ? "var(--qp-bull)" : "var(--qp-bear)";

  // In Recharts vertical Bar with value [low, high], y is top (high) and y + height is bottom (low)
  const highY = y;
  const lowY = y + height;
  const bodyTop = highY + ((high - Math.max(open, close)) / span) * height;
  const bodyBottom = highY + ((high - Math.min(open, close)) / span) * height;
  const bodyH = Math.max(1.5, bodyBottom - bodyTop);
  const centerX = x + width / 2;
  const bodyW = Math.max(2.5, Math.min(10, width * 0.72));

  return (
    <g>
      <line x1={centerX} y1={highY} x2={centerX} y2={lowY} stroke={color} strokeWidth={1.2} />
      <rect
        x={centerX - bodyW / 2}
        y={bodyTop}
        width={bodyW}
        height={bodyH}
        fill={color}
        stroke={color}
        strokeWidth={0.5}
        rx={0.5}
      />
    </g>
  );
};

export const InteractiveChart: React.FC<InteractiveChartProps> = ({ stock, bars, signal }) => {
  const {
    currency,
    fxRates,
    timezone,
    timeframe,
    setTimeframe,
    forecastHorizon,
    setForecastHorizon,
    chartStyle,
    setChartStyle,
    indicators,
    toggleIndicator,
    drawings,
    addDrawing,
    clearDrawingsForTicker,
    saveCurrentLayout,
  } = useApp();

  const [activeTool, setActiveTool] = useState<DrawingTool>("cursor");
  const [draftDrawing, setDraftDrawing] = useState<{
    type: Exclude<DrawingTool, "cursor">;
    points: Array<{ x: number; y: number }>;
    priceStart: number;
    priceEnd: number;
  } | null>(null);
  const [textModalPos, setTextModalPos] = useState<{ x: number; y: number; price: number } | null>(
    null
  );
  const [textDraft, setTextDraft] = useState("");
  const [layoutModalOpen, setLayoutModalOpen] = useState(false);
  const [layoutName, setLayoutName] = useState("");

  const overlayRef = useRef<HTMLDivElement>(null);
  const {
    containerRef: tfContainerRef,
    setItemRef: setTfItemRef,
    indicator: tfIndicator,
  } = useSlidingIndicator<Timeframe>(timeframe);

  const conv = (val?: number): number | undefined => {
    if (val === undefined) return undefined;
    return Number(convertAmount(val, stock.nativeCurrency, currency, fxRates).toFixed(2));
  };

  // Combine historical bars + optional 7D / 30D / 1Y forecast cone
  const chartData: ConvertedPoint[] = useMemo(() => {
    const hist: ConvertedPoint[] = bars.map((b) => {
      const o = conv(b.open) ?? 0;
      const h = conv(b.high) ?? 0;
      const l = conv(b.low) ?? 0;
      const c = conv(b.close) ?? 0;
      return {
        time: b.time,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: b.volume,
        ema50: conv(b.ema50),
        sma200: conv(b.sma200),
        bbUpper: conv(b.bbUpper),
        bbLower: conv(b.bbLower),
        rsi: b.rsi,
        macd: b.macd,
        macdSignal: b.macdSignal,
        macdHist: b.macdHist,
        candleRange: [l, h],
        isForecast: false,
        isUp: c >= o,
      };
    });

    if (forecastHorizon === "OFF" || hist.length === 0) return hist;

    const forecastBars =
      forecastHorizon === "7D"
        ? signal.forecast7d
        : forecastHorizon === "30D"
        ? signal.forecast30d
        : signal.forecast1y;

    // Anchor forecast line smoothly on the final historical bar
    const lastHist = hist[hist.length - 1];
    hist[hist.length - 1] = {
      ...lastHist,
      forecastPrice: lastHist.close,
      forecastUpper: lastHist.close,
      forecastLower: lastHist.close,
      forecastBand: [lastHist.close, lastHist.close],
    };

    const projected: ConvertedPoint[] = forecastBars.map((fb) => {
      const fp = conv(fb.forecastPrice) ?? lastHist.close;
      const fu = conv(fb.forecastUpper) ?? fp;
      const fl = conv(fb.forecastLower) ?? fp;
      return {
        time: fb.time,
        open: fp,
        high: fu,
        low: fl,
        close: undefined as unknown as number, // keep historical line stopped at last actual bar
        volume: 0,
        forecastPrice: fp,
        forecastUpper: fu,
        forecastLower: fl,
        forecastBand: [fl, fu],
        isForecast: true,
      };
    });

    return [...hist, ...projected];
  }, [bars, forecastHorizon, signal, stock.nativeCurrency, currency, fxRates]);

  const { minY, maxY } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const pt of chartData) {
      const vals = [pt.low, pt.high, pt.close, pt.forecastLower, pt.forecastUpper, pt.bbLower, pt.bbUpper];
      for (const v of vals) {
        if (typeof v === "number" && Number.isFinite(v) && v > 0) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { minY: 0, maxY: 100 };
    const pad = Math.max(0.5, (hi - lo) * 0.08);
    return { minY: Number(Math.max(0, lo - pad).toFixed(2)), maxY: Number((hi + pad).toFixed(2)) };
  }, [chartData]);

  const tickerDrawings = useMemo(
    () => drawings.filter((d) => d.ticker === stock.symbol),
    [drawings, stock.symbol]
  );

  // Convert normalized Y (0=top..1=bottom) to price
  const yToPrice = (normY: number): number => {
    const clamped = Math.max(0, Math.min(1, normY));
    return Number((maxY - clamped * (maxY - minY)).toFixed(2));
  };

  const getRelCoords = (e: React.MouseEvent<HTMLDivElement>): { x: number; y: number } => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool === "cursor") return;
    const pt = getRelCoords(e);
    const price = yToPrice(pt.y);

    if (activeTool === "horizontal") {
      addDrawing({
        ticker: stock.symbol,
        type: "horizontal",
        points: [pt],
        priceStart: price,
        color: "#3b82f6",
      });
      return;
    }

    if (activeTool === "text") {
      setTextModalPos({ x: pt.x, y: pt.y, price });
      setTextDraft("");
      return;
    }

    setDraftDrawing({
      type: activeTool,
      points: [pt, pt],
      priceStart: price,
      priceEnd: price,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!draftDrawing) return;
    const pt = getRelCoords(e);
    const price = yToPrice(pt.y);

    if (draftDrawing.type === "brush") {
      setDraftDrawing((prev) =>
        prev ? { ...prev, points: [...prev.points, pt], priceEnd: price } : null
      );
    } else {
      setDraftDrawing((prev) =>
        prev ? { ...prev, points: [prev.points[0], pt], priceEnd: price } : null
      );
    }
  };

  const handleMouseUp = () => {
    if (!draftDrawing) return;
    const p0 = draftDrawing.points[0];
    const pLast = draftDrawing.points[draftDrawing.points.length - 1];
    const dist = Math.hypot(pLast.x - p0.x, pLast.y - p0.y);
    if (dist > 0.012) {
      addDrawing({
        ticker: stock.symbol,
        type: draftDrawing.type,
        points: draftDrawing.points,
        priceStart: draftDrawing.priceStart,
        priceEnd: draftDrawing.priceEnd,
        color:
          draftDrawing.type === "fibonacci"
            ? "#f59e0b"
            : draftDrawing.type === "brush"
            ? "#a855f7"
            : "#10b981",
      });
    }
    setDraftDrawing(null);
  };

  const commitTextAnnotation = (e: React.FormEvent) => {
    e.preventDefault();
    if (textModalPos && textDraft.trim()) {
      addDrawing({
        ticker: stock.symbol,
        type: "text",
        points: [{ x: textModalPos.x, y: textModalPos.y }],
        priceStart: textModalPos.price,
        label: textDraft.trim(),
        color: "#f8fafc",
      });
    }
    setTextModalPos(null);
    setTextDraft("");
  };

  const renderDrawingSvg = (d: Pick<ChartDrawing, "type" | "points" | "priceStart" | "priceEnd" | "label" | "color">, key: string) => {
    const sym = CURRENCY_SYMBOLS[currency];
    if (d.type === "horizontal" && d.points[0]) {
      const yPct = `${(d.points[0].y * 100).toFixed(2)}%`;
      const p = d.priceStart ?? yToPrice(d.points[0].y);
      return (
        <g key={key}>
          <line
            x1="0%"
            y1={yPct}
            x2="100%"
            y2={yPct}
            stroke={d.color}
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />
          <text
            x="98%"
            y={yPct}
            dy="-5"
            textAnchor="end"
            fill={d.color}
            fontSize="11"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
          >
            S/R {sym}
            {p.toFixed(2)}
          </text>
        </g>
      );
    }

    if (d.type === "trendline" && d.points.length >= 2) {
      const [a, b] = d.points;
      return (
        <g key={key}>
          <line
            x1={`${a.x * 100}%`}
            y1={`${a.y * 100}%`}
            x2={`${b.x * 100}%`}
            y2={`${b.y * 100}%`}
            stroke={d.color}
            strokeWidth={2}
          />
          <circle cx={`${a.x * 100}%`} cy={`${a.y * 100}%`} r="3.5" fill={d.color} />
          <circle cx={`${b.x * 100}%`} cy={`${b.y * 100}%`} r="3.5" fill={d.color} />
        </g>
      );
    }

    if (d.type === "fibonacci" && d.points.length >= 2) {
      const [a, b] = d.points;
      const xMin = Math.min(a.x, b.x) * 100;
      const xMax = Math.max(a.x, b.x) * 100;
      const pStart = d.priceStart ?? yToPrice(a.y);
      const pEnd = d.priceEnd ?? yToPrice(b.y);
      return (
        <g key={key}>
          <rect
            x={`${xMin}%`}
            y={`${Math.min(a.y, b.y) * 100}%`}
            width={`${Math.max(1, xMax - xMin)}%`}
            height={`${Math.max(0.5, Math.abs(b.y - a.y) * 100)}%`}
            fill="rgba(245, 158, 11, 0.06)"
          />
          {FIB_LEVELS.map((lvl) => {
            const yNorm = a.y + (b.y - a.y) * lvl;
            const lvlPrice = pStart + (pEnd - pStart) * lvl;
            return (
              <g key={lvl}>
                <line
                  x1={`${xMin}%`}
                  y1={`${yNorm * 100}%`}
                  x2={`${xMax}%`}
                  y2={`${yNorm * 100}%`}
                  stroke={lvl === 0.618 || lvl === 0.5 ? "#f59e0b" : "rgba(245, 158, 11, 0.55)"}
                  strokeWidth={lvl === 0.618 ? 1.5 : 1}
                  strokeDasharray={lvl === 0 || lvl === 1 ? undefined : "3 3"}
                />
                <text
                  x={`${Math.min(97, xMax + 0.6)}%`}
                  y={`${yNorm * 100}%`}
                  dy="3"
                  fill="#f59e0b"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {(lvl * 100).toFixed(1)}% ({sym}
                  {lvlPrice.toFixed(2)})
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (d.type === "range" && d.points.length >= 2) {
      const [a, b] = d.points;
      const xMin = Math.min(a.x, b.x) * 100;
      const yMin = Math.min(a.y, b.y) * 100;
      const w = Math.max(0.8, Math.abs(b.x - a.x) * 100);
      const h = Math.max(0.8, Math.abs(b.y - a.y) * 100);
      const pStart = d.priceStart ?? yToPrice(a.y);
      const pEnd = d.priceEnd ?? yToPrice(b.y);
      const delta = pEnd - pStart;
      const pct = pStart > 0 ? (delta / pStart) * 100 : 0;
      const positive = delta >= 0;
      const stroke = positive ? "#10b981" : "#ef4444";
      const fill = positive ? "rgba(16, 185, 129, 0.14)" : "rgba(239, 68, 68, 0.14)";
      return (
        <g key={key}>
          <rect
            x={`${xMin}%`}
            y={`${yMin}%`}
            width={`${w}%`}
            height={`${h}%`}
            fill={fill}
            stroke={stroke}
            strokeWidth={1.4}
          />
          <text
            x={`${xMin + w / 2}%`}
            y={`${yMin + h / 2}%`}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={stroke}
            fontSize="11"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
          >
            {positive ? "+" : ""}
            {sym}
            {delta.toFixed(2)} ({positive ? "+" : ""}
            {pct.toFixed(2)}%)
          </text>
        </g>
      );
    }

    if (d.type === "text" && d.points[0] && d.label) {
      const p = d.points[0];
      return (
        <g key={key}>
          <circle cx={`${p.x * 100}%`} cy={`${p.y * 100}%`} r="3" fill="#10b981" />
          <text
            x={`${p.x * 100}%`}
            y={`${p.y * 100}%`}
            dx="7"
            dy="4"
            fill="var(--qp-text)"
            fontSize="11"
            fontWeight="600"
            fontFamily="DM Sans, sans-serif"
          >
            {d.label}
          </text>
        </g>
      );
    }

    if (d.type === "brush" && d.points.length >= 2) {
      const pathStr = d.points
        .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${(pt.x * 1000).toFixed(1)} ${(pt.y * 400).toFixed(1)}`)
        .join(" ");
      return (
        <svg key={key} viewBox="0 0 1000 400" preserveAspectRatio="none" className="w-full h-full">
          <path
            d={pathStr}
            fill="none"
            stroke={d.color}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </svg>
      );
    }

    return null;
  };

  const indicatorList: Array<{ key: keyof IndicatorToggles; label: string }> = [
    { key: "ema", label: "EMA 50/200" },
    { key: "bollinger", label: "Bollinger" },
    { key: "volume", label: "Volume" },
    { key: "rsi", label: "RSI" },
    { key: "macd", label: "MACD" },
  ];

  const isPositive = signal.directionalBias === "Bullish";
  const forecastColor = isPositive ? "var(--qp-bull)" : "var(--qp-bear)";

  return (
    <div className="rounded-xl border qp-border qp-surface overflow-hidden">
      {/* Chart Top Control Bar */}
      <div className="px-4 py-3 border-b qp-border flex flex-wrap items-center justify-between gap-3">
        {/* Historical Timeframe Selector with GPU-Composited Sliding Underline */}
        <div
          ref={tfContainerRef}
          className="qp-scroll-snap relative flex items-center gap-0.5 border-b qp-border max-w-full overflow-x-auto"
        >
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              ref={setTfItemRef(tf)}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`qp-tactile snap-start min-h-[44px] md:min-h-0 px-3 md:px-2.5 py-2 md:py-1.5 text-[11px] font-mono font-medium whitespace-nowrap shrink-0 ${
                timeframe === tf ? "qp-text font-semibold" : "qp-text-muted hover:qp-text"
              }`}
            >
              {tf}
            </button>
          ))}
          <span
            aria-hidden="true"
            className="qp-sliding-indicator pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] rounded-full"
            style={{
              backgroundColor: "var(--qp-accent)",
              transform: `translate3d(${tfIndicator.left}px, 0, 0) scaleX(${
                tfIndicator.ready ? tfIndicator.scaleX : 0
              })`,
              opacity: tfIndicator.ready ? 1 : 0,
            }}
          />
        </div>

        {/* AI Forecast Horizon Overlay Selector */}
        <div className="flex items-center gap-1 p-0.5 rounded-md border qp-border qp-surface-2">
          {FORECAST_OPTIONS.map((opt) => {
            const active = forecastHorizon === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setForecastHorizon(opt.id)}
                className={`qp-tactile min-h-[38px] md:min-h-0 px-2.5 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 ${
                  active
                    ? "font-semibold"
                    : "qp-text-muted hover:qp-text"
                }`}
                style={
                  active
                    ? { backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }
                    : undefined
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Chart Style + Indicators + Save Layout */}
        <div className="qp-scroll-snap flex items-center gap-1.5 max-w-full overflow-x-auto pb-0.5 md:pb-0">
          <div className="flex items-center p-0.5 rounded-md border qp-border qp-surface-2 shrink-0 snap-start">
            <button
              type="button"
              onClick={() => setChartStyle("area")}
              className={`qp-tactile min-h-[36px] md:min-h-0 px-2.5 md:px-2 py-1 text-[11px] font-medium rounded ${
                chartStyle === "area" ? "qp-surface qp-text" : "qp-text-muted hover:qp-text"
              }`}
            >
              Area
            </button>
            <button
              type="button"
              onClick={() => setChartStyle("candles")}
              className={`qp-tactile min-h-[36px] md:min-h-0 px-2.5 md:px-2 py-1 text-[11px] font-medium rounded ${
                chartStyle === "candles" ? "qp-surface qp-text" : "qp-text-muted hover:qp-text"
              }`}
            >
              Candles
            </button>
          </div>

          {indicatorList.map((ind) => (
            <button
              key={ind.key}
              type="button"
              onClick={() => toggleIndicator(ind.key)}
              className={`qp-tactile snap-start min-h-[38px] md:min-h-0 px-2.5 md:px-2 py-1 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 ${
                indicators[ind.key]
                  ? "border-[var(--qp-accent)] qp-text qp-surface-2"
                  : "qp-border qp-text-muted hover:qp-text"
              }`}
            >
              {ind.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              setLayoutName(`${stock.symbol} ${timeframe} ${forecastHorizon}`);
              setLayoutModalOpen(true);
            }}
            className="qp-tactile snap-start min-h-[38px] md:min-h-0 px-2.5 py-1 text-[11px] font-medium rounded border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] qp-text-secondary flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Save Layout
          </button>
        </div>
      </div>

      {/* Save Layout Inline Strip */}
      {layoutModalOpen && (
        <div className="px-3.5 py-2 border-b qp-border qp-surface-2 flex items-center justify-between gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveCurrentLayout(layoutName);
              setLayoutModalOpen(false);
            }}
            className="flex items-center gap-2 flex-1 max-w-md"
          >
            <input
              type="text"
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value)}
              placeholder="Layout name..."
              className="flex-1 h-7 px-2.5 text-xs rounded border qp-border qp-surface qp-text focus:outline-none focus:border-[var(--qp-accent)]"
            />
            <button
              type="submit"
              className="h-7 px-3 rounded text-xs font-medium"
              style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setLayoutModalOpen(false)}
              className="h-7 px-2 text-xs qp-text-muted hover:qp-text"
            >
              Cancel
            </button>
          </form>
        </div>
      )}

      {/* Main Chart Body with Left-Edge Drawing Toolbar */}
      <div className="flex">
        {/* TradingView-style Vertical Drawing Toolbar */}
        <div className="w-11 shrink-0 border-r qp-border qp-surface-2 py-2 flex flex-col items-center gap-1">
          {DRAWING_TOOLS.map((tool) => {
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
                title={tool.label}
                aria-label={tool.label}
                className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                  active
                    ? "qp-surface qp-bull border qp-border-strong"
                    : "qp-text-muted hover:qp-text hover:bg-[var(--qp-surface-hover)]"
                }`}
              >
                {tool.icon}
              </button>
            );
          })}

          <div className="w-6 h-px bg-[var(--qp-border)] my-1" />

          <button
            type="button"
            onClick={() => clearDrawingsForTicker(stock.symbol)}
            title="Clear all drawings on chart"
            aria-label="Clear all drawings"
            disabled={tickerDrawings.length === 0}
            className="w-8 h-8 rounded-md flex items-center justify-center qp-text-muted hover:qp-bear hover:bg-[var(--qp-surface-hover)] disabled:opacity-35 transition-colors"
          >
            <Eraser className="w-4 h-4" />
          </button>
        </div>

        {/* Chart Canvas + Interactive SVG Drawing Layer */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Active Tool Hint */}
          {activeTool !== "cursor" && (
            <div className="px-3.5 py-1.5 border-b qp-border qp-surface-2 text-[11px] flex items-center justify-between">
              <span className="qp-text-secondary">
                Active tool:{" "}
                <strong className="qp-text">
                  {DRAWING_TOOLS.find((t) => t.id === activeTool)?.label}
                </strong>{" "}
                —{" "}
                {activeTool === "horizontal"
                  ? "Click anywhere on the chart to place a support/resistance price line."
                  : activeTool === "text"
                  ? "Click on the chart to add a custom annotation note."
                  : "Click and drag directly on the chart to draw."}
              </span>
              <button
                type="button"
                onClick={() => setActiveTool("cursor")}
                className="qp-bull font-medium hover:underline"
              >
                Return to Crosshair
              </button>
            </div>
          )}

          {/* Main Price + Forecast Chart */}
          <div className="relative h-[400px] sm:h-[430px] w-full select-none pt-3 pr-2">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 10, right: 14, left: 6, bottom: 6 }}
              >
                <defs>
                  <linearGradient id="qpPriceFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--qp-bull)" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="var(--qp-bull)" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="qpForecastCone" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={forecastColor} stopOpacity={0.26} />
                    <stop offset="100%" stopColor={forecastColor} stopOpacity={0.05} />
                  </linearGradient>
                </defs>

                <CartesianGrid stroke="var(--qp-chart-grid)" strokeDasharray="3 3" vertical={false} />

                <XAxis
                  dataKey="time"
                  tick={{ fill: "var(--qp-chart-axis)", fontSize: 11, fontFamily: "JetBrains Mono" }}
                  axisLine={{ stroke: "var(--qp-border)" }}
                  tickLine={false}
                  minTickGap={34}
                />

                <YAxis
                  yAxisId="price"
                  orientation="right"
                  domain={[minY, maxY]}
                  tick={{ fill: "var(--qp-chart-axis)", fontSize: 11, fontFamily: "JetBrains Mono" }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                  tickFormatter={(v: number) => `${CURRENCY_SYMBOLS[currency]}${v.toFixed(0)}`}
                />

                {indicators.volume && (
                  <YAxis
                    yAxisId="vol"
                    orientation="left"
                    domain={[0, (dataMax: number) => Math.max(1, dataMax * 4.5)]}
                    hide
                  />
                )}

                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const pt = payload[0].payload as ConvertedPoint;
                    const sym = CURRENCY_SYMBOLS[currency];
                    return (
                      <div className="rounded-md border qp-border-strong qp-surface px-3 py-2 shadow-xl text-xs">
                        <div className="font-mono text-[11px] qp-text-muted mb-1">
                          {pt.time} {pt.isForecast ? "· AI Forecast Projection" : ""}
                        </div>
                        {!pt.isForecast ? (
                          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono">
                            <span className="qp-text-muted">Open</span>
                            <span className="qp-text text-right">
                              {sym}
                              {pt.open.toFixed(2)}
                            </span>
                            <span className="qp-text-muted">High</span>
                            <span className="qp-text text-right">
                              {sym}
                              {pt.high.toFixed(2)}
                            </span>
                            <span className="qp-text-muted">Low</span>
                            <span className="qp-text text-right">
                              {sym}
                              {pt.low.toFixed(2)}
                            </span>
                            <span className="qp-text-muted">Close</span>
                            <span className="qp-text font-semibold text-right">
                              {sym}
                              {pt.close.toFixed(2)}
                            </span>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono">
                            <span className="qp-text-muted">Projected</span>
                            <span className={`font-semibold text-right ${isPositive ? "qp-bull" : "qp-bear"}`}>
                              {sym}
                              {pt.forecastPrice?.toFixed(2)}
                            </span>
                            <span className="qp-text-muted">Upper Band</span>
                            <span className="qp-text text-right">
                              {sym}
                              {pt.forecastUpper?.toFixed(2)}
                            </span>
                            <span className="qp-text-muted">Lower Band</span>
                            <span className="qp-text text-right">
                              {sym}
                              {pt.forecastLower?.toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />

                {/* Volume Histogram */}
                {indicators.volume && (
                  <Bar yAxisId="vol" dataKey="volume" barSize={4} isAnimationActive={false}>
                    {chartData.map((entry, idx) => (
                      <Cell
                        key={`vol-${idx}`}
                        fill={
                          entry.isForecast
                            ? "transparent"
                            : entry.isUp
                            ? "rgba(16, 185, 129, 0.22)"
                            : "rgba(239, 68, 68, 0.22)"
                        }
                      />
                    ))}
                  </Bar>
                )}

                {/* Bollinger Bands */}
                {indicators.bollinger && (
                  <>
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="bbUpper"
                      stroke="rgba(59, 130, 246, 0.45)"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                      dot={false}
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="bbLower"
                      stroke="rgba(59, 130, 246, 0.45)"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                      dot={false}
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                  </>
                )}

                {/* Historical Area or Candles */}
                {chartStyle === "area" ? (
                  <Area
                    yAxisId="price"
                    type="monotone"
                    dataKey="close"
                    stroke="var(--qp-bull)"
                    strokeWidth={2}
                    fill="url(#qpPriceFill)"
                    dot={false}
                    isAnimationActive={true}
                    animationDuration={220}
                    animationEasing="ease-out"
                    connectNulls={false}
                  />
                ) : (
                  <Bar
                    yAxisId="price"
                    dataKey="candleRange"
                    shape={<CandlestickShape />}
                    isAnimationActive={false}
                  />
                )}

                {/* EMA 50 & SMA 200 */}
                {indicators.ema && (
                  <>
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="ema50"
                      stroke="#f59e0b"
                      strokeWidth={1.4}
                      dot={false}
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="sma200"
                      stroke="#8b5cf6"
                      strokeWidth={1.4}
                      dot={false}
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                  </>
                )}

                {/* AI Forecast Cone & Projected Trajectory */}
                {forecastHorizon !== "OFF" && (
                  <>
                    <Area
                      yAxisId="price"
                      type="monotone"
                      dataKey="forecastBand"
                      stroke="none"
                      fill="url(#qpForecastCone)"
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="forecastUpper"
                      stroke={forecastColor}
                      strokeOpacity={0.4}
                      strokeWidth={1}
                      strokeDasharray="2 3"
                      dot={false}
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="forecastLower"
                      stroke={forecastColor}
                      strokeOpacity={0.4}
                      strokeWidth={1}
                      strokeDasharray="2 3"
                      dot={false}
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="forecastPrice"
                      stroke={forecastColor}
                      strokeWidth={2.2}
                      strokeDasharray="6 3"
                      dot={false}
                      isAnimationActive={true}
                      animationDuration={220}
                      animationEasing="ease-out"
                    />
                  </>
                )}

                {/* Stop-Loss Reference Line when Forecast active */}
                {forecastHorizon !== "OFF" && (
                  <ReferenceLine
                    yAxisId="price"
                    y={conv(signal.stopLoss)}
                    stroke="var(--qp-bear)"
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                    label={{
                      value: `Stop ${formatMoney(signal.stopLoss, stock.nativeCurrency, currency, fxRates)}`,
                      position: "insideBottomLeft",
                      fill: "var(--qp-bear)",
                      fontSize: 10,
                      fontFamily: "JetBrains Mono",
                    }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>

            {/* Interactive Drawing Overlay SVG */}
            <div
              ref={overlayRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              className={`absolute inset-0 z-10 ${
                activeTool === "cursor" ? "pointer-events-none" : "cursor-crosshair"
              }`}
              style={{ top: 12, bottom: 28, left: 6, right: 82 }}
            >
              <svg className="w-full h-full overflow-visible">
                {tickerDrawings.map((d) => renderDrawingSvg(d, d.id))}
                {draftDrawing &&
                  renderDrawingSvg(
                    {
                      type: draftDrawing.type,
                      points: draftDrawing.points,
                      priceStart: draftDrawing.priceStart,
                      priceEnd: draftDrawing.priceEnd,
                      color:
                        draftDrawing.type === "fibonacci"
                          ? "#f59e0b"
                          : draftDrawing.type === "brush"
                          ? "#a855f7"
                          : "#10b981",
                    },
                    "draft"
                  )}
              </svg>

              {/* Text Annotation Popover Input */}
              {textModalPos && (
                <form
                  onSubmit={commitTextAnnotation}
                  className="absolute z-20 p-2 rounded-md border qp-border-strong qp-surface shadow-xl flex items-center gap-1.5"
                  style={{
                    left: `${Math.min(72, textModalPos.x * 100)}%`,
                    top: `${Math.min(80, textModalPos.y * 100)}%`,
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <input
                    type="text"
                    autoFocus
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    placeholder="Add chart note..."
                    className="h-7 w-40 px-2 text-xs rounded border qp-border qp-surface-2 qp-text focus:outline-none focus:border-[var(--qp-accent)]"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded text-xs font-medium"
                    style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
                  >
                    Pin
                  </button>
                  <button
                    type="button"
                    onClick={() => setTextModalPos(null)}
                    className="text-xs qp-text-muted px-1"
                  >
                    ×
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Chart Legend Strip */}
          <div className="px-3.5 py-2 border-t qp-border flex flex-wrap items-center justify-between gap-2 text-[11px] qp-text-muted font-mono">
            <div className="flex flex-wrap items-center gap-4">
              {indicators.ema && (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-0.5 bg-amber-500 inline-block" />
                    EMA 50: {formatMoney(signal.ema50, stock.nativeCurrency, currency, fxRates)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-0.5 bg-violet-500 inline-block" />
                    SMA 200: {formatMoney(signal.sma200, stock.nativeCurrency, currency, fxRates)}
                  </span>
                </>
              )}
              {forecastHorizon !== "OFF" && (
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-3 h-0.5 inline-block border-t-2 border-dashed"
                    style={{ borderColor: forecastColor }}
                  />
                  {forecastHorizon} Target:{" "}
                  <strong className={isPositive ? "qp-bull" : "qp-bear"}>
                    {formatMoney(
                      forecastHorizon === "7D"
                        ? signal.target7d
                        : forecastHorizon === "30D"
                        ? signal.target30d
                        : signal.target1y,
                      stock.nativeCurrency,
                      currency,
                      fxRates
                    )}
                  </strong>
                </span>
              )}
            </div>
            <span>
              Drawings: {tickerDrawings.length} · Currency: {currency} · TZ: {getShortTimezoneLabel(timezone)}
            </span>
          </div>

          {/* Optional RSI Sub-Pane (Smooth Accordion Morph) */}
          <div className="qp-accordion" data-open={indicators.rsi ? "true" : "false"}>
            <div className="qp-accordion-inner">
              <div className="border-t qp-border px-3 py-2">
                <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                  <span className="qp-text-secondary font-medium">RSI (14)</span>
                  <span className={signal.rsi14 >= 70 ? "qp-bear" : signal.rsi14 <= 30 ? "qp-bull" : "qp-text"}>
                    {signal.rsi14.toFixed(1)}
                  </span>
                </div>
                <div className="h-24 w-full">
                  {indicators.rsi && (
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={chartData.filter((d) => !d.isForecast)} margin={{ top: 4, right: 14, left: 6, bottom: 0 }}>
                        <CartesianGrid stroke="var(--qp-chart-grid)" vertical={false} />
                        <YAxis
                          orientation="right"
                          domain={[0, 100]}
                          ticks={[30, 50, 70]}
                          tick={{ fill: "var(--qp-chart-axis)", fontSize: 10, fontFamily: "JetBrains Mono" }}
                          width={68}
                          axisLine={false}
                          tickLine={false}
                        />
                        <ReferenceLine y={70} stroke="var(--qp-bear)" strokeDasharray="3 3" strokeOpacity={0.5} />
                        <ReferenceLine y={30} stroke="var(--qp-bull)" strokeDasharray="3 3" strokeOpacity={0.5} />
                        <Line
                          type="monotone"
                          dataKey="rsi"
                          stroke="#38bdf8"
                          strokeWidth={1.6}
                          dot={false}
                          isAnimationActive={true}
                          animationDuration={220}
                          animationEasing="ease-out"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Optional MACD Sub-Pane (Smooth Accordion Morph) */}
          <div className="qp-accordion" data-open={indicators.macd ? "true" : "false"}>
            <div className="qp-accordion-inner">
              <div className="border-t qp-border px-3 py-2">
                <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                  <span className="qp-text-secondary font-medium">MACD (12, 26, 9)</span>
                  <span className={signal.macdValue >= signal.macdSignal ? "qp-bull" : "qp-bear"}>
                    {signal.macdValue.toFixed(2)} / Signal {signal.macdSignal.toFixed(2)}
                  </span>
                </div>
                <div className="h-24 w-full">
                  {indicators.macd && (
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={chartData.filter((d) => !d.isForecast)} margin={{ top: 4, right: 14, left: 6, bottom: 0 }}>
                        <CartesianGrid stroke="var(--qp-chart-grid)" vertical={false} />
                        <YAxis
                          orientation="right"
                          tick={{ fill: "var(--qp-chart-axis)", fontSize: 10, fontFamily: "JetBrains Mono" }}
                          width={68}
                          axisLine={false}
                          tickLine={false}
                        />
                        <ReferenceLine y={0} stroke="var(--qp-border-strong)" />
                        <Bar dataKey="macdHist" barSize={3} isAnimationActive={false}>
                          {chartData
                            .filter((d) => !d.isForecast)
                            .map((pt, i) => (
                              <Cell
                                key={`mh-${i}`}
                                fill={(pt.macdHist ?? 0) >= 0 ? "rgba(16,185,129,0.55)" : "rgba(239,68,68,0.55)"}
                              />
                            ))}
                        </Bar>
                        <Line
                          type="monotone"
                          dataKey="macd"
                          stroke="#3b82f6"
                          strokeWidth={1.4}
                          dot={false}
                          isAnimationActive={true}
                          animationDuration={220}
                          animationEasing="ease-out"
                        />
                        <Line
                          type="monotone"
                          dataKey="macdSignal"
                          stroke="#f59e0b"
                          strokeWidth={1.2}
                          dot={false}
                          isAnimationActive={true}
                          animationDuration={220}
                          animationEasing="ease-out"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
