import React, { useMemo, useState } from "react";
import type { CurrencyCode, Holding, QuantDiagnostics } from "../types/investment";
import { convertFromInr, formatCurrency, formatPct, toInr } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";

interface RiskViewProps {
  metrics: PortfolioMetrics;
  holdings: Holding[];
  currency: CurrencyCode;
  fxRate: number;
  quantDiagnostics: QuantDiagnostics | null;
  quantLoading: boolean;
  onRefreshQuant: () => void;
}

interface StressScenario {
  id: string;
  label: string;
  description: string;
  nseShockPct: number;
  nasdaqShockPct: number;
  fxShockPct: number;
}

const SCENARIOS: StressScenario[] = [
  {
    id: "tech-pullback",
    label: "US Tech Pullback (-10%)",
    description: "NASDAQ growth multiple compression with mild NSE spillover.",
    nseShockPct: -3.5,
    nasdaqShockPct: -10.0,
    fxShockPct: 0.8,
  },
  {
    id: "inr-rally",
    label: "INR Appreciation (+3.5%)",
    description: "Strong domestic inflows strengthen INR against USD holdings.",
    nseShockPct: 2.2,
    nasdaqShockPct: 0.0,
    fxShockPct: -3.5,
  },
  {
    id: "global-risk-off",
    label: "Global Risk-Off (-15%)",
    description: "Synchronized global equity drawdown across US & Indian benchmarks.",
    nseShockPct: -12.0,
    nasdaqShockPct: -15.0,
    fxShockPct: 1.5,
  },
  {
    id: "rate-cut-rally",
    label: "Rate Cut Expansion (+9%)",
    description: "Accommodative central bank cycle lifting growth & banking equities.",
    nseShockPct: 7.5,
    nasdaqShockPct: 9.5,
    fxShockPct: -0.5,
  },
];

function correlationCellClass(val: number): string {
  if (val >= 0.99) {
    return "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-on-surface dark:text-dark-on-surface";
  }
  if (val >= 0.55) {
    return "bg-light-primary/20 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary";
  }
  if (val >= 0.25) {
    return "bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface";
  }
  return "bg-light-secondary-container/40 dark:bg-dark-secondary-container/30 text-light-secondary dark:text-dark-secondary";
}

export const RiskView: React.FC<RiskViewProps> = ({
  metrics,
  holdings,
  currency,
  fxRate,
  quantDiagnostics,
  quantLoading,
  onRefreshQuant,
}) => {
  const [selectedScenarioId, setSelectedScenarioId] = useState(SCENARIOS[0].id);
  const scenario = SCENARIOS.find((s) => s.id === selectedScenarioId) ?? SCENARIOS[0];

  const stressImpactInr = useMemo(() => {
    let deltaInr = 0;
    for (const h of holdings) {
      if (h.qty <= 0) continue;
      const valInr = toInr(h.qty * h.ltpNative, h.nativeCurrency, fxRate);
      if (h.assetClass === "Cash & Liquid") {
        if (h.nativeCurrency === "USD") {
          deltaInr += valInr * (scenario.fxShockPct / 100);
        }
        continue;
      }
      const equityShock =
        h.exchange === "NASDAQ" ? scenario.nasdaqShockPct : scenario.nseShockPct;
      const betaAdjusted = equityShock * Math.max(0.5, h.beta * 0.85);
      const fxDelta = h.nativeCurrency === "USD" ? scenario.fxShockPct : 0;
      deltaInr += valInr * ((betaAdjusted + fxDelta) / 100);
    }
    return deltaInr;
  }, [holdings, fxRate, scenario]);

  const stressImpactPct =
    metrics.totalValueInr > 0 ? (stressImpactInr / metrics.totalValueInr) * 100 : 0;

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Quantitative Risk Metrics (5 Cards) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-gutter-md">
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Risk Score
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1">
            {metrics.riskScore}/100 ·{" "}
            <span className="text-light-tertiary dark:text-dark-tertiary">{metrics.riskLabel}</span>
          </p>
        </article>
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Annualized Volatility
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1">
            {metrics.annualizedVolatilityPct.toFixed(2)}%
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
            Beta {metrics.weightedBeta.toFixed(2)} vs Blended
          </p>
        </article>
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Sharpe / Sortino Ratio
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1">
            {metrics.sharpeRatio.toFixed(2)} / {metrics.sortinoRatio.toFixed(2)}
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
            Risk-adjusted return
          </p>
        </article>
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Max Drawdown (1Y)
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1 text-light-error dark:text-dark-error">
            {metrics.maxDrawdownPct.toFixed(2)}%
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
            Peak-to-trough simulated
          </p>
        </article>
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            95% 1-Month VaR
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1 text-light-error dark:text-dark-error">
            -{formatCurrency(convertFromInr(metrics.var95MonthlyInr, currency, fxRate), currency)}
          </p>
          <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
            Parametric 21-day tail
          </p>
        </article>
      </section>

      {/* Diversification Analysis + Correlation Matrix */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="xl:col-span-5 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-lg">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Diversification Analysis
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Position concentration (HHI), effective holdings, and covariance benefit
            </p>
          </div>

          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
              <span className="font-body text-body-md">Diversification Status</span>
              <span className="font-label text-label-md text-light-secondary dark:text-dark-secondary">
                {metrics.diversification.status}
              </span>
            </div>
            <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
              <span className="font-body text-body-md">Effective Holdings (1 / HHI)</span>
              <span className="font-mono text-mono-sm tabular-nums">
                {metrics.diversification.effectiveN.toFixed(1)} of {metrics.activeHoldingsCount}
              </span>
            </div>
            <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
              <span className="font-body text-body-md">Herfindahl Index (HHI)</span>
              <span className="font-mono text-mono-sm tabular-nums">
                {(metrics.diversification.hhi * 10000).toFixed(0)} / 10,000
              </span>
            </div>
            <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
              <span className="font-body text-body-md">Diversification Ratio</span>
              <span className="font-mono text-mono-sm tabular-nums text-light-primary dark:text-dark-primary">
                {metrics.diversification.diversificationRatio.toFixed(2)}x
              </span>
            </div>
            <div className="flex items-center justify-between py-gutter-xs">
              <span className="font-body text-body-md">Largest Single Position</span>
              <span className="font-mono text-mono-sm tabular-nums">
                {metrics.diversification.topPositionSymbol} ({metrics.diversification.topPositionPct.toFixed(1)}%)
              </span>
            </div>
          </div>

          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
            A diversification ratio above 1.0x indicates imperfect asset correlations reducing overall portfolio volatility below the weighted sum of individual holdings.
          </p>
        </article>

        {/* Pairwise Asset Correlation Matrix */}
        <article className="xl:col-span-7 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Asset Correlation Matrix
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Pairwise Pearson correlation across top equity &amp; ETF holdings (252-day modeled returns)
            </p>
          </div>

          {metrics.correlation.symbols.length < 2 ? (
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Hold at least two non-cash positions to compute pairwise correlations.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse">
                <thead>
                  <tr>
                    <th className="py-gutter-sm px-gutter-sm text-left font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Asset
                    </th>
                    {metrics.correlation.symbols.map((sym) => (
                      <th
                        key={sym}
                        className="py-gutter-sm px-gutter-sm font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      >
                        {sym}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {metrics.correlation.symbols.map((rowSym, rIdx) => (
                    <tr key={rowSym}>
                      <td className="py-gutter-sm px-gutter-sm text-left font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                        {rowSym}
                      </td>
                      {metrics.correlation.matrix[rIdx].map((val, cIdx) => (
                        <td key={`${rowSym}-${cIdx}`} className="p-1">
                          <div
                            className={`py-gutter-xs px-gutter-xs rounded-sm font-mono text-mono-sm tabular-nums ${correlationCellClass(
                              val
                            )}`}
                          >
                            {val.toFixed(2)}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>

      {/* Sector Concentration + Stress Test Simulator */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-stretch">
        {/* Sector Concentration */}
        <article className="xl:col-span-6 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Sector Concentration
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Weighting by industry exposure across NSE &amp; NASDAQ
            </p>
          </div>

          <div className="flex flex-col gap-gutter-md">
            {metrics.sectorExposure.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No active holdings to display sector exposure.
              </p>
            ) : (
              metrics.sectorExposure.map((sec) => (
                <div key={sec.sector} className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                      {sec.sector}
                    </span>
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {sec.pct.toFixed(1)}% ·{" "}
                      {formatCurrency(convertFromInr(sec.valueInr, currency, fxRate), currency)}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                    <div
                      className="h-full rounded-full bg-light-primary dark:bg-dark-primary"
                      style={{ width: `${Math.min(100, sec.pct)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </article>

        {/* Scenario Stress Testing */}
        <article className="xl:col-span-6 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Scenario Stress Simulator
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Modeled beta-weighted portfolio impact across macro regimes
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              {SCENARIOS.map((sc) => {
                const active = sc.id === scenario.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setSelectedScenarioId(sc.id)}
                    className={`p-gutter-md rounded border text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary"
                        : "bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant hover:border-light-outline dark:hover:border-dark-outline"
                    }`}
                  >
                    <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      {sc.label}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                      {sc.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-gutter-lg rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Modeled Portfolio Impact ({scenario.label})
              </p>
              <p
                className={`font-headline text-headline-lg tabular-nums mt-1 ${
                  stressImpactInr >= 0
                    ? "text-light-secondary dark:text-dark-secondary"
                    : "text-light-error dark:text-dark-error"
                }`}
              >
                {formatCurrency(convertFromInr(stressImpactInr, currency, fxRate), currency, {
                  signed: true,
                })}{" "}
                <span className="font-mono text-mono-lg">({formatPct(stressImpactPct)})</span>
              </p>
            </div>
            <div className="text-right">
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Projected Total Value
              </p>
              <p className="font-mono text-mono-lg tabular-nums mt-1">
                {formatCurrency(
                  convertFromInr(metrics.totalValueInr + stressImpactInr, currency, fxRate),
                  currency
                )}
              </p>
            </div>
          </div>
        </article>
      </section>

      {/* Quantitative ML: Predictive Horizons, Trend Detection & Anomaly Scanner */}
      <section className="flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Quantitative ML Diagnostics
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {quantDiagnostics?.methodologyNote ??
                "OLS log-price trend detection, z-score anomaly alerts, and probabilistic quantile projections."}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshQuant}
            disabled={quantLoading}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-primary dark:text-dark-primary hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              analytics
            </span>
            <span>{quantLoading ? "Computing Signals..." : "Recompute ML Signals"}</span>
          </button>
        </div>

        {/* Predictive Quantile Horizons */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {(quantDiagnostics?.forecasts ?? []).map((f) => (
            <article
              key={f.horizonDays}
              className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between">
                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  {f.label}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Probabilistic
                </span>
              </div>
              <div className="flex flex-col gap-gutter-xs pt-1">
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    P90 Upside
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-secondary dark:text-dark-secondary">
                    {formatCurrency(convertFromInr(f.p90ValueInr, currency, fxRate), currency)} (
                    {formatPct(f.p90ReturnPct)})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    P50 Median
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-primary dark:text-dark-primary">
                    {formatCurrency(convertFromInr(f.p50ValueInr, currency, fxRate), currency)} (
                    {formatPct(f.p50ReturnPct)})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    P10 Downside
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums text-light-error dark:text-dark-error">
                    {formatCurrency(convertFromInr(f.p10ValueInr, currency, fxRate), currency)} (
                    {formatPct(f.p10ReturnPct)})
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Trend Detection Table + Statistical Anomaly Scanner */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-stretch">
          <article className="xl:col-span-7 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
            <div>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Trend &amp; Momentum Regimes
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                10/30-bar SMA spread and OLS log-price slope across top equity positions
              </p>
            </div>

            {quantLoading && !quantDiagnostics ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Loading trend regression signals...
              </p>
            ) : (quantDiagnostics?.trends ?? []).length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add equity positions to compute trend signals.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant">
                      <th className="py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Asset
                      </th>
                      <th className="py-gutter-sm font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Regime
                      </th>
                      <th className="py-gutter-sm text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        SMA Spread
                      </th>
                      <th className="py-gutter-sm text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Ann. Slope
                      </th>
                      <th className="py-gutter-sm text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        R²
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {quantDiagnostics?.trends.map((t) => (
                      <tr key={t.symbol}>
                        <td className="py-gutter-sm font-mono text-mono-sm">
                          {t.symbol}{" "}
                          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            · {t.exchange}
                          </span>
                        </td>
                        <td className="py-gutter-sm">
                          <span
                            className={`font-label text-label-sm px-gutter-sm py-0.5 rounded-full ${
                              t.regime === "Uptrend"
                                ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
                                : t.regime === "Downtrend"
                                ? "bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
                                : "bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant"
                            }`}
                          >
                            {t.regime}
                          </span>
                        </td>
                        <td
                          className={`py-gutter-sm text-right font-mono text-mono-sm tabular-nums ${
                            t.smaSpreadPct >= 0
                              ? "text-light-secondary dark:text-dark-secondary"
                              : "text-light-error dark:text-dark-error"
                          }`}
                        >
                          {formatPct(t.smaSpreadPct)}
                        </td>
                        <td className="py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                          {formatPct(t.annualizedSlopePct)}
                        </td>
                        <td className="py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                          {t.rSquared.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          <article className="xl:col-span-5 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
            <div>
              <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Statistical Anomaly Scanner
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Recent single-session return &amp; volume outliers (|z| ≥ 1.85σ)
              </p>
            </div>

            {(quantDiagnostics?.anomalies ?? []).length === 0 ? (
              <div className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {quantLoading
                    ? "Scanning trailing 3M OHLCV bars for statistical anomalies..."
                    : "No extreme return or volume anomalies detected across recent sessions."}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                {quantDiagnostics?.anomalies.map((an, idx) => (
                  <div
                    key={`${an.symbol}-${an.date}-${idx}`}
                    className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {an.symbol} · {an.kind}
                      </span>
                      <span
                        className={`font-mono text-mono-sm tabular-nums ${
                          an.zScore < 0
                            ? "text-light-error dark:text-dark-error"
                            : "text-light-tertiary dark:text-dark-tertiary"
                        }`}
                      >
                        {an.zScore >= 0 ? "+" : ""}
                        {an.zScore.toFixed(2)}σ · {an.date}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {an.detail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      </section>
    </div>
  );
};
