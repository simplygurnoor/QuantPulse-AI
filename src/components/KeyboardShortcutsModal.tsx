import React from "react";
import { Keyboard, X } from "lucide-react";

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; description: string }>;
}> = [
  {
    title: "Navigation",
    items: [
      { keys: ["1"], description: "Switch to Discover / Home Feed" },
      { keys: ["2"], description: "Switch to Chart Terminal" },
      { keys: ["3"], description: "Switch to Side-by-Side Stock Compare" },
      { keys: ["4"], description: "Switch to Portfolio & Trade Ledger" },
      { keys: ["5"], description: "Switch to Community Trade Ideas" },
    ],
  },
  {
    title: "Search & Panels",
    items: [
      { keys: ["Ctrl", "K"], description: "Focus Ticker Search & AI Command Bar (Cmd+K on Mac)" },
      { keys: ["/"], description: "Quick-focus Search & AI Command Bar" },
      { keys: ["W"], description: "Toggle Watchlist Sidebar / Drawer" },
      { keys: ["Esc"], description: "Close active modal, drawer, or search dropdown" },
      { keys: ["?"], description: "Open or close this Keyboard Shortcuts Cheat Sheet" },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="qp-backdrop-enter fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 p-0 md:p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Cheat Sheet"
    >
      <div
        className="qp-responsive-modal w-full max-w-lg rounded-t-2xl md:rounded-xl border-t md:border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-2xl max-h-[88dvh] overflow-y-auto pb-safe md:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden flex justify-center -mt-2 mb-3">
          <span className="h-1 w-10 rounded-full bg-[var(--qp-border-strong)]" />
        </div>

        <div className="mb-5 flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Keyboard Shortcuts
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Disabled automatically while typing inside text fields
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="qp-tactile h-10 w-10 md:h-8 md:w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            aria-label="Close shortcuts modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <h3 className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                {group.title}
              </h3>
              <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
                {group.items.map((item) => (
                  <div
                    key={item.description}
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs"
                  >
                    <span className="text-[var(--text-secondary)]">{item.description}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k}>
                          {idx > 0 && <span className="text-[10px] text-[var(--text-muted)]">+</span>}
                          <kbd className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--text-primary)] shadow-xs">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="qp-tactile min-h-[44px] sm:min-h-0 rounded-lg bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-emerald-600 hover:text-white"
          >
            Done (Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
