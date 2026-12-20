import type {
  AlertRule,
  CurrencyCode,
  Holding,
  ReportRecord,
  RiskTolerance,
  SavedAiInsight,
  ThemeMode,
  Transaction,
  WatchlistItem,
} from "../src/types/investment.ts";
import {
  authenticateUser as localAuthenticate,
  getDemoSession as localGetDemoSession,
  getUserById as localGetUserById,
  getUserPortfolio as localGetPortfolio,
  registerUser as localRegister,
  resetUserPortfolio as localResetPortfolio,
  sanitizeUser,
  saveUserPortfolio as localSavePortfolio,
  updateUserSettings as localUpdateSettings,
  verifyJwt as verifyLocalJwt,
} from "./store.ts";
import {
  type AppUser,
  checkSupabaseHealth,
  supabaseAddAlert,
  supabaseAddWatchlist,
  supabaseAuthenticateUser,
  supabaseDeleteAlert,
  supabaseDeleteHolding,
  supabaseDeleteInsight,
  supabaseGetPortfolio,
  supabaseGetUser,
  supabaseLogReport,
  supabaseMarkAlertsRead,
  supabaseRegisterUser,
  supabaseRemoveWatchlist,
  supabaseResetPortfolio,
  supabaseSaveInsight,
  supabaseSavePortfolioHoldingsAndTx,
  supabaseUpdateUserSettings,
  supabaseUpdateWatchlistTarget,
  supabaseUpsertHolding,
  supabaseVerifyAccessToken,
} from "./supabase.ts";

export interface AuthSessionResult {
  token: string;
  user: AppUser;
}

export interface FullPortfolioState {
  holdings: Holding[];
  transactions: Transaction[];
  watchlist: WatchlistItem[];
  alerts: AlertRule[];
  savedInsights: SavedAiInsight[];
  reports: ReportRecord[];
  portfolioId?: string;
}

export async function verifySessionToken(
  token: string
): Promise<{ userId: string; provider: "supabase" | "local" } | null> {
  const local = verifyLocalJwt(token);
  if (local?.sub) {
    return { userId: local.sub, provider: "local" };
  }
  const sbStatus = await checkSupabaseHealth();
  if (sbStatus.active) {
    const sbUser = await supabaseVerifyAccessToken(token);
    if (sbUser) {
      return { userId: sbUser.id, provider: "supabase" };
    }
  }
  return null;
}

export async function registerAccount(input: {
  name: string;
  email: string;
  password: string;
  currency: CurrencyCode;
  riskTolerance: RiskTolerance;
  marketFocus: "Both" | "NSE" | "NASDAQ";
}): Promise<AuthSessionResult> {
  const sbStatus = await checkSupabaseHealth();
  if (sbStatus.active) {
    return supabaseRegisterUser(input);
  }
  const local = localRegister(input);
  return {
    token: local.token,
    user: { ...local.user, authProvider: "local" },
  };
}

export async function loginAccount(email: string, password: string): Promise<AuthSessionResult | null> {
  const sbStatus = await checkSupabaseHealth();
  if (sbStatus.active) {
    const sb = await supabaseAuthenticateUser(email, password);
    if (sb) return sb;
  }
  const local = localAuthenticate(email, password);
  if (!local) return null;
  return {
    token: local.token,
    user: { ...local.user, authProvider: "local" },
  };
}

export function createDemoSession(): AuthSessionResult {
  const demo = localGetDemoSession();
  return {
    token: demo.token,
    user: { ...demo.user, authProvider: "demo" },
  };
}

export async function getAccountUser(
  userId: string,
  provider: "supabase" | "local"
): Promise<AppUser | null> {
  if (provider === "supabase") {
    return supabaseGetUser(userId);
  }
  const local = localGetUserById(userId);
  return local ? sanitizeUser(local) : null;
}

export async function updateAccountSettings(
  userId: string,
  provider: "supabase" | "local",
  updates: Partial<{
    name: string;
    email: string;
    riskTolerance: RiskTolerance;
    marketFocus: "Both" | "NSE" | "NASDAQ";
    currency: CurrencyCode;
    theme: ThemeMode;
    fxRate: number;
  }>
): Promise<AppUser | null> {
  if (provider === "supabase") {
    return supabaseUpdateUserSettings(userId, updates);
  }
  const updated = localUpdateSettings(userId, updates);
  return updated ? { ...updated, authProvider: userId === "demo-aarav" ? "demo" : "local" } : null;
}

export async function getPortfolioState(
  userId: string,
  provider: "supabase" | "local"
): Promise<FullPortfolioState> {
  if (provider === "supabase") {
    return supabaseGetPortfolio(userId);
  }
  const p = localGetPortfolio(userId);
  return {
    holdings: p.holdings,
    transactions: p.transactions,
    watchlist: p.watchlist,
    alerts: p.alerts,
    savedInsights: p.savedInsights ?? [],
    reports: p.reports ?? [],
  };
}

export async function recordTradeAndSave(
  userId: string,
  provider: "supabase" | "local",
  nextHoldings: Holding[],
  newTx: Transaction
): Promise<{ holdings: Holding[]; transactions: Transaction[] }> {
  if (provider === "supabase") {
    const current = await supabaseGetPortfolio(userId);
    await supabaseSavePortfolioHoldingsAndTx(userId, current.portfolioId, nextHoldings, newTx);
    const updated = await supabaseGetPortfolio(userId);
    return { holdings: updated.holdings, transactions: updated.transactions };
  }
  const p = localGetPortfolio(userId);
  const transactions = [newTx, ...p.transactions];
  localSavePortfolio(userId, {
    ...p,
    holdings: nextHoldings,
    transactions,
  });
  return { holdings: nextHoldings, transactions };
}

export async function upsertHoldingDirect(
  userId: string,
  provider: "supabase" | "local",
  holding: Holding
): Promise<Holding[]> {
  if (provider === "supabase") {
    await supabaseUpsertHolding(userId, holding);
    const updated = await supabaseGetPortfolio(userId);
    return updated.holdings;
  }
  const p = localGetPortfolio(userId);
  const idx = p.holdings.findIndex((h) => h.symbol === holding.symbol);
  const holdings = [...p.holdings];
  if (idx === -1) {
    holdings.push(holding);
  } else {
    holdings[idx] = holding;
  }
  localSavePortfolio(userId, { ...p, holdings });
  return holdings;
}

export async function deleteHoldingDirect(
  userId: string,
  provider: "supabase" | "local",
  symbol: string
): Promise<Holding[]> {
  if (provider === "supabase") {
    await supabaseDeleteHolding(userId, symbol);
    const updated = await supabaseGetPortfolio(userId);
    return updated.holdings;
  }
  const p = localGetPortfolio(userId);
  const holdings = p.holdings.filter((h) => h.symbol !== symbol);
  localSavePortfolio(userId, { ...p, holdings });
  return holdings;
}

export async function resetPortfolioState(
  userId: string,
  provider: "supabase" | "local"
): Promise<{ user: AppUser | null; state: FullPortfolioState }> {
  if (provider === "supabase") {
    await supabaseResetPortfolio(userId);
    const [user, state] = await Promise.all([
      supabaseGetUser(userId),
      supabaseGetPortfolio(userId),
    ]);
    return { user, state };
  }
  const fresh = localResetPortfolio(userId);
  const user = localUpdateSettings(userId, { currency: "INR", fxRate: 84.1778 });
  return {
    user: user ? { ...user, authProvider: userId === "demo-aarav" ? "demo" : "local" } : null,
    state: {
      holdings: fresh.holdings,
      transactions: fresh.transactions,
      watchlist: fresh.watchlist,
      alerts: fresh.alerts,
      savedInsights: fresh.savedInsights ?? [],
      reports: fresh.reports ?? [],
    },
  };
}

export async function addWatchlistItem(
  userId: string,
  provider: "supabase" | "local",
  item: WatchlistItem
): Promise<WatchlistItem[]> {
  if (provider === "supabase") {
    await supabaseAddWatchlist(userId, item);
    const updated = await supabaseGetPortfolio(userId);
    return updated.watchlist;
  }
  const p = localGetPortfolio(userId);
  if (p.watchlist.some((w) => w.symbol === item.symbol)) return p.watchlist;
  const watchlist = [...p.watchlist, item];
  localSavePortfolio(userId, { ...p, watchlist });
  return watchlist;
}

export async function updateWatchlistTargetPrice(
  userId: string,
  provider: "supabase" | "local",
  symbol: string,
  targetPrice: number
): Promise<WatchlistItem[]> {
  if (provider === "supabase") {
    await supabaseUpdateWatchlistTarget(userId, symbol, targetPrice);
    const updated = await supabaseGetPortfolio(userId);
    return updated.watchlist;
  }
  const p = localGetPortfolio(userId);
  const watchlist = p.watchlist.map((w) =>
    w.symbol === symbol ? { ...w, targetPriceNative: targetPrice } : w
  );
  localSavePortfolio(userId, { ...p, watchlist });
  return watchlist;
}

export async function removeWatchlistItem(
  userId: string,
  provider: "supabase" | "local",
  symbol: string
): Promise<WatchlistItem[]> {
  if (provider === "supabase") {
    await supabaseRemoveWatchlist(userId, symbol);
    const updated = await supabaseGetPortfolio(userId);
    return updated.watchlist;
  }
  const p = localGetPortfolio(userId);
  const watchlist = p.watchlist.filter((w) => w.symbol !== symbol);
  localSavePortfolio(userId, { ...p, watchlist });
  return watchlist;
}

export async function addPriceAlert(
  userId: string,
  provider: "supabase" | "local",
  alert: AlertRule
): Promise<AlertRule[]> {
  if (provider === "supabase") {
    await supabaseAddAlert(userId, alert);
    const updated = await supabaseGetPortfolio(userId);
    return updated.alerts;
  }
  const p = localGetPortfolio(userId);
  const alerts = [alert, ...p.alerts];
  localSavePortfolio(userId, { ...p, alerts });
  return alerts;
}

export async function markAllAlertsRead(
  userId: string,
  provider: "supabase" | "local"
): Promise<AlertRule[]> {
  if (provider === "supabase") {
    await supabaseMarkAlertsRead(userId);
    const updated = await supabaseGetPortfolio(userId);
    return updated.alerts;
  }
  const p = localGetPortfolio(userId);
  const alerts = p.alerts.map((a) => ({ ...a, triggered: false }));
  localSavePortfolio(userId, { ...p, alerts });
  return alerts;
}

export async function removePriceAlert(
  userId: string,
  provider: "supabase" | "local",
  alertId: string
): Promise<AlertRule[]> {
  if (provider === "supabase") {
    await supabaseDeleteAlert(userId, alertId);
    const updated = await supabaseGetPortfolio(userId);
    return updated.alerts;
  }
  const p = localGetPortfolio(userId);
  const alerts = p.alerts.filter((a) => a.id !== alertId);
  localSavePortfolio(userId, { ...p, alerts });
  return alerts;
}

export async function saveAiInsightRecord(
  userId: string,
  provider: "supabase" | "local",
  input: Omit<SavedAiInsight, "id" | "createdAt">
): Promise<SavedAiInsight[]> {
  if (provider === "supabase") {
    await supabaseSaveInsight(userId, input);
    const updated = await supabaseGetPortfolio(userId);
    return updated.savedInsights;
  }
  const p = localGetPortfolio(userId);
  const record: SavedAiInsight = {
    id: `ins-${Date.now()}`,
    ...input,
    createdAt: new Date().toISOString(),
  };
  const savedInsights = [record, ...(p.savedInsights ?? [])].slice(0, 20);
  localSavePortfolio(userId, { ...p, savedInsights });
  return savedInsights;
}

export async function deleteAiInsightRecord(
  userId: string,
  provider: "supabase" | "local",
  insightId: string
): Promise<SavedAiInsight[]> {
  if (provider === "supabase") {
    await supabaseDeleteInsight(userId, insightId);
    const updated = await supabaseGetPortfolio(userId);
    return updated.savedInsights;
  }
  const p = localGetPortfolio(userId);
  const savedInsights = (p.savedInsights ?? []).filter((i) => i.id !== insightId);
  localSavePortfolio(userId, { ...p, savedInsights });
  return savedInsights;
}

export async function logGeneratedReport(
  userId: string,
  provider: "supabase" | "local",
  reportType: string,
  format: ReportRecord["format"],
  summary: Record<string, unknown> = {}
): Promise<ReportRecord[]> {
  if (provider === "supabase") {
    await supabaseLogReport(userId, reportType, format, summary);
    const updated = await supabaseGetPortfolio(userId);
    return updated.reports;
  }
  const p = localGetPortfolio(userId);
  const record: ReportRecord = {
    id: `rep-${Date.now()}`,
    reportType,
    format,
    generatedAt: new Date().toISOString(),
  };
  const reports = [record, ...(p.reports ?? [])].slice(0, 20);
  localSavePortfolio(userId, { ...p, reports });
  return reports;
}
