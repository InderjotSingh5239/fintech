import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  INITIAL_ALERTS,
  INITIAL_HOLDINGS,
  INITIAL_TRANSACTIONS,
  INITIAL_WATCHLIST,
} from "../src/data/initialPortfolio.ts";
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
import { DEFAULT_FX_RATE } from "../src/utils/formatters.ts";

export interface SupabaseStatus {
  active: boolean;
  status: "connected" | "unconfigured" | "error";
  reason?: string;
}

export interface AppUser {
  id: string;
  name: string;
  email: string;
  tier: string;
  riskTolerance: RiskTolerance;
  marketFocus: "Both" | "NSE" | "NASDAQ";
  currency: CurrencyCode;
  theme: ThemeMode;
  fxRate: number;
  authProvider: "supabase" | "local" | "demo";
}

let cachedAdmin: SupabaseClient | null = null;
let cachedAnon: SupabaseClient | null = null;
let cachedHealth: { expiresAt: number; value: SupabaseStatus } | null = null;

function getEnvConfig() {
  const url = (process.env.SUPABASE_URL || "").trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  const secretKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return { url, anonKey, secretKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey, secretKey } = getEnvConfig();
  if (!url || !anonKey || !secretKey) return false;
  if (url.includes("your_supabase") || anonKey.includes("your_supabase") || secretKey.includes("your_supabase")) {
    return false;
  }
  return url.startsWith("https://") || url.startsWith("http://");
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedAdmin) {
    const { url, secretKey } = getEnvConfig();
    cachedAdmin = createClient(url, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return cachedAdmin;
}

export function getSupabaseAnon(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedAnon) {
    const { url, anonKey } = getEnvConfig();
    cachedAnon = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return cachedAnon;
}

export async function checkSupabaseHealth(force = false): Promise<SupabaseStatus> {
  if (!force && cachedHealth && cachedHealth.expiresAt > Date.now()) {
    return cachedHealth.value;
  }
  if (!isSupabaseConfigured()) {
    const value: SupabaseStatus = {
      active: false,
      status: "unconfigured",
      reason: "Supabase environment variables not configured.",
    };
    cachedHealth = { expiresAt: Date.now() + 60_000, value };
    return value;
  }
  const admin = getSupabaseAdmin();
  if (!admin) {
    const value: SupabaseStatus = { active: false, status: "unconfigured" };
    cachedHealth = { expiresAt: Date.now() + 60_000, value };
    return value;
  }
  try {
    const { error } = await admin.from("profiles").select("id").limit(1);
    if (error) {
      const value: SupabaseStatus = {
        active: false,
        status: "error",
        reason: error.message,
      };
      cachedHealth = { expiresAt: Date.now() + 60_000, value };
      return value;
    }
    const value: SupabaseStatus = { active: true, status: "connected" };
    cachedHealth = { expiresAt: Date.now() + 60_000, value };
    return value;
  } catch (err) {
    const value: SupabaseStatus = {
      active: false,
      status: "error",
      reason: err instanceof Error ? err.message : "Supabase connection check failed.",
    };
    cachedHealth = { expiresAt: Date.now() + 60_000, value };
    return value;
  }
}

export async function supabaseVerifyAccessToken(token: string): Promise<{ id: string; email: string } | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email ?? "" };
  } catch {
    return null;
  }
}

export async function supabaseRegisterUser(input: {
  name: string;
  email: string;
  password: string;
  currency: CurrencyCode;
  riskTolerance: RiskTolerance;
  marketFocus: "Both" | "NSE" | "NASDAQ";
}): Promise<{ token: string; user: AppUser }> {
  const admin = getSupabaseAdmin();
  const anon = getSupabaseAnon();
  if (!admin || !anon) throw new Error("SUPABASE_UNAVAILABLE");

  const normalizedEmail = input.email.trim().toLowerCase();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: normalizedEmail,
    password: input.password,
    email_confirm: true,
    user_metadata: { name: input.name.trim() },
  });

  if (createErr || !created.user) {
    if (createErr?.message?.toLowerCase().includes("already")) {
      throw new Error("EMAIL_EXISTS");
    }
    throw new Error(createErr?.message || "Unable to register Supabase user.");
  }

  const userId = created.user.id;
  await ensureSupabaseUserSeeded(userId, {
    name: input.name.trim(),
    email: normalizedEmail,
    currency: input.currency,
    riskTolerance: input.riskTolerance,
    marketFocus: input.marketFocus,
  });

  const { data: signInData, error: signInErr } = await anon.auth.signInWithPassword({
    email: normalizedEmail,
    password: input.password,
  });

  if (signInErr || !signInData.session?.access_token) {
    throw new Error(signInErr?.message || "User created, but sign-in session failed.");
  }

  const user = await supabaseGetUser(userId);
  if (!user) throw new Error("Failed to load user profile.");
  return { token: signInData.session.access_token, user };
}

export async function supabaseAuthenticateUser(
  email: string,
  password: string
): Promise<{ token: string; user: AppUser } | null> {
  const anon = getSupabaseAnon();
  if (!anon) return null;

  const { data, error } = await anon.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error || !data.session?.access_token || !data.user) {
    return null;
  }

  await ensureSupabaseUserSeeded(data.user.id, {
    name: (data.user.user_metadata?.name as string | undefined) || email.split("@")[0],
    email: data.user.email ?? email.trim().toLowerCase(),
    currency: "INR",
    riskTolerance: "Moderate",
    marketFocus: "Both",
  });

  const user = await supabaseGetUser(data.user.id);
  if (!user) return null;
  return { token: data.session.access_token, user };
}

async function ensureSupabaseUserSeeded(
  userId: string,
  defaults: {
    name: string;
    email: string;
    currency: CurrencyCode;
    riskTolerance: RiskTolerance;
    marketFocus: "Both" | "NSE" | "NASDAQ";
  }
) {
  const admin = getSupabaseAdmin();
  if (!admin) return;

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (!existingProfile) {
    await admin.from("profiles").insert({
      id: userId,
      name: defaults.name,
      email: defaults.email,
      tier: "Pro Intelligence",
      risk_tolerance: defaults.riskTolerance,
      market_focus: defaults.marketFocus,
      onboarded: true,
    });
  }

  const { data: existingPrefs } = await admin
    .from("user_preferences")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (!existingPrefs) {
    await admin.from("user_preferences").insert({
      user_id: userId,
      currency: defaults.currency,
      theme: "dark",
      fx_rate: DEFAULT_FX_RATE,
      live_feed_enabled: true,
    });
  }

  const { data: existingPortfolios } = await admin
    .from("portfolios")
    .select("id")
    .eq("user_id", userId)
    .limit(1);

  if (!existingPortfolios || existingPortfolios.length === 0) {
    await seedDefaultPortfolioSupabase(userId);
  }
}

async function seedDefaultPortfolioSupabase(userId: string): Promise<string> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");

  const { data: port, error: portErr } = await admin
    .from("portfolios")
    .insert({
      user_id: userId,
      name: "Primary Multi-Market Portfolio",
      is_default: true,
    })
    .select("id")
    .single();

  if (portErr || !port) {
    throw new Error(portErr?.message || "Failed to initialize portfolio.");
  }

  const portfolioId = port.id as string;

  await admin.from("holdings").insert(
    INITIAL_HOLDINGS.map((h) => ({
      portfolio_id: portfolioId,
      user_id: userId,
      symbol: h.symbol,
      name: h.name,
      exchange: h.exchange,
      asset_class: h.assetClass,
      sector: h.sector,
      native_currency: h.nativeCurrency,
      qty: h.qty,
      avg_cost_native: h.avgCostNative,
      ltp_native: h.ltpNative,
      change_24h_pct: h.change24hPct,
      beta: h.beta,
    }))
  );

  await admin.from("transactions").insert(
    INITIAL_TRANSACTIONS.map((tx) => ({
      portfolio_id: portfolioId,
      user_id: userId,
      symbol: tx.symbol,
      name: tx.name,
      exchange: tx.exchange,
      tx_type: tx.type,
      qty: tx.qty,
      execution_price_native: tx.executionPriceNative,
      native_currency: tx.nativeCurrency,
    }))
  );

  await admin.from("watchlists").insert(
    INITIAL_WATCHLIST.map((w) => ({
      user_id: userId,
      symbol: w.symbol,
      name: w.name,
      exchange: w.exchange,
      native_currency: w.nativeCurrency,
      target_price_native: w.targetPriceNative ?? null,
      sector: w.sector,
    }))
  );

  await admin.from("alerts").insert(
    INITIAL_ALERTS.map((a) => ({
      user_id: userId,
      symbol: a.symbol,
      condition_type: a.conditionType ?? "above",
      target_price: a.targetPrice ?? 1,
      condition_text: a.condition,
      triggered: a.triggered,
      active: a.active ?? true,
    }))
  );

  return portfolioId;
}

export async function supabaseGetUser(userId: string): Promise<AppUser | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const [{ data: profile }, { data: prefs }] = await Promise.all([
    admin.from("profiles").select("*").eq("id", userId).maybeSingle(),
    admin.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
  ]);

  if (!profile) return null;

  return {
    id: profile.id as string,
    name: (profile.name as string) || "Investor",
    email: (profile.email as string) || "",
    tier: (profile.tier as string) || "Pro Intelligence",
    riskTolerance: (profile.risk_tolerance as RiskTolerance) || "Moderate",
    marketFocus: (profile.market_focus as "Both" | "NSE" | "NASDAQ") || "Both",
    currency: (prefs?.currency as CurrencyCode) || "INR",
    theme: (prefs?.theme as ThemeMode) || "dark",
    fxRate: Number(prefs?.fx_rate ?? DEFAULT_FX_RATE),
    authProvider: "supabase",
  };
}

export async function supabaseUpdateUserSettings(
  userId: string,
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
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const profilePatch: Record<string, unknown> = {};
  if (updates.name?.trim()) profilePatch.name = updates.name.trim();
  if (updates.email?.trim()) profilePatch.email = updates.email.trim().toLowerCase();
  if (updates.riskTolerance) profilePatch.risk_tolerance = updates.riskTolerance;
  if (updates.marketFocus) profilePatch.market_focus = updates.marketFocus;

  if (Object.keys(profilePatch).length > 0) {
    await admin.from("profiles").update(profilePatch).eq("id", userId);
  }

  const prefPatch: Record<string, unknown> = {};
  if (updates.currency) prefPatch.currency = updates.currency;
  if (updates.theme) prefPatch.theme = updates.theme;
  if (typeof updates.fxRate === "number" && updates.fxRate > 10 && updates.fxRate < 500) {
    prefPatch.fx_rate = updates.fxRate;
  }

  if (Object.keys(prefPatch).length > 0) {
    await admin.from("user_preferences").update(prefPatch).eq("user_id", userId);
  }

  return supabaseGetUser(userId);
}

async function getOrCreatePortfolioId(userId: string): Promise<string> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");

  const { data } = await admin
    .from("portfolios")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1);

  if (data && data.length > 0) {
    return data[0].id as string;
  }
  return seedDefaultPortfolioSupabase(userId);
}

export async function supabaseGetPortfolio(userId: string): Promise<{
  portfolioId: string;
  holdings: Holding[];
  transactions: Transaction[];
  watchlist: WatchlistItem[];
  alerts: AlertRule[];
  savedInsights: SavedAiInsight[];
  reports: ReportRecord[];
}> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");

  const portfolioId = await getOrCreatePortfolioId(userId);

  const [
    { data: hRows },
    { data: txRows },
    { data: wlRows },
    { data: alRows },
    { data: insRows },
    { data: repRows },
  ] = await Promise.all([
    admin.from("holdings").select("*").eq("portfolio_id", portfolioId).order("symbol", { ascending: true }),
    admin.from("transactions").select("*").eq("portfolio_id", portfolioId).order("executed_at", { ascending: false }),
    admin.from("watchlists").select("*").eq("user_id", userId).order("created_at", { ascending: true }),
    admin.from("alerts").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    admin.from("saved_ai_insights").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20),
    admin.from("reports").select("*").eq("user_id", userId).order("generated_at", { ascending: false }).limit(20),
  ]);

  const holdings: Holding[] = (hRows ?? []).map((r) => ({
    symbol: r.symbol as string,
    name: r.name as string,
    exchange: r.exchange as Holding["exchange"],
    assetClass: r.asset_class as Holding["assetClass"],
    sector: r.sector as string,
    nativeCurrency: r.native_currency as CurrencyCode,
    qty: Number(r.qty),
    avgCostNative: Number(r.avg_cost_native),
    ltpNative: Number(r.ltp_native),
    change24hPct: Number(r.change_24h_pct),
    beta: Number(r.beta),
  }));

  const transactions: Transaction[] = (txRows ?? []).map((r) => ({
    id: r.id as string,
    date: new Date(r.executed_at as string).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    symbol: r.symbol as string,
    name: r.name as string,
    exchange: r.exchange as Transaction["exchange"],
    type: r.tx_type as "BUY" | "SELL",
    qty: Number(r.qty),
    executionPriceNative: Number(r.execution_price_native),
    nativeCurrency: r.native_currency as CurrencyCode,
  }));

  const watchlist: WatchlistItem[] = (wlRows ?? []).map((r) => ({
    symbol: r.symbol as string,
    name: r.name as string,
    exchange: r.exchange as WatchlistItem["exchange"],
    nativeCurrency: r.native_currency as CurrencyCode,
    ltpNative: 0,
    change24hPct: 0,
    targetPriceNative: r.target_price_native ? Number(r.target_price_native) : undefined,
    sector: r.sector as string,
  }));

  const alerts: AlertRule[] = (alRows ?? []).map((r) => ({
    id: r.id as string,
    symbol: r.symbol as string,
    conditionType: r.condition_type as "above" | "below",
    targetPrice: r.target_price ? Number(r.target_price) : undefined,
    condition: r.condition_text as string,
    triggered: Boolean(r.triggered),
    active: Boolean(r.active),
    timestamp: r.triggered
      ? r.triggered_at
        ? new Date(r.triggered_at as string).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : "Triggered"
      : "Active",
  }));

  const savedInsights: SavedAiInsight[] = (insRows ?? []).map((r) => ({
    id: r.id as string,
    category: r.category as SavedAiInsight["category"],
    title: r.title as string,
    body: r.body as string,
    confidencePct: r.confidence_pct ? Number(r.confidence_pct) : undefined,
    createdAt: r.created_at as string,
  }));

  const reports: ReportRecord[] = (repRows ?? []).map((r) => ({
    id: r.id as string,
    reportType: r.report_type as string,
    format: r.format as ReportRecord["format"],
    generatedAt: r.generated_at as string,
  }));

  return { portfolioId, holdings, transactions, watchlist, alerts, savedInsights, reports };
}

export async function supabaseSavePortfolioHoldingsAndTx(
  userId: string,
  portfolioId: string,
  holdings: Holding[],
  newTx?: Omit<Transaction, "id" | "date">
) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");

  await admin.from("holdings").delete().eq("portfolio_id", portfolioId);
  if (holdings.length > 0) {
    await admin.from("holdings").insert(
      holdings.map((h) => ({
        portfolio_id: portfolioId,
        user_id: userId,
        symbol: h.symbol,
        name: h.name,
        exchange: h.exchange,
        asset_class: h.assetClass,
        sector: h.sector,
        native_currency: h.nativeCurrency,
        qty: h.qty,
        avg_cost_native: h.avgCostNative,
        ltp_native: h.ltpNative,
        change_24h_pct: h.change24hPct,
        beta: h.beta,
      }))
    );
  }

  if (newTx) {
    await admin.from("transactions").insert({
      portfolio_id: portfolioId,
      user_id: userId,
      symbol: newTx.symbol,
      name: newTx.name,
      exchange: newTx.exchange,
      tx_type: newTx.type,
      qty: newTx.qty,
      execution_price_native: newTx.executionPriceNative,
      native_currency: newTx.nativeCurrency,
    });
  }
}

export async function supabaseUpsertHolding(userId: string, holding: Holding) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  const portfolioId = await getOrCreatePortfolioId(userId);
  await admin.from("holdings").upsert(
    {
      portfolio_id: portfolioId,
      user_id: userId,
      symbol: holding.symbol,
      name: holding.name,
      exchange: holding.exchange,
      asset_class: holding.assetClass,
      sector: holding.sector,
      native_currency: holding.nativeCurrency,
      qty: holding.qty,
      avg_cost_native: holding.avgCostNative,
      ltp_native: holding.ltpNative,
      change_24h_pct: holding.change24hPct,
      beta: holding.beta,
    },
    { onConflict: "portfolio_id,symbol" }
  );
}

export async function supabaseDeleteHolding(userId: string, symbol: string) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  const portfolioId = await getOrCreatePortfolioId(userId);
  await admin.from("holdings").delete().eq("portfolio_id", portfolioId).eq("symbol", symbol);
}

export async function supabaseResetPortfolio(userId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin.from("portfolios").delete().eq("user_id", userId);
  await admin.from("watchlists").delete().eq("user_id", userId);
  await admin.from("alerts").delete().eq("user_id", userId);
  await seedDefaultPortfolioSupabase(userId);
  await admin.from("user_preferences").update({ currency: "INR", fx_rate: DEFAULT_FX_RATE }).eq("user_id", userId);
}

export async function supabaseAddWatchlist(userId: string, item: WatchlistItem) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin.from("watchlists").upsert(
    {
      user_id: userId,
      symbol: item.symbol,
      name: item.name,
      exchange: item.exchange,
      native_currency: item.nativeCurrency,
      target_price_native: item.targetPriceNative ?? null,
      sector: item.sector,
    },
    { onConflict: "user_id,symbol" }
  );
}

export async function supabaseUpdateWatchlistTarget(userId: string, symbol: string, targetPrice: number) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin
    .from("watchlists")
    .update({ target_price_native: targetPrice })
    .eq("user_id", userId)
    .eq("symbol", symbol);
}

export async function supabaseRemoveWatchlist(userId: string, symbol: string) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin.from("watchlists").delete().eq("user_id", userId).eq("symbol", symbol);
}

export async function supabaseAddAlert(userId: string, alert: Omit<AlertRule, "id" | "timestamp">) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin.from("alerts").insert({
    user_id: userId,
    symbol: alert.symbol,
    condition_type: alert.conditionType ?? "above",
    target_price: alert.targetPrice ?? 1,
    condition_text: alert.condition,
    triggered: alert.triggered,
    triggered_at: alert.triggered ? new Date().toISOString() : null,
    active: alert.active ?? true,
  });
}

export async function supabaseMarkAlertsRead(userId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin.from("alerts").update({ triggered: false }).eq("user_id", userId);
}

export async function supabaseDeleteAlert(userId: string, alertId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin.from("alerts").delete().eq("user_id", userId).eq("id", alertId);
}

export async function supabaseSaveInsight(
  userId: string,
  input: Omit<SavedAiInsight, "id" | "createdAt">
): Promise<SavedAiInsight> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  const { data, error } = await admin
    .from("saved_ai_insights")
    .insert({
      user_id: userId,
      category: input.category,
      title: input.title,
      body: input.body,
      confidence_pct: input.confidencePct ?? null,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Failed to save AI insight.");
  return {
    id: data.id as string,
    category: data.category as SavedAiInsight["category"],
    title: data.title as string,
    body: data.body as string,
    confidencePct: data.confidence_pct ? Number(data.confidence_pct) : undefined,
    createdAt: data.created_at as string,
  };
}

export async function supabaseDeleteInsight(userId: string, insightId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  await admin.from("saved_ai_insights").delete().eq("user_id", userId).eq("id", insightId);
}

export async function supabaseLogReport(
  userId: string,
  reportType: string,
  format: ReportRecord["format"],
  summary: Record<string, unknown> = {}
): Promise<ReportRecord> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("SUPABASE_UNAVAILABLE");
  const { data, error } = await admin
    .from("reports")
    .insert({
      user_id: userId,
      report_type: reportType,
      format,
      summary,
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Failed to log report.");
  return {
    id: data.id as string,
    reportType: data.report_type as string,
    format: data.format as ReportRecord["format"],
    generatedAt: data.generated_at as string,
  };
}
