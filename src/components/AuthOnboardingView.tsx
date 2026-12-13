import React, { useState } from "react";
import type { CurrencyCode, RiskTolerance, ThemeMode, UserProfile } from "../types/investment";

export interface AuthSuccessPayload {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    tier: string;
    riskTolerance: RiskTolerance;
    marketFocus: "Both" | "NSE" | "NASDAQ";
    currency: CurrencyCode;
    theme: ThemeMode;
    fxRate: number;
  };
}

interface AuthOnboardingViewProps {
  initialProfile: UserProfile;
  initialCurrency: CurrencyCode;
  onAuthSuccess: (payload: AuthSuccessPayload) => void;
}

export const AuthOnboardingView: React.FC<AuthOnboardingViewProps> = ({
  initialProfile,
  initialCurrency,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [step, setStep] = useState<1 | 2>(1);

  const [name, setName] = useState("");
  const [email, setEmail] = useState(initialProfile.email || "");
  const [password, setPassword] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [riskTolerance, setRiskTolerance] = useState<RiskTolerance>(
    initialProfile.riskTolerance || "Moderate"
  );
  const [marketFocus, setMarketFocus] = useState<"Both" | "NSE" | "NASDAQ">(
    initialProfile.marketFocus || "Both"
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleStepOneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (mode === "signup" && name.trim().length < 2) {
      setError("Enter your full name to create an account.");
      return;
    }

    if (mode === "signup") {
      setStep(2);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Sign in failed.");
      }
      onAuthSuccess(data as AuthSuccessPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          currency,
          riskTolerance,
          marketFocus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Registration failed.");
      }
      onAuthSuccess(data as AuthSuccessPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create account.");
      setStep(1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to open demo workspace.");
      }
      onAuthSuccess(data as AuthSuccessPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open demo workspace.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background flex items-center justify-center p-gutter-lg lg:p-section">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-stretch">
        {/* Left Brand & Platform Summary */}
        <section className="lg:col-span-6 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl lg:p-section flex flex-col justify-between gap-gutter-xl">
          <div className="flex flex-col gap-gutter-lg">
            <div className="flex items-center gap-gutter-sm">
              <div className="w-9 h-9 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  insights
                </span>
              </div>
              <div>
                <p className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  FinSight AI
                </p>
                <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Intelligence
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm pt-gutter-md">
              <h1 className="font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface text-balance">
                Multi-Market Portfolio Intelligence for NSE &amp; NASDAQ
              </h1>
              <p className="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Monitor cross-border holdings in INR and USD, inspect risk-adjusted performance, and query AI portfolio diagnostics grounded in your live positions.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-lg border-t border-light-outline-variant dark:border-dark-outline-variant">
            <div className="p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              <p className="font-label text-label-md text-light-primary dark:text-dark-primary">
                Dual-Currency Ledger
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                Instant INR ₹ and USD $ valuation across Indian and US equities.
              </p>
            </div>
            <div className="p-gutter-md rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
              <p className="font-label text-label-md text-light-secondary dark:text-dark-secondary">
                Quantitative Risk Engine
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                Portfolio beta, Sharpe ratio, VaR, correlation matrix, and stress testing.
              </p>
            </div>
          </div>
        </section>

        {/* Right Authentication & Onboarding Card */}
        <section className="lg:col-span-6 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl lg:p-section flex flex-col justify-between gap-gutter-lg">
          {step === 1 ? (
            <>
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between gap-gutter-md">
                  <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                    {mode === "signin" ? "Sign In to Workspace" : "Create Investor Account"}
                  </h2>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {mode === "signup" ? "Step 1 / 2" : "JWT Auth"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setError("");
                    }}
                    className={`py-gutter-sm rounded-sm font-label text-label-lg cursor-pointer transition-colors ${
                      mode === "signin"
                        ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setError("");
                    }}
                    className={`py-gutter-sm rounded-sm font-label text-label-lg cursor-pointer transition-colors ${
                      mode === "signup"
                        ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleStepOneSubmit} className="flex flex-col gap-gutter-md mt-1">
                  {mode === "signup" && (
                    <div className="flex flex-col gap-gutter-xs">
                      <label
                        htmlFor="auth-name"
                        className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      >
                        Full Name
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        placeholder="Aarav Mehta"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-gutter-xs">
                    <label
                      htmlFor="auth-email"
                      className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    >
                      Email Address
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                    />
                  </div>

                  <div className="flex flex-col gap-gutter-xs">
                    <label
                      htmlFor="auth-password"
                      className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    >
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      placeholder="Minimum 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
                    />
                  </div>

                  {error && (
                    <p
                      role="alert"
                      className="font-body text-body-sm text-light-error dark:text-dark-error"
                    >
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-gutter-sm px-gutter-lg rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50 cursor-pointer mt-1"
                  >
                    {submitting
                      ? "Authenticating..."
                      : mode === "signin"
                      ? "Sign In"
                      : "Continue to Investor Profile →"}
                  </button>
                </form>
              </div>

              <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDemoLogin}
                  className="w-full py-gutter-sm px-gutter-lg rounded bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary disabled:opacity-50 cursor-pointer"
                >
                  Enter Demo Workspace (Aarav Mehta)
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleOnboardingSubmit} className="flex flex-col justify-between gap-gutter-lg h-full">
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                    Investor Onboarding
                  </h2>
                  <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                    Step 2 / 2
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Configure your reporting currency, primary exchanges, and risk calibration.
                </p>

                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Reporting Currency
                  </span>
                  <div className="grid grid-cols-2 gap-gutter-sm">
                    {(["INR", "USD"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCurrency(c)}
                        className={`py-gutter-sm rounded border font-mono text-mono-sm cursor-pointer ${
                          currency === c
                            ? "bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                            : "bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant"
                        }`}
                      >
                        {c === "INR" ? "INR ₹ (India)" : "USD $ (United States)"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Market Focus
                  </span>
                  <div className="grid grid-cols-3 gap-gutter-sm">
                    {(["Both", "NSE", "NASDAQ"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMarketFocus(m)}
                        className={`py-gutter-sm rounded border font-label text-label-md cursor-pointer ${
                          marketFocus === m
                            ? "bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                            : "bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant"
                        }`}
                      >
                        {m === "Both" ? "NSE + NASDAQ" : m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Risk Tolerance
                  </span>
                  <div className="grid grid-cols-3 gap-gutter-sm">
                    {(["Conservative", "Moderate", "Aggressive"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRiskTolerance(r)}
                        className={`py-gutter-sm rounded border font-label text-label-md cursor-pointer ${
                          riskTolerance === r
                            ? "bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                            : "bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-gutter-xl py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Creating Workspace..." : "Launch Dashboard"}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
