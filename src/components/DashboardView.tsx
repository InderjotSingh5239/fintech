import React, { useEffect, useMemo, useState } from "react";
import type {
  AiInsightsState,
  CurrencyCode,
  Holding,
  MarketFeedMeta,
  MarketIndex,
  MarketNewsItem,
  NavRoute,
  ThemeMode,
  TimeframeKey,
  Transaction,
  WatchlistItem,
} from "../types/investment";
import { apiFetch } from "../utils/api";
import { convertFromInr, formatCurrency, formatIndexValue, formatPct } from "../utils/formatters";
import { getDynamicChartSeries, type PortfolioMetrics } from "../utils/portfolioMath";
import { PortfolioComparisonChart, type LineComparisonPoint } from "./TradingViewChart";

interface DashboardViewProps {
  authToken: string | null;
  theme: ThemeMode;
  currency: CurrencyCode;
  fxRate: number;
  metrics: PortfolioMetrics;
  holdings: Holding[];
  indices: MarketIndex[];
  watchlist: WatchlistItem[];
  transactions: Transaction[];
  news: MarketNewsItem[];
  newsMeta: MarketFeedMeta | null;
  aiInsights: AiInsightsState;
  aiLoading: boolean;
  aiError: string | null;
  onRefreshAiInsights: () => void;
  onNavigate: (route: NavRoute) => void;
  onInspectAsset: (symbol: string) => void;
}

const TIMEFRAMES: TimeframeKey[] = ["1D", "1W", "1M", "3M", "6M", "1Y", "ALL"];

export const DashboardView: React.FC<DashboardViewProps> = ({
  authToken,
  theme,
  currency,
  fxRate,
  metrics,
  holdings,
  indices,
  watchlist,
  transactions,
  news,
  newsMeta,
  aiInsights,
  aiLoading,
  aiError,
  onRefreshAiInsights,
  onNavigate,
  onInspectAsset,
}) => {
  const [timeframe, setTimeframe] = useState<TimeframeKey>("3M");
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);
  const [historyPoints, setHistoryPoints] = useState<LineComparisonPoint[]>([]);
  const [historyMeta, setHistoryMeta] = useState<MarketFeedMeta | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    if (!authToken) return;
    let cancelled = false;
    async function loadHistory() {
      setHistoryLoading(true);
      try {
        const res = await apiFetch<{
          meta: MarketFeedMeta;
          points: Array<{ time: string; portfolioPct: number; benchmarkPct: number }>;
        }>(`/api/portfolio/history?timeframe=${timeframe}`, { token: authToken });
        if (!cancelled && Array.isArray(res.points) && res.points.length >= 2) {
          setHistoryPoints(
            res.points.map((p) => ({
              time: p.time,
              value: p.portfolioPct,
              compareValue: p.benchmarkPct,
            }))
          );
          setHistoryMeta(res.meta);
        }
      } catch {
        // Fallback series below handles gracefully
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    }
    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [authToken, timeframe, holdings.length]);

  const fallbackSeries = useMemo(
    () => getDynamicChartSeries(timeframe, metrics),
    [timeframe, metrics]
  );

  const chartPoints: LineComparisonPoint[] = useMemo(() => {
    if (historyPoints.length >= 2) return historyPoints;
    const today = new Date();
    const n = fallbackSeries.portfolioPoints.length;
    return fallbackSeries.portfolioPoints.map((pt, idx) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (n - 1 - idx) * 7);
      return {
        time: d.toISOString().slice(0, 10),
        value: pt.pct,
        compareValue: fallbackSeries.benchmarkPoints[idx]?.pct ?? 0,
      };
    });
  }, [historyPoints, fallbackSeries]);

  const { outperformers, lagging } = useMemo(() => {
    const active = holdings.filter((h) => h.qty > 0 && h.exchange !== "LIQUID");
    const sortedDesc = [...active].sort((a, b) => b.change24hPct - a.change24hPct);
    const sortedAsc = [...active].sort((a, b) => a.change24hPct - b.change24hPct);
    return {
      outperformers: sortedDesc.slice(0, 3),
      lagging: sortedAsc.slice(0, 3),
    };
  }, [holdings]);

  const circumference = 289.0;
  const donutSegments = useMemo(() => {
    let offset = 0;
    return metrics.allocation.map((item) => {
      const length = (item.pct / 100) * circumference;
      const seg = {
        ...item,
        dashArray: `${length.toFixed(1)} ${circumference.toFixed(1)}`,
        dashOffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [metrics.allocation]);

  const totalValueDisplay = formatCurrency(convertFromInr(metrics.totalValueInr, currency, fxRate), currency);
  const investedDisplay = formatCurrency(convertFromInr(metrics.investedCapitalInr, currency, fxRate), currency);
  const totalReturnsDisplay = formatCurrency(convertFromInr(metrics.totalReturnsInr, currency, fxRate), currency, {
    signed: true,
  });
  const dailyPnlDisplay = formatCurrency(convertFromInr(metrics.dailyPnlInr, currency, fxRate), currency, {
    signed: true,
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Top 5 KPI Cards */}
      <section aria-label="Key portfolio metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 items-stretch">
        <article className="fs-card p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Total Portfolio Value
            </h2>
            <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
              account_balance_wallet
            </span>
          </header>
          <p className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {totalValueDisplay}
          </p>
          <div className="flex items-center justify-between">
            <span
              className={`font-mono text-mono-sm tabular-nums inline-flex items-center gap-1 ${
                metrics.totalReturnsPct >= 0
                  ? "text-light-secondary dark:text-dark-secondary"
                  : "text-light-error dark:text-dark-error"
              }`}
            >
              {formatPct(metrics.totalReturnsPct)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {currency} Basis
            </span>
          </div>
        </article>

        <article className="fs-card p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Invested Capital
            </h2>
            <span className="material-symbols-outlined text-[18px] text-light-violet dark:text-dark-violet" aria-hidden="true">
              savings
            </span>
          </header>
          <p className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {investedDisplay}
          </p>
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {metrics.activeHoldingsCount} active positions
          </span>
        </article>

        <article className="fs-card p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Absolute Profit / Loss
            </h2>
            <span
              className={`material-symbols-outlined text-[18px] ${
                metrics.totalReturnsInr >= 0
                  ? "text-light-secondary dark:text-dark-secondary"
                  : "text-light-error dark:text-dark-error"
              }`}
              aria-hidden="true"
            >
              trending_up
            </span>
          </header>
          <p
            className={`font-headline text-headline-md tabular-nums ${
              metrics.totalReturnsInr >= 0
                ? "text-light-secondary dark:text-dark-secondary"
                : "text-light-error dark:text-dark-error"
            }`}
          >
            {totalReturnsDisplay}
          </p>
          <span
            className={`font-mono text-mono-sm tabular-nums ${
              metrics.totalReturnsPct >= 0
                ? "text-light-secondary dark:text-dark-secondary"
                : "text-light-error dark:text-dark-error"
            }`}
          >
            {formatPct(metrics.totalReturnsPct)} cumulative
          </span>
        </article>

        <article className="fs-card p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Daily Change (24h)
            </h2>
            <span
              className={`material-symbols-outlined text-[18px] ${
                metrics.dailyPnlInr >= 0
                  ? "text-light-secondary dark:text-dark-secondary"
                  : "text-light-error dark:text-dark-error"
              }`}
              aria-hidden="true"
            >
              schedule
            </span>
          </header>
          <p
            className={`font-headline text-headline-md tabular-nums ${
              metrics.dailyPnlInr >= 0
                ? "text-light-secondary dark:text-dark-secondary"
                : "text-light-error dark:text-dark-error"
            }`}
          >
            {dailyPnlDisplay}
          </p>
          <span
            className={`font-mono text-mono-sm tabular-nums ${
              metrics.dailyPnlPct >= 0
                ? "text-light-secondary dark:text-dark-secondary"
                : "text-light-error dark:text-dark-error"
            }`}
          >
            {formatPct(metrics.dailyPnlPct)} today
          </span>
        </article>

        <article className="fs-card p-4 flex flex-col justify-between gap-2">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Risk Overview
            </h2>
            <span className="material-symbols-outlined text-[18px] text-light-tertiary dark:text-dark-tertiary" aria-hidden="true">
              shield
            </span>
          </header>
          <p className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {metrics.riskScore}
            <span className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">/100</span>
          </p>
          <button
            type="button"
            onClick={() => onNavigate("risk")}
            className="w-fit font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary/15 text-light-on-tertiary-container dark:text-dark-tertiary border border-dark-tertiary/30 hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            {metrics.riskLabel} · β {metrics.weightedBeta.toFixed(2)} · Sharpe {metrics.sharpeRatio.toFixed(2)}
          </button>
        </article>
      </section>

      {/* Main Analytical Grid: TradingView Portfolio Chart + Asset Allocation */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <article className="xl:col-span-8 fs-card p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Portfolio Performance
                </h2>
                <span className="px-2 py-0.5 rounded-full font-mono text-[10px] bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border border-dark-primary/25">
                  {historyMeta?.source === "live" || historyMeta?.source === "delayed"
                    ? "Market-Backed"
                    : "Modeled Baseline"}
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Weighted equity trajectory vs. benchmark · Sharpe {metrics.sharpeRatio.toFixed(2)} · Max DD{" "}
                {metrics.maxDrawdownPct.toFixed(1)}%
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Chart timeframe"
              className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 overflow-x-auto"
            >
              {TIMEFRAMES.map((tf) => {
                const active = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTimeframe(tf)}
                    className={`px-2.5 py-1 rounded-md font-mono text-mono-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          </div>

          {historyLoading && historyPoints.length === 0 ? (
            <div className="h-[260px] rounded-lg bg-light-surface-container dark:bg-dark-surface-container animate-pulse flex items-center justify-center font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Loading TradingView portfolio series...
            </div>
          ) : (
            <PortfolioComparisonChart
              points={chartPoints}
              theme={theme}
              height={250}
              primaryLabel="Portfolio Return"
              compareLabel="NASDAQ/Benchmark"
            />
          )}
        </article>

        {/* Asset Allocation & Distribution */}
        <article className="xl:col-span-4 fs-card p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Asset Distribution
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {metrics.inrExposurePct.toFixed(0)}% INR · {metrics.usdExposurePct.toFixed(0)}% USD
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("portfolio")}
              className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              Manage →
            </button>
          </div>

          <div className="flex items-center justify-center py-1">
            <div className="relative w-40 h-40">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" role="img" aria-label="Asset allocation donut chart">
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  className="stroke-light-surface-container-high dark:stroke-dark-surface-container-high"
                  strokeWidth="14"
                />
                {donutSegments.map((seg) => {
                  const isDimmed = hoveredSegment && hoveredSegment !== seg.assetClass;
                  return (
                    <circle
                      key={seg.assetClass}
                      cx="60"
                      cy="60"
                      r="46"
                      fill="none"
                      stroke={seg.colorHex}
                      strokeWidth={hoveredSegment === seg.assetClass ? 16 : 14}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      opacity={isDimmed ? 0.35 : 1}
                      className="transition-opacity cursor-pointer"
                      onMouseEnter={() => setHoveredSegment(seg.assetClass)}
                      onMouseLeave={() => setHoveredSegment(null)}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {hoveredSegment
                    ? donutSegments.find((d) => d.assetClass === hoveredSegment)?.pct.toFixed(1) + "%"
                    : "Positions"}
                </span>
                <span className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
                  {hoveredSegment ? hoveredSegment.split(" ")[0] : metrics.activeHoldingsCount}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {donutSegments.map((seg) => (
              <div
                key={seg.assetClass}
                onMouseEnter={() => setHoveredSegment(seg.assetClass)}
                onMouseLeave={() => setHoveredSegment(null)}
                className="flex items-center justify-between rounded-md px-2 py-1 hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.colorHex }} />
                  <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    {seg.label}
                  </span>
                </div>
                <span className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                  {seg.pct.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* Market Indices Strip */}
      <section aria-label="Global market indices" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {indices.map((idx) => (
          <button
            key={idx.id}
            type="button"
            onClick={() => onNavigate("markets")}
            className="fs-card p-4 flex items-center justify-between text-left hover:border-light-primary/40 dark:hover:border-dark-primary/40 transition-colors cursor-pointer"
          >
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {idx.name} · {idx.region}
              </p>
              <p className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface mt-0.5">
                {formatIndexValue(idx.value)}
              </p>
            </div>
            <span
              className={`font-mono text-mono-sm tabular-nums px-2 py-0.5 rounded-full ${
                idx.changePct >= 0
                  ? "bg-light-secondary/10 dark:bg-dark-secondary/15 text-light-secondary dark:text-dark-secondary"
                  : "bg-light-error/10 dark:bg-dark-error/15 text-light-error dark:text-dark-error"
              }`}
            >
              {formatPct(idx.changePct)}
            </span>
          </button>
        ))}
      </section>

      {/* Movers + Watchlist + AI Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Top Movers */}
        <article className="lg:col-span-4 fs-card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Portfolio Movers (24h)
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("portfolio")}
              className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              Holdings
            </button>
          </div>

          <div className="flex flex-col gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-light-secondary dark:text-dark-secondary">
              Outperformers
            </p>
            {outperformers.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No active equity holdings to rank.
              </p>
            ) : (
              outperformers.map((h) => (
                <button
                  key={h.symbol}
                  type="button"
                  onClick={() => onInspectAsset(h.symbol)}
                  className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-left cursor-pointer"
                >
                  <div className="min-w-0 pr-2">
                    <p className="font-title text-title-md">{h.symbol}</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {h.name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-mono-sm tabular-nums">{formatCurrency(h.ltpNative, h.nativeCurrency)}</p>
                    <p className="font-mono text-mono-sm text-light-secondary dark:text-dark-secondary tabular-nums">
                      {formatPct(h.change24hPct)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant dark:border-white/10">
            <p className="font-mono text-[11px] uppercase tracking-wider text-light-error dark:text-dark-error">
              Lagging
            </p>
            {lagging.map((h) => (
              <button
                key={h.symbol}
                type="button"
                onClick={() => onInspectAsset(h.symbol)}
                className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-light-surface-container dark:hover:bg-dark-surface-container text-left cursor-pointer"
              >
                <div className="min-w-0 pr-2">
                  <p className="font-title text-title-md">{h.symbol}</p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {h.name}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-mono-sm tabular-nums">{formatCurrency(h.ltpNative, h.nativeCurrency)}</p>
                  <p
                    className={`font-mono text-mono-sm tabular-nums ${
                      h.change24hPct >= 0
                        ? "text-light-secondary dark:text-dark-secondary"
                        : "text-light-error dark:text-dark-error"
                    }`}
                  >
                    {formatPct(h.change24hPct)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </article>

        {/* Watchlist Summary */}
        <article className="lg:col-span-4 fs-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Watchlist Summary
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("watchlist")}
              className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              Manage →
            </button>
          </div>
          <div className="flex flex-col divide-y divide-light-outline-variant dark:divide-white/10 flex-1">
            {watchlist.length === 0 ? (
              <p className="py-4 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No symbols in watchlist. Click Manage to start tracking instruments.
              </p>
            ) : (
              watchlist.slice(0, 5).map((w) => (
                <button
                  key={w.symbol}
                  type="button"
                  onClick={() => onInspectAsset(w.symbol)}
                  className="py-3 flex items-center justify-between text-left hover:opacity-85 cursor-pointer"
                >
                  <div>
                    <p className="font-title text-title-md">{w.symbol}</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {w.name} · {w.exchange}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-mono-sm tabular-nums">{formatCurrency(w.ltpNative, w.nativeCurrency)}</p>
                    <p
                      className={`font-mono text-mono-sm tabular-nums ${
                        w.change24hPct >= 0
                          ? "text-light-secondary dark:text-dark-secondary"
                          : "text-light-error dark:text-dark-error"
                      }`}
                    >
                      {formatPct(w.change24hPct)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </article>

        {/* AI-Generated Market Insights */}
        <article className="lg:col-span-4 fs-card p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-light-violet dark:text-dark-violet" aria-hidden="true">
                  auto_awesome
                </span>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  AI Market Insights
                </h2>
              </div>
              <span className="px-2 py-0.5 rounded-full font-mono text-[10px] bg-dark-violet/15 text-light-violet dark:text-dark-violet border border-dark-violet/30">
                {aiLoading ? "Analyzing..." : `${aiInsights.confidencePct}% conf.`}
              </span>
            </header>

            {aiError && (
              <div className="p-2.5 rounded-lg bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm">
                {aiError}
              </div>
            )}

            {aiInsights.insights.map((ins, i) => (
              <div
                key={i}
                className="p-3 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 flex flex-col gap-1"
              >
                <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  {ins.title}
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {ins.body}
                </p>
              </div>
            ))}
          </div>

          <footer className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant dark:border-white/10">
            <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              AI explanations are informational estimates — distinct from verified portfolio math. Not financial advice.
            </p>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => onNavigate("ai-assistant")}
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
              >
                Open AI Analyst →
              </button>
              <button
                type="button"
                onClick={onRefreshAiInsights}
                disabled={aiLoading}
                className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer disabled:opacity-50"
              >
                {aiLoading ? "Updating..." : "Regenerate"}
              </button>
            </div>
          </footer>
        </article>
      </section>

      {/* Latest Financial News + Recent Transactions */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Latest Financial News */}
        <article className="xl:col-span-5 fs-card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Latest Financial News
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {newsMeta?.provider ?? "Market News Wire"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("markets")}
              className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              All News →
            </button>
          </div>

          {news.length === 0 ? (
            <div className="p-4 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {newsMeta?.fallbackReason ?? "No live news headlines loaded yet."}
              </p>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-light-outline-variant dark:divide-white/10">
              {news.slice(0, 4).map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="py-3 first:pt-0 last:pb-0 flex flex-col gap-1 hover:opacity-85 transition-opacity"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-light-primary dark:text-dark-primary">
                      {item.source}
                    </span>
                    <span className="font-mono text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {new Date(item.datetime * 1000).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface line-clamp-2">
                    {item.headline}
                  </p>
                </a>
              ))}
            </div>
          )}
        </article>

        {/* Recent Transactions */}
        <article className="xl:col-span-7 fs-card p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Recent Transactions
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("portfolio")}
              className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              Full Ledger →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant dark:border-white/10">
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Date
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Asset
                  </th>
                  <th className="py-2.5 px-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Side
                  </th>
                  <th className="py-2.5 px-3 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Qty
                  </th>
                  <th className="py-2.5 px-3 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Price
                  </th>
                  <th className="py-2.5 px-3 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-white/10">
                {transactions.slice(0, 5).map((tx) => (
                  <tr key={tx.id} className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container">
                    <td className="py-2.5 px-3 font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {tx.date}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectAsset(tx.symbol)}
                        className="font-title text-title-md hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                      >
                        {tx.symbol}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`font-mono text-[11px] px-2 py-0.5 rounded-full ${
                          tx.type === "BUY"
                            ? "bg-light-secondary-container dark:bg-dark-secondary/15 text-light-on-secondary-container dark:text-dark-secondary"
                            : "bg-light-error-container dark:bg-dark-error/15 text-light-on-error-container dark:text-dark-error"
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-mono-sm tabular-nums">{tx.qty}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(tx.executionPriceNative, tx.nativeCurrency)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(tx.qty * tx.executionPriceNative, tx.nativeCurrency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </section>
    </div>
  );
};
