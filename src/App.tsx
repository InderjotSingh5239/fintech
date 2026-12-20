import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { AuthOnboardingView, type AuthSuccessPayload } from "./components/AuthOnboardingView";
import { DashboardView } from "./components/DashboardView";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Header } from "./components/Header";
import { DashboardSkeleton, ViewSkeleton } from "./components/LoadingSkeleton";
import { RecordTradeModal } from "./components/RecordTradeModal";
import { Sidebar } from "./components/Sidebar";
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
  AssetClass,
  CurrencyCode,
  Exchange,
  Holding,
  MarketFeedMeta,
  MarketIndex,
  MarketNewsItem,
  MarketUniverseItem,
  NavRoute,
  QuantDiagnostics,
  ReportRecord,
  SavedAiInsight,
  ThemeMode,
  Transaction,
  UserProfile,
  WatchlistItem,
} from "./types/investment";
import { apiFetch } from "./utils/api";
import { DEFAULT_FX_RATE } from "./utils/formatters";
import { computePortfolioMetrics } from "./utils/portfolioMath";

const PortfolioView = lazy(() =>
  import("./components/PortfolioView").then((m) => ({ default: m.PortfolioView }))
);
const MarketsView = lazy(() =>
  import("./components/MarketsView").then((m) => ({ default: m.MarketsView }))
);
const RiskView = lazy(() =>
  import("./components/RiskView").then((m) => ({ default: m.RiskView }))
);
const AiIntelligenceView = lazy(() =>
  import("./components/AiIntelligenceView").then((m) => ({ default: m.AiIntelligenceView }))
);
const WatchlistView = lazy(() =>
  import("./components/WatchlistView").then((m) => ({ default: m.WatchlistView }))
);
const ReportsView = lazy(() =>
  import("./components/ReportsView").then((m) => ({ default: m.ReportsView }))
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((m) => ({ default: m.SettingsView }))
);
const AssetDetailView = lazy(() =>
  import("./components/AssetDetailView").then((m) => ({ default: m.AssetDetailView }))
);

const DEFAULT_PROFILE: UserProfile = {
  name: "Aarav Mehta",
  email: "aarav.mehta@finsight.ai",
  tier: "Enterprise Tier",
  riskTolerance: "Moderate",
  marketFocus: "Both",
  onboarded: true,
  authProvider: "demo",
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
  const [news, setNews] = useState<MarketNewsItem[]>([]);
  const [newsMeta, setNewsMeta] = useState<MarketFeedMeta | null>(null);
  const [savedInsights, setSavedInsights] = useState<SavedAiInsight[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);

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
      id: user.id,
      name: user.name,
      email: user.email,
      tier: user.tier,
      riskTolerance: user.riskTolerance,
      marketFocus: user.marketFocus,
      onboarded: true,
      authProvider: user.authProvider ?? "local",
    });
    setCurrency(user.currency);
    setTheme(user.theme);
    setFxRate(user.fxRate);
  }, []);

  const fetchQuantDiagnostics = useCallback(
    async (tokenOverride?: string) => {
      const tokenToUse = tokenOverride ?? authToken;
      if (!tokenToUse) return;
      setQuantLoading(true);
      try {
        const data = await apiFetch<QuantDiagnostics>("/api/analytics/portfolio", {
          token: tokenToUse,
        });
        setQuantDiagnostics(data);
      } catch {
        // Keep existing diagnostics if transient failure
      } finally {
        setQuantLoading(false);
      }
    },
    [authToken]
  );

  const loadPortfolioFromServer = useCallback(
    async (token: string) => {
      const data = await apiFetch<{
        user?: AuthSuccessPayload["user"];
        holdings?: Holding[];
        transactions?: Transaction[];
        watchlist?: WatchlistItem[];
        alerts?: AlertRule[];
        savedInsights?: SavedAiInsight[];
        reports?: ReportRecord[];
      }>("/api/portfolio", { token });
      if (data.user) applyServerUser(data.user);
      if (Array.isArray(data.holdings)) setHoldings(data.holdings);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
      if (Array.isArray(data.savedInsights)) setSavedInsights(data.savedInsights);
      if (Array.isArray(data.reports)) setReports(data.reports);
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
      if (typeof data.fxRate === "number" && data.fxRate > 10 && data.meta?.source !== "demonstration") {
        setFxRate(data.fxRate);
      }
    },
    []
  );

  const fetchMarketQuotes = useCallback(
    async (forceRefresh = false) => {
      setMarketRefreshing(true);
      try {
        const data = await apiFetch<{
          meta?: MarketFeedMeta;
          fxRate?: number;
          indices?: MarketIndex[];
          quotes?: MarketUniverseItem[];
        }>(forceRefresh ? "/api/market/refresh" : "/api/market/quotes", {
          method: forceRefresh ? "POST" : "GET",
        });
        applyMarketSnapshot(data);
      } catch {
        // Keep current snapshot if transient failure
      } finally {
        setMarketRefreshing(false);
      }
    },
    [applyMarketSnapshot]
  );

  const fetchNews = useCallback(async () => {
    try {
      const data = await apiFetch<{ meta: MarketFeedMeta; items: MarketNewsItem[] }>("/api/market/news");
      if (data.meta) setNewsMeta(data.meta);
      if (Array.isArray(data.items)) setNews(data.items);
    } catch {
      // Ignore transient news fetch error
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrapDemo() {
      try {
        const [session, marketData, newsData] = await Promise.all([
          apiFetch<AuthSuccessPayload>("/api/auth/demo", { method: "POST" }),
          apiFetch<{
            meta?: MarketFeedMeta;
            fxRate?: number;
            indices?: MarketIndex[];
            quotes?: MarketUniverseItem[];
          }>("/api/market/quotes").catch(() => null),
          apiFetch<{ meta: MarketFeedMeta; items: MarketNewsItem[] }>("/api/market/news").catch(() => null),
        ]);
        if (cancelled) return;
        setAuthToken(session.token);
        await loadPortfolioFromServer(session.token);
        if (marketData && !cancelled) applyMarketSnapshot(marketData);
        if (newsData && !cancelled) {
          setNewsMeta(newsData.meta);
          setNews(newsData.items);
        }
      } catch (err) {
        if (!cancelled) {
          setApiError(err instanceof Error ? err.message : "Unable to connect to backend API.");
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
    async <T = Record<string, unknown>>(url: string, options?: RequestInit): Promise<T> => {
      return apiFetch<T>(url, { ...options, token: authToken });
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
      const data = await authedFetch<{
        confidencePct?: number;
        insights?: Array<{ title: string; body: string }>;
      }>("/api/ai/insights", {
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

  const handleSaveAiInsight = async (input: Omit<SavedAiInsight, "id" | "createdAt">) => {
    try {
      const data = await authedFetch<{ savedInsights: SavedAiInsight[] }>("/api/ai/saved", {
        method: "POST",
        body: JSON.stringify(input),
      });
      if (Array.isArray(data.savedInsights)) setSavedInsights(data.savedInsights);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to save AI insight.");
    }
  };

  const handleDeleteSavedInsight = async (id: string) => {
    try {
      const data = await authedFetch<{ savedInsights: SavedAiInsight[] }>(
        `/api/ai/saved/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (Array.isArray(data.savedInsights)) setSavedInsights(data.savedInsights);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to delete insight.");
    }
  };

  const handleLogReport = async (reportType: string, format: ReportRecord["format"]) => {
    try {
      const data = await authedFetch<{ reports: ReportRecord[] }>("/api/reports", {
        method: "POST",
        body: JSON.stringify({
          reportType,
          format,
          summary: {
            totalValueInr: Math.round(metrics.totalValueInr),
            holdingsCount: metrics.activeHoldingsCount,
          },
        }),
      });
      if (Array.isArray(data.reports)) setReports(data.reports);
    } catch {
      // Non-blocking audit log failure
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
      const data = await authedFetch<{ holdings?: Holding[]; transactions?: Transaction[] }>(
        "/api/transactions",
        {
          method: "POST",
          body: JSON.stringify(trade),
        }
      );
      if (Array.isArray(data.holdings)) setHoldings(data.holdings);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      fetchQuantDiagnostics();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to record trade.");
    }
  };

  const handleUpsertHolding = async (holdingInput: {
    symbol: string;
    name?: string;
    exchange?: Exchange;
    assetClass?: AssetClass;
    sector?: string;
    nativeCurrency?: CurrencyCode;
    qty: number;
    avgCostNative: number;
  }) => {
    setApiError(null);
    const data = await authedFetch<{ holdings: Holding[] }>("/api/portfolio/holdings", {
      method: "POST",
      body: JSON.stringify(holdingInput),
    });
    if (Array.isArray(data.holdings)) setHoldings(data.holdings);
    fetchQuantDiagnostics();
  };

  const handleDeleteHolding = async (symbol: string) => {
    setApiError(null);
    try {
      const data = await authedFetch<{ holdings: Holding[] }>(
        `/api/portfolio/holdings/${encodeURIComponent(symbol)}`,
        { method: "DELETE" }
      );
      if (Array.isArray(data.holdings)) setHoldings(data.holdings);
      fetchQuantDiagnostics();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to delete holding.");
    }
  };

  const handleToggleWatchlist = async (item: MarketUniverseItem) => {
    setApiError(null);
    const exists = watchlist.some((w) => w.symbol === item.symbol);
    try {
      const data = exists
        ? await authedFetch<{ watchlist: WatchlistItem[] }>(
            `/api/watchlist/${encodeURIComponent(item.symbol)}`,
            { method: "DELETE" }
          )
        : await authedFetch<{ watchlist: WatchlistItem[] }>("/api/watchlist", {
            method: "POST",
            body: JSON.stringify(item),
          });
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to update watchlist.");
    }
  };

  const handleAddWatchlist = async (item: MarketUniverseItem) => {
    try {
      const data = await authedFetch<{ watchlist: WatchlistItem[] }>("/api/watchlist", {
        method: "POST",
        body: JSON.stringify(item),
      });
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to add to watchlist.");
    }
  };

  const handleRemoveWatchlist = async (symbol: string) => {
    try {
      const data = await authedFetch<{ watchlist: WatchlistItem[] }>(
        `/api/watchlist/${encodeURIComponent(symbol)}`,
        { method: "DELETE" }
      );
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to remove from watchlist.");
    }
  };

  const handleUpdateWatchlistTarget = async (symbol: string, targetPrice: number) => {
    try {
      const data = await authedFetch<{ watchlist: WatchlistItem[] }>(
        `/api/watchlist/${encodeURIComponent(symbol)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ targetPriceNative: targetPrice }),
        }
      );
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to update target price.");
    }
  };

  const handleAddAlert = async (alertInput: Omit<AlertRule, "id" | "timestamp" | "triggered">) => {
    try {
      const data = await authedFetch<{ alerts: AlertRule[] }>("/api/alerts", {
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
      const data = await authedFetch<{ alerts: AlertRule[] }>("/api/alerts/mark-read", {
        method: "PATCH",
      });
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : "Unable to mark alerts read.");
    }
  };

  const handleDeleteAlert = async (id: string) => {
    try {
      const data = await authedFetch<{ alerts: AlertRule[] }>(
        `/api/alerts/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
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
      const data = await authedFetch<{
        user?: AuthSuccessPayload["user"];
        holdings?: Holding[];
        transactions?: Transaction[];
        watchlist?: WatchlistItem[];
        alerts?: AlertRule[];
        savedInsights?: SavedAiInsight[];
        reports?: ReportRecord[];
      }>("/api/portfolio/reset", { method: "POST" });
      if (data.user) applyServerUser(data.user);
      if (Array.isArray(data.holdings)) setHoldings(data.holdings);
      if (Array.isArray(data.transactions)) setTransactions(data.transactions);
      if (Array.isArray(data.watchlist)) setWatchlist(data.watchlist);
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
      if (Array.isArray(data.savedInsights)) setSavedInsights(data.savedInsights);
      if (Array.isArray(data.reports)) setReports(data.reports);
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
      await Promise.all([fetchMarketQuotes(false), fetchNews()]);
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

  const selectedAsset: MarketUniverseItem =
    universe.find((u) => u.symbol === selectedAssetSymbol) ?? {
      symbol: selectedAssetSymbol,
      name: selectedAssetSymbol,
      exchange: "NASDAQ",
      assetClass: "US Equities",
      sector: "Equities",
      nativeCurrency: "USD",
      ltpNative: 100,
      change24hPct: 0,
      beta: 1.0,
      peRatio: 0,
      marketCapLabel: "—",
    };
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
          theme={theme}
          onThemeChange={handleThemeChange}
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

        <main className="p-4 sm:p-6 max-w-[1440px] w-full mx-auto flex-1 flex flex-col gap-5">
          {apiError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-body text-body-sm flex items-center justify-between gap-3"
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

          <ErrorBoundary onReset={() => setActiveRoute("dashboard")}>
            {sessionBootstrapping && !authToken ? (
              <DashboardSkeleton />
            ) : (
              <Suspense fallback={<ViewSkeleton />}>
                {activeRoute === "dashboard" && (
                  <DashboardView
                    authToken={authToken}
                    theme={theme}
                    currency={currency}
                    fxRate={fxRate}
                    metrics={metrics}
                    holdings={holdings}
                    indices={indices}
                    watchlist={watchlist}
                    transactions={transactions}
                    news={news}
                    newsMeta={newsMeta}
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
                    universe={universe}
                    metrics={metrics}
                    currency={currency}
                    fxRate={fxRate}
                    onInspectAsset={handleInspectAsset}
                    onQuickTrade={(sym) => handleOpenQuickTrade(sym)}
                    onUpsertHolding={handleUpsertHolding}
                    onDeleteHolding={handleDeleteHolding}
                  />
                )}

                {activeRoute === "markets" && (
                  <MarketsView
                    theme={theme}
                    indices={indices}
                    universe={universe}
                    watchlist={watchlist}
                    news={news}
                    newsMeta={newsMeta}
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
                    savedInsights={savedInsights}
                    insightsLoading={aiLoading}
                    insightsError={aiError}
                    quantDiagnostics={quantDiagnostics}
                    onRefreshInsights={handleRefreshAiInsights}
                    onSaveInsight={handleSaveAiInsight}
                    onDeleteSavedInsight={handleDeleteSavedInsight}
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
                    reports={reports}
                    metrics={metrics}
                    currency={currency}
                    fxRate={fxRate}
                    onLogReport={handleLogReport}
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

                {activeRoute === "asset-detail" && (
                  <AssetDetailView
                    asset={selectedAsset}
                    holding={selectedHolding}
                    metrics={metrics}
                    transactions={transactions}
                    watchlist={watchlist}
                    alerts={alerts}
                    currency={currency}
                    theme={theme}
                    fxRate={fxRate}
                    backLabel={ROUTE_BACK_LABELS[previousRoute] ?? "Back to Dashboard"}
                    onBack={() => setActiveRoute(previousRoute)}
                    onTrade={(sym) => handleOpenQuickTrade(sym)}
                    onToggleWatchlist={handleToggleWatchlist}
                    onAddAlert={handleAddAlert}
                  />
                )}
              </Suspense>
            )}
          </ErrorBoundary>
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
