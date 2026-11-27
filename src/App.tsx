import React from "react";
import { Loader2, WifiOff } from "lucide-react";
import { AppProvider, useApp } from "./context/AppContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AuthGate } from "./components/AuthGate";
import { TopBar } from "./components/TopBar";
import { AICommandBar } from "./components/AICommandBar";
import { WatchlistSidebar } from "./components/WatchlistSidebar";
import { HomeFeedView } from "./components/HomeFeedView";
import { StockTerminal } from "./components/StockTerminal";
import { NewsView } from "./components/NewsView";
import { PortfolioView } from "./components/PortfolioView";
import { CommunityView } from "./components/CommunityView";
import { ProfileView } from "./components/ProfileView";
import { EditProfileModal } from "./components/EditProfileModal";
import type { AppView } from "./types/market";

const MOBILE_TABS: Array<{ id: AppView; label: string }> = [
  { id: "home", label: "Market Feed" },
  { id: "terminal", label: "Stock Chart" },
  { id: "news", label: "News" },
  { id: "portfolio", label: "Portfolio" },
  { id: "community", label: "Community" },
  { id: "profile", label: "Profile" },
];

const WorkspaceShell: React.FC = () => {
  const { authUser, authLoading, activeView, setActiveView, toastMessage, connectionStatus } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-screen qp-bg qp-text flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-xs qp-text-muted">
          <Loader2 className="w-6 h-6 animate-spin qp-bull" />
          <span className="font-mono">Initializing QuantPulse AI session...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <AuthGate />;
  }

  return (
    <div className="min-h-screen flex flex-col qp-bg qp-text">
      <TopBar />

      {connectionStatus === "offline" && (
        <div
          role="status"
          className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs text-amber-300 flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            You are currently offline — displaying cached quotes, charts, and local portfolio data. Changes will resume syncing when reconnected.
          </span>
        </div>
      )}

      <AICommandBar />

      {/* Mobile / Tablet Compact Navigation Strip */}
      <div className="lg:hidden border-b qp-border qp-surface px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto">
        {MOBILE_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveView(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
              activeView === tab.id
                ? "qp-surface-2 qp-text font-semibold border qp-border"
                : "qp-text-muted hover:qp-text"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Workspace Body */}
      <div className="flex-1 flex min-w-0">
        <WatchlistSidebar />

        <main className="flex-1 min-w-0 flex flex-col justify-between">
          <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
            {activeView === "home" && <HomeFeedView />}
            {activeView === "terminal" && <StockTerminal />}
            {activeView === "news" && <NewsView />}
            {activeView === "portfolio" && <PortfolioView />}
            {activeView === "community" && <CommunityView />}
            {activeView === "profile" && <ProfileView />}
          </div>

          {/* Subtle Financial Disclaimer Footer */}
          <footer className="mt-8 border-t qp-border qp-surface px-4 sm:px-6 py-4">
            <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] qp-text-muted">
              <span>© {new Date().getFullYear()} QuantPulse AI Financial Analytics</span>
              <p className="sm:text-right max-w-2xl leading-relaxed">
                Market forecasts, technical conviction scores, and news sentiment models are probabilistic analytics provided strictly for informational and research purposes and do not constitute investment, financial, or trading advice.
              </p>
            </div>
          </footer>
        </main>
      </div>

      {/* Global Edit Profile & Avatar Modal */}
      <EditProfileModal />

      {/* Subtle Action Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg border qp-border-strong qp-surface shadow-2xl text-xs font-medium qp-text"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <WorkspaceShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
