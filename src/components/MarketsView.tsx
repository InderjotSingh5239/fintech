import React, { useMemo, useState } from "react";
import type {
  Exchange,
  MarketFeedMeta,
  MarketIndex,
  MarketUniverseItem,
  WatchlistItem,
} from "../types/investment";
import { formatCurrency, formatIndexValue, formatPct } from "../utils/formatters";

interface MarketsViewProps {
  indices: MarketIndex[];
  universe: MarketUniverseItem[];
  watchlist: WatchlistItem[];
  fxRate: number;
  marketFeedMeta: MarketFeedMeta | null;
  marketRefreshing: boolean;
  onRefreshMarketData: () => void;
  onToggleWatchlist: (item: MarketUniverseItem) => void;
  onInspectAsset: (symbol: string) => void;
  onQuickTrade: (symbol: string) => void;
}

export const MarketsView: React.FC<MarketsViewProps> = ({
  indices,
  universe,
  watchlist,
  fxRate,
  marketFeedMeta,
  marketRefreshing,
  onRefreshMarketData,
  onToggleWatchlist,
  onInspectAsset,
  onQuickTrade,
}) => {
  const [selectedIndexId, setSelectedIndexId] = useState(indices[0]?.id ?? "nifty50");
  const [exchangeFilter, setExchangeFilter] = useState<"ALL" | Exchange>("ALL");
  const [query, setQuery] = useState("");

  const activeIndex = indices.find((i) => i.id === selectedIndexId) ?? indices[0];
  const watchedSet = useMemo(() => new Set(watchlist.map((w) => w.symbol)), [watchlist]);

  const filteredUniverse = useMemo(() => {
    const q = query.trim().toLowerCase();
    return universe
      .filter((u) => (exchangeFilter === "ALL" ? true : u.exchange === exchangeFilter))
      .filter(
        (u) =>
          !q ||
          u.symbol.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          u.sector.toLowerCase().includes(q)
      );
  }, [universe, exchangeFilter, query]);

  const sparklinePath = useMemo(() => {
    if (!activeIndex) return "";
    const min = Math.min(...activeIndex.series);
    const max = Math.max(...activeIndex.series);
    const span = max - min || 1;
    return activeIndex.series
      .map((val, idx) => {
        const x = (idx / (activeIndex.series.length - 1)) * 560;
        const y = 125 - ((val - min) / span) * 100;
        return `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");
  }, [activeIndex]);

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Market Feed Provenance & Refresh Bar */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-gutter-sm flex-wrap">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Feed Source: {marketFeedMeta?.provider ?? "Demonstration Baseline"}
            </span>
            <span
              className={`font-mono text-mono-sm px-gutter-sm py-0.5 rounded-full ${
                marketFeedMeta?.source === "demonstration" || !marketFeedMeta
                  ? "bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container"
                  : "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
              }`}
            >
              {marketFeedMeta?.source === "live"
                ? "LIVE"
                : marketFeedMeta?.source === "delayed"
                ? "DELAYED"
                : "DEMONSTRATION"}
            </span>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {marketFeedMeta?.fallbackReason
              ? marketFeedMeta.fallbackReason
              : marketFeedMeta?.fetchedAt
              ? `Last synced ${new Date(marketFeedMeta.fetchedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })} · ${marketFeedMeta.liveCount ?? 0}/${marketFeedMeta.totalCount ?? 0} live quotes`
              : "Checking external market feed availability..."}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshMarketData}
          disabled={marketRefreshing}
          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-primary dark:text-dark-primary hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            refresh
          </span>
          <span>{marketRefreshing ? "Syncing Quotes..." : "Refresh Market Data"}</span>
        </button>
      </section>

      {/* Index Cards Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        {indices.map((idx) => {
          const selected = idx.id === activeIndex?.id;
          return (
            <button
              key={idx.id}
              type="button"
              onClick={() => setSelectedIndexId(idx.id)}
              className={`rounded-md p-gutter-lg border text-left transition-colors duration-state-change cursor-pointer ${
                selected
                  ? "bg-light-surface-container-high dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary"
                  : "bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {idx.name} · {idx.region}
                </span>
                <span
                  className={`font-mono text-mono-sm tabular-nums ${
                    idx.changePct >= 0
                      ? "text-light-secondary dark:text-dark-secondary"
                      : "text-light-error dark:text-dark-error"
                  }`}
                >
                  {formatPct(idx.changePct)}
                </span>
              </div>
              <p className="font-headline text-headline-md tabular-nums mt-2 text-light-on-surface dark:text-dark-on-surface">
                {formatIndexValue(idx.value)}
              </p>
              <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-1">
                H {formatIndexValue(idx.high)} · L {formatIndexValue(idx.low)}
              </p>
            </button>
          );
        })}
      </section>

      {/* Active Index Intraday Trajectory + FX Benchmark */}
      {activeIndex && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg">
          <article className="xl:col-span-8 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between flex-wrap gap-gutter-sm">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {activeIndex.name} Intraday Session
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeIndex.region} Benchmark Index ·{" "}
                  {marketFeedMeta?.source === "delayed" || marketFeedMeta?.source === "live"
                    ? marketFeedMeta.provider
                    : "Demonstration trajectory"}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-mono-lg tabular-nums">
                  {formatIndexValue(activeIndex.value)}
                </p>
                <p
                  className={`font-mono text-mono-sm tabular-nums ${
                    activeIndex.changePct >= 0
                      ? "text-light-secondary dark:text-dark-secondary"
                      : "text-light-error dark:text-dark-error"
                  }`}
                >
                  {formatPct(activeIndex.changePct)}
                </p>
              </div>
            </div>

            <div className="w-full h-40">
              <svg viewBox="0 0 560 140" className="w-full h-full overflow-visible">
                <line x1="0" y1="35" x2="560" y2="35" stroke="#3E4850" strokeDasharray="3 4" opacity="0.45" />
                <line x1="0" y1="85" x2="560" y2="85" stroke="#3E4850" strokeDasharray="3 4" opacity="0.45" />
                <line x1="0" y1="130" x2="560" y2="130" stroke="#3E4850" opacity="0.6" />
                <path
                  d={sparklinePath}
                  fill="none"
                  stroke={activeIndex.changePct >= 0 ? "#4EDEA3" : "#FFB4AB"}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </article>

          <article className="xl:col-span-4 bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                FX &amp; Market Breadth
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Cross-border settlement &amp; breadth ratios
              </p>
            </div>
            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                <span className="font-body text-body-md">USD / INR Spot</span>
                <span className="font-mono text-mono-lg tabular-nums">₹{fxRate.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant dark:border-dark-outline-variant">
                <span className="font-body text-body-md">NSE Advances / Declines</span>
                <span className="font-mono text-mono-sm tabular-nums text-light-secondary dark:text-dark-secondary">
                  34 / 16
                </span>
              </div>
              <div className="flex items-center justify-between py-gutter-xs">
                <span className="font-body text-body-md">India VIX (Simulated)</span>
                <span className="font-mono text-mono-sm tabular-nums">13.84 (-2.1%)</span>
              </div>
            </div>
          </article>
        </section>
      )}

      {/* Equity & ETF Screener */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(["ALL", "NSE", "NASDAQ", "LIQUID"] as const).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setExchangeFilter(ex)}
                className={`px-gutter-md py-gutter-xs rounded-sm font-mono text-mono-sm cursor-pointer ${
                  exchangeFilter === ex
                    ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {ex}
              </button>
            ))}
          </div>

          <input
            type="search"
            placeholder="Search symbol or sector..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search market screener"
            className="px-gutter-md py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary w-60"
          />
        </div>

        <div className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
                <th className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Instrument</th>
                <th className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Sector</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">LTP</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">24h</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Beta</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">P/E</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filteredUniverse.map((item) => {
                const watched = watchedSet.has(item.symbol);
                return (
                  <tr
                    key={item.symbol}
                    className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                  >
                    <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectAsset(item.symbol)}
                        className="text-left hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                      >
                        <p className="font-title text-title-md">{item.symbol}</p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {item.name} · {item.exchange}
                        </p>
                      </button>
                    </td>
                    <td className="py-gutter-md px-gutter-lg font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {item.sector}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(item.ltpNative, item.nativeCurrency)}
                    </td>
                    <td
                      className={`py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                        item.change24hPct >= 0
                          ? "text-light-secondary dark:text-dark-secondary"
                          : "text-light-error dark:text-dark-error"
                      }`}
                    >
                      {formatPct(item.change24hPct)}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {item.beta.toFixed(2)}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {item.peRatio.toFixed(1)}x
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-gutter-sm">
                        <button
                          type="button"
                          onClick={() => onToggleWatchlist(item)}
                          aria-label={watched ? `Remove ${item.symbol} from watchlist` : `Add ${item.symbol} to watchlist`}
                          className={`px-gutter-sm py-gutter-xs rounded border font-label text-label-sm cursor-pointer ${
                            watched
                              ? "border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary bg-light-surface-container-high dark:bg-dark-surface-container-high"
                              : "border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                          }`}
                        >
                          {watched ? "Watching" : "+ Watch"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickTrade(item.symbol)}
                          className="px-gutter-sm py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 cursor-pointer"
                        >
                          Trade
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
