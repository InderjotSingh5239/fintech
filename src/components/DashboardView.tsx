import React, { useMemo, useState } from "react";
import type {
  AiInsightsState,
  CurrencyCode,
  Holding,
  MarketIndex,
  NavRoute,
  TimeframeKey,
  Transaction,
  WatchlistItem,
} from "../types/investment";
import { convertFromInr, formatCurrency, formatIndexValue, formatPct } from "../utils/formatters";
import { getDynamicChartSeries, type PortfolioMetrics } from "../utils/portfolioMath";

interface DashboardViewProps {
  currency: CurrencyCode;
  fxRate: number;
  metrics: PortfolioMetrics;
  holdings: Holding[];
  indices: MarketIndex[];
  watchlist: WatchlistItem[];
  transactions: Transaction[];
  aiInsights: AiInsightsState;
  aiLoading: boolean;
  aiError: string | null;
  onRefreshAiInsights: () => void;
  onNavigate: (route: NavRoute) => void;
  onInspectAsset: (symbol: string) => void;
}

const TIMEFRAMES: TimeframeKey[] = ["1D", "1W", "1M", "3M", "6M", "1Y", "ALL"];

export const DashboardView: React.FC<DashboardViewProps> = ({
  currency,
  fxRate,
  metrics,
  holdings,
  indices,
  watchlist,
  transactions,
  aiInsights,
  aiLoading,
  aiError,
  onRefreshAiInsights,
  onNavigate,
  onInspectAsset,
}) => {
  const [timeframe, setTimeframe] = useState<TimeframeKey>("1Y");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [hoveredSegment, setHoveredSegment] = useState<string | null>(null);

  const chartSeries = useMemo(
    () => getDynamicChartSeries(timeframe, metrics),
    [timeframe, metrics]
  );

  const { linePath, areaPath, benchPath, coords } = useMemo(() => {
    const step = 760 / (chartSeries.portfolioPoints.length - 1);
    const pts = chartSeries.portfolioPoints.map((p, i) => ({
      x: Math.round(i * step),
      y: p.y,
      label: p.label,
      pct: p.pct,
      benchPct: chartSeries.benchmarkPoints[i]?.pct ?? 0,
      benchY: chartSeries.benchmarkPoints[i]?.y ?? p.y,
    }));

    const line = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
    const area = `${line} L 760 210 L 0 210 Z`;
    const bench = pts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.benchY}`)
      .join(" ");
    return { linePath: line, areaPath: area, benchPath: bench, coords: pts };
  }, [chartSeries]);

  const { outperformers, lagging } = useMemo(() => {
    const active = holdings.filter((h) => h.qty > 0 && h.exchange !== "LIQUID");
    const sortedDesc = [...active].sort((a, b) => b.change24hPct - a.change24hPct);
    const sortedAsc = [...active].sort((a, b) => a.change24hPct - b.change24hPct);
    return {
      outperformers: sortedDesc.slice(0, 2),
      lagging: sortedAsc.slice(0, 2),
    };
  }, [holdings]);

  // Donut geometry (r=46, circumference = 2 * pi * 46 = 289.026)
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

  const totalValueDisplay = formatCurrency(
    convertFromInr(metrics.totalValueInr, currency, fxRate),
    currency
  );
  const investedDisplay = formatCurrency(
    convertFromInr(metrics.investedCapitalInr, currency, fxRate),
    currency
  );
  const totalReturnsDisplay = formatCurrency(
    convertFromInr(metrics.totalReturnsInr, currency, fxRate),
    currency,
    { signed: true }
  );
  const dailyPnlDisplay = formatCurrency(
    convertFromInr(metrics.dailyPnlInr, currency, fxRate),
    currency,
    { signed: true }
  );

  const activePoint = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Top 5 KPI Cards */}
      <section
        aria-label="Key portfolio metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-gutter-md items-stretch"
      >
        {/* KPI 1: Portfolio Value */}
        <article className="h-full bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-xs">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Portfolio Value
            </h2>
            <span
              className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary"
              aria-hidden="true"
            >
              account_balance_wallet
            </span>
          </header>
          <p className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {totalValueDisplay}
          </p>
          <div className="flex items-center justify-between gap-gutter-sm">
            <span
              className={`font-mono text-mono-sm tabular-nums inline-flex items-center gap-gutter-xs ${
                metrics.totalReturnsPct >= 0
                  ? "text-light-secondary dark:text-dark-secondary"
                  : "text-light-error dark:text-dark-error"
              }`}
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                {metrics.totalReturnsPct >= 0 ? "arrow_upward" : "arrow_downward"}
              </span>
              {formatPct(metrics.totalReturnsPct)}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              All-time
            </span>
          </div>
        </article>

        {/* KPI 2: Invested Capital */}
        <article className="h-full bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-xs">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Invested Capital
            </h2>
            <span
              className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
              aria-hidden="true"
            >
              savings
            </span>
          </header>
          <p className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
            {investedDisplay}
          </p>
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {metrics.activeHoldingsCount} active holdings
            </span>
          </div>
        </article>

        {/* KPI 3: Total Returns */}
        <article className="h-full bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-xs">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Total Returns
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
          <div className="flex items-center justify-between gap-gutter-sm">
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                metrics.totalReturnsPct >= 0
                  ? "text-light-secondary dark:text-dark-secondary"
                  : "text-light-error dark:text-dark-error"
              }`}
            >
              {formatPct(metrics.totalReturnsPct)} XIRR
            </span>
          </div>
        </article>

        {/* KPI 4: Daily Profit / Loss */}
        <article className="h-full bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-xs">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Daily Profit / Loss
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
          <div className="flex items-center justify-between gap-gutter-sm">
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                metrics.dailyPnlPct >= 0
                  ? "text-light-secondary dark:text-dark-secondary"
                  : "text-light-error dark:text-dark-error"
              }`}
            >
              {formatPct(metrics.dailyPnlPct)} today
            </span>
          </div>
        </article>

        {/* KPI 5: Risk Score */}
        <article className="h-full bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-xs">
            <h2 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Risk Score
            </h2>
            <span
              className="material-symbols-outlined text-[18px] text-light-tertiary dark:text-dark-tertiary"
              aria-hidden="true"
            >
              shield
            </span>
          </header>
          <div className="flex items-baseline gap-gutter-sm">
            <p className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {metrics.riskScore}
              <span className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                /100
              </span>
            </p>
          </div>
          <div className="flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={() => onNavigate("risk")}
              className="font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              {metrics.riskLabel} · β {metrics.weightedBeta.toFixed(2)}
            </button>
          </div>
        </article>
      </section>

      {/* Main Analytical Grid: Performance Chart + Asset Allocation */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-stretch">
        {/* Portfolio Performance Chart (8 cols) */}
        <article className="xl:col-span-8 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Portfolio Performance
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Cumulative return vs. NIFTY 50 &amp; S&amp;P 500 blended benchmark (Historical simulation)
              </p>
            </div>

            {/* Date Filters: 1D, 1W, 1M, 3M, 6M, 1Y, ALL */}
            <div
              role="tablist"
              aria-label="Chart timeframe"
              className="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
            >
              {TIMEFRAMES.map((tf) => {
                const active = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setTimeframe(tf);
                      setHoveredIdx(null);
                    }}
                    className={`px-gutter-sm py-gutter-xs rounded-sm font-mono text-mono-sm transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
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

          {/* Legend + Active Period Stat */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-lg flex-wrap">
              <div className="flex items-center gap-gutter-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  FinSight Portfolio
                </span>
                <span className="font-mono text-mono-sm text-light-secondary dark:text-dark-secondary tabular-nums">
                  {activePoint ? formatPct(activePoint.pct) : chartSeries.ret}
                </span>
              </div>
              <div className="flex items-center gap-gutter-sm">
                <span className="w-2.5 h-2.5 rounded-full bg-light-outline dark:bg-dark-outline" />
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Blended Benchmark
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  {activePoint ? formatPct(activePoint.benchPct) : chartSeries.bench}
                </span>
              </div>
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {activePoint
                ? `${activePoint.label} · Alpha ${formatPct(activePoint.pct - activePoint.benchPct)}`
                : `Sharpe ${chartSeries.sharpe} · Max DD ${chartSeries.maxDd}`}
            </span>
          </div>

          {/* Clean Precision SVG Chart with interactive hover */}
          <div className="w-full h-64 relative">
            <svg
              viewBox="0 0 760 240"
              className="w-full h-full overflow-visible"
              role="img"
              aria-label="Portfolio performance line chart"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#89CEFF" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#89CEFF" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {/* Horizontal Grid Lines */}
              <line
                x1="0"
                y1="30"
                x2="760"
                y2="30"
                stroke="#3E4850"
                strokeWidth="1"
                strokeDasharray="3 4"
                opacity="0.5"
              />
              <line
                x1="0"
                y1="90"
                x2="760"
                y2="90"
                stroke="#3E4850"
                strokeWidth="1"
                strokeDasharray="3 4"
                opacity="0.5"
              />
              <line
                x1="0"
                y1="150"
                x2="760"
                y2="150"
                stroke="#3E4850"
                strokeWidth="1"
                strokeDasharray="3 4"
                opacity="0.5"
              />
              <line x1="0" y1="210" x2="760" y2="210" stroke="#3E4850" strokeWidth="1" opacity="0.7" />

              {/* Benchmark Line */}
              <path
                d={benchPath}
                fill="none"
                stroke="#88929B"
                strokeWidth="1.75"
                strokeDasharray="4 4"
              />

              {/* Portfolio Area + Line */}
              <path d={areaPath} fill="url(#areaGrad)" />
              <path
                d={linePath}
                fill="none"
                stroke="#89CEFF"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Hover Crosshair & Active Point */}
              {activePoint ? (
                <>
                  <line
                    x1={activePoint.x}
                    y1="20"
                    x2={activePoint.x}
                    y2="210"
                    stroke="#89CEFF"
                    strokeWidth="1"
                    strokeDasharray="2 3"
                    opacity="0.65"
                  />
                  <circle cx={activePoint.x} cy={activePoint.benchY} r="3.5" fill="#88929B" />
                  <circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r="5"
                    fill="#89CEFF"
                    stroke="#0D1322"
                    strokeWidth="1.5"
                  />
                </>
              ) : (
                <circle
                  cx={coords[coords.length - 1].x}
                  cy={coords[coords.length - 1].y}
                  r="4.5"
                  fill="#89CEFF"
                />
              )}

              {/* Interactive Hit Zones */}
              {coords.map((pt, i) => (
                <rect
                  key={pt.label}
                  x={Math.max(0, pt.x - 42)}
                  y={10}
                  width={84}
                  height={205}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoveredIdx(i)}
                />
              ))}

              {/* X Axis Labels */}
              {chartSeries.labels.map((lbl, idx) => {
                const xPos = idx === 0 ? 0 : idx === chartSeries.labels.length - 1 ? 730 : idx * 190;
                return (
                  <text
                    key={lbl}
                    x={xPos}
                    y="232"
                    fill="#88929B"
                    fontSize="11"
                    fontFamily="Spline Sans Mono, monospace"
                  >
                    {lbl}
                  </text>
                );
              })}
            </svg>
          </div>
        </article>

        {/* Asset Allocation (4 cols) */}
        <article className="xl:col-span-4 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-lg">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Asset Allocation
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Exposure across markets &amp; asset classes
            </p>
          </div>

          {/* Donut + Center Figure */}
          <div className="flex items-center justify-center py-gutter-sm">
            <div className="relative w-40 h-40">
              <svg
                viewBox="0 0 120 120"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label="Asset allocation donut chart"
              >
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
                      className="transition-opacity duration-state-change cursor-pointer"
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
                    : "Holdings"}
                </span>
                <span className="font-headline text-headline-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
                  {hoveredSegment
                    ? hoveredSegment.split(" ")[0]
                    : metrics.activeHoldingsCount}
                </span>
              </div>
            </div>
          </div>

          {/* Breakdown List */}
          <div className="flex flex-col gap-gutter-sm">
            {donutSegments.map((seg) => (
              <div
                key={seg.assetClass}
                onMouseEnter={() => setHoveredSegment(seg.assetClass)}
                onMouseLeave={() => setHoveredSegment(null)}
                className="flex items-center justify-between rounded px-1 py-0.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-default"
              >
                <div className="flex items-center gap-gutter-sm">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: seg.colorHex }}
                  />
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

      {/* Market Overview Strip */}
      <section
        aria-label="Global market overview"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg"
      >
        {indices.map((idx) => (
          <button
            key={idx.id}
            type="button"
            onClick={() => onNavigate("markets")}
            className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg flex items-center justify-between text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors duration-state-change cursor-pointer"
          >
            <div>
              <p className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {idx.name}
              </p>
              <p className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
                {formatIndexValue(idx.value)}
              </p>
            </div>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                idx.changePct >= 0
                  ? "text-light-secondary dark:text-dark-secondary"
                  : "text-light-error dark:text-dark-error"
              }`}
            >
              {formatPct(idx.changePct)}
            </span>
          </button>
        ))}
      </section>

      {/* Movers + Watchlist + AI Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        {/* Top & Underperforming Assets (4 cols) */}
        <article className="lg:col-span-4 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Top &amp; Underperforming
          </h2>
          <div className="flex flex-col gap-gutter-sm">
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Outperformers (24h)
            </p>
            {outperformers.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-xs">
                No active equity holdings to rank.
              </p>
            ) : (
              outperformers.map((h, i) => (
              <button
                key={h.symbol}
                type="button"
                onClick={() => onInspectAsset(h.symbol)}
                className={`flex items-center justify-between py-gutter-xs text-left hover:opacity-85 cursor-pointer ${
                  i === 0 ? "border-b border-light-outline-variant dark:border-dark-outline-variant" : ""
                }`}
              >
                <div>
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {h.symbol}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {h.name} · {h.exchange}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                    {formatCurrency(h.ltpNative, h.nativeCurrency)}
                  </p>
                  <p className="font-mono text-mono-sm text-light-secondary dark:text-dark-secondary tabular-nums">
                    {formatPct(h.change24hPct)}
                  </p>
                </div>
              </button>
            ))
            )}
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Lagging (24h)
            </p>
            {lagging.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-xs">
                No active equity holdings to rank.
              </p>
            ) : (
              lagging.map((h, i) => (
              <button
                key={h.symbol}
                type="button"
                onClick={() => onInspectAsset(h.symbol)}
                className={`flex items-center justify-between py-gutter-xs text-left hover:opacity-85 cursor-pointer ${
                  i === 0 ? "border-b border-light-outline-variant dark:border-dark-outline-variant" : ""
                }`}
              >
                <div>
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {h.symbol}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {h.name} · {h.exchange}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                    {formatCurrency(h.ltpNative, h.nativeCurrency)}
                  </p>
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
            ))
            )}
          </div>
        </article>

        {/* Watchlist (4 cols) */}
        <article className="lg:col-span-4 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Watchlist
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("watchlist")}
              className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          <div className="flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {watchlist.length === 0 ? (
              <p className="py-gutter-md font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No symbols in watchlist. Click Manage to add tickers.
              </p>
            ) : (
              watchlist.slice(0, 4).map((w) => (
              <button
                key={w.symbol}
                type="button"
                onClick={() => onInspectAsset(w.symbol)}
                className="py-gutter-md flex items-center justify-between text-left hover:opacity-85 cursor-pointer"
              >
                <div>
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {w.symbol}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {w.name} · {w.exchange}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                    {formatCurrency(w.ltpNative, w.nativeCurrency)}
                  </p>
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

        {/* AI-Generated Market Insights (4 cols) */}
        <article className="lg:col-span-4 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span
                  className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  auto_awesome
                </span>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  AI Market Insights
                </h2>
              </div>
              <button
                type="button"
                onClick={onRefreshAiInsights}
                disabled={aiLoading}
                title="Refresh insights from live portfolio metrics"
                className="font-label text-label-sm text-light-tertiary dark:text-dark-tertiary hover:underline disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {aiLoading ? "Analyzing..." : `Estimate · ${aiInsights.confidencePct}% conf.`}
              </button>
            </header>

            {aiError && (
              <div className="p-gutter-sm rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm">
                {aiError}
              </div>
            )}

            {aiInsights.insights.map((ins, i) => (
              <div
                key={i}
                className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-xs"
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

          <footer className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Probabilistic estimates for informational analysis only — not financial advice or guaranteed returns.
            </p>
            <div className="flex items-center justify-between gap-gutter-sm">
              <button
                type="button"
                onClick={() => onNavigate("ai-assistant")}
                className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer text-left"
              >
                Open AI Intelligence →
              </button>
              <button
                type="button"
                onClick={onRefreshAiInsights}
                disabled={aiLoading}
                className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer disabled:opacity-50"
              >
                {aiLoading ? "Updating..." : "Refresh"}
              </button>
            </div>
          </footer>
        </article>
      </section>

      {/* Recent Transactions Table */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Recent Transactions
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("portfolio")}
            className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
          >
            View all holdings
          </button>
        </div>
        <div className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
                <th scope="col" className="py-gutter-md px-gutter-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-label text-label-md">Date</span>
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-label text-label-md">Asset</span>
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-label text-label-md">Type</span>
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-label text-label-md">Qty</span>
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-label text-label-md">Execution Price</span>
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-label text-label-md">Total Value</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {transactions.slice(0, 5).map((tx) => (
                <tr
                  key={tx.id}
                  className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors duration-state-change"
                >
                  <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                    <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {tx.date}
                    </span>
                  </td>
                  <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onInspectAsset(tx.symbol)}
                      className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                    >
                      {tx.symbol}
                    </button>
                  </td>
                  <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                    <span
                      className={`font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full ${
                        tx.type === "BUY"
                          ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
                          : "bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
                      }`}
                    >
                      {tx.type}
                    </span>
                  </td>
                  <td className="py-gutter-md px-gutter-lg text-right whitespace-nowrap">
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {tx.qty}
                    </span>
                  </td>
                  <td className="py-gutter-md px-gutter-lg text-right whitespace-nowrap">
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {formatCurrency(tx.executionPriceNative, tx.nativeCurrency)}
                    </span>
                  </td>
                  <td className="py-gutter-md px-gutter-lg text-right whitespace-nowrap">
                    <span className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {formatCurrency(tx.qty * tx.executionPriceNative, tx.nativeCurrency)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
