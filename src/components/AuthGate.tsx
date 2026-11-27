import React, { useState } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  Globe,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  TrendingUp,
  User,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { getShortTimezoneLabel } from "../lib/localization";

export const AuthGate: React.FC = () => {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, resetPassword, timezone, currency } = useApp();

  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState<string | null>(null);

  const tzShort = getShortTimezoneLabel(timezone);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetSent(null);
    setSubmitting(true);
    try {
      if (mode === "reset") {
        const res = await resetPassword(email);
        if (!res.ok) {
          setError(res.error);
        } else {
          setResetSent(`Password reset link sent to ${email.trim().toLowerCase()}. Check your inbox and spam folder.`);
        }
        return;
      }
      const res =
        mode === "signup"
          ? await signUpWithEmail(email, password, name)
          : await signInWithEmail(email, password);
      if (!res.ok) {
        setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleClick = async () => {
    setError(null);
    setResetSent(null);
    setGoogleLoading(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setError(res.error);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-dvh qp-bg qp-text flex flex-col lg:flex-row">
      {/* Left Institutional Brand Showcase */}
      <div className="lg:w-[54%] p-6 sm:p-12 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r qp-border relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full opacity-15 blur-3xl"
          style={{ background: "radial-gradient(circle, var(--qp-accent) 0%, transparent 70%)" }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="font-display font-bold text-lg tracking-tight qp-text flex items-center gap-2.5">
            <span
              className="w-3 h-3 rounded-xs shrink-0"
              style={{ backgroundColor: "var(--qp-accent)" }}
              aria-hidden="true"
            />
            QuantPulse AI
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] qp-text-muted">
            <Globe className="w-3.5 h-3.5 qp-bull" />
            <span className="truncate max-w-[180px] sm:max-w-none">
              {timezone} ({tzShort}) · {currency}
            </span>
          </div>
        </div>

        <div className="relative z-10 my-10 lg:my-0 max-w-xl space-y-6">
          <div className="space-y-3">
            <div className="font-mono text-xs qp-bull tracking-wide uppercase">
              Institutional Multi-Market Equity Terminal
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl tracking-tight leading-[1.08] qp-text">
              Real-time conviction analytics, isolated to your portfolio.
            </h1>
            <p className="text-sm sm:text-base qp-text-secondary leading-relaxed">
              Sign in to access your private multi-stock discovery feed, live exchange hours and intraday updates, automated watchlist briefs, and real zero-state paper trading.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="rounded-lg border qp-border qp-surface p-5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold qp-text">
                <Activity className="w-4 h-4 qp-bull" />
                Live Exchange Synchronization
              </div>
              <p className="text-xs qp-text-muted leading-relaxed">
                Tracks NSE/BSE & NYSE/NASDAQ sessions in your local timezone ({tzShort}) with live intraday ticks.
              </p>
            </div>
            <div className="rounded-lg border qp-border qp-surface p-5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold qp-text">
                <Bell className="w-4 h-4 qp-warn" />
                Automated Watchlist Briefs
              </div>
              <p className="text-xs qp-text-muted leading-relaxed">
                Daily AI target briefs, breaking catalyst headlines, and ±2% breakout triggers for every watched ticker.
              </p>
            </div>
            <div className="rounded-lg border qp-border qp-surface p-5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold qp-text">
                <TrendingUp className="w-4 h-4 qp-blue" />
                Zero-State Real P&L Ledger
              </div>
              <p className="text-xs qp-text-muted leading-relaxed">
                Every account begins at 0.00 invested with full CSV/JSON portfolio backup and isolated trade logs.
              </p>
            </div>
            <div className="rounded-lg border qp-border qp-surface p-5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold qp-text">
                <ShieldCheck className="w-4 h-4 qp-bull" />
                Account-Scoped Security
              </div>
              <p className="text-xs qp-text-muted leading-relaxed">
                Permanent Unique User ID (QP-XXXXXX), Cloud Firestore sync across devices, and encrypted local fallback storage.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-[11px] qp-text-muted">
          For educational &amp; analytical purposes only — not financial advice.
        </div>
      </div>

      {/* Right Authentication Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-xl border qp-border-strong qp-surface p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="space-y-1">
            <h2 className="font-display font-bold text-xl qp-text">
              {mode === "signin"
                ? "Sign in to QuantPulse AI"
                : mode === "signup"
                ? "Create your investor account"
                : "Reset your password"}
            </h2>
            <p className="text-xs qp-text-muted">
              {mode === "signin"
                ? "Access your isolated watchlist, real trade ledger, and personalized AI alerts."
                : mode === "signup"
                ? "Start fresh with a permanent Unique User ID and $0.00 zero-state portfolio."
                : "Enter your account email and we will send you a secure Firebase password reset link."}
            </p>
          </div>

          {/* Segmented Mode Switcher */}
          {mode !== "reset" && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border qp-border qp-surface-2">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                  setResetSent(null);
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === "signin" ? "qp-surface qp-text border qp-border" : "qp-text-muted hover:qp-text"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError(null);
                  setResetSent(null);
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  mode === "signup" ? "qp-surface qp-text border qp-border" : "qp-text-muted hover:qp-text"
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Primary Google Sign-In via Firebase Auth */}
          {mode !== "reset" && (
            <>
              <button
                type="button"
                onClick={handleGoogleClick}
                disabled={googleLoading || submitting}
                className="w-full h-10 px-4 rounded-lg border qp-border-strong qp-surface-2 hover:bg-[var(--qp-surface-hover)] text-xs sm:text-sm font-semibold qp-text flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
              >
                {googleLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                )}
                Continue with Google
              </button>

              <div className="relative flex items-center justify-center">
                <div className="w-full border-t qp-border" />
                <span className="px-3 text-[11px] qp-text-muted qp-surface shrink-0">
                  or continue with email
                </span>
                <div className="w-full border-t qp-border" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "signup" && (
              <div>
                <label className="block text-xs font-medium qp-text-secondary mb-1">
                  Display Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 qp-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Aarav Sharma"
                    className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border qp-border qp-surface-2 qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium qp-text-secondary mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 qp-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  maxLength={120}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@domain.com"
                  className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border qp-border qp-surface-2 qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)]"
                />
              </div>
            </div>

            {mode !== "reset" && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium qp-text-secondary">
                    Password
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("reset");
                        setError(null);
                        setResetSent(null);
                      }}
                      className="text-[11px] font-medium qp-bull hover:underline"
                    >
                      Forgot / Reset Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 qp-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border qp-border qp-surface-2 qp-text placeholder:text-[var(--qp-text-muted)] focus:outline-none focus:border-[var(--qp-accent)]"
                  />
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs qp-bear leading-snug"
              >
                {error}
              </div>
            )}

            {resetSent && (
              <div
                role="status"
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs qp-bull leading-snug"
              >
                {resetSent}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="w-full h-10 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-opacity disabled:opacity-50"
              style={{ backgroundColor: "var(--qp-accent)", color: "var(--qp-accent-contrast)" }}
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  {mode === "signin"
                    ? "Sign In to Terminal"
                    : mode === "signup"
                    ? "Create Account & Launch"
                    : "Send Password Reset Link"}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {mode === "reset" && (
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError(null);
                  setResetSent(null);
                }}
                className="w-full py-2 text-xs font-medium qp-text-muted hover:qp-text transition-colors"
              >
                ← Back to Sign In
              </button>
            )}
          </form>

          <p className="text-[11px] qp-text-muted text-center leading-relaxed">
            Each account maintains an isolated watchlist, trade ledger, and alert stream. No default or pre-logged-in demo profiles are active.
          </p>
        </div>
      </div>
    </div>
  );
};
