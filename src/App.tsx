import { useCallback, useEffect, useMemo, useState } from "react";
import { AiIntelligenceView } from "./components/AiIntelligenceView";
import { AssetDetailView } from "./components/AssetDetailView";
import { AuthOnboardingView, type AuthSuccessPayload } from "./components/AuthOnboardingView";
import { DashboardView } from "./components/DashboardView";
import { Header } from "./components/Header";
import { MarketsView } from "./components/MarketsView";
import { PortfolioView } from "./components/PortfolioView";
import { RecordTradeModal } from "./components/RecordTradeModal";
import { ReportsView } from "./components/ReportsView";
import { RiskView } from "./components/RiskView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { WatchlistView } from "./components/WatchlistView";
import {
  INITIAL_AI_INSIGHTS,
  INITIAL_ALERTS,
  INITIAL_HOLDINGS,
  INITIAL_INDICES,
  INITIAL_TRANSACTIONS,
  INITIAL_WATCHLIST,
  MARKET_UNIVERSE,
} from "./data/initialPortfolio";
import type {
  AiInsightsState,
  AlertRule,
  CurrencyCode,
  Holding,
  MarketFeedMeta,
  MarketIndex,
  MarketUniverseItem,
  NavRoute,
  QuantDiagnostics,
  ThemeMode,
  Transaction,
  UserProfile,
  WatchlistItem,
} from "./types/investment";
import { DEFAULT_FX_RATE } from "./utils/formatters";
import { computePortfolioMetrics } from "./utils/portfolioMath";

const DEFAULT_PROFILE: UserProfile = {
  name: "Aarav Mehta",
  email: "aarav.mehta@finsight.ai",
  tier: "Enterprise Tier",
  riskTolerance: "Moderate",
  marketFocus: "Both",
  onboarded: true,
};

const ROUTE_BACK_LABELS: Record<NavRoute, string> = {
  dashboard: "Back to Dashboard",
  portfolio: "Back to Portfolio",
  markets: "Back to Markets",
  risk: "Back to Risk Analytics",
  "ai-assistant": "Back to AI Intelligence",
  watchlist: "Back to Watchlist",
  reports: "Back to Reports",
  settings: "Back to Settings",
  "asset-detail": "Back to Dashboard",
};

export default function App() {
  // JWT Bearer token kept strictly in React memory (never persisted to localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(true);
  const [sessionBootstrapping, setSessionBootstrapping] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [activeRoute, setActiveRoute] = useState<NavRoute>("dashboard");
  const [previousRoute, setPreviousRoute] = useState<NavRoute>("dashboard");
  const [selectedAssetSymbol, setSelectedAssetSymbol] = useState<string>("NVDA");

  const [holdings, setHoldings] = useState<Holding[]>(INITIAL_HOLDINGS);
  const [transactions, setTransactions] = useState<Transaction[]>(INITIAL_TRANSACTIONS);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(INITIAL_WATCHLIST);
  const [indices, setIndices] = useState<MarketIndex[]>(INITIAL_INDICES);
  const [universe, setUniverse] = useState<MarketUniverseItem[]>(MARKET_UNIVERSE);
  const [currency, setCurrency] = useState<CurrencyCode>("INR");
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [fxRate, setFxRate] = useState<number>(DEFAULT_FX_RATE);
  const [liveFeedActive, setLiveFeedActive] = useState<boolean>(false);
  const [marketFeedMeta, setMarketFeedMeta] = useState<MarketFeedMeta | null>(null);
  const [marketRefreshing, setMarketRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [alerts, setAlerts] = useState<AlertRule[]>(INITIAL_ALERTS);
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [tradeSymbol, setTradeSymbol] = useState<string | undefined>(undefined);

  const [aiInsights, setAiInsights] = useState<AiInsightsState>(INITIAL_AI_INSIGHTS);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [quantDiagnostics, setQuantDiagnostics] = useState<QuantDiagnostics | null>(null);
  const [quantLoading, setQuantLoading] = useState(false);

  // Sync dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  const applyServerUser = useCallback((user: AuthSuccessPayload["user"]) => {
    setProfile({
      name: user.name,
      email: user.email,
      tier: user.tier,
      riskTolerance: user.riskTolerance,
      marketFocus: user.marketFocus,
      onboarded: true,
    });
    setCurrency(user.currency);
    setTheme(user.theme);
    setFxRate(user.fxRate);
  }, []);

  const fetchQuantDiagnostics = useCallback(async (tokenOverride?: string) => {
    const tokenToUse = tokenOverride ?? authToken;
    if (!tokenToUse) return;
    setQuantLoading(true);
    try {
      const res = await fetch("/api/analytics/portfolio", {
        headers: { Authorization: `Bearer ${tokenToUse}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as QuantDiagnostics;
      setQuantDiagnostics(data);
    } catch {
      // Keep existing diagnostics if transient failure
    } finally {
      setQuantLoading(false);
    }
  }, [authToken]);

  const loadPortfolioFromServer = useCallback(
    async (token: string) => {
      const res = await fetch("/api/portfolio", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error("Unable to load portfolio from server.");
      }
      const data = await res.json();
      if (data.user) applyServerUser(data.user);
      if (Array.isArray(data.holdings)) setHoldings(data.holdings);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
      fetchQuantDiagnostics(token);
    },
    [applyServerUser, fetchQuantDiagnostics]
  );

  const applyMarketSnapshot = useCallback(
    (data: {
      meta?: MarketFeedMeta;
      fxRate?: number;
      indices?: MarketIndex[];
      quotes?: MarketUniverseItem[];
    }) => {
      if (data.meta) setMarketFeedMeta(data.meta);
      if (Array.isArray(data.indices) && data.indices.length > 0) {
        setIndices(data.indices);
      }
      if (Array.isArray(data.quotes) && data.quotes.length > 0) {
        const quoteMap = new Map(data.quotes.map((q) => [q.symbol, q]));
        setUniverse(data.quotes);
        setHoldings((prev) =>
          prev.map((h) => {
            const q = quoteMap.get(h.symbol);
            return q ? { ...h, ltpNative: q.ltpNative, change24hPct: q.change24hPct } : h;
          })
        );
        setWatchlist((prev) =>
          prev.map((w) => {
            const q = quoteMap.get(w.symbol);
            return q ? { ...w, ltpNative: q.ltpNative, change24hPct: q.change24hPct } : w;
          })
        );
      }
      if (
        typeof data.fxRate === "number" &&
        data.fxRate > 10 &&
        data.meta?.source !== "demonstration"
      ) {
        setFxRate(data.fxRate);
      }
    },
    []
  );

  const fetchMarketQuotes = useCallback(
    async (forceRefresh = false) => {
      setMarketRefreshing(true);
      try {
        const res = await fetch(forceRefresh ? "/api/market/refresh" : "/api/market/quotes", {
          method: forceRefresh ? "POST" : "GET",
        });
        if (!res.ok) return;
        const data = await res.json();
        applyMarketSnapshot(data);
      } catch {
        // Keep current snapshot if network request fails
      } finally {
        setMarketRefreshing(false);
      }
    },
    [applyMarketSnapshot]
  );

  // Establish initial demo JWT session against REST API and fetch market quotes on mount
  useEffect(() => {
    let cancelled = false;
    async function bootstrapDemo() {
      try {
        const [authRes, marketRes] = await Promise.all([
          fetch("/api/auth/demo", { method: "POST" }),
          fetch("/api/market/quotes"),
        ]);
        if (!authRes.ok) throw new Error("Failed to establish workspace session.");
        const session = (await authRes.json()) as AuthSuccessPayload;
        if (cancelled) return;
        setAuthToken(session.token);
        await loadPortfolioFromServer(session.token);
        if (marketRes.ok && !cancelled) {
          const marketData = await marketRes.json();
          applyMarketSnapshot(marketData);
        }
      } catch (err) {
        if (!cancelled) {
          setApiError(err instanceof Error ? err.message : "Server connection failed.");
        }
      } finally {
        if (!cancelled) setSessionBootstrapping(false);
      }
    }
    bootstrapDemo();
    return () => {
      cancelled = true;
    };
  }, [loadPortfolioFromServer, applyMarketSnapshot]);

  // Poll upstream quotes when live/delayed, or simulate ticks only when in demonstration mode
  useEffect(() => {
    if (!liveFeedActive) return;
    if (marketFeedMeta && marketFeedMeta.source !== "demonstration") {
      const poll = setInterval(() => {
        fetchMarketQuotes(true);
      }, 30_000);
      return () => clearInterval(poll);
    }

    const timer = setInterval(() => {
      const tickDelta = () => (Math.random() - 0.48) * 0.0022;
      setHoldings((prev) =>
        prev.map((h) => {
          if (h.exchange === "LIQUID") return h;
          const d = tickDelta();
          const nextLtp = Math.max(1, h.ltpNative * (1 + d));
          const nextPct = Number((h.change24hPct + d * 100).toFixed(2));
          return { ...h, ltpNative: Number(nextLtp.toFixed(2)), change24hPct: nextPct };
        })
      );
      setIndices((prev) =>
        prev.map((idx) => {
          const d = tickDelta();
          const nextVal = Number((idx.value * (1 + d)).toFixed(2));
          const nextPct = Number((idx.changePct + d * 100).toFixed(2));
          return {
            ...idx,
            value: nextVal,
            changePct: nextPct,
            series: [...idx.series.slice(1), nextVal],
          };
        })
      );
    }, 4500);
    return () => clearInterval(timer);
  }, [liveFeedActive, marketFeedMeta, fetchMarketQuotes]);

  const authedFetch = useCallback(
    async (url: string, options?: RequestInit) => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...(options?.headers as Record<string, string> | undefined),
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(url, { ...options, headers });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "API request failed.");
      }
      return data;
    },
    [authToken]
  );

  const metrics = useMemo(() => computePortfolioMetrics(holdings, fxRate), [holdings, fxRate]);

  const buildSummaryPayload = useCallback(() => {
    return {
      totalValueInr: Math.round(metrics.totalValueInr),
      investedCapitalInr: Math.round(metrics.investedCapitalInr),
      totalReturnsPct: Number(metrics.totalReturnsPct.toFixed(2)),
      weightedBeta: Number(metrics.weightedBeta.toFixed(2)),
      annualizedVolatilityPct: Number(metrics.annualizedVolatilityPct.toFixed(2)),
      sharpeRatio: Number(metrics.sharpeRatio.toFixed(2)),
      maxDrawdownPct: Number(metrics.maxDrawdownPct.toFixed(2)),
      effectiveHoldings: Number(metrics.diversification.effectiveN.toFixed(1)),
      diversificationStatus: metrics.diversification.status,
      riskScore: metrics.riskScore,
      usdExposurePct: Number(metrics.usdExposurePct.toFixed(1)),
      inrExposurePct: Number(metrics.inrExposurePct.toFixed(1)),
      allocation: metrics.allocation.map((a) => ({
        assetClass: a.assetClass,
        pct: Number(a.pct.toFixed(1)),
      })),
      topHoldings: holdings
        .filter((h) => h.qty > 0)
        .slice(0, 10)
        .map((h) => ({
          symbol: h.symbol,
          exchange: h.exchange,
          sector: h.sector,
          qty: Number(h.qty.toFixed(2)),
          ltp: h.ltpNative,
          currency: h.nativeCurrency,
          change24hPct: h.change24hPct,
          beta: h.beta,
        })),
    };
  }, [metrics, holdings]);

  const handleRefreshAiInsights = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const data = await authedFetch("/api/ai/insights", {
        method: "POST",
        body: JSON.stringify({ portfolioSummary: buildSummaryPayload() }),
      });
      if (Array.isArray(data.insights) && data.insights.length > 0) {
        setAiInsights({
          confidencePct: data.confidencePct ?? 84,
          insights: data.insights.slice(0, 2),
          updatedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Failed to refresh AI insights.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleNavigate = (route: NavRoute) => {
    if (route !== "asset-detail") {
      setPreviousRoute(route);
    }
    setActiveRoute(route);
  };

  const handleInspectAsset = (symbol: string) => {
    if (activeRoute !== "asset-detail") {
      setPreviousRoute(activeRoute);
    }
    setSelectedAssetSymbol(symbol);
    setActiveRoute("asset-detail");
  };

  const handleOpenQuickTrade = (symbol?: string) => {
    setTradeSymbol(symbol);
    setTradeModalOpen(true);
  };

  const handleSubmitTrade = async (trade: {
    symbol: string;
    type: "BUY" | "SELL";
    qty: number;
    executionPriceNative: number;
  }) => {
    setApiError(null);
    try {
      const data = await authedFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify(trade),
      });
      if (Array.isArray(data.holdings)) setHoldings(data.holdings);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      fetchQuantDiagnostics();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to record trade.");
    }
  };

  const handleToggleWatchlist = async (item: MarketUniverseItem) => {
    setApiError(null);
    const exists = watchlist.some((w) => w.symbol === item.symbol);
    try {
      const data = exists
        ? await authedFetch(`/api/watchlist/${encodeURIComponent(item.symbol)}`, {
            method: "DELETE",
          })
        : await authedFetch("/api/watchlist", {
            method: "POST",
            body: JSON.stringify({ symbol: item.symbol }),
          });
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to update watchlist.");
    }
  };

  const handleAddWatchlist = async (item: MarketUniverseItem) => {
    try {
      const data = await authedFetch("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({ symbol: item.symbol }),
      });
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to add to watchlist.");
    }
  };

  const handleRemoveWatchlist = async (symbol: string) => {
    try {
      const data = await authedFetch(`/api/watchlist/${encodeURIComponent(symbol)}`, {
        method: "DELETE",
      });
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to remove from watchlist.");
    }
  };

  const handleUpdateWatchlistTarget = async (symbol: string, targetPrice: number) => {
    try {
      const data = await authedFetch(`/api/watchlist/${encodeURIComponent(symbol)}`, {
        method: "PATCH",
        body: JSON.stringify({ targetPriceNative: targetPrice }),
      });
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to update target price.");
    }
  };

  const handleAddAlert = async (alertInput: Omit<AlertRule, "id" | "timestamp" | "triggered">) => {
    try {
      const data = await authedFetch("/api/alerts", {
        method: "POST",
        body: JSON.stringify(alertInput),
      });
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to create alert.");
    }
  };

  const handleClearAlerts = async () => {
    try {
      const data = await authedFetch("/api/alerts/mark-read", { method: "PATCH" });
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to mark alerts read.");
    }
  };

  const handleDeleteAlert = async (id: string) => {
    try {
      const data = await authedFetch(`/api/alerts/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to delete alert.");
    }
  };

  const updateSettingsRemote = async (patch: Record<string, unknown>) => {
    if (!authToken) return;
    try {
      await authedFetch("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to save settings.");
    }
  };

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setCurrency(nextCurrency);
    updateSettingsRemote({ currency: nextCurrency });
  };

  const handleThemeChange = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    updateSettingsRemote({ theme: nextTheme });
  };

  const handleFxRateChange = (nextFx: number) => {
    setFxRate(nextFx);
    updateSettingsRemote({ fxRate: nextFx });
  };

  const handleProfileChange = (nextProfile: UserProfile) => {
    setProfile(nextProfile);
    updateSettingsRemote({
      name: nextProfile.name,
      email: nextProfile.email,
      riskTolerance: nextProfile.riskTolerance,
      marketFocus: nextProfile.marketFocus,
    });
  };

  const handleResetDemo = async () => {
    try {
      const data = await authedFetch("/api/portfolio/reset", { method: "POST" });
      if (data.user) applyServerUser(data.user);
      if (Array.isArray(data.holdings)) setHoldings(data.holdings);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
      setIndices(INITIAL_INDICES);
      setUniverse(MARKET_UNIVERSE);
      setAiInsights(INITIAL_AI_INSIGHTS);
      setAiError(null);
      setApiError(null);
      fetchMarketQuotes(false);
      fetchQuantDiagnostics();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to reset portfolio.");
    }
  };

  const handleAuthSuccess = async (payload: AuthSuccessPayload) => {
    setAuthToken(payload.token);
    applyServerUser(payload.user);
    setIsAuthenticated(true);
    setActiveRoute("dashboard");
    setApiError(null);
    try {
      await loadPortfolioFromServer(payload.token);
      await fetchMarketQuotes(false);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to load portfolio.");
    }
  };

  if (!isAuthenticated) {
    return (
      <AuthOnboardingView
        initialProfile={profile}
        initialCurrency={currency}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  const selectedAsset =
    universe.find((u) => u.symbol === selectedAssetSymbol) ?? universe[0];
  const selectedHolding = holdings.find((h) => h.symbol === selectedAssetSymbol);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      <Sidebar
        activeRoute={activeRoute === "asset-detail" ? previousRoute : activeRoute}
        profile={profile}
        onNavigate={handleNavigate}
        onSignOut={() => {
          setAuthToken(null);
          setIsAuthenticated(false);
        }}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          activeRoute={activeRoute}
          currency={currency}
          onCurrencyChange={handleCurrencyChange}
          liveFeedActive={liveFeedActive}
          marketFeedMeta={marketFeedMeta}
          onToggleLiveFeed={() => setLiveFeedActive((v) => !v)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          universe={universe}
          onInspectAsset={handleInspectAsset}
          onNavigate={handleNavigate}
          alerts={alerts}
          onClearAlerts={handleClearAlerts}
          onOpenTradeModal={() => handleOpenQuickTrade(undefined)}
        />

        <main className="p-page-margin max-w-[1440px] w-full mx-auto flex-1 flex flex-col gap-gutter-lg">
          {apiError && (
            <div
              role="alert"
              className="p-gutter-md rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm flex items-center justify-between gap-gutter-md"
            >
              <span>{apiError}</span>
              <button
                type="button"
                onClick={() => setApiError(null)}
                className="font-label text-label-sm underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {sessionBootstrapping && !authToken ? (
            <div className="py-section text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Loading portfolio workspace...
            </div>
          ) : (
            <>
              {activeRoute === "dashboard" && (
                <DashboardView
                  currency={currency}
                  fxRate={fxRate}
                  metrics={metrics}
                  holdings={holdings}
                  indices={indices}
                  watchlist={watchlist}
                  transactions={transactions}
                  aiInsights={aiInsights}
                  aiLoading={aiLoading}
                  aiError={aiError}
                  onRefreshAiInsights={handleRefreshAiInsights}
                  onNavigate={handleNavigate}
                  onInspectAsset={handleInspectAsset}
                />
              )}

              {activeRoute === "portfolio" && (
                <PortfolioView
                  holdings={holdings}
                  transactions={transactions}
                  metrics={metrics}
                  currency={currency}
                  fxRate={fxRate}
                  onInspectAsset={handleInspectAsset}
                  onQuickTrade={(sym) => handleOpenQuickTrade(sym)}
                />
              )}

              {activeRoute === "markets" && (
                <MarketsView
                  indices={indices}
                  universe={universe}
                  watchlist={watchlist}
                  fxRate={fxRate}
                  marketFeedMeta={marketFeedMeta}
                  marketRefreshing={marketRefreshing}
                  onRefreshMarketData={() => fetchMarketQuotes(true)}
                  onToggleWatchlist={handleToggleWatchlist}
                  onInspectAsset={handleInspectAsset}
                  onQuickTrade={(sym) => handleOpenQuickTrade(sym)}
                />
              )}

              {activeRoute === "risk" && (
                <RiskView
                  metrics={metrics}
                  holdings={holdings}
                  currency={currency}
                  fxRate={fxRate}
                  quantDiagnostics={quantDiagnostics}
                  quantLoading={quantLoading}
                  onRefreshQuant={() => fetchQuantDiagnostics()}
                />
              )}

              {activeRoute === "ai-assistant" && (
                <AiIntelligenceView
                  authToken={authToken}
                  userName={profile.name}
                  metrics={metrics}
                  holdings={holdings}
                  currency={currency}
                  fxRate={fxRate}
                  aiInsights={aiInsights}
                  insightsLoading={aiLoading}
                  insightsError={aiError}
                  quantDiagnostics={quantDiagnostics}
                  onRefreshInsights={handleRefreshAiInsights}
                  buildSummaryPayload={buildSummaryPayload}
                />
              )}

              {activeRoute === "watchlist" && (
                <WatchlistView
                  watchlist={watchlist}
                  universe={universe}
                  alerts={alerts}
                  onAddSymbol={handleAddWatchlist}
                  onRemoveSymbol={handleRemoveWatchlist}
                  onUpdateTarget={handleUpdateWatchlistTarget}
                  onAddAlert={handleAddAlert}
                  onDeleteAlert={handleDeleteAlert}
                  onInspectAsset={handleInspectAsset}
                  onQuickTrade={(sym) => handleOpenQuickTrade(sym)}
                />
              )}

              {activeRoute === "reports" && (
                <ReportsView
                  profile={profile}
                  holdings={holdings}
                  transactions={transactions}
                  metrics={metrics}
                  currency={currency}
                  fxRate={fxRate}
                />
              )}

              {activeRoute === "settings" && (
                <SettingsView
                  profile={profile}
                  onProfileChange={handleProfileChange}
                  onOpenAuth={() => {
                    setAuthToken(null);
                    setIsAuthenticated(false);
                  }}
                  theme={theme}
                  onThemeChange={handleThemeChange}
                  currency={currency}
                  onCurrencyChange={handleCurrencyChange}
                  fxRate={fxRate}
                  onFxRateChange={handleFxRateChange}
                  liveFeedActive={liveFeedActive}
                  onToggleLiveFeed={() => setLiveFeedActive((v) => !v)}
                  onResetDemo={handleResetDemo}
                />
              )}

              {activeRoute === "asset-detail" && selectedAsset && (
                <AssetDetailView
                  asset={selectedAsset}
                  holding={selectedHolding}
                  metrics={metrics}
                  transactions={transactions}
                  watchlist={watchlist}
                  alerts={alerts}
                  currency={currency}
                  fxRate={fxRate}
                  backLabel={ROUTE_BACK_LABELS[previousRoute] ?? "Back to Dashboard"}
                  onBack={() => setActiveRoute(previousRoute)}
                  onTrade={(sym) => handleOpenQuickTrade(sym)}
                  onToggleWatchlist={handleToggleWatchlist}
                  onAddAlert={handleAddAlert}
                />
              )}
            </>
          )}
        </main>
      </div>

      <RecordTradeModal
        isOpen={tradeModalOpen}
        initialSymbol={tradeSymbol}
        onClose={() => setTradeModalOpen(false)}
        universe={universe}
        holdings={holdings}
        currency={currency}
        fxRate={fxRate}
        onSubmitTrade={handleSubmitTrade}
      />
    </div>
  );
}
