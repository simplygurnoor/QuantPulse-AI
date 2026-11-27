import React, { useMemo, useState } from "react";
import {
  Award,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FolderOpen,
  Globe,
  LogOut,
  SlidersHorizontal,
  Trash2,
  UserCog,
  XCircle,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { convertAmount, formatMoney } from "../lib/currency";
import { exportAccountBackupJson, exportPortfolioAndTradesCsv } from "../lib/exportData";
import {
  formatDateInTz,
  getShortTimezoneLabel,
  TIMEZONE_OPTIONS,
  type TimeFormatMode,
} from "../lib/localization";
import type { CurrencyCode, RiskTolerance } from "../types/market";
import { CompanyLogo } from "./CompanyLogo";

const RISK_LEVELS: RiskTolerance[] = ["Conservative", "Moderate", "Aggressive"];

export const ProfileView: React.FC = () => {
  const {
    profile,
    authUser,
    signOutUser,
    updateProfile,
    setEditProfileOpen,
    portfolio,
    trades,
    watchlist,
    savedLayouts,
    applyLayout,
    deleteLayout,
    auditLog,
    priceAlerts,
    togglePriceAlert,
    removePriceAlert,
    currency,
    setCurrency,
    fxRates,
    timezone,
    setTimezone,
    timeFormat,
    setTimeFormat,
    detectedTimezone,
    selectStock,
    getStockMeta,
    showToast,
  } = useApp();

  const [copiedUid, setCopiedUid] = useState(false);

  const realStats = useMemo(() => {
    let invested = 0;
    let value = 0;
    for (const h of portfolio) {
      const meta = getStockMeta(h.symbol);
      invested += convertAmount(h.avgBuyPriceNative * h.shares, meta.nativeCurrency, currency, fxRates);
      value += convertAmount(meta.basePrice * h.shares, meta.nativeCurrency, currency, fxRates);
    }
    const resolved = auditLog.filter((a) => a.status === "Hit" || a.status === "Recalibrated");
    const hits = resolved.filter((a) => a.status === "Hit").length;
    const hitRate = resolved.length ? `${((hits / resolved.length) * 100).toFixed(1)}%` : "—";
    return {
      invested,
      pnl: value - invested,
      totalTrades: trades.length,
      loggedForecasts: auditLog.length,
      hitRate,
    };
  }, [portfolio, trades, auditLog, getStockMeta, currency, fxRates]);

  const handleCopyUid = () => {
    navigator.clipboard?.writeText(profile.uid).catch(() => {});
    setCopiedUid(true);
    showToast(`Copied Unique ID ${profile.uid}`);
    setTimeout(() => setCopiedUid(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Profile Identity Header with Permanent Copyable Unique ID & Edit Profile Action */}
      <section className="rounded-lg border qp-border qp-surface p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <img
              src={profile.avatar}
              alt={profile.name}
              referrerPolicy="no-referrer"
              className="w-18 h-18 rounded-full object-cover border-2 border-[var(--qp-accent)] bg-[var(--qp-surface-2)] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display font-bold text-xl sm:text-2xl tracking-tight qp-text">
                  {profile.name}
                </h1>
                <button
                  type="button"
                  onClick={handleCopyUid}
                  title="Copy permanent Unique User ID"
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border qp-border qp-surface-2 hover:border-[var(--qp-accent)] font-mono text-xs qp-text transition-colors"
                >
                  <span>{profile.uid}</span>
                  {copiedUid ? (
                    <Check className="w-3 h-3 qp-bull" />
                  ) : (
                    <Copy className="w-3 h-3 qp-text-muted" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs qp-text-muted mt-1">
                <span className="font-mono">{profile.handle}</span>
                <span aria-hidden="true">·</span>
                <span>{profile.email}</span>
                <span aria-hidden="true">·</span>
                <span className="qp-bull font-medium">{profile.primaryInvestorStyle}</span>
                <span aria-hidden="true">·</span>
                <span>{profile.riskTolerance} Risk</span>
              </div>

              {profile.bio && (
                <p className="text-xs sm:text-sm qp-text-secondary mt-2 max-w-2xl leading-relaxed">
                  {profile.bio}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 mt-2 text-xs qp-text-muted">
                <Award className="w-3.5 h-3.5 qp-warn shrink-0" />
                {profile.investorStyles.map((st, idx) => (
                  <React.Fragment key={st}>
                    <span>{st}</span>
                    {idx < profile.investorStyles.length - 1 && <span aria-hidden="true">·</span>}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-4 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditProfileOpen(true)}
                className="h-9 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
              >
                <UserCog className="w-4 h-4" />
                Edit Profile & Avatar
              </button>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="h-9 px-3.5 rounded-lg border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-bear flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Log Out
              </button>
            </div>

            {/* Real Zero-State / User-Tracked Stats */}
            <div className="grid grid-cols-3 gap-5 font-mono text-left lg:text-right">
              <div>
                <div className="font-sans text-[11px] qp-text-muted">Realized/Open P&L</div>
                <div
                  className={`text-base font-bold mt-0.5 ${
                    realStats.pnl > 0 ? "qp-bull" : realStats.pnl < 0 ? "qp-bear" : "qp-text"
                  }`}
                >
                  {formatMoney(realStats.pnl, currency, currency, fxRates, {
                    showSign: realStats.pnl !== 0,
                  })}
                </div>
              </div>
              <div>
                <div className="font-sans text-[11px] qp-text-muted">Active Trades</div>
                <div className="text-base font-bold qp-text mt-0.5">{realStats.totalTrades}</div>
              </div>
              <div>
                <div className="font-sans text-[11px] qp-text-muted">Forecasts Logged</div>
                <div className="text-base font-bold qp-text mt-0.5">
                  {realStats.loggedForecasts}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Regional Localization & Data Backup Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 rounded-lg border qp-border qp-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b qp-border">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 qp-bull" />
              <div>
                <h2 className="font-display font-bold text-base qp-text">
                  Regional Localization (Timezone & Currency)
                </h2>
                <p className="text-xs qp-text-muted">
                  Auto-detected system region: <span className="font-mono qp-text-secondary">{detectedTimezone}</span> · Override anytime.
                </p>
              </div>
            </div>
            <span className="font-mono text-[11px] qp-bull">
              Active: {getShortTimezoneLabel(timezone)} · {currency}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Display Timezone
              </label>
              <select
                value={timezone}
                onChange={(e) => {
                  setTimezone(e.target.value);
                  showToast(`Timezone updated to ${e.target.value}`);
                }}
                className="w-full h-9 px-2.5 text-xs rounded-md border qp-border qp-surface-2 qp-text"
              >
                {!TIMEZONE_OPTIONS.some((t) => t.id === detectedTimezone) && (
                  <option value={detectedTimezone}>Auto-Detected ({detectedTimezone})</option>
                )}
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Preferred Currency
              </label>
              <select
                value={currency}
                onChange={(e) => {
                  setCurrency(e.target.value as CurrencyCode);
                  showToast(`Display currency set to ${e.target.value}`);
                }}
                className="w-full h-9 px-2.5 text-xs font-mono rounded-md border qp-border qp-surface-2 qp-text"
              >
                <option value="USD">USD ($) — US Dollar</option>
                <option value="INR">INR (₹) — Indian Rupee</option>
                <option value="EUR">EUR (€) — Euro</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Clock Format
              </label>
              <div className="grid grid-cols-2 gap-1 p-0.5 h-9 rounded-md border qp-border qp-surface-2">
                {(["12h", "24h"] as TimeFormatMode[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setTimeFormat(fmt)}
                    className={`rounded text-xs font-mono font-medium transition-colors ${
                      timeFormat === fmt ? "qp-surface qp-text border qp-border" : "qp-text-muted hover:qp-text"
                    }`}
                  >
                    {fmt === "12h" ? "12-Hour" : "24-Hour"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="xl:col-span-5 rounded-lg border qp-border qp-surface p-5 flex flex-col justify-between gap-4">
          <div className="pb-3 border-b qp-border">
            <h2 className="font-display font-bold text-base qp-text">
              Account Backup & Data Export
            </h2>
            <p className="text-xs qp-text-muted mt-0.5">
              Download your isolated holdings, trade ledger, and preferences anytime ({authUser?.provider === "firebase-google" ? "Cloud Synced" : "Local Isolated Store"}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                exportPortfolioAndTradesCsv(profile, portfolio, trades);
                showToast("Exported portfolio & trade ledger CSV");
              }}
              className="flex-1 h-9 px-3.5 rounded-lg border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-semibold qp-text inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 qp-bull" />
              Export Trades CSV
            </button>
            <button
              type="button"
              onClick={() => {
                exportAccountBackupJson({
                  exportedAt: new Date().toISOString(),
                  profile,
                  currency,
                  timezone,
                  watchlist,
                  portfolio,
                  trades,
                  priceAlerts,
                  savedLayouts,
                });
                showToast("Downloaded full JSON account backup");
              }}
              className="flex-1 h-9 px-3.5 rounded-lg border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-semibold qp-text inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5 qp-blue" />
              Backup Account JSON
            </button>
          </div>
        </section>
      </div>

      {/* Model Calibration & Saved Workspaces */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-6 rounded-lg border qp-border qp-surface p-5 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b qp-border">
            <SlidersHorizontal className="w-4 h-4 qp-bull" />
            <div>
              <h2 className="font-display font-bold text-base qp-text">
                Conviction Engine Calibration & Risk Mandate
              </h2>
              <p className="text-xs qp-text-muted">
                Tune risk tolerance and factor weights to adjust price targets dynamically.
              </p>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium qp-text-secondary mb-2">Risk Tolerance</div>
            <div className="grid grid-cols-3 gap-2">
              {RISK_LEVELS.map((lvl) => {
                const active = profile.riskTolerance === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => updateProfile({ riskTolerance: lvl })}
                    className={`py-2 px-3 rounded-md border text-xs font-medium transition-colors ${
                      active
                        ? "border-[var(--qp-accent)] qp-surface-2 qp-text font-semibold"
                        : "qp-border qp-text-muted hover:qp-text"
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t qp-border">
            <div className="text-xs font-medium qp-text-secondary">
              Multi-Factor Weighting Controls
            </div>
            {(
              [
                { key: "momentum", label: "Momentum Breakout (RSI & MACD)" },
                { key: "volume", label: "Volume Surge Confirmation" },
                { key: "trend", label: "Institutional Trend (50/200 EMA)" },
                { key: "news", label: "Live News Catalyst Weighting" },
              ] as const
            ).map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="qp-text-secondary">{item.label}</span>
                  <span className="font-mono font-semibold qp-text">
                    {profile.weights[item.key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={profile.weights[item.key]}
                  onChange={(e) =>
                    updateProfile({
                      weights: { ...profile.weights, [item.key]: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>
            ))}
          </div>
        </section>

        {/* Right Column: Saved Chart Layouts + Alert Rules & Preferences */}
        <div className="xl:col-span-6 space-y-5">
          <section className="rounded-lg border qp-border qp-surface p-5 space-y-3">
            <div className="flex items-center gap-2 pb-2.5 border-b qp-border">
              <FolderOpen className="w-4 h-4 qp-blue" />
              <h2 className="font-display font-bold text-base qp-text">
                Saved Chart Layouts ({savedLayouts.length})
              </h2>
            </div>

            <div className="divide-y divide-[var(--qp-border)]">
              {savedLayouts.map((lay) => (
                <div key={lay.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold qp-text truncate">{lay.name}</div>
                    <div className="text-[11px] font-mono qp-text-muted">
                      {lay.symbol} · {lay.timeframe} · Forecast {lay.forecastHorizon} ·{" "}
                      {lay.chartStyle === "candles" ? "Candles" : "Area"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => applyLayout(lay)}
                      className="px-2.5 py-1 rounded border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs font-medium qp-text"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteLayout(lay.id)}
                      className="p-1.5 rounded qp-text-muted hover:qp-bear"
                      aria-label={`Delete layout ${lay.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {savedLayouts.length === 0 && (
                <div className="py-4 text-xs qp-text-muted">
                  Use "Save Layout" inside any Stock Terminal chart bar to store custom workspaces.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-lg border qp-border qp-surface p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2.5 border-b qp-border">
              <Bell className="w-4 h-4 qp-warn" />
              <h2 className="font-display font-bold text-base qp-text">
                Push Alerts & Price Triggers
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {(
                [
                  { key: "dailyBriefs", label: "Daily Watchlist AI Briefs" },
                  { key: "priceTriggers", label: "Price & ±2% Trigger Crossovers" },
                  { key: "catalystAlerts", label: "Breaking News Catalysts" },
                  { key: "tradeUpdates", label: "Trade & Paper-Trade Updates" },
                ] as const
              ).map((pref) => (
                <label
                  key={pref.key}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-md border qp-border qp-surface-2 cursor-pointer"
                >
                  <span className="qp-text-secondary">{pref.label}</span>
                  <input
                    type="checkbox"
                    checked={profile.alertPreferences[pref.key]}
                    onChange={(e) =>
                      updateProfile({
                        alertPreferences: {
                          ...profile.alertPreferences,
                          [pref.key]: e.target.checked,
                        },
                      })
                    }
                    className="accent-emerald-500 w-4 h-4"
                  />
                </label>
              ))}
            </div>

            <div className="pt-2 border-t qp-border divide-y divide-[var(--qp-border)]">
              {priceAlerts.length === 0 ? (
                <div className="py-3 text-xs qp-text-muted">
                  No price triggers armed yet. Open any stock terminal and click "Set Alert" to add one.
                </div>
              ) : (
                priceAlerts.map((rule) => {
                  const meta = getStockMeta(rule.symbol);
                  return (
                    <div key={rule.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CompanyLogo symbol={rule.symbol} size="sm" />
                        <div>
                          <span className="font-mono font-semibold qp-text">{rule.symbol}</span>{" "}
                          <span className="qp-text-muted">crosses {rule.condition}</span>{" "}
                          <span className="font-mono font-semibold qp-bull">
                            {formatMoney(rule.targetPriceNative, meta.nativeCurrency, currency, fxRates)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => togglePriceAlert(rule.id)}
                          className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                            rule.active
                              ? "border-[var(--qp-accent)] qp-bull"
                              : "qp-border qp-text-muted"
                          }`}
                        >
                          {rule.active ? "Armed" : "Paused"}
                        </button>
                        <button
                          type="button"
                          onClick={() => removePriceAlert(rule.id)}
                          className="p-1 qp-text-muted hover:qp-bear"
                          aria-label="Remove alert"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Personal Prediction Audit Table (Zero-State until user logs real forecasts) */}
      <section className="rounded-lg border qp-border qp-surface overflow-hidden">
        <div className="px-4 py-3 border-b qp-border flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-sm qp-text">
              Prediction Audit Log ({auditLog.length})
            </h2>
            <p className="text-xs qp-text-muted">
              Track forecasts you explicitly log from any Stock Terminal against live market performance.
            </p>
          </div>
          <span className="font-mono text-xs qp-text-muted">Hit Rate: {realStats.hitRate}</span>
        </div>

        {auditLog.length === 0 ? (
          <div className="p-8 text-center text-xs qp-text-muted">
            No forecasts logged yet. Open any stock from the Market Feed and click "Log Forecast to Audit" to start building your verified track record.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b qp-border text-[11px] qp-text-muted">
                  <th className="py-2.5 px-4 font-medium">Logged Date</th>
                  <th className="py-2.5 px-3 font-medium">Ticker</th>
                  <th className="py-2.5 px-3 font-medium">Horizon & Rating</th>
                  <th className="py-2.5 px-3 font-medium text-right">Entry Price</th>
                  <th className="py-2.5 px-3 font-medium text-right">Predicted Target</th>
                  <th className="py-2.5 px-3 font-medium text-right">Live Price</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--qp-border)] text-xs">
                {auditLog.map((row) => {
                  const meta = getStockMeta(row.symbol);
                  const liveActual = row.status === "Tracking" ? meta.basePrice : row.actualPriceNative;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => selectStock(row.symbol, true)}
                      className="hover:bg-[var(--qp-surface-2)] cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono qp-text-muted">
                        {formatDateInTz(row.timestamp, timezone, true)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold qp-text">{row.symbol}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-mono qp-text-muted mr-1.5">{row.horizon}</span>
                        <span
                          className={`font-semibold ${
                            row.rating.includes("Buy") || row.rating.includes("Accumulate")
                              ? "qp-bull"
                              : "qp-bear"
                          }`}
                        >
                          {row.rating}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono qp-text-secondary text-right">
                        {formatMoney(row.entryPriceNative, meta.nativeCurrency, currency, fxRates)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold qp-text text-right">
                        {formatMoney(row.predictedPriceNative, meta.nativeCurrency, currency, fxRates)}
                      </td>
                      <td className="py-2.5 px-3 font-mono qp-text text-right">
                        {formatMoney(liveActual, meta.nativeCurrency, currency, fxRates)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {row.status === "Hit" ? (
                          <span className="inline-flex items-center gap-1 font-semibold qp-bull">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Hit
                          </span>
                        ) : row.status === "Recalibrated" ? (
                          <span className="inline-flex items-center gap-1 font-semibold qp-warn">
                            <XCircle className="w-3.5 h-3.5" /> Recalibrated
                          </span>
                        ) : (
                          <span className="qp-text-muted font-medium">Tracking</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
