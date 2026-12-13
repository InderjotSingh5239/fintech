import React, { useEffect, useState } from "react";
import type { CurrencyCode, RiskTolerance, ThemeMode, UserProfile } from "../types/investment";
import { DEFAULT_FX_RATE } from "../utils/formatters";

interface SettingsViewProps {
  profile: UserProfile;
  onProfileChange: (profile: UserProfile) => void;
  onOpenAuth: () => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  currency: CurrencyCode;
  onCurrencyChange: (currency: CurrencyCode) => void;
  fxRate: number;
  onFxRateChange: (rate: number) => void;
  liveFeedActive: boolean;
  onToggleLiveFeed: () => void;
  onResetDemo: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  onProfileChange,
  onOpenAuth,
  theme,
  onThemeChange,
  currency,
  onCurrencyChange,
  fxRate,
  onFxRateChange,
  liveFeedActive,
  onToggleLiveFeed,
  onResetDemo,
}) => {
  const [nameInput, setNameInput] = useState(profile.name);
  const [emailInput, setEmailInput] = useState(profile.email);
  const [riskTolerance, setRiskTolerance] = useState<RiskTolerance>(profile.riskTolerance);
  const [marketFocus, setMarketFocus] = useState<"Both" | "NSE" | "NASDAQ">(profile.marketFocus);
  const [fxInput, setFxInput] = useState(fxRate.toFixed(2));
  const [savedMsg, setSavedMsg] = useState("");
  const [fxError, setFxError] = useState("");
  const [profileMsg, setProfileMsg] = useState("");
  const [profileError, setProfileError] = useState("");

  useEffect(() => {
    setNameInput(profile.name);
    setEmailInput(profile.email);
    setRiskTolerance(profile.riskTolerance);
    setMarketFocus(profile.marketFocus);
  }, [profile]);

  useEffect(() => {
    setFxInput(fxRate.toFixed(2));
  }, [fxRate]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError("");
    setProfileMsg("");
    if (nameInput.trim().length < 2) {
      setProfileError("Display name must be at least 2 characters.");
      return;
    }
    const nextEmail = emailInput.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setProfileError("Enter a valid email address.");
      return;
    }
    onProfileChange({
      ...profile,
      name: nameInput.trim(),
      email: nextEmail,
      riskTolerance,
      marketFocus,
      onboarded: true,
    });
    setProfileMsg("Investor profile updated.");
    setTimeout(() => setProfileMsg(""), 3000);
  };

  const handleSaveFx = (e: React.FormEvent) => {
    e.preventDefault();
    setFxError("");
    setSavedMsg("");
    const parsed = Number(fxInput);
    if (!Number.isFinite(parsed) || parsed <= 10 || parsed >= 500) {
      setFxError("Enter an FX rate between 10 and 500 INR per USD.");
      return;
    }
    onFxRateChange(parsed);
    setSavedMsg(`Updated USD/INR reference rate to ₹${parsed.toFixed(2)}`);
    setTimeout(() => setSavedMsg(""), 3000);
  };

  return (
    <div className="max-w-3xl flex flex-col gap-gutter-xl">
      {/* User Profile & Onboarding Preferences */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Investor Profile
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Manage account identity, risk preference, and onboarding configuration
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-gutter-md py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary cursor-pointer"
          >
            Switch Account / Sign Out
          </button>
        </div>

        <form onSubmit={handleSaveProfile} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="profile-name"
                className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Display Name
              </label>
              <input
                id="profile-name"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md"
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="profile-email"
                className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Email Address
              </label>
              <input
                id="profile-email"
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="profile-risk"
                className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Risk Tolerance
              </label>
              <select
                id="profile-risk"
                value={riskTolerance}
                onChange={(e) => setRiskTolerance(e.target.value as RiskTolerance)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
              >
                <option value="Conservative">Conservative</option>
                <option value="Moderate">Moderate</option>
                <option value="Aggressive">Aggressive</option>
              </select>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="profile-market"
                className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Primary Market Focus
              </label>
              <select
                id="profile-market"
                value={marketFocus}
                onChange={(e) => setMarketFocus(e.target.value as "Both" | "NSE" | "NASDAQ")}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
              >
                <option value="Both">NSE + NASDAQ (Multi-Market)</option>
                <option value="NSE">Indian Equities (NSE)</option>
                <option value="NASDAQ">US Equities (NASDAQ)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-gutter-md pt-gutter-xs">
            <span
              className={`font-body text-body-sm ${
                profileError
                  ? "text-light-error dark:text-dark-error"
                  : "text-light-secondary dark:text-dark-secondary"
              }`}
            >
              {profileError || profileMsg}
            </span>
            <button
              type="submit"
              className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
            >
              Save Profile
            </button>
          </div>
        </form>
      </section>

      {/* Appearance & Display */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
        <div>
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Appearance &amp; Display
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Switch between FinSight Dark and Light themes or change reporting currency
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-md py-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div>
            <p className="font-label text-label-lg">Color Theme</p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Material 3 dual-surface contrast calibration
            </p>
          </div>
          <div className="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(["dark", "light"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onThemeChange(mode)}
                className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-md capitalize cursor-pointer ${
                  theme === mode
                    ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-md py-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div>
            <p className="font-label text-label-lg">Default Display Currency</p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Convert portfolio totals between INR and USD
            </p>
          </div>
          <div className="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(["INR", "USD"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onCurrencyChange(c)}
                className={`px-gutter-md py-gutter-xs rounded-sm font-mono text-mono-sm cursor-pointer ${
                  currency === c
                    ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {c === "INR" ? "INR ₹" : "USD $"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-md py-gutter-sm">
          <div>
            <p className="font-label text-label-lg">Market Auto-Refresh</p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Poll delayed provider quotes every 30s (or run simulated ticks in demo mode)
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleLiveFeed}
            className={`px-gutter-lg py-gutter-xs rounded font-label text-label-md border cursor-pointer ${
              liveFeedActive
                ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container border-transparent"
                : "bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border-light-outline-variant dark:border-dark-outline-variant"
            }`}
          >
            {liveFeedActive ? "Active" : "Paused"}
          </button>
        </div>
      </section>

      {/* FX Reference Rate & Workspace Reset */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
        <div>
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            FX Benchmark &amp; Data Reset
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Configure USD/INR settlement rate or restore baseline Stitch portfolio data
          </p>
        </div>

        <form onSubmit={handleSaveFx} className="flex flex-wrap items-end gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label
              htmlFor="fx-rate-input"
              className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              USD / INR Exchange Rate (₹)
            </label>
            <input
              id="fx-rate-input"
              type="number"
              step="0.01"
              value={fxInput}
              onChange={(e) => setFxInput(e.target.value)}
              className="w-40 px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
          >
            Apply Rate
          </button>
          <button
            type="button"
            onClick={() => {
              setFxInput(DEFAULT_FX_RATE.toFixed(2));
              onFxRateChange(DEFAULT_FX_RATE);
              setSavedMsg("Restored default USD/INR rate (₹84.18)");
              setTimeout(() => setSavedMsg(""), 3000);
            }}
            className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
          >
            Default
          </button>
        </form>

        {(fxError || savedMsg) && (
          <p
            className={`font-body text-body-sm ${
              fxError
                ? "text-light-error dark:text-dark-error"
                : "text-light-secondary dark:text-dark-secondary"
            }`}
          >
            {fxError || savedMsg}
          </p>
        )}

        <div className="pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between flex-wrap gap-gutter-md">
          <div>
            <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
              Reset Demo Portfolio
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Restore the original 14 holdings, watchlist, and transaction ledger
            </p>
          </div>
          <button
            type="button"
            onClick={onResetDemo}
            className="px-gutter-lg py-gutter-sm rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-label text-label-lg hover:opacity-90 cursor-pointer"
          >
            Reset Portfolio Data
          </button>
        </div>
      </section>
    </div>
  );
};
