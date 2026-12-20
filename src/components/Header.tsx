import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  AlertRule,
  CurrencyCode,
  MarketFeedMeta,
  MarketUniverseItem,
  NavRoute,
  ThemeMode,
} from "../types/investment";
import { apiFetch } from "../utils/api";
import { formatCurrency, formatPct } from "../utils/formatters";

interface HeaderProps {
  activeRoute: NavRoute;
  currency: CurrencyCode;
  onCurrencyChange: (currency: CurrencyCode) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  liveFeedActive: boolean;
  marketFeedMeta: MarketFeedMeta | null;
  onToggleLiveFeed: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  universe: MarketUniverseItem[];
  onInspectAsset: (symbol: string) => void;
  onNavigate: (route: NavRoute) => void;
  alerts: AlertRule[];
  onClearAlerts: () => void;
  onOpenTradeModal: () => void;
}

const ROUTE_TITLES: Record<NavRoute, { title: string; subtitle: string }> = {
  dashboard: { title: "Investment Dashboard", subtitle: "Multi-market portfolio overview & live intelligence" },
  portfolio: { title: "Portfolio Manager", subtitle: "Manage positions, cost basis & execution ledger" },
  markets: { title: "Market Explorer", subtitle: "Global indices, ticker screener & financial news" },
  risk: { title: "Risk Analytics", subtitle: "Concentration, volatility, VaR & ML diagnostics" },
  "ai-assistant": { title: "AI Intelligence", subtitle: "Gemini financial analyst grounded in your holdings" },
  watchlist: { title: "Watchlist & Alerts", subtitle: "Target price tracking & real-time alert rules" },
  reports: { title: "Statements & Reports", subtitle: "Portfolio valuations, audit logs & exports" },
  settings: { title: "Workspace Settings", subtitle: "Profile, preferences, FX benchmark & security" },
  "asset-detail": { title: "Instrument Analytics", subtitle: "TradingView OHLCV chart, fundamentals & technicals" },
};

export const Header: React.FC<HeaderProps> = ({
  activeRoute,
  currency,
  onCurrencyChange,
  theme,
  onThemeChange,
  liveFeedActive,
  marketFeedMeta,
  onToggleLiveFeed,
  searchQuery,
  onSearchChange,
  universe,
  onInspectAsset,
  onNavigate,
  alerts,
  onClearAlerts,
  onOpenTradeModal,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<MarketUniverseItem[] | null>(null);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const alertsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteResults(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingRemote(true);
      try {
        const res = await apiFetch<{ results: MarketUniverseItem[] }>(
          `/api/market/search?q=${encodeURIComponent(q)}`
        );
        if (!cancelled && Array.isArray(res.results)) {
          setRemoteResults(res.results.slice(0, 7));
        }
      } catch {
        // Keep local results
      } finally {
        if (!cancelled) setSearchingRemote(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const localResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return universe
      .filter(
        (item) =>
          item.symbol.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.exchange.toLowerCase().includes(q) ||
          item.sector.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [searchQuery, universe]);

  const searchResults = remoteResults && remoteResults.length > 0 ? remoteResults : localResults;
  const triggeredCount = alerts.filter((a) => a.triggered).length;
  const routeMeta = ROUTE_TITLES[activeRoute];

  const feedBadgeColor =
    marketFeedMeta?.source === "live"
      ? "border-dark-secondary/40 text-light-secondary dark:text-dark-secondary bg-light-secondary/10 dark:bg-dark-secondary/10"
      : marketFeedMeta?.source === "delayed"
      ? "border-dark-primary/40 text-light-primary dark:text-dark-primary bg-light-primary/10 dark:bg-dark-primary/10"
      : "border-dark-tertiary/40 text-light-tertiary dark:text-dark-tertiary bg-light-tertiary/10 dark:bg-dark-tertiary/10";

  return (
    <header className="sticky top-0 z-20 backdrop-blur-md bg-light-surface/90 dark:bg-dark-surface/90 border-b border-light-outline-variant dark:border-white/10 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="min-w-0">
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface truncate">
            {routeMeta.title}
          </h1>
          <p className="hidden sm:block font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
            {routeMeta.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleLiveFeed}
          role="status"
          title={
            marketFeedMeta?.fallbackReason ||
            `${marketFeedMeta?.provider ?? "Market Feed"} · Click to toggle auto-refresh`
          }
          className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${feedBadgeColor}`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              liveFeedActive ? "animate-pulse bg-current" : "bg-current opacity-60"
            }`}
          />
          <span>
            {liveFeedActive
              ? marketFeedMeta?.source === "live"
                ? "Live Feed"
                : marketFeedMeta?.source === "delayed"
                ? "Delayed Feed"
                : "Demo Sim"
              : marketFeedMeta?.source === "live" || marketFeedMeta?.source === "delayed"
              ? "Feed Paused"
              : "Demo Snapshot"}
          </span>
        </button>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        {/* Global Ticker Search */}
        <div ref={searchRef} className="relative w-full sm:w-56 md:w-64 order-last sm:order-none">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 focus-within:border-light-primary dark:focus-within:border-dark-primary">
            <span
              className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              aria-label="Search tickers or companies"
              placeholder="Search NSE, NASDAQ..."
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setSearchOpen(true);
              }}
              className="bg-transparent border-none p-0 text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:ring-0 w-full"
            />
          </div>

          {searchOpen && searchQuery.trim().length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/15 shadow-2xl overflow-hidden z-30">
              {searchingRemote && searchResults.length === 0 ? (
                <div className="px-3 py-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Searching Finnhub &amp; NSE universe...
                </div>
              ) : searchResults.length === 0 ? (
                <div className="px-3 py-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No matching instruments for &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant dark:divide-white/10">
                  {searchResults.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => {
                        onInspectAsset(item.symbol);
                        setSearchOpen(false);
                        onSearchChange("");
                      }}
                      className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          {item.symbol}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          {item.name} · {item.exchange}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-mono-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                          {formatCurrency(item.ltpNative, item.nativeCurrency)}
                        </p>
                        <p
                          className={`font-mono text-mono-sm tabular-nums ${
                            item.change24hPct >= 0
                              ? "text-light-secondary dark:text-dark-secondary"
                              : "text-light-error dark:text-dark-error"
                          }`}
                        >
                          {formatPct(item.change24hPct)}
                        </p>
                      </div>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      onNavigate("markets");
                    }}
                    className="w-full px-3 py-2 text-left font-label text-label-md text-light-primary dark:text-dark-primary bg-light-surface-container dark:bg-dark-surface-container hover:underline cursor-pointer"
                  >
                    Open full Market Explorer →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Currency Toggle */}
        <div
          role="group"
          aria-label="Display currency"
          className="inline-flex items-center p-0.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10"
        >
          {(["INR", "USD"] as const).map((code) => {
            const active = currency === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onCurrencyChange(code)}
                className={`px-2.5 py-1 rounded-md font-mono text-mono-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                }`}
              >
                {code === "INR" ? "INR ₹" : "USD $"}
              </button>
            );
          })}
        </div>

        {/* Theme Quick Toggle */}
        <button
          type="button"
          onClick={() => onThemeChange(theme === "dark" ? "light" : "dark")}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
        >
          <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
            {theme === "dark" ? "light_mode" : "dark_mode"}
          </span>
        </button>

        {/* Market Alerts Popover */}
        <div ref={alertsRef} className="relative">
          <button
            type="button"
            onClick={() => setAlertsOpen((o) => !o)}
            aria-label="Open market alerts"
            aria-expanded={alertsOpen}
            className="relative inline-flex items-center justify-center w-9 h-9 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              notifications
            </span>
            {triggeredCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-light-tertiary dark:bg-dark-tertiary" />
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/15 shadow-2xl z-30 overflow-hidden">
              <div className="px-4 py-3 bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-white/10 flex items-center justify-between">
                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Price Alerts ({alerts.length})
                </span>
                <button
                  type="button"
                  onClick={onClearAlerts}
                  className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  Mark read
                </button>
              </div>
              <div className="divide-y divide-light-outline-variant dark:divide-white/10 max-h-72 overflow-y-auto">
                {alerts.length === 0 ? (
                  <p className="p-4 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    No price alerts configured yet.
                  </p>
                ) : (
                  alerts.map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => {
                        setAlertsOpen(false);
                        onInspectAsset(al.symbol);
                      }}
                      className="w-full px-4 py-3 flex items-start justify-between gap-2 text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
                    >
                      <div>
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          {al.symbol}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {al.condition}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-mono-sm shrink-0 ${
                          al.triggered
                            ? "text-light-tertiary dark:text-dark-tertiary"
                            : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        }`}
                      >
                        {al.timestamp}
                      </span>
                    </button>
                  ))
                )}
              </div>
              <div className="px-4 py-2.5 bg-light-surface-container dark:bg-dark-surface-container border-t border-light-outline-variant dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setAlertsOpen(false);
                    onNavigate("watchlist");
                  }}
                  className="font-label text-label-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  Manage price targets &amp; alerts →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Primary CTA: Record Trade */}
        <button
          type="button"
          onClick={onOpenTradeModal}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            add
          </span>
          <span>Record Trade</span>
        </button>
      </div>
    </header>
  );
};
