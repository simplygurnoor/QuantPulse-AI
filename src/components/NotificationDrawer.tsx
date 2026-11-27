import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  CheckCheck,
  Newspaper,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { formatDateTimeInTz } from "../lib/localization";
import type { AppNotification } from "../types/market";
import { CompanyLogo } from "./CompanyLogo";

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
}

type CategoryFilter = "ALL" | "daily_brief" | "catalyst_alert" | "price_trigger";

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({ open, onClose }) => {
  const {
    notifications,
    unreadCount,
    markAllNotificationsRead,
    markNotificationRead,
    watchlist,
    selectStock,
    setActiveView,
    timezone,
    timeFormat,
  } = useApp();

  const [tickerFilter, setTickerFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");

  const availableTickers = useMemo(() => {
    const set = new Set<string>(watchlist);
    for (const n of notifications) {
      if (n.symbol) set.add(n.symbol);
    }
    return Array.from(set);
  }, [watchlist, notifications]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (tickerFilter !== "ALL" && n.symbol !== tickerFilter) return false;
      if (categoryFilter !== "ALL" && n.type !== categoryFilter) return false;
      return true;
    });
  }, [notifications, tickerFilter, categoryFilter]);

  if (!open) return null;

  const renderIcon = (type: AppNotification["type"]) => {
    switch (type) {
      case "daily_brief":
        return <Sparkles className="w-3.5 h-3.5 qp-bull shrink-0" />;
      case "catalyst_alert":
        return <Newspaper className="w-3.5 h-3.5 qp-blue shrink-0" />;
      case "price_trigger":
        return <TrendingUp className="w-3.5 h-3.5 qp-warn shrink-0" />;
      default:
        return <Bell className="w-3.5 h-3.5 qp-text-muted shrink-0" />;
    }
  };

  const renderTypeLabel = (type: AppNotification["type"]) => {
    switch (type) {
      case "daily_brief":
        return "Daily AI Brief";
      case "catalyst_alert":
        return "Catalyst News";
      case "price_trigger":
        return "Price Trigger";
      case "trade_update":
        return "Trade Fill";
      default:
        return "Update";
    }
  };

  return (
    <div
      className="qp-backdrop-enter fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Watchlist Notification Center"
      onClick={onClose}
    >
      <div
        className="qp-responsive-drawer w-full md:max-w-md max-h-[88dvh] md:max-h-none md:h-full rounded-t-2xl md:rounded-none border-t md:border-t-0 md:border-l qp-border-strong qp-surface shadow-2xl flex flex-col pb-safe md:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Bottom-Sheet Handle */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <span className="h-1 w-10 rounded-full bg-[var(--qp-border-strong)]" />
        </div>

        {/* Header */}
        <div className="px-4 py-3.5 border-b qp-border flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 qp-bull" />
              <h2 className="font-display font-bold text-sm qp-text">
                Watchlist Notification Center
              </h2>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 qp-bull font-mono text-[10px] font-bold">
                  {unreadCount} new
                </span>
              )}
            </div>
            <p className="text-[11px] qp-text-muted mt-0.5">
              Auto-subscribed to {watchlist.length} watchlisted stocks
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="h-7 px-2.5 rounded border qp-border qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-[11px] font-medium qp-bull inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="qp-tactile h-10 w-10 md:h-8 md:w-8 rounded-md flex items-center justify-center qp-text-muted hover:qp-text hover:bg-[var(--qp-surface-hover)]"
              aria-label="Close notification center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category & Ticker Filters */}
        <div className="px-4 py-2.5 border-b qp-border qp-surface-2 space-y-2">
          <div className="qp-scroll-snap flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: "ALL", label: "All Alerts" },
                { id: "daily_brief", label: "AI Briefs" },
                { id: "catalyst_alert", label: "Catalysts" },
                { id: "price_trigger", label: "Price Triggers" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`qp-tactile snap-start min-h-[38px] md:min-h-0 px-3 md:px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  categoryFilter === tab.id
                    ? "qp-surface qp-text border qp-border font-semibold"
                    : "qp-text-muted hover:qp-text"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="notif-ticker-filter" className="text-[11px] qp-text-muted">
              Filter by stock:
            </label>
            <select
              id="notif-ticker-filter"
              value={tickerFilter}
              onChange={(e) => setTickerFilter(e.target.value)}
              className="h-7 px-2 text-xs font-mono rounded border qp-border qp-surface qp-text"
            >
              <option value="ALL">All Watchlisted ({availableTickers.length})</option>
              {availableTickers.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--qp-border)]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Bell className="w-6 h-6 qp-text-muted mx-auto opacity-50" />
              <p className="text-xs font-medium qp-text-secondary">No notifications match this filter</p>
              <p className="text-[11px] qp-text-muted">
                Add any stock to your Watchlist to automatically receive Daily AI Prediction Briefs, catalyst headlines, and ±2% breakout alerts.
              </p>
            </div>
          ) : (
            filtered.map((n) => {
              const formattedTime =
                n.timestamp && !Number.isNaN(new Date(n.timestamp).getTime())
                  ? formatDateTimeInTz(n.timestamp, timezone, timeFormat, true)
                  : n.timestamp;

              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    markNotificationRead(n.id);
                    if (n.symbol) {
                      selectStock(n.symbol, true);
                    }
                    onClose();
                  }}
                  className={`w-full px-4 py-3.5 text-left hover:bg-[var(--qp-surface-hover)] transition-colors flex items-start gap-3 ${
                    n.read ? "opacity-70" : "bg-[var(--qp-surface-2)]/40"
                  }`}
                >
                  {n.symbol ? (
                    <CompanyLogo symbol={n.symbol} size="sm" />
                  ) : (
                    <div className="w-7 h-7 rounded-md border qp-border qp-surface-2 flex items-center justify-center shrink-0">
                      {renderIcon(n.type)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {!n.read && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        )}
                        <span className="text-[10px] font-mono uppercase tracking-wider qp-text-muted flex items-center gap-1">
                          {renderIcon(n.type)}
                          {renderTypeLabel(n.type)}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono qp-text-muted shrink-0">
                        {formattedTime}
                      </span>
                    </div>

                    <div className="text-xs font-semibold qp-text leading-snug">{n.title}</div>
                    <p className="text-xs qp-text-secondary leading-relaxed">{n.message}</p>

                    {n.symbol && (
                      <div className="pt-0.5 inline-flex items-center gap-1 text-[11px] font-medium qp-bull">
                        Open {n.symbol} Terminal <ArrowUpRight className="w-3 h-3" />
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t qp-border qp-surface-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setActiveView("profile");
              onClose();
            }}
            className="text-xs font-medium qp-text-secondary hover:qp-text"
          >
            Manage price triggers & alert channels →
          </button>
          <span className="text-[10px] font-mono qp-text-muted">Live sync</span>
        </div>
      </div>
    </div>
  );
};
