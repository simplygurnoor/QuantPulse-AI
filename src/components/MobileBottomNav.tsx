import React from "react";
import { Briefcase, Compass, GitCompareArrows, LineChart, User } from "lucide-react";
import { useApp } from "../context/AppContext";
import type { AppView } from "../types/market";

const MOBILE_TABS: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
  { id: "home", label: "Home", icon: <Compass className="h-5 w-5" /> },
  { id: "terminal", label: "Charts", icon: <LineChart className="h-5 w-5" /> },
  { id: "compare", label: "Compare", icon: <GitCompareArrows className="h-5 w-5" /> },
  { id: "portfolio", label: "Portfolio", icon: <Briefcase className="h-5 w-5" /> },
  { id: "profile", label: "Profile", icon: <User className="h-5 w-5" /> },
];

export const MobileBottomNav: React.FC = () => {
  const { activeView, setActiveView } = useApp();

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-safe md:hidden"
    >
      <div className="grid h-16 grid-cols-5 items-center px-1">
        {MOBILE_TABS.map((tab) => {
          const isActive =
            activeView === tab.id ||
            (tab.id === "profile" && (activeView === "community" || activeView === "news"));
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveView(tab.id);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`qp-tactile flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-semibold ${
                isActive
                  ? "text-emerald-400"
                  : "text-[var(--text-muted)] active:text-[var(--text-primary)]"
              }`}
            >
              <span
                className={`flex h-7 w-10 items-center justify-center rounded-lg transition ${
                  isActive ? "bg-emerald-500/15 text-emerald-400" : ""
                }`}
              >
                {tab.icon}
              </span>
              <span className="leading-none">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
