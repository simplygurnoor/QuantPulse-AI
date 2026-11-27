import React, { useEffect, useState } from "react";
import { Loader2, WifiOff } from "lucide-react";
import { AppProvider, useApp } from "./context/AppContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AuthGate } from "./components/AuthGate";
import { TopBar } from "./components/TopBar";
import { AICommandBar } from "./components/AICommandBar";
import { WatchlistSidebar } from "./components/WatchlistSidebar";
import { HomeFeedView } from "./components/HomeFeedView";
import { StockTerminal } from "./components/StockTerminal";
import { CompareView } from "./components/CompareView";
import { NewsView } from "./components/NewsView";
import { PortfolioView } from "./components/PortfolioView";
import { CommunityView } from "./components/CommunityView";
import { ProfileView } from "./components/ProfileView";
import { EditProfileModal } from "./components/EditProfileModal";
import { KeyboardShortcutsModal } from "./components/KeyboardShortcutsModal";
import { MobileBottomNav } from "./components/MobileBottomNav";
import type { AppView } from "./types/market";

const TABLET_TABS: Array<{ id: AppView; label: string }> = [
  { id: "home", label: "Market Feed" },
  { id: "terminal", label: "Stock Chart" },
  { id: "compare", label: "Compare" },
  { id: "news", label: "News" },
  { id: "portfolio", label: "Portfolio" },
  { id: "community", label: "Community" },
  { id: "profile", label: "Profile" },
];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable ||
    Boolean(target.closest("[contenteditable='true']"))
  );
}

const WorkspaceShell: React.FC = () => {
  const {
    authUser,
    authLoading,
    activeView,
    setActiveView,
    selectedSymbol,
    watchlistOpen,
    setWatchlistOpen,
    setEditProfileOpen,
    toastMessage,
    connectionStatus,
  } = useApp();

  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Global keyboard shortcuts (disabled automatically while typing in form controls)
  useEffect(() => {
    if (!authUser) return;

    const onOpenShortcuts = () => setShortcutsOpen(true);

    const onKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K / Cmd+K focuses Search & AI Command Bar anywhere
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("qp:focus-search"));
        return;
      }

      // Escape always closes active modals, drawers, and dropdowns
      if (e.key === "Escape") {
        setShortcutsOpen(false);
        setEditProfileOpen(false);
        window.dispatchEvent(new CustomEvent("qp:close-overlays"));
        return;
      }

      // Ignore single-key shortcuts while typing inside input/textarea/select
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "/") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("qp:focus-search"));
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "1") {
        setActiveView("home");
      } else if (e.key === "2") {
        setActiveView("terminal");
      } else if (e.key === "3") {
        setActiveView("compare");
      } else if (e.key === "4") {
        setActiveView("portfolio");
      } else if (e.key === "5") {
        setActiveView("community");
      } else if (e.key.toLowerCase() === "w") {
        setWatchlistOpen(!watchlistOpen);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("qp:open-shortcuts", onOpenShortcuts);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("qp:open-shortcuts", onOpenShortcuts);
    };
  }, [authUser, setActiveView, setEditProfileOpen, setWatchlistOpen, watchlistOpen]);

  if (authLoading) {
    return (
      <div className="min-h-dvh qp-bg qp-text flex items-center justify-center">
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

  const transitionKey = activeView === "terminal" ? `terminal-${selectedSymbol}` : activeView;

  return (
    <div className="min-h-dvh flex flex-col qp-bg qp-text max-w-full overflow-x-clip">
      <TopBar />

      {connectionStatus === "offline" && (
        <div
          role="status"
          className="border-b border-amber-500/25 bg-amber-500/8 px-4 py-1.5 text-xs text-amber-300 flex items-center justify-center gap-2"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            You are currently offline — displaying cached quotes, charts, and local portfolio data. Changes will resume syncing when reconnected.
          </span>
        </div>
      )}

      <AICommandBar />

      {/* Tablet-Only Compact Navigation Strip (768px - 1023px; mobile < 768px uses bottom nav bar) */}
      <div className="hidden md:flex lg:hidden border-b qp-border qp-surface px-4 py-2 items-center gap-1.5 overflow-x-auto qp-scroll-snap">
        {TABLET_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveView(tab.id)}
            className={`qp-tactile snap-start px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeView === tab.id
                ? "qp-surface-2 qp-text font-semibold border qp-border"
                : "qp-text-muted hover:qp-text"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Workspace Body (CSS Grid for buttery sidebar collapse/expand) */}
      <div
        className="flex-1 qp-workspace-grid min-w-0 max-w-full"
        data-sidebar-open={watchlistOpen ? "true" : "false"}
      >
        <WatchlistSidebar />

        <main className="flex-1 min-w-0 max-w-full flex flex-col justify-between pb-24 md:pb-0">
          <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 min-w-0">
            <div key={transitionKey} className="qp-view-enter min-w-0">
              {activeView === "home" && <HomeFeedView />}
              {activeView === "terminal" && <StockTerminal />}
              {activeView === "compare" && <CompareView />}
              {activeView === "news" && <NewsView />}
              {activeView === "portfolio" && <PortfolioView />}
              {activeView === "community" && <CommunityView />}
              {activeView === "profile" && <ProfileView />}
            </div>
          </div>

          {/* Understated Academic & Legal Disclaimer Footer */}
          <footer className="mt-10 border-t qp-border qp-surface px-4 sm:px-6 lg:px-10 py-5">
            <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] qp-text-muted">
              <span>© {new Date().getFullYear()} QuantPulse AI</span>
              <p className="sm:text-right leading-relaxed">
                For educational &amp; analytical purposes only — not financial advice.
              </p>
            </div>
          </footer>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (< 768px only) */}
      <MobileBottomNav />

      {/* Global Edit Profile & Avatar Modal */}
      <EditProfileModal />

      {/* Keyboard Shortcuts Cheat Sheet Modal (?) */}
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* Subtle Action Toast (pointer-events-none so it never blocks clicks underneath) */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="qp-modal-enter pointer-events-none fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-lg border qp-border-strong qp-surface shadow-2xl text-xs font-medium qp-text"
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
