import React, { useEffect, useMemo, useState } from "react";
import type {
  Exchange,
  MarketFeedMeta,
  MarketIndex,
  MarketNewsItem,
  MarketUniverseItem,
  ThemeMode,
  WatchlistItem,
} from "../types/investment";
import { apiFetch } from "../utils/api";
import { formatCurrency, formatIndexValue, formatPct } from "../utils/formatters";
import { PortfolioComparisonChart } from "./TradingViewChart";

interface MarketsViewProps {
  theme: ThemeMode;
  indices: MarketIndex[];
  universe: MarketUniverseItem[];
  watchlist: WatchlistItem[];
  news: MarketNewsItem[];
  newsMeta: MarketFeedMeta | null;
  fxRate: number;
  marketFeedMeta: MarketFeedMeta | null;
  marketRefreshing: boolean;
  onRefreshMarketData: () => void;
  onToggleWatchlist: (item: MarketUniverseItem) => void;
  onInspectAsset: (symbol: string) => void;
  onQuickTrade: (symbol: string) => void;
}

export const MarketsView: React.FC<MarketsViewProps> = ({
  theme,
  indices,
  universe,
  watchlist,
  news,
  newsMeta,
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
  const [searchResults, setSearchResults] = useState<MarketUniverseItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  const activeIndex = indices.find((i) => i.id === selectedIndexId) ?? indices[0];
  const watchedSet = useMemo(() => new Set(watchlist.map((w) => w.symbol)), [watchlist]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<{ results: MarketUniverseItem[] }>(
          `/api/market/search?q=${encodeURIComponent(q)}`
        );
        if (!cancelled && Array.isArray(res.results)) {
          setSearchResults(res.results);
        }
      } catch {
        // Keep local filter
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  const filteredUniverse = useMemo(() => {
    const source = searchResults ?? universe;
    const q = query.trim().toLowerCase();
    return source
      .filter((u) => (exchangeFilter === "ALL" ? true : u.exchange === exchangeFilter))
      .filter(
        (u) =>
          !q ||
          searchResults !== null ||
          u.symbol.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          u.sector.toLowerCase().includes(q)
      );
  }, [universe, searchResults, exchangeFilter, query]);

  const indexChartPoints = useMemo(() => {
    if (!activeIndex) return [];
    const today = new Date();
    const len = activeIndex.series.length;
    const base = activeIndex.series[0] || 1;
    return activeIndex.series.map((val, idx) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (len - 1 - idx));
      return {
        time: d.toISOString().slice(0, 10),
        value: Number((((val - base) / base) * 100).toFixed(2)),
      };
    });
  }, [activeIndex]);

  return (
    <div className="flex flex-col gap-6">
      {/* Market Feed Provenance & Refresh Bar */}
      <section className="fs-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Feed Source: {marketFeedMeta?.provider ?? "Demonstration Baseline"}
            </span>
            <span
              className={`font-mono text-[11px] px-2.5 py-0.5 rounded-full ${
                marketFeedMeta?.source === "demonstration" || !marketFeedMeta
                  ? "bg-light-tertiary-container dark:bg-dark-tertiary/15 text-light-on-tertiary-container dark:text-dark-tertiary"
                  : "bg-light-secondary-container dark:bg-dark-secondary/15 text-light-on-secondary-container dark:text-dark-secondary"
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
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-white/10 font-label text-label-md text-light-primary dark:text-dark-primary hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            refresh
          </span>
          <span>{marketRefreshing ? "Syncing Quotes..." : "Refresh Market Data"}</span>
        </button>
      </section>

      {/* Index Cards Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {indices.map((idx) => {
          const selected = idx.id === activeIndex?.id;
          return (
            <button
              key={idx.id}
              type="button"
              onClick={() => setSelectedIndexId(idx.id)}
              className={`rounded-xl p-4 border text-left transition-colors cursor-pointer ${
                selected
                  ? "bg-light-primary/10 dark:bg-dark-primary/10 border-light-primary dark:border-dark-primary"
                  : "fs-card hover:border-light-primary/40 dark:hover:border-dark-primary/40"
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
              <p className="font-headline text-headline-md tabular-nums mt-1.5">
                {formatIndexValue(idx.value)}
              </p>
              <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums mt-1">
                H {formatIndexValue(idx.high)} · L {formatIndexValue(idx.low)}
              </p>
            </button>
          );
        })}
      </section>

      {/* Active Index TradingView Chart + FX Reference */}
      {activeIndex && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <article className="xl:col-span-8 fs-card p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {activeIndex.name} Session Trajectory
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeIndex.region} Benchmark · Trailing Session Return %
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-mono-lg tabular-nums">{formatIndexValue(activeIndex.value)}</p>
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
            <PortfolioComparisonChart
              points={indexChartPoints}
              theme={theme}
              height={200}
              primaryLabel={activeIndex.name}
            />
          </article>

          <article className="xl:col-span-4 fs-card p-5 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                FX &amp; Settlement Reference
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Cross-border conversion &amp; provider coverage
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between py-2 border-b border-light-outline-variant dark:border-white/10">
                <span className="font-body text-body-md">USD / INR Spot</span>
                <span className="font-mono text-mono-lg tabular-nums">₹{fxRate.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-light-outline-variant dark:border-white/10">
                <span className="font-body text-body-md">US Quotes Provider</span>
                <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">Finnhub</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="font-body text-body-md">India NSE Provider</span>
                <span className="font-mono text-mono-sm text-light-secondary dark:text-dark-secondary">
                  Yahoo Finance
                </span>
              </div>
            </div>
          </article>
        </section>
      )}

      {/* Equity & ETF Screener */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
            {(["ALL", "NSE", "NASDAQ", "LIQUID"] as const).map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setExchangeFilter(ex)}
                className={`px-3 py-1 rounded-md font-mono text-mono-sm cursor-pointer ${
                  exchangeFilter === ex
                    ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {ex}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {searching && (
              <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary">
                Searching Finnhub...
              </span>
            )}
            <input
              type="search"
              placeholder="Search any US ticker or NSE symbol..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search market screener"
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/10 font-body text-body-md focus:outline-none focus:border-light-primary dark:focus:border-dark-primary w-64"
            />
          </div>
        </div>

        <div className="fs-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-white/10">
                <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Instrument</th>
                <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Sector</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">LTP</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">24h</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Beta</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">P/E</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-white/10">
              {filteredUniverse.map((item) => {
                const watched = watchedSet.has(item.symbol);
                return (
                  <tr key={item.symbol} className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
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
                    <td className="py-3 px-4 font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {item.sector}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(item.ltpNative, item.nativeCurrency)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                        item.change24hPct >= 0
                          ? "text-light-secondary dark:text-dark-secondary"
                          : "text-light-error dark:text-dark-error"
                      }`}
                    >
                      {formatPct(item.change24hPct)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums">{item.beta.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums">
                      {item.peRatio > 0 ? `${item.peRatio.toFixed(1)}x` : "—"}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onToggleWatchlist(item)}
                          className={`px-2.5 py-1 rounded-md border font-label text-label-sm cursor-pointer ${
                            watched
                              ? "border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary bg-light-primary/10 dark:bg-dark-primary/15"
                              : "border-light-outline-variant dark:border-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          }`}
                        >
                          {watched ? "Watching" : "+ Watch"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickTrade(item.symbol)}
                          className="px-2.5 py-1 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 cursor-pointer"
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

      {/* Latest Market News */}
      <section className="fs-card p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Financial News Feed
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {newsMeta?.provider ?? "Finnhub Market Wire"}
            </p>
          </div>
          <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
            {news.length} headlines
          </span>
        </div>

        {news.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {newsMeta?.fallbackReason ?? "No market news articles available right now."}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {news.slice(0, 6).map((item) => (
              <a
                key={item.id}
                href={item.url}
                target="_blank"
                rel="noreferrer noopener"
                className="p-3.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 hover:border-light-primary/40 dark:hover:border-dark-primary/40 flex flex-col justify-between gap-2 transition-colors"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-light-primary dark:text-dark-primary">
                      {item.source}
                    </span>
                    <span className="font-mono text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {new Date(item.datetime * 1000).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface line-clamp-2">
                    {item.headline}
                  </p>
                  {item.summary && (
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                      {item.summary}
                    </p>
                  )}
                </div>
                <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                  Read article ↗
                </span>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
