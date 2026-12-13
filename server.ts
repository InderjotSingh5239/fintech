import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import { MARKET_UNIVERSE } from "./src/data/initialPortfolio.ts";
import type { AlertRule, CurrencyCode, RiskTolerance, ThemeMode, Transaction } from "./src/types/investment.ts";
import {
  authenticateUser,
  getDemoSession,
  getUserById,
  getUserPortfolio,
  registerUser,
  resetUserPortfolio,
  sanitizeUser,
  saveUserPortfolio,
  updateUserSettings,
  verifyJwt,
} from "./server/store.ts";
import {
  getAssetHistory,
  getMarketQuotesSnapshot,
  type AssetHistoryRange,
} from "./server/marketData.ts";
import { computeQuantDiagnostics } from "./server/analytics.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

interface AuthedRequest extends Request {
  userId?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required." });
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyJwt(token);
  if (!payload) {
    return res.status(401).json({ error: "Invalid or expired session token." });
  }
  req.userId = payload.sub;
  return next();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add a valid key in Settings > Secrets to run live AI analysis."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, persistence: "local-json-store" });
  });

  // --- Authentication Routes ---
  app.post("/api/auth/demo", (_req, res) => {
    const session = getDemoSession();
    return res.json(session);
  });

  app.post("/api/auth/register", (req, res) => {
    const { name, email, password, currency, riskTolerance, marketFocus } = req.body ?? {};
    if (typeof name !== "string" || name.trim().length < 2) {
      return res.status(400).json({ error: "Full name must be at least 2 characters." });
    }
    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters." });
    }

    const validCurrency: CurrencyCode = currency === "USD" ? "USD" : "INR";
    const validRisk: RiskTolerance =
      riskTolerance === "Conservative" || riskTolerance === "Aggressive"
        ? riskTolerance
        : "Moderate";
    const validMarket =
      marketFocus === "NSE" || marketFocus === "NASDAQ" ? marketFocus : "Both";

    try {
      const result = registerUser({
        name,
        email,
        password,
        currency: validCurrency,
        riskTolerance: validRisk,
        marketFocus: validMarket,
      });
      return res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === "EMAIL_EXISTS") {
        return res.status(409).json({ error: "An account with this email already exists." });
      }
      return res.status(500).json({ error: "Unable to create user account." });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const result = authenticateUser(email, password);
    if (!result) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    return res.json(result);
  });

  app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res) => {
    const user = getUserById(req.userId!);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }
    return res.json({ user: sanitizeUser(user) });
  });

  app.patch("/api/auth/profile", requireAuth, (req: AuthedRequest, res) => {
    const { name, email, riskTolerance, marketFocus, currency, theme, fxRate } = req.body ?? {};
    const validTheme: ThemeMode | undefined =
      theme === "dark" || theme === "light" ? theme : undefined;
    const validCurrency: CurrencyCode | undefined =
      currency === "INR" || currency === "USD" ? currency : undefined;
    const validRisk: RiskTolerance | undefined =
      riskTolerance === "Conservative" ||
      riskTolerance === "Moderate" ||
      riskTolerance === "Aggressive"
        ? riskTolerance
        : undefined;
    const validMarket: "Both" | "NSE" | "NASDAQ" | undefined =
      marketFocus === "Both" || marketFocus === "NSE" || marketFocus === "NASDAQ"
        ? marketFocus
        : undefined;

    if (typeof email === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ error: "Invalid email address." });
    }

    const updated = updateUserSettings(req.userId!, {
      name: typeof name === "string" ? name : undefined,
      email: typeof email === "string" ? email : undefined,
      riskTolerance: validRisk,
      marketFocus: validMarket,
      currency: validCurrency,
      theme: validTheme,
      fxRate: typeof fxRate === "number" ? fxRate : undefined,
    });

    if (!updated) {
      return res.status(404).json({ error: "User not found." });
    }
    return res.json({ user: updated });
  });

  // --- Portfolio & Holdings Routes ---
  app.get("/api/portfolio", requireAuth, (req: AuthedRequest, res) => {
    const user = getUserById(req.userId!);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }
    const portfolio = getUserPortfolio(req.userId!);
    return res.json({
      user: sanitizeUser(user),
      holdings: portfolio.holdings,
      transactions: portfolio.transactions,
      watchlist: portfolio.watchlist,
      alerts: portfolio.alerts,
    });
  });

  app.post("/api/transactions", requireAuth, async (req: AuthedRequest, res) => {
    const { symbol, type, qty, executionPriceNative } = req.body ?? {};
    if (typeof symbol !== "string") {
      return res.status(400).json({ error: "Valid instrument symbol is required." });
    }
    if (type !== "BUY" && type !== "SELL") {
      return res.status(400).json({ error: "Transaction type must be BUY or SELL." });
    }
    const numQty = Number(qty);
    const numPrice = Number(executionPriceNative);
    if (!Number.isFinite(numQty) || numQty <= 0 || !Number.isFinite(numPrice) || numPrice <= 0) {
      return res.status(400).json({ error: "Quantity and execution price must be positive numbers." });
    }

    const baseMeta = MARKET_UNIVERSE.find((u) => u.symbol === symbol);
    if (!baseMeta) {
      return res.status(404).json({ error: `Unsupported instrument: ${symbol}` });
    }
    const snapshot = await getMarketQuotesSnapshot(false).catch(() => null);
    const meta = snapshot?.quotes.find((q) => q.symbol === symbol) ?? baseMeta;

    const portfolio = getUserPortfolio(req.userId!);
    const holdings = [...portfolio.holdings];
    const existingIdx = holdings.findIndex((h) => h.symbol === symbol);

    if (type === "SELL") {
      const heldQty = existingIdx >= 0 ? holdings[existingIdx].qty : 0;
      if (numQty > heldQty + 1e-6) {
        return res.status(400).json({
          error: `Insufficient position. Available ${symbol} quantity: ${heldQty.toFixed(2)}.`,
        });
      }
      const nextQty = Math.max(0, heldQty - numQty);
      holdings[existingIdx] = {
        ...holdings[existingIdx],
        ltpNative: meta.ltpNative,
        change24hPct: meta.change24hPct,
        qty: Number(nextQty.toFixed(4)),
      };
    } else {
      if (existingIdx === -1) {
        holdings.push({
          symbol: meta.symbol,
          name: meta.name,
          exchange: meta.exchange,
          assetClass: meta.assetClass,
          sector: meta.sector,
          nativeCurrency: meta.nativeCurrency,
          qty: numQty,
          avgCostNative: numPrice,
          ltpNative: meta.ltpNative,
          change24hPct: meta.change24hPct,
          beta: meta.beta,
        });
      } else {
        const existing = holdings[existingIdx];
        const nextQty = existing.qty + numQty;
        const nextAvg =
          (existing.qty * existing.avgCostNative + numQty * numPrice) / nextQty;
        holdings[existingIdx] = {
          ...existing,
          ltpNative: meta.ltpNative,
          change24hPct: meta.change24hPct,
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
      symbol: meta.symbol,
      name: meta.name,
      exchange: meta.exchange,
      type,
      qty: numQty,
      executionPriceNative: numPrice,
      nativeCurrency: meta.nativeCurrency,
    };

    const transactions = [newTx, ...portfolio.transactions];
    saveUserPortfolio(req.userId!, {
      holdings,
      transactions,
      watchlist: portfolio.watchlist,
      alerts: portfolio.alerts,
    });

    return res.status(201).json({ transaction: newTx, holdings, transactions });
  });

  app.post("/api/portfolio/reset", requireAuth, (req: AuthedRequest, res) => {
    const fresh = resetUserPortfolio(req.userId!);
    const user = updateUserSettings(req.userId!, { currency: "INR", fxRate: 84.1778 });
    return res.json({
      user,
      holdings: fresh.holdings,
      transactions: fresh.transactions,
      watchlist: fresh.watchlist,
      alerts: fresh.alerts,
    });
  });

  // --- Watchlist Routes ---
  app.post("/api/watchlist", requireAuth, async (req: AuthedRequest, res) => {
    const { symbol } = req.body ?? {};
    const baseMeta = MARKET_UNIVERSE.find((u) => u.symbol === symbol);
    if (!baseMeta) {
      return res.status(404).json({ error: "Instrument not found." });
    }
    const snapshot = await getMarketQuotesSnapshot(false).catch(() => null);
    const meta = snapshot?.quotes.find((q) => q.symbol === symbol) ?? baseMeta;
    const portfolio = getUserPortfolio(req.userId!);
    if (portfolio.watchlist.some((w) => w.symbol === meta.symbol)) {
      return res.json({ watchlist: portfolio.watchlist });
    }
    const watchlist = [
      ...portfolio.watchlist,
      {
        symbol: meta.symbol,
        name: meta.name,
        exchange: meta.exchange,
        nativeCurrency: meta.nativeCurrency,
        ltpNative: meta.ltpNative,
        change24hPct: meta.change24hPct,
        targetPriceNative: Number((meta.ltpNative * 1.08).toFixed(2)),
        sector: meta.sector,
      },
    ];
    saveUserPortfolio(req.userId!, { ...portfolio, watchlist });
    return res.status(201).json({ watchlist });
  });

  app.patch("/api/watchlist/:symbol", requireAuth, (req: AuthedRequest, res) => {
    const symbol = req.params.symbol;
    const target = Number(req.body?.targetPriceNative);
    if (!Number.isFinite(target) || target <= 0) {
      return res.status(400).json({ error: "Target price must be a positive number." });
    }
    const portfolio = getUserPortfolio(req.userId!);
    const watchlist = portfolio.watchlist.map((w) =>
      w.symbol === symbol ? { ...w, targetPriceNative: target } : w
    );
    saveUserPortfolio(req.userId!, { ...portfolio, watchlist });
    return res.json({ watchlist });
  });

  app.delete("/api/watchlist/:symbol", requireAuth, (req: AuthedRequest, res) => {
    const symbol = req.params.symbol;
    const portfolio = getUserPortfolio(req.userId!);
    const watchlist = portfolio.watchlist.filter((w) => w.symbol !== symbol);
    saveUserPortfolio(req.userId!, { ...portfolio, watchlist });
    return res.json({ watchlist });
  });

  // --- Alerts Routes ---
  app.post("/api/alerts", requireAuth, async (req: AuthedRequest, res) => {
    const { symbol, conditionType, targetPrice, condition } = req.body ?? {};
    const baseMeta = MARKET_UNIVERSE.find((u) => u.symbol === symbol);
    if (!baseMeta || typeof condition !== "string") {
      return res.status(400).json({ error: "Invalid alert payload." });
    }
    const snapshot = await getMarketQuotesSnapshot(false).catch(() => null);
    const meta = snapshot?.quotes.find((q) => q.symbol === symbol) ?? baseMeta;
    const numTarget = Number(targetPrice);
    const isTriggered =
      Number.isFinite(numTarget) && numTarget > 0
        ? conditionType === "above"
          ? meta.ltpNative >= numTarget
          : meta.ltpNative <= numTarget
        : false;

    const newAlert: AlertRule = {
      id: `al-${Date.now()}`,
      symbol: meta.symbol,
      conditionType: conditionType === "below" ? "below" : "above",
      targetPrice: Number.isFinite(numTarget) ? numTarget : undefined,
      condition: condition.trim().slice(0, 140),
      triggered: isTriggered,
      active: true,
      timestamp: isTriggered ? "Just now" : "Active",
    };

    const portfolio = getUserPortfolio(req.userId!);
    const alerts = [newAlert, ...portfolio.alerts];
    saveUserPortfolio(req.userId!, { ...portfolio, alerts });
    return res.status(201).json({ alert: newAlert, alerts });
  });

  app.patch("/api/alerts/mark-read", requireAuth, (req: AuthedRequest, res) => {
    const portfolio = getUserPortfolio(req.userId!);
    const alerts = portfolio.alerts.map((a) => ({ ...a, triggered: false }));
    saveUserPortfolio(req.userId!, { ...portfolio, alerts });
    return res.json({ alerts });
  });

  app.delete("/api/alerts/:id", requireAuth, (req: AuthedRequest, res) => {
    const portfolio = getUserPortfolio(req.userId!);
    const alerts = portfolio.alerts.filter((a) => a.id !== req.params.id);
    saveUserPortfolio(req.userId!, { ...portfolio, alerts });
    return res.json({ alerts });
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

  app.get("/api/market/history/:symbol", async (req, res) => {
    const rawSymbol = String(req.params.symbol || "").trim().toUpperCase();
    const exists = MARKET_UNIVERSE.some((u) => u.symbol === rawSymbol);
    if (!exists) {
      return res.status(404).json({ error: `Unsupported instrument: ${rawSymbol}` });
    }
    const rawRange = String(req.query.range || "3M").toUpperCase();
    const validRange: AssetHistoryRange =
      rawRange === "1W" || rawRange === "1M" || rawRange === "3M" || rawRange === "1Y"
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

  // --- Quantitative ML & Predictive Analytics Routes ---
  app.get("/api/analytics/portfolio", requireAuth, async (req: AuthedRequest, res) => {
    try {
      const user = getUserById(req.userId!);
      if (!user) {
        return res.status(404).json({ error: "User not found." });
      }
      const portfolio = getUserPortfolio(req.userId!);
      const snapshot = await getMarketQuotesSnapshot(false);
      const quoteMap = new Map(snapshot.quotes.map((q) => [q.symbol, q]));
      const pricedHoldings = portfolio.holdings.map((h) => {
        const q = quoteMap.get(h.symbol);
        return q ? { ...h, ltpNative: q.ltpNative, change24hPct: q.change24hPct } : h;
      });
      const activeFx = snapshot.meta.source !== "demonstration" ? snapshot.fxRate : user.fxRate;
      const diagnostics = await computeQuantDiagnostics(pricedHoldings, activeFx);
      return res.json(diagnostics);
    } catch {
      return res.status(500).json({ error: "Unable to compute quantitative analytics." });
    }
  });

  // --- Gemini AI Intelligence Routes ---
  app.post("/api/ai/insights", requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { portfolioSummary } = req.body ?? {};
      if (!portfolioSummary) {
        return res.status(400).json({ error: "Missing portfolioSummary payload." });
      }

      const user = getUserById(req.userId!);
      const portfolio = getUserPortfolio(req.userId!);
      const quantDiagnostics = await computeQuantDiagnostics(
        portfolio.holdings,
        user?.fxRate ?? 84.1778
      );

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Analyze this multi-market (India NSE + US NASDAQ) portfolio snapshot and quantitative ML diagnostics to produce 2 high-signal insights grounded directly in the numbers provided. Clearly separate observed facts from probabilistic forward estimates. Keep each summary concise (1-2 sentences, max 34 words). Never guarantee returns.

Portfolio Snapshot:
${JSON.stringify(portfolioSummary, null, 2)}

Quantitative ML Diagnostics (Trends, Z-Score Anomalies, Probabilistic Forecasts):
${JSON.stringify(quantDiagnostics, null, 2)}`,
        config: {
          systemInstruction:
            "You are FinSight AI's quantitative portfolio analyst. Ground every claim in exact portfolio metrics, OLS trend signals, z-score anomalies, and probabilistic quantile forecasts. Distinguish observed historical/current facts from forward estimates and never promise guaranteed returns.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              confidencePct: {
                type: Type.INTEGER,
                description: "Model confidence percentage between 70 and 92.",
              },
              insights: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: "Short insight title (3-6 words).",
                    },
                    body: {
                      type: Type.STRING,
                      description: "Concise quantitative analysis (1-2 sentences).",
                    },
                  },
                  required: ["title", "body"],
                },
              },
            },
            required: ["confidencePct", "insights"],
          },
        },
      });

      const raw = (response.text ?? "{}").trim();
      const parsed = JSON.parse(raw);
      return res.json(parsed);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to generate insights.";
      return res.status(500).json({ error: message });
    }
  });

  app.post("/api/ai/analyze", requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { question, portfolioSummary, quantContext, history } = req.body ?? {};
      if (!question || typeof question !== "string") {
        return res.status(400).json({ error: "A valid analysis question is required." });
      }

      const user = getUserById(req.userId!);
      const portfolio = getUserPortfolio(req.userId!);
      const quantDiagnostics =
        quantContext ??
        (await computeQuantDiagnostics(portfolio.holdings, user?.fxRate ?? 84.1778));

      const ai = getGeminiClient();
      const historyContext = Array.isArray(history)
        ? history
            .slice(-6)
            .map((m: { role: string; content: string }) => `${m.role.toUpperCase()}: ${m.content}`)
            .join("\n")
        : "";

      const prompt = `Portfolio Context (Observed Current & Risk Metrics):
${JSON.stringify(portfolioSummary, null, 2)}

Quantitative ML Signals (Trend Detection, Statistical Anomalies & Probabilistic P10/P50/P90 Scenarios):
${JSON.stringify(quantDiagnostics, null, 2)}

${historyContext ? `Prior Conversation:\n${historyContext}\n\n` : ""}User Question: ${question}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are FinSight AI, an institutional-grade quantitative investment intelligence analyst covering Indian (NSE) and US (NASDAQ/S&P 500) portfolios. Always explicitly distinguish between Observed Facts (current weights, beta, Sharpe, historical z-score anomalies, SMA/OLS trends) and Probabilistic Projections (P10/P50/P90 ranges). Use clean markdown-free structured paragraphs or concise bullet points with exact figures. Never guarantee investment returns or provide personalized financial advice.",
        },
      });

      return res.json({
        answer: response.text ?? "No analysis returned.",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI analysis request failed.";
      return res.status(500).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build output not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FinSight AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
