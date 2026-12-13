import React, { useMemo, useRef, useState, useEffect } from "react";
import type {
  AlertRule,
  CurrencyCode,
  MarketFeedMeta,
  MarketUniverseItem,
  NavRoute,
} from "../types/investment";
import { formatCurrency, formatPct } from "../utils/formatters";

interface HeaderProps {
  activeRoute: NavRoute;
  currency: CurrencyCode;
  onCurrencyChange: (currency: CurrencyCode) => void;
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

const ROUTE_TITLES: Record<NavRoute, string> = {
  dashboard: "Investment Dashboard",
  portfolio: "Portfolio Holdings",
  markets: "Global Markets",
  risk: "Risk Analytics",
  "ai-assistant": "AI Intelligence",
  watchlist: "Watchlist & Alerts",
  reports: "Statements & Reports",
  settings: "Workspace Settings",
  "asset-detail": "Asset Details",
};

export const Header: React.FC<HeaderProps> = ({
  activeRoute,
  currency,
  onCurrencyChange,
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

  const searchResults = useMemo(() => {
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

  const triggeredCount = alerts.filter((a) => a.triggered).length;

  return (
    <header className="sticky top-0 z-20 bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant px-page-margin py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
      <div className="flex items-center gap-gutter-md">
        <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
          {ROUTE_TITLES[activeRoute]}
        </h1>
        <button
          type="button"
          onClick={onToggleLiveFeed}
          role="status"
          title={
            marketFeedMeta?.fallbackReason ||
            `${marketFeedMeta?.provider ?? "Market Feed"} · Click to toggle auto-updates`
          }
          className="shrink-0 inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors duration-state-change cursor-pointer whitespace-nowrap"
        >
          <span className="font-label text-label-sm">
            {liveFeedActive
              ? marketFeedMeta?.source === "live"
                ? "Live Feed"
                : marketFeedMeta?.source === "delayed"
                ? "Delayed Feed"
                : "Simulated Feed"
              : marketFeedMeta?.source === "live" || marketFeedMeta?.source === "delayed"
              ? "Delayed Snapshot"
              : "Demo Snapshot"}
          </span>
        </button>
      </div>

      <div className="flex items-center gap-gutter-md flex-wrap">
        {/* Search Bar */}
        <div ref={searchRef} className="relative w-full sm:w-56 md:w-64 order-last sm:order-none">
          <div className="flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant focus-within:border-light-primary dark:focus-within:border-dark-primary">
            <span
              className="material-symbols-outlined text-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              aria-label="Search tickers or indices"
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
            <div className="absolute left-0 right-0 mt-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-lg overflow-hidden z-30">
              {searchResults.length === 0 ? (
                <div className="px-gutter-md py-gutter-md text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No matching instruments for &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {searchResults.map((item) => (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => {
                        onInspectAsset(item.symbol);
                        setSearchOpen(false);
                        onSearchChange("");
                      }}
                      className="w-full px-gutter-md py-gutter-sm flex items-center justify-between text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors duration-state-change cursor-pointer"
                    >
                      <div>
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          {item.symbol}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {item.name} · {item.exchange}
                        </p>
                      </div>
                      <div className="text-right">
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
                    className="w-full px-gutter-md py-gutter-sm text-left font-label text-label-md text-light-primary dark:text-dark-primary bg-light-surface-container dark:bg-dark-surface-container hover:underline cursor-pointer"
                  >
                    Open full Markets Screener →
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
          className="inline-flex items-center p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
        >
          {(["INR", "USD"] as const).map((code) => {
            const active = currency === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onCurrencyChange(code)}
                className={`px-gutter-sm py-gutter-xs rounded-sm font-mono text-mono-sm transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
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

        {/* Market Alerts Button + Popover */}
        <div ref={alertsRef} className="relative">
          <button
            type="button"
            onClick={() => setAlertsOpen((o) => !o)}
            aria-label="Open market alerts"
            aria-expanded={alertsOpen}
            className="relative inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant transition-colors duration-state-change ease-state-change hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              notifications
            </span>
            {triggeredCount > 0 && (
              <span className="sr-only">{triggeredCount} alerts</span>
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl z-30 overflow-hidden">
              <div className="px-gutter-lg py-gutter-md bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
                <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Market Alerts ({alerts.length})
                </span>
                <button
                  type="button"
                  onClick={onClearAlerts}
                  className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  Mark read
                </button>
              </div>
              <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant max-h-72 overflow-y-auto">
                {alerts.map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => {
                      setAlertsOpen(false);
                      onInspectAsset(al.symbol);
                    }}
                    className="w-full px-gutter-lg py-gutter-md flex items-start justify-between gap-gutter-sm text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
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
                ))}
              </div>
              <div className="px-gutter-lg py-gutter-sm bg-light-surface-container dark:bg-dark-surface-container border-t border-light-outline-variant dark:border-dark-outline-variant">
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
          className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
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
