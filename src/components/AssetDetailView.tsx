import React, { useEffect, useMemo, useState } from "react";
import type {
  AlertRule,
  CurrencyCode,
  HistoricalBar,
  Holding,
  MarketFeedMeta,
  MarketUniverseItem,
  Transaction,
  WatchlistItem,
} from "../types/investment";
import { convertFromInr, formatCurrency, formatPct, toInr } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";

interface AssetDetailViewProps {
  asset: MarketUniverseItem;
  holding?: Holding;
  metrics: PortfolioMetrics;
  transactions: Transaction[];
  watchlist: WatchlistItem[];
  alerts: AlertRule[];
  currency: CurrencyCode;
  fxRate: number;
  backLabel: string;
  onBack: () => void;
  onTrade: (symbol: string) => void;
  onToggleWatchlist: (asset: MarketUniverseItem) => void;
  onAddAlert: (alert: Omit<AlertRule, "id" | "timestamp" | "triggered">) => void;
}

type AssetRange = "1W" | "1M" | "3M" | "1Y";

export const AssetDetailView: React.FC<AssetDetailViewProps> = ({
  asset,
  holding,
  metrics,
  transactions,
  watchlist,
  alerts,
  currency,
  fxRate,
  backLabel,
  onBack,
  onTrade,
  onToggleWatchlist,
  onAddAlert,
}) => {
  const [range, setRange] = useState<AssetRange>("3M");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [alertDir, setAlertDir] = useState<"above" | "below">("above");
  const [alertPriceStr, setAlertPriceStr] = useState((asset.ltpNative * 1.05).toFixed(2));
  const [alertSaved, setAlertSaved] = useState(false);

  const [historyBars, setHistoryBars] = useState<HistoricalBar[]>([]);
  const [historyMeta, setHistoryMeta] = useState<MarketFeedMeta | null>(null);
  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    setAlertPriceStr((asset.ltpNative * 1.05).toFixed(2));
  }, [asset.symbol, asset.ltpNative]);

  useEffect(() => {
    let cancelled = false;
    async function loadHistory() {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const res = await fetch(
          `/api/market/history/${encodeURIComponent(asset.symbol)}?range=${range}`
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Unable to fetch historical bars.");
        }
        if (!cancelled) {
          setHistoryBars(Array.isArray(data.bars) ? data.bars : []);
          setHistoryMeta(data.meta ?? null);
        }
      } catch (err) {
        if (!cancelled) {
          setHistoryError(err instanceof Error ? err.message : "Failed to load chart history.");
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    }
    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [asset.symbol, range]);

  const isWatched = watchlist.some((w) => w.symbol === asset.symbol);
  const assetTransactions = useMemo(
    () => transactions.filter((t) => t.symbol === asset.symbol),
    [transactions, asset.symbol]
  );
  const assetAlerts = useMemo(
    () => alerts.filter((a) => a.symbol === asset.symbol),
    [alerts, asset.symbol]
  );

  // Build SVG path from API-returned OHLCV bars (live/delayed or demonstration fallback)
  const priceSeries = useMemo(() => {
    const points =
      historyBars.length >= 2
        ? historyBars.map((b) => ({
            label: b.label,
            date: b.date,
            price: b.close,
            open: b.open,
            high: b.high,
            low: b.low,
            volume: b.volume,
          }))
        : [
            {
              label: "Start",
              date: "",
              price: asset.ltpNative,
              open: asset.ltpNative,
              high: asset.ltpNative,
              low: asset.ltpNative,
              volume: 0,
            },
            {
              label: "Now",
              date: "",
              price: asset.ltpNative,
              open: asset.ltpNative,
              high: asset.ltpNative,
              low: asset.ltpNative,
              volume: 0,
            },
          ];

    const n = points.length;
    const minVal = Math.min(...points.map((p) => p.low)) * 0.994;
    const maxVal = Math.max(...points.map((p) => p.high)) * 1.006;
    const span = maxVal - minVal || 1;
    const coords = points.map((p, i) => ({
      ...p,
      x: Math.round((i / (n - 1)) * 720),
      y: Math.round(185 - ((p.price - minVal) / span) * 145),
    }));

    const line = coords.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
    const area = `${line} L 720 200 L 0 200 Z`;
    const firstClose = points[0].price;
    const lastClose = points[n - 1].price;
    const periodReturnPct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;
    const periodHigh = Math.max(...points.map((p) => p.high));
    const periodLow = Math.min(...points.map((p) => p.low));
    const avgVolume =
      points.reduce((acc, p) => acc + p.volume, 0) / Math.max(1, points.length);

    return { coords, line, area, periodReturnPct, periodHigh, periodLow, avgVolume };
  }, [historyBars, asset.ltpNative]);

  const activePoint = hoverIdx !== null ? priceSeries.coords[hoverIdx] : null;

  const holdingValueInr = holding
    ? toInr(holding.qty * holding.ltpNative, holding.nativeCurrency, fxRate)
    : 0;
  const holdingCostInr = holding
    ? toInr(holding.qty * holding.avgCostNative, holding.nativeCurrency, fxRate)
    : 0;
  const holdingPnlInr = holdingValueInr - holdingCostInr;
  const holdingPnlPct = holdingCostInr > 0 ? (holdingPnlInr / holdingCostInr) * 100 : 0;
  const weightPct =
    metrics.totalValueInr > 0 ? (holdingValueInr / metrics.totalValueInr) * 100 : 0;

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(alertPriceStr);
    if (!Number.isFinite(target) || target <= 0) return;
    onAddAlert({
      symbol: asset.symbol,
      conditionType: alertDir,
      targetPrice: target,
      condition: `Price crosses ${alertDir} ${formatCurrency(target, asset.nativeCurrency)}`,
      active: true,
    });
    setAlertSaved(true);
    setTimeout(() => setAlertSaved(false), 2500);
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Breadcrumb + Top Asset Header */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-xs">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-gutter-xs font-label text-label-md text-light-primary dark:text-dark-primary hover:underline w-fit cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>{backLabel}</span>
          </button>
          <div className="flex items-baseline gap-gutter-md flex-wrap">
            <h2 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              {asset.symbol}
            </h2>
            <span className="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {asset.name} · {asset.exchange} · {asset.sector}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm flex-wrap">
          <button
            type="button"
            onClick={() => onToggleWatchlist(asset)}
            className={`px-gutter-md py-gutter-sm rounded border font-label text-label-md cursor-pointer inline-flex items-center gap-gutter-xs ${
              isWatched
                ? "bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                : "bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">
              {isWatched ? "bookmark_added" : "bookmark_add"}
            </span>
            <span>{isWatched ? "Watching" : "Add to Watchlist"}</span>
          </button>
          <button
            type="button"
            onClick={() => onTrade(asset.symbol)}
            className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
          >
            Trade {asset.symbol}
          </button>
        </div>
      </div>

      {/* Price Chart + Position Summary */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="xl:col-span-8 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <div className="flex items-baseline gap-gutter-md">
                <span className="font-headline text-display-lg tabular-nums">
                  {formatCurrency(
                    activePoint ? activePoint.price : asset.ltpNative,
                    asset.nativeCurrency
                  )}
                </span>
                <span
                  className={`font-mono text-mono-lg tabular-nums ${
                    asset.change24hPct >= 0
                      ? "text-light-secondary dark:text-dark-secondary"
                      : "text-light-error dark:text-dark-error"
                  }`}
                >
                  {formatPct(asset.change24hPct)} (24h)
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                {range} return: {formatPct(priceSeries.periodReturnPct)} ·{" "}
                {activePoint
                  ? `${activePoint.date || activePoint.label} · O ${formatCurrency(
                      activePoint.open,
                      asset.nativeCurrency
                    )} H ${formatCurrency(activePoint.high, asset.nativeCurrency)} L ${formatCurrency(
                      activePoint.low,
                      asset.nativeCurrency
                    )}`
                  : `${historyMeta?.provider ?? "Market History"} (${
                      historyMeta?.source === "live"
                        ? "Live"
                        : historyMeta?.source === "delayed"
                        ? "Delayed"
                        : "Demo Fallback"
                    })`}
              </p>
            </div>

            <div className="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
              {(["1W", "1M", "3M", "1Y"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRange(r);
                    setHoverIdx(null);
                  }}
                  className={`px-gutter-sm py-gutter-xs rounded-sm font-mono text-mono-sm cursor-pointer ${
                    range === r
                      ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full h-56 relative">
            {historyLoading ? (
              <div className="w-full h-full flex items-center justify-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Loading {range} OHLCV history...
              </div>
            ) : historyError ? (
              <div className="w-full h-full flex items-center justify-center font-body text-body-sm text-light-error dark:text-dark-error">
                {historyError}
              </div>
            ) : (
              <svg
                viewBox="0 0 720 215"
                className="w-full h-full overflow-visible"
                onMouseLeave={() => setHoverIdx(null)}
              >
                <defs>
                  <linearGradient id="assetAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4EDEA3" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#4EDEA3" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <line x1="0" y1="45" x2="720" y2="45" stroke="#3E4850" strokeDasharray="3 4" opacity="0.45" />
                <line x1="0" y1="120" x2="720" y2="120" stroke="#3E4850" strokeDasharray="3 4" opacity="0.45" />
                <line x1="0" y1="200" x2="720" y2="200" stroke="#3E4850" opacity="0.65" />

                <path d={priceSeries.area} fill="url(#assetAreaGrad)" />
                <path
                  d={priceSeries.line}
                  fill="none"
                  stroke="#4EDEA3"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {activePoint && (
                  <>
                    <line
                      x1={activePoint.x}
                      y1="20"
                      x2={activePoint.x}
                      y2="200"
                      stroke="#4EDEA3"
                      strokeDasharray="2 3"
                      opacity="0.65"
                    />
                    <circle
                      cx={activePoint.x}
                      cy={activePoint.y}
                      r="5"
                      fill="#4EDEA3"
                      stroke="#0D1322"
                      strokeWidth="1.5"
                    />
                  </>
                )}

                {priceSeries.coords.map((pt, idx) => (
                  <rect
                    key={pt.label + idx}
                    x={Math.max(0, pt.x - 16)}
                    y={10}
                    width={32}
                    height={195}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoverIdx(idx)}
                  />
                ))}
              </svg>
            )}
          </div>

          <div className="grid grid-cols-3 gap-gutter-md pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant">
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {range} High
              </p>
              <p className="font-mono text-mono-sm tabular-nums mt-0.5">
                {formatCurrency(priceSeries.periodHigh, asset.nativeCurrency)}
              </p>
            </div>
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {range} Low
              </p>
              <p className="font-mono text-mono-sm tabular-nums mt-0.5">
                {formatCurrency(priceSeries.periodLow, asset.nativeCurrency)}
              </p>
            </div>
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Avg Volume
              </p>
              <p className="font-mono text-mono-sm tabular-nums mt-0.5">
                {Math.round(priceSeries.avgVolume).toLocaleString("en-US")}
              </p>
            </div>
          </div>
        </article>

        {/* Position & Fundamentals Card */}
        <article className="xl:col-span-4 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-md">
            <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Your Position
            </h3>
            {holding && holding.qty > 0 ? (
              <div className="flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Quantity Held
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums">
                    {Number.isInteger(holding.qty) ? holding.qty : holding.qty.toFixed(2)} units
                  </span>
                </div>
                <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Average Cost
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums">
                    {formatCurrency(holding.avgCostNative, holding.nativeCurrency)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Market Value ({currency})
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums">
                    {formatCurrency(convertFromInr(holdingValueInr, currency, fxRate), currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Unrealized P&amp;L
                  </span>
                  <span
                    className={`font-mono text-mono-sm tabular-nums ${
                      holdingPnlInr >= 0
                        ? "text-light-secondary dark:text-dark-secondary"
                        : "text-light-error dark:text-dark-error"
                    }`}
                  >
                    {formatCurrency(convertFromInr(holdingPnlInr, currency, fxRate), currency, {
                      signed: true,
                    })}{" "}
                    ({formatPct(holdingPnlPct)})
                  </span>
                </div>
                <div className="flex items-center justify-between py-gutter-xs">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Portfolio Weight
                  </span>
                  <span className="font-mono text-mono-sm tabular-nums">{weightPct.toFixed(1)}%</span>
                </div>
              </div>
            ) : (
              <div className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  You do not hold an open position in {asset.symbol}. Click Trade to open one.
                </p>
              </div>
            )}
          </div>

          <div className="pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-gutter-sm">
            <h4 className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Key Fundamentals
            </h4>
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Beta
                </p>
                <p className="font-mono text-mono-sm tabular-nums">{asset.beta.toFixed(2)}</p>
              </div>
              <div>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  P/E
                </p>
                <p className="font-mono text-mono-sm tabular-nums">{asset.peRatio.toFixed(1)}x</p>
              </div>
              <div>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Cap
                </p>
                <p className="font-mono text-mono-sm tabular-nums">{asset.marketCapLabel}</p>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Price Alert Setup + Asset Transactions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-5 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
          <div>
            <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Set Price Alert
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Receive an alert when {asset.symbol} crosses your threshold
            </p>
          </div>
          <form onSubmit={handleCreateAlert} className="flex flex-wrap items-end gap-gutter-sm">
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Condition
              </label>
              <select
                value={alertDir}
                onChange={(e) => setAlertDir(e.target.value as "above" | "below")}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
              >
                <option value="above">Crosses Above</option>
                <option value="below">Drops Below</option>
              </select>
            </div>
            <div className="flex flex-col gap-gutter-xs flex-1 min-w-[120px]">
              <label className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Target ({asset.nativeCurrency})
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={alertPriceStr}
                onChange={(e) => setAlertPriceStr(e.target.value)}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
            >
              Add Alert
            </button>
          </form>
          {alertSaved && (
            <p className="font-body text-body-sm text-light-secondary dark:text-dark-secondary">
              Alert saved for {asset.symbol}.
            </p>
          )}
          {assetAlerts.length > 0 && (
            <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
              {assetAlerts.map((al) => (
                <div key={al.id} className="flex items-center justify-between text-body-sm">
                  <span>{al.condition}</span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {al.timestamp}
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="lg:col-span-7 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
          <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Execution History ({asset.symbol})
          </h3>
          {assetTransactions.length === 0 ? (
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No transactions recorded for {asset.symbol} yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <th className="py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Date</th>
                    <th className="py-gutter-sm font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Type</th>
                    <th className="py-gutter-sm text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Qty</th>
                    <th className="py-gutter-sm text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Price</th>
                    <th className="py-gutter-sm text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {assetTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-gutter-sm font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {tx.date}
                      </td>
                      <td className="py-gutter-sm">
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
                      <td className="py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                        {tx.qty}
                      </td>
                      <td className="py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                        {formatCurrency(tx.executionPriceNative, tx.nativeCurrency)}
                      </td>
                      <td className="py-gutter-sm text-right font-mono text-mono-sm tabular-nums">
                        {formatCurrency(tx.qty * tx.executionPriceNative, tx.nativeCurrency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>
    </div>
  );
};
