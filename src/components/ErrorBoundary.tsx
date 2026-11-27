import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error?.message || "An unexpected workspace error occurred.";
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string; path?: string };
      if (parsed.error) {
        readable = `Data sync error (${parsed.operationType || "operation"}): ${parsed.error}`;
      }
    } catch {
      // plain text error message
    }
    return { hasError: true, message: readable };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen qp-bg qp-text flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border qp-border-strong qp-surface p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 qp-warn shrink-0" />
              <h1 className="font-display font-bold text-base qp-text">Workspace Recovery</h1>
            </div>
            <p className="text-xs qp-text-secondary leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: "" });
                window.location.reload();
              }}
              className="h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2"
              style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload QuantPulse AI
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
