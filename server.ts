import "./server/env.ts";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { MARKET_UNIVERSE } from "./src/data/initialPortfolio.ts";
import type { AlertRule, Holding, TimeframeKey, Transaction } from "./src/types/investment.ts";
import { computeQuantDiagnostics } from "./server/analytics.ts";
import {
  analyzePortfolioQuestion,
  generatePortfolioInsights,
  summarizeMarketNews,
} from "./server/aiService.ts";
import {
  addPriceAlert,
  addWatchlistItem,
  createDemoSession,
  deleteAiInsightRecord,
  deleteHoldingDirect,
  getAccountUser,
  getPortfolioState,
  logGeneratedReport,
  loginAccount,
  markAllAlertsRead,
  recordTradeAndSave,
  registerAccount,
  removePriceAlert,
  removeWatchlistItem,
  resetPortfolioState,
  saveAiInsightRecord,
  updateAccountSettings,
  updateWatchlistTargetPrice,
  upsertHoldingDirect,
  verifySessionToken,
} from "./server/dataStore.ts";
import {
  type AssetHistoryRange,
  getAssetHistory,
  getCompanyProfile,
  getMarketNews,
  getMarketQuotesSnapshot,
  getPortfolioPerformanceHistory,
  getTechnicalIndicators,
  searchMarketInstruments,
} from "./server/marketData.ts";
import { checkSupabaseHealth } from "./server/supabase.ts";
import {
  alertCreateSchema,
  holdingPatchSchema,
  holdingUpsertSchema,
  loginSchema,
  profilePatchSchema,
  registerSchema,
  reportLogSchema,
  saveInsightSchema,
  tradeSchema,
  watchlistAddSchema,
} from "./server/validation.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

interface AuthedRequest extends Request {
  userId?: string;
  authProvider?: "supabase" | "local";
}

function parseAllowedOrigins(): (string | RegExp)[] {
  const configured = [
    process.env.FRONTEND_URL,
    process.env.APP_URL,
    ...(process.env.ALLOWED_ORIGINS || "").split(","),
  ]
    .map((s) => (s || "").trim().replace(/\/+$/, ""))
    .filter((s) => s && s !== "MY_APP_URL" && (s.startsWith("http://") || s.startsWith("https://")));

  return [
    ...configured,
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    /\.vercel\.app$/,
  ];
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required." });
  }
  const token = authHeader.slice(7).trim();
  const session = await verifySessionToken(token);
  if (!session) {
    return res.status(401).json({ error: "Invalid or expired session token." });
  }
  req.userId = session.userId;
  req.authProvider = session.provider;
  return next();
}

function evaluateAlertsAgainstQuotes(
  alerts: AlertRule[],
  quoteMap: Map<string, { ltpNative: number }>
): AlertRule[] {
  return alerts.map((al) => {
    const q = quoteMap.get(al.symbol);
    if (!q || !al.targetPrice || !al.active) return al;
    const hit =
      al.conditionType === "below"
        ? q.ltpNative <= al.targetPrice
        : q.ltpNative >= al.targetPrice;
    if (hit && !al.triggered) {
      return {
        ...al,
        triggered: true,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
    }
    return al;
  });
}

async function startServer() {
  const app = express();
  app.set("trust proxy", 1);

  const allowedOrigins = parseAllowedOrigins();
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, "");
        const allowed = allowedOrigins.some((pattern) =>
          typeof pattern === "string" ? pattern === normalized : pattern.test(normalized)
        );
        if (allowed) return callback(null, true);
        return callback(new Error("CORS origin not permitted."));
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  );

  app.use(express.json({ limit: "1mb" }));

  // --- Health Check ---
  app.get("/api/health", async (_req, res) => {
    const supabase = await checkSupabaseHealth();
    res.json({
      ok: true,
      service: "finsight-ai-api",
      timestamp: new Date().toISOString(),
      persistence: supabase.active ? "supabase" : "local-json-store",
      supabaseStatus: supabase.status,
      providers: {
        finnhub: Boolean(process.env.FINNHUB_API_KEY && process.env.FINNHUB_API_KEY !== "api-key"),
        alphaVantage: Boolean(process.env.ALPHA_VANTAGE_API_KEY),
        gemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "Gemini key"),
      },
    });
  });

  // --- Authentication Routes ---
  app.post("/api/auth/demo", (_req, res) => {
    const session = createDemoSession();
    return res.json(session);
  });

  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid registration payload." });
      }
      const result = await registerAccount(parsed.data);
      return res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === "EMAIL_EXISTS") {
        return res.status(409).json({ error: "An account with this email already exists." });
      }
      return next(err);
    }
  });

  app.post("/api/auth/login", async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Email and password are required." });
      }
      const result = await loginAccount(parsed.data.email, parsed.data.password);
      if (!result) {
        return res.status(401).json({ error: "Invalid email or password." });
      }
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  app.get("/api/auth/me", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const user = await getAccountUser(req.userId!, req.authProvider!);
      if (!user) return res.status(404).json({ error: "User not found." });
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  });

  app.patch("/api/auth/profile", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = profilePatchSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid settings update." });
      }
      const updated = await updateAccountSettings(req.userId!, req.authProvider!, parsed.data);
      if (!updated) return res.status(404).json({ error: "User not found." });
      return res.json({ user: updated });
    } catch (err) {
      return next(err);
    }
  });

  // --- Portfolio & Holdings CRUD Routes ---
  app.get("/api/portfolio", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const [user, portfolio, snapshot] = await Promise.all([
        getAccountUser(req.userId!, req.authProvider!),
        getPortfolioState(req.userId!, req.authProvider!),
        getMarketQuotesSnapshot(false).catch(() => null),
      ]);
      if (!user) return res.status(404).json({ error: "User not found." });

      const quoteMap = new Map((snapshot?.quotes ?? []).map((q) => [q.symbol, q]));
      const holdings = portfolio.holdings.map((h) => {
        const q = quoteMap.get(h.symbol);
        return q ? { ...h, ltpNative: q.ltpNative, change24hPct: q.change24hPct } : h;
      });
      const watchlist = portfolio.watchlist.map((w) => {
        const q = quoteMap.get(w.symbol);
        return q ? { ...w, ltpNative: q.ltpNative, change24hPct: q.change24hPct } : w;
      });
      const alerts = evaluateAlertsAgainstQuotes(portfolio.alerts, quoteMap);

      return res.json({
        user,
        holdings,
        transactions: portfolio.transactions,
        watchlist,
        alerts,
        savedInsights: portfolio.savedInsights,
        reports: portfolio.reports,
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post("/api/portfolio/holdings", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = holdingUpsertSchema.safeParse({
        ...req.body,
        qty: Number(req.body?.qty),
        avgCostNative: Number(req.body?.avgCostNative),
        ltpNative: req.body?.ltpNative !== undefined ? Number(req.body.ltpNative) : undefined,
        beta: req.body?.beta !== undefined ? Number(req.body.beta) : undefined,
      });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid holding payload." });
      }

      const sym = parsed.data.symbol.toUpperCase();
      const snapshot = await getMarketQuotesSnapshot(false).catch(() => null);
      const quoteMeta =
        snapshot?.quotes.find((q) => q.symbol === sym) ??
        MARKET_UNIVERSE.find((u) => u.symbol === sym);

      const holding: Holding = {
        symbol: sym,
        name: parsed.data.name || quoteMeta?.name || sym,
        exchange: parsed.data.exchange || quoteMeta?.exchange || "NASDAQ",
        assetClass: parsed.data.assetClass || quoteMeta?.assetClass || "US Equities",
        sector: parsed.data.sector || quoteMeta?.sector || "Equities",
        nativeCurrency: parsed.data.nativeCurrency || quoteMeta?.nativeCurrency || "USD",
        qty: Number(parsed.data.qty.toFixed(4)),
        avgCostNative: Number(parsed.data.avgCostNative.toFixed(2)),
        ltpNative: parsed.data.ltpNative ?? quoteMeta?.ltpNative ?? parsed.data.avgCostNative,
        change24hPct: quoteMeta?.change24hPct ?? 0,
        beta: parsed.data.beta ?? quoteMeta?.beta ?? 1.0,
      };

      const holdings = await upsertHoldingDirect(req.userId!, req.authProvider!, holding);
      return res.status(201).json({ holding, holdings });
    } catch (err) {
      return next(err);
    }
  });

  app.patch("/api/portfolio/holdings/:symbol", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const symbol = String(req.params.symbol || "").trim().toUpperCase();
      const parsed = holdingPatchSchema.safeParse({
        qty: req.body?.qty !== undefined ? Number(req.body.qty) : undefined,
        avgCostNative: req.body?.avgCostNative !== undefined ? Number(req.body.avgCostNative) : undefined,
        sector: req.body?.sector,
        beta: req.body?.beta !== undefined ? Number(req.body.beta) : undefined,
      });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid update payload." });
      }
      const portfolio = await getPortfolioState(req.userId!, req.authProvider!);
      const existing = portfolio.holdings.find((h) => h.symbol === symbol);
      if (!existing) return res.status(404).json({ error: `Holding ${symbol} not found.` });

      const updatedHolding: Holding = {
        ...existing,
        qty: parsed.data.qty !== undefined ? Number(parsed.data.qty.toFixed(4)) : existing.qty,
        avgCostNative:
          parsed.data.avgCostNative !== undefined
            ? Number(parsed.data.avgCostNative.toFixed(2))
            : existing.avgCostNative,
        sector: parsed.data.sector ?? existing.sector,
        beta: parsed.data.beta ?? existing.beta,
      };
      const holdings = await upsertHoldingDirect(req.userId!, req.authProvider!, updatedHolding);
      return res.json({ holding: updatedHolding, holdings });
    } catch (err) {
      return next(err);
    }
  });

  app.delete("/api/portfolio/holdings/:symbol", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const symbol = String(req.params.symbol || "").trim().toUpperCase();
      const holdings = await deleteHoldingDirect(req.userId!, req.authProvider!, symbol);
      return res.json({ holdings });
    } catch (err) {
      return next(err);
    }
  });

  app.post("/api/transactions", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = tradeSchema.safeParse({
        ...req.body,
        qty: Number(req.body?.qty),
        executionPriceNative: Number(req.body?.executionPriceNative),
      });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid trade payload." });
      }

      const { symbol, type, qty: numQty, executionPriceNative: numPrice } = parsed.data;
      const upperSymbol = symbol.toUpperCase();
      const snapshot = await getMarketQuotesSnapshot(false).catch(() => null);
      const quoteMeta =
        snapshot?.quotes.find((q) => q.symbol === upperSymbol) ??
        MARKET_UNIVERSE.find((u) => u.symbol === upperSymbol);

      const profileMeta = quoteMeta ?? (await getCompanyProfile(upperSymbol));
      const nativeCurrency =
        quoteMeta?.nativeCurrency ??
        ("currency" in profileMeta && profileMeta.currency === "INR" ? "INR" : "USD");
      const exchange = quoteMeta?.exchange ?? (nativeCurrency === "INR" ? "NSE" : "NASDAQ");
      const assetClass =
        quoteMeta?.assetClass ?? (exchange === "NSE" ? "Indian Equities" : "US Equities");
      const ltpNative = quoteMeta?.ltpNative ?? numPrice;
      const change24hPct = quoteMeta?.change24hPct ?? 0;

      const portfolio = await getPortfolioState(req.userId!, req.authProvider!);
      const holdings = [...portfolio.holdings];
      const existingIdx = holdings.findIndex((h) => h.symbol === upperSymbol);

      if (type === "SELL") {
        const heldQty = existingIdx >= 0 ? holdings[existingIdx].qty : 0;
        if (numQty > heldQty + 1e-6) {
          return res.status(400).json({
            error: `Insufficient position. Available ${upperSymbol} quantity: ${heldQty.toFixed(2)}.`,
          });
        }
        const nextQty = Math.max(0, heldQty - numQty);
        holdings[existingIdx] = {
          ...holdings[existingIdx],
          ltpNative,
          change24hPct,
          qty: Number(nextQty.toFixed(4)),
        };
      } else {
        if (existingIdx === -1) {
          holdings.push({
            symbol: upperSymbol,
            name: profileMeta.name,
            exchange,
            assetClass,
            sector: profileMeta.sector,
            nativeCurrency,
            qty: numQty,
            avgCostNative: numPrice,
            ltpNative,
            change24hPct,
            beta: profileMeta.beta ?? 1.0,
          });
        } else {
          const existing = holdings[existingIdx];
          const nextQty = existing.qty + numQty;
          const nextAvg = (existing.qty * existing.avgCostNative + numQty * numPrice) / nextQty;
          holdings[existingIdx] = {
            ...existing,
            ltpNative,
            change24hPct,
            qty: Number(nextQty.toFixed(4)),
            avgCostNative: Number(nextAvg.toFixed(2)),
          };
        }
      }

      const todayStr = new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });

      const newTx: Transaction = {
        id: `tx-${Date.now()}`,
        date: todayStr,
        symbol: upperSymbol,
        name: profileMeta.name,
        exchange,
        type,
        qty: numQty,
        executionPriceNative: numPrice,
        nativeCurrency,
      };

      const saved = await recordTradeAndSave(req.userId!, req.authProvider!, holdings, newTx);
      return res.status(201).json({ transaction: newTx, ...saved });
    } catch (err) {
      return next(err);
    }
  });

  app.post("/api/portfolio/reset", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const { user, state } = await resetPortfolioState(req.userId!, req.authProvider!);
      return res.json({ user, ...state });
    } catch (err) {
      return next(err);
    }
  });

  app.get("/api/portfolio/history", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const rawTf = String(req.query.timeframe || "3M").toUpperCase();
      const validTf: TimeframeKey =
        rawTf === "1D" ||
          rawTf === "1W" ||
          rawTf === "1M" ||
          rawTf === "3M" ||
          rawTf === "6M" ||
          rawTf === "1Y" ||
          rawTf === "ALL"
          ? rawTf
          : "3M";
      const [user, portfolio] = await Promise.all([
        getAccountUser(req.userId!, req.authProvider!),
        getPortfolioState(req.userId!, req.authProvider!),
      ]);
      const data = await getPortfolioPerformanceHistory(
        portfolio.holdings,
        user?.fxRate ?? 84.1778,
        validTf
      );
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  // --- Watchlist Routes ---
  app.post("/api/watchlist", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = watchlistAddSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: "Valid symbol is required." });
      }
      const sym = parsed.data.symbol.toUpperCase();
      const snapshot = await getMarketQuotesSnapshot(false).catch(() => null);
      const quoteMeta =
        snapshot?.quotes.find((q) => q.symbol === sym) ??
        MARKET_UNIVERSE.find((u) => u.symbol === sym);
      const profile = quoteMeta ? null : await getCompanyProfile(sym);

      const ltpNative = quoteMeta?.ltpNative ?? parsed.data.ltpNative ?? 100;
      const watchlist = await addWatchlistItem(req.userId!, req.authProvider!, {
        symbol: sym,
        name: quoteMeta?.name ?? parsed.data.name ?? profile?.name ?? sym,
        exchange: quoteMeta?.exchange ?? parsed.data.exchange ?? "NASDAQ",
        nativeCurrency: quoteMeta?.nativeCurrency ?? parsed.data.nativeCurrency ?? "USD",
        ltpNative,
        change24hPct: quoteMeta?.change24hPct ?? parsed.data.change24hPct ?? 0,
        targetPriceNative: Number((ltpNative * 1.08).toFixed(2)),
        sector: quoteMeta?.sector ?? parsed.data.sector ?? profile?.sector ?? "Equities",
      });
      return res.status(201).json({ watchlist });
    } catch (err) {
      return next(err);
    }
  });

  app.patch("/api/watchlist/:symbol", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const symbol = String(req.params.symbol || "").trim().toUpperCase();
      const target = Number(req.body?.targetPriceNative);
      if (!Number.isFinite(target) || target <= 0) {
        return res.status(400).json({ error: "Target price must be a positive number." });
      }
      const watchlist = await updateWatchlistTargetPrice(
        req.userId!,
        req.authProvider!,
        symbol,
        target
      );
      return res.json({ watchlist });
    } catch (err) {
      return next(err);
    }
  });

  app.delete("/api/watchlist/:symbol", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const symbol = String(req.params.symbol || "").trim().toUpperCase();
      const watchlist = await removeWatchlistItem(req.userId!, req.authProvider!, symbol);
      return res.json({ watchlist });
    } catch (err) {
      return next(err);
    }
  });

  // --- Alerts Routes ---
  app.post("/api/alerts", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = alertCreateSchema.safeParse({
        ...req.body,
        targetPrice: Number(req.body?.targetPrice),
      });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid alert payload." });
      }
      const sym = parsed.data.symbol.toUpperCase();
      const snapshot = await getMarketQuotesSnapshot(false).catch(() => null);
      const meta =
        snapshot?.quotes.find((q) => q.symbol === sym) ??
        MARKET_UNIVERSE.find((u) => u.symbol === sym);

      const isTriggered = meta
        ? parsed.data.conditionType === "above"
          ? meta.ltpNative >= parsed.data.targetPrice
          : meta.ltpNative <= parsed.data.targetPrice
        : false;

      const newAlert: AlertRule = {
        id: `al-${Date.now()}`,
        symbol: sym,
        conditionType: parsed.data.conditionType,
        targetPrice: parsed.data.targetPrice,
        condition: parsed.data.condition,
        triggered: isTriggered,
        active: true,
        timestamp: isTriggered ? "Just now" : "Active",
      };

      const alerts = await addPriceAlert(req.userId!, req.authProvider!, newAlert);
      return res.status(201).json({ alert: newAlert, alerts });
    } catch (err) {
      return next(err);
    }
  });

  app.patch("/api/alerts/mark-read", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const alerts = await markAllAlertsRead(req.userId!, req.authProvider!);
      return res.json({ alerts });
    } catch (err) {
      return next(err);
    }
  });

  app.delete("/api/alerts/:id", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const alerts = await removePriceAlert(req.userId!, req.authProvider!, String(req.params.id));
      return res.json({ alerts });
    } catch (err) {
      return next(err);
    }
  });

  // --- Market Data Integration Routes ---
  app.get("/api/market/quotes", async (_req, res) => {
    try {
      const snapshot = await getMarketQuotesSnapshot(false);
      return res.json(snapshot);
    } catch {
      return res.status(500).json({ error: "Unable to load market quotes." });
    }
  });

  app.post("/api/market/refresh", async (_req, res) => {
    try {
      const snapshot = await getMarketQuotesSnapshot(true);
      return res.json(snapshot);
    } catch {
      return res.status(500).json({ error: "Unable to refresh market quotes." });
    }
  });

  app.get("/api/market/search", async (req, res) => {
    try {
      const q = String(req.query.q || "");
      const results = await searchMarketInstruments(q);
      return res.json({ results });
    } catch {
      return res.status(500).json({ error: "Unable to search instruments." });
    }
  });

  app.get("/api/market/history/:symbol", async (req, res) => {
    const rawSymbol = String(req.params.symbol || "").trim().toUpperCase();
    if (!rawSymbol) {
      return res.status(400).json({ error: "Instrument symbol is required." });
    }
    const rawRange = String(req.query.range || "3M").toUpperCase();
    const validRange: AssetHistoryRange =
      rawRange === "1W" ||
        rawRange === "1M" ||
        rawRange === "3M" ||
        rawRange === "6M" ||
        rawRange === "1Y" ||
        rawRange === "ALL"
        ? rawRange
        : "3M";
    const force = req.query.refresh === "true";

    try {
      const history = await getAssetHistory(rawSymbol, validRange, force);
      return res.json(history);
    } catch {
      return res.status(500).json({ error: "Unable to load historical price series." });
    }
  });

  app.get("/api/market/profile/:symbol", async (req, res) => {
    try {
      const rawSymbol = String(req.params.symbol || "").trim().toUpperCase();
      const profile = await getCompanyProfile(rawSymbol);
      return res.json(profile);
    } catch {
      return res.status(500).json({ error: "Unable to load company profile." });
    }
  });

  app.get("/api/market/indicators/:symbol", async (req, res) => {
    try {
      const rawSymbol = String(req.params.symbol || "").trim().toUpperCase();
      const indicators = await getTechnicalIndicators(rawSymbol);
      return res.json(indicators);
    } catch {
      return res.status(500).json({ error: "Unable to compute technical indicators." });
    }
  });

  app.get("/api/market/news", async (req, res) => {
    try {
      const symbol = typeof req.query.symbol === "string" ? req.query.symbol : undefined;
      const news = await getMarketNews(symbol);
      return res.json(news);
    } catch {
      return res.status(500).json({ error: "Unable to load market news." });
    }
  });

  // --- Quantitative ML & Predictive Analytics Routes ---
  app.get("/api/analytics/portfolio", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const [user, portfolio, snapshot] = await Promise.all([
        getAccountUser(req.userId!, req.authProvider!),
        getPortfolioState(req.userId!, req.authProvider!),
        getMarketQuotesSnapshot(false),
      ]);
      if (!user) return res.status(404).json({ error: "User not found." });

      const quoteMap = new Map(snapshot.quotes.map((q) => [q.symbol, q]));
      const pricedHoldings = portfolio.holdings.map((h) => {
        const q = quoteMap.get(h.symbol);
        return q ? { ...h, ltpNative: q.ltpNative, change24hPct: q.change24hPct } : h;
      });
      const activeFx = snapshot.meta.source !== "demonstration" ? snapshot.fxRate : user.fxRate;
      const diagnostics = await computeQuantDiagnostics(pricedHoldings, activeFx);
      return res.json(diagnostics);
    } catch (err) {
      return next(err);
    }
  });

  // --- Gemini AI Intelligence Routes ---
  app.post("/api/ai/insights", requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { portfolioSummary } = req.body ?? {};
      if (!portfolioSummary) {
        return res.status(400).json({ error: "Missing portfolioSummary payload." });
      }
      const [user, portfolio] = await Promise.all([
        getAccountUser(req.userId!, req.authProvider!),
        getPortfolioState(req.userId!, req.authProvider!),
      ]);
      const result = await generatePortfolioInsights({
        portfolioSummary,
        holdings: portfolio.holdings,
        fxRate: user?.fxRate ?? 84.1778,
      });
      return res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to generate insights.";
      return res.status(502).json({ error: message });
    }
  });

  app.post("/api/ai/analyze", requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { question, portfolioSummary, quantContext, history } = req.body ?? {};
      if (!question || typeof question !== "string") {
        return res.status(400).json({ error: "A valid analysis question is required." });
      }
      const [user, portfolio, newsRes] = await Promise.all([
        getAccountUser(req.userId!, req.authProvider!),
        getPortfolioState(req.userId!, req.authProvider!),
        getMarketNews().catch(() => ({ items: [] })),
      ]);

      const answer = await analyzePortfolioQuestion({
        question,
        portfolioSummary: portfolioSummary ?? {},
        holdings: portfolio.holdings,
        fxRate: user?.fxRate ?? 84.1778,
        quantContext,
        newsContext: newsRes.items,
        history,
      });
      return res.json({ answer });
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI analysis request failed.";
      return res.status(502).json({ error: message });
    }
  });

  app.post("/api/ai/news-summary", requireAuth, async (req: AuthedRequest, res) => {
    try {
      const [portfolio, news] = await Promise.all([
        getPortfolioState(req.userId!, req.authProvider!),
        getMarketNews(),
      ]);
      const symbols = portfolio.holdings.filter((h) => h.qty > 0).map((h) => h.symbol);
      const summary = await summarizeMarketNews(news.items, symbols);
      return res.json(summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to summarize news.";
      return res.status(502).json({ error: message });
    }
  });

  app.get("/api/ai/saved", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const portfolio = await getPortfolioState(req.userId!, req.authProvider!);
      return res.json({ savedInsights: portfolio.savedInsights });
    } catch (err) {
      return next(err);
    }
  });

  app.post("/api/ai/saved", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = saveInsightSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid insight payload." });
      }
      const savedInsights = await saveAiInsightRecord(req.userId!, req.authProvider!, parsed.data);
      return res.status(201).json({ savedInsights });
    } catch (err) {
      return next(err);
    }
  });

  app.delete("/api/ai/saved/:id", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const savedInsights = await deleteAiInsightRecord(
        req.userId!,
        req.authProvider!,
        String(req.params.id)
      );
      return res.json({ savedInsights });
    } catch (err) {
      return next(err);
    }
  });

  // --- Reports Routes ---
  app.get("/api/reports", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const portfolio = await getPortfolioState(req.userId!, req.authProvider!);
      return res.json({ reports: portfolio.reports });
    } catch (err) {
      return next(err);
    }
  });

  app.post("/api/reports", requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = reportLogSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid report metadata." });
      }
      const reports = await logGeneratedReport(
        req.userId!,
        req.authProvider!,
        parsed.data.reportType,
        parsed.data.format,
        parsed.data.summary ?? {}
      );
      return res.status(201).json({ reports });
    } catch (err) {
      return next(err);
    }
  });

  // --- Frontend Dev Middleware or Static Serving (Monolithic Local/Preview Mode) ---
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (process.env.SERVE_STATIC !== "false") {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (req, res, next) => {
        if (req.path.startsWith("/api/")) return next();
        const indexPath = path.join(distDir, "index.html");
        if (fs.existsSync(indexPath)) {
          res.sendFile(indexPath);
        } else {
          res.status(404).send("Build output not found.");
        }
      });
    }
  }

  // Centralized error handler (never leaks stack traces or secrets in production)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[FinSight API Error]", err.message);
    if (err.message.includes("CORS")) {
      return res.status(403).json({ error: "Origin not allowed by CORS policy." });
    }
    return res.status(500).json({
      error: isProd ? "Internal server error." : err.message || "Internal server error.",
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FinSight AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
