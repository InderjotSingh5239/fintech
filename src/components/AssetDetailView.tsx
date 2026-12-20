import React, { useEffect, useMemo, useState } from "react";
import type {
  AlertRule,
  CompanyProfile,
  CurrencyCode,
  HistoricalBar,
  Holding,
  MarketFeedMeta,
  MarketNewsItem,
  MarketUniverseItem,
  TechnicalIndicators,
  ThemeMode,
  Transaction,
  WatchlistItem,
} from "../types/investment";
import { apiFetch } from "../utils/api";
import { convertFromInr, formatCurrency, formatPct, toInr } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";
import { AssetTradingViewChart, type ChartDisplayMode } from "./TradingViewChart";

interface AssetDetailViewProps {
  asset: MarketUniverseItem;
  holding?: Holding;
  metrics: PortfolioMetrics;
  transactions: Transaction[];
  watchlist: WatchlistItem[];
  alerts: AlertRule[];
  currency: CurrencyCode;
  theme: ThemeMode;
  fxRate: number;
  backLabel: string;
  onBack: () => void;
  onTrade: (symbol: string) => void;
  onToggleWatchlist: (asset: MarketUniverseItem) => void;
  onAddAlert: (alert: Omit<AlertRule, "id" | "timestamp" | "triggered">) => void;
}

type AssetRange = "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";

export const AssetDetailView: React.FC<AssetDetailViewProps> = ({
  asset,
  holding,
  metrics,
  transactions,
  watchlist,
  alerts,
  currency,
  theme,
  fxRate,
  backLabel,
  onBack,
  onTrade,
  onToggleWatchlist,
  onAddAlert,
}) => {
  const [range, setRange] = useState<AssetRange>("3M");
  const [chartMode, setChartMode] = useState<ChartDisplayMode>("candlestick");
  const [alertDir, setAlertDir] = useState<"above" | "below">("above");
  const [alertPriceStr, setAlertPriceStr] = useState((asset.ltpNative * 1.05).toFixed(2));
  const [alertSaved, setAlertSaved] = useState(false);

  const [historyBars, setHistoryBars] = useState<HistoricalBar[]>([]);
  const [historyMeta, setHistoryMeta] = useState<MarketFeedMeta | null>(null);
  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [indicators, setIndicators] = useState<TechnicalIndicators | null>(null);
  const [companyNews, setCompanyNews] = useState<MarketNewsItem[]>([]);

  useEffect(() => {
    setAlertPriceStr((asset.ltpNative * 1.05).toFixed(2));
  }, [asset.symbol, asset.ltpNative]);

  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const [histRes, profRes, indRes, newsRes] = await Promise.all([
          apiFetch<{ bars: HistoricalBar[]; meta: MarketFeedMeta }>(
            `/api/market/history/${encodeURIComponent(asset.symbol)}?range=${range}`
          ),
          apiFetch<CompanyProfile>(`/api/market/profile/${encodeURIComponent(asset.symbol)}`).catch(() => null),
          apiFetch<TechnicalIndicators>(`/api/market/indicators/${encodeURIComponent(asset.symbol)}`).catch(() => null),
          apiFetch<{ items: MarketNewsItem[] }>(`/api/market/news?symbol=${encodeURIComponent(asset.symbol)}`).catch(() => null),
        ]);
        if (!cancelled) {
          setHistoryBars(Array.isArray(histRes.bars) ? histRes.bars : []);
          setHistoryMeta(histRes.meta ?? null);
          if (profRes) setProfile(profRes);
          if (indRes) setIndicators(indRes);
          if (newsRes && Array.isArray(newsRes.items)) setCompanyNews(newsRes.items);
        }
      } catch (err) {
        if (!cancelled) {
          setHistoryError(err instanceof Error ? err.message : "Failed to load chart history.");
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    }
    loadAll();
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

  const periodStats = useMemo(() => {
    if (historyBars.length === 0) {
      return { returnPct: 0, high: asset.ltpNative, low: asset.ltpNative, avgVolume: 0 };
    }
    const first = historyBars[0].close || 1;
    const last = historyBars[historyBars.length - 1].close;
    return {
      returnPct: ((last - first) / first) * 100,
      high: Math.max(...historyBars.map((b) => b.high)),
      low: Math.min(...historyBars.map((b) => b.low)),
      avgVolume: historyBars.reduce((acc, b) => acc + b.volume, 0) / historyBars.length,
    };
  }, [historyBars, asset.ltpNative]);

  const holdingValueInr = holding ? toInr(holding.qty * holding.ltpNative, holding.nativeCurrency, fxRate) : 0;
  const holdingCostInr = holding ? toInr(holding.qty * holding.avgCostNative, holding.nativeCurrency, fxRate) : 0;
  const holdingPnlInr = holdingValueInr - holdingCostInr;
  const holdingPnlPct = holdingCostInr > 0 ? (holdingPnlInr / holdingCostInr) * 100 : 0;
  const weightPct = metrics.totalValueInr > 0 ? (holdingValueInr / metrics.totalValueInr) * 100 : 0;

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
    <div className="flex flex-col gap-6">
      {/* Breadcrumb + Top Asset Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 font-label text-label-md text-light-primary dark:text-dark-primary hover:underline w-fit cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>{backLabel}</span>
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            {profile?.logo && (
              <img src={profile.logo} alt={asset.symbol} className="w-8 h-8 rounded-lg object-contain bg-white p-0.5" />
            )}
            <h2 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              {asset.symbol}
            </h2>
            <span className="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {profile?.name ?? asset.name} · {asset.exchange} · {profile?.sector ?? asset.sector}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onToggleWatchlist(asset)}
            className={`px-3.5 py-2 rounded-lg border font-label text-label-md cursor-pointer inline-flex items-center gap-1.5 ${
              isWatched
                ? "bg-light-primary/10 dark:bg-dark-primary/15 border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                : "bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-white/10"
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
            className="px-4 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
          >
            Trade {asset.symbol}
          </button>
        </div>
      </div>

      {/* TradingView Lightweight Chart + Position & Technicals */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <article className="xl:col-span-8 fs-card p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-baseline gap-3">
                <span className="font-headline text-display-lg tabular-nums">
                  {formatCurrency(asset.ltpNative, asset.nativeCurrency)}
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
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                {range} return: {formatPct(periodStats.returnPct)} · {historyMeta?.provider ?? "Market History"} (
                {historyMeta?.source === "live"
                  ? "Live"
                  : historyMeta?.source === "delayed"
                  ? "Delayed"
                  : "Demo Fallback"}
                )
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
                {(["candlestick", "area", "line"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChartMode(m)}
                    className={`px-2.5 py-1 rounded-md font-label text-label-sm capitalize cursor-pointer ${
                      chartMode === m
                        ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
                {(["1W", "1M", "3M", "6M", "1Y", "ALL"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`px-2.5 py-1 rounded-md font-mono text-mono-sm cursor-pointer ${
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
          </div>

          <div className="w-full min-h-[300px]">
            {historyLoading ? (
              <div className="w-full h-[300px] rounded-lg bg-light-surface-container dark:bg-dark-surface-container animate-pulse flex items-center justify-center font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Loading {range} OHLCV TradingView chart...
              </div>
            ) : historyError ? (
              <div className="w-full h-[300px] flex items-center justify-center font-body text-body-sm text-light-error dark:text-dark-error">
                {historyError}
              </div>
            ) : (
              <AssetTradingViewChart
                bars={historyBars}
                mode={chartMode}
                theme={theme}
                height={300}
                showVolume={true}
                currencySymbol={asset.nativeCurrency === "INR" ? "₹" : "$"}
              />
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-light-outline-variant dark:border-white/10">
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {range} High
              </p>
              <p className="font-mono text-mono-sm tabular-nums mt-0.5">
                {formatCurrency(periodStats.high, asset.nativeCurrency)}
              </p>
            </div>
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {range} Low
              </p>
              <p className="font-mono text-mono-sm tabular-nums mt-0.5">
                {formatCurrency(periodStats.low, asset.nativeCurrency)}
              </p>
            </div>
            <div>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Avg Volume
              </p>
              <p className="font-mono text-mono-sm tabular-nums mt-0.5">
                {Math.round(periodStats.avgVolume).toLocaleString("en-US")}
              </p>
            </div>
          </div>
        </article>

        {/* Position, Company Profile & Technical Indicators */}
        <article className="xl:col-span-4 fs-card p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Your Position
            </h3>
            {holding && holding.qty > 0 ? (
              <div className="flex flex-col gap-2">
                <div className="flex justify-between py-1.5 border-b border-light-outline-variant dark:border-white/10">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Quantity</span>
                  <span className="font-mono text-mono-sm tabular-nums">{holding.qty} units</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-light-outline-variant dark:border-white/10">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Avg Cost</span>
                  <span className="font-mono text-mono-sm tabular-nums">{formatCurrency(holding.avgCostNative, holding.nativeCurrency)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-light-outline-variant dark:border-white/10">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Value ({currency})</span>
                  <span className="font-mono text-mono-sm tabular-nums">
                    {formatCurrency(convertFromInr(holdingValueInr, currency, fxRate), currency)}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-light-outline-variant dark:border-white/10">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Unrealized P&amp;L</span>
                  <span
                    className={`font-mono text-mono-sm tabular-nums ${
                      holdingPnlInr >= 0 ? "text-light-secondary dark:text-dark-secondary" : "text-light-error dark:text-dark-error"
                    }`}
                  >
                    {formatCurrency(convertFromInr(holdingPnlInr, currency, fxRate), currency, { signed: true })} ({formatPct(holdingPnlPct)})
                  </span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Weight</span>
                  <span className="font-mono text-mono-sm tabular-nums">{weightPct.toFixed(1)}%</span>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No open position in {asset.symbol}. Click Trade to open one.
                </p>
              </div>
            )}
          </div>

          {/* Technical Indicators */}
          {indicators && (
            <div className="pt-3 border-t border-light-outline-variant dark:border-white/10 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h4 className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Technical Indicators
                </h4>
                <span
                  className={`font-mono text-[11px] px-2 py-0.5 rounded-full ${
                    indicators.signal === "Bullish"
                      ? "bg-dark-secondary/15 text-light-secondary dark:text-dark-secondary"
                      : indicators.signal === "Bearish"
                      ? "bg-dark-error/15 text-light-error dark:text-dark-error"
                      : "bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {indicators.signal}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">RSI (14)</p>
                  <p className="font-mono text-mono-sm tabular-nums">{indicators.rsi14 ?? "—"}</p>
                </div>
                <div>
                  <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">SMA (20)</p>
                  <p className="font-mono text-mono-sm tabular-nums">{indicators.sma20 ?? "—"}</p>
                </div>
                <div>
                  <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">MACD</p>
                  <p className="font-mono text-mono-sm tabular-nums">{indicators.macd ?? "—"}</p>
                </div>
              </div>
            </div>
          )}

          {/* Company Fundamentals */}
          <div className="pt-3 border-t border-light-outline-variant dark:border-white/10 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h4 className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Company Fundamentals
              </h4>
              {profile?.weburl && (
                <a
                  href={profile.weburl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline"
                >
                  Website ↗
                </a>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Beta</p>
                <p className="font-mono text-mono-sm tabular-nums">{(profile?.beta ?? asset.beta).toFixed(2)}</p>
              </div>
              <div>
                <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">P/E</p>
                <p className="font-mono text-mono-sm tabular-nums">
                  {asset.peRatio > 0 ? `${asset.peRatio.toFixed(1)}x` : "—"}
                </p>
              </div>
              <div>
                <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">Mkt Cap</p>
                <p className="font-mono text-mono-sm tabular-nums">{profile?.marketCapLabel ?? asset.marketCapLabel}</p>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Price Alert Setup + Execution History + Company News */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <article className="lg:col-span-5 fs-card p-5 flex flex-col gap-3">
          <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Set Price Alert
          </h3>
          <form onSubmit={handleCreateAlert} className="flex flex-wrap items-end gap-2">
            <select
              value={alertDir}
              onChange={(e) => setAlertDir(e.target.value as "above" | "below")}
              className="px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 font-label text-label-md"
            >
              <option value="above">Crosses Above</option>
              <option value="below">Drops Below</option>
            </select>
            <input
              type="number"
              step="any"
              min="0.01"
              value={alertPriceStr}
              onChange={(e) => setAlertPriceStr(e.target.value)}
              className="flex-1 min-w-[110px] px-3 py-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 font-mono text-mono-sm tabular-nums"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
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
            <div className="flex flex-col gap-1.5 pt-2 border-t border-light-outline-variant dark:border-white/10">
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

        <article className="lg:col-span-7 fs-card p-5 flex flex-col gap-3">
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
                  <tr className="border-b border-light-outline-variant dark:border-white/10">
                    <th className="py-2 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Date</th>
                    <th className="py-2 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Type</th>
                    <th className="py-2 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Qty</th>
                    <th className="py-2 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Price</th>
                    <th className="py-2 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-white/10">
                  {assetTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2 font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {tx.date}
                      </td>
                      <td className="py-2 font-mono text-mono-sm">{tx.type}</td>
                      <td className="py-2 text-right font-mono text-mono-sm tabular-nums">{tx.qty}</td>
                      <td className="py-2 text-right font-mono text-mono-sm tabular-nums">
                        {formatCurrency(tx.executionPriceNative, tx.nativeCurrency)}
                      </td>
                      <td className="py-2 text-right font-mono text-mono-sm tabular-nums">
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

      {companyNews.length > 0 && (
        <section className="fs-card p-5 flex flex-col gap-3">
          <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Latest News · {asset.symbol}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {companyNews.slice(0, 4).map((n) => (
              <a
                key={n.id}
                href={n.url}
                target="_blank"
                rel="noreferrer noopener"
                className="p-3 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 hover:border-light-primary/40 dark:hover:border-dark-primary/40 flex flex-col gap-1"
              >
                <span className="font-mono text-[10px] uppercase text-light-primary dark:text-dark-primary">
                  {n.source} · {new Date(n.datetime * 1000).toLocaleDateString()}
                </span>
                <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface line-clamp-2">
                  {n.headline}
                </p>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
