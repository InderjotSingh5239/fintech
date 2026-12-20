import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, "..", "data");
const STORE_PATH = path.resolve(DATA_DIR, "finsight_store.json");

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error("Invalid store path configuration.");
}

// Runtime ephemeral fallback secret if JWT_SECRET is not provided in environment
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string; // salt:scryptHex (empty string for demo-only account)
  tier: string;
  riskTolerance: RiskTolerance;
  marketFocus: "Both" | "NSE" | "NASDAQ";
  currency: CurrencyCode;
  theme: ThemeMode;
  fxRate: number;
  createdAt: string;
}

export interface StoredPortfolioData {
  userId: string;
  holdings: Holding[];
  transactions: Transaction[];
  watchlist: WatchlistItem[];
  alerts: AlertRule[];
  savedInsights?: SavedAiInsight[];
  reports?: ReportRecord[];
}

interface StoreShape {
  users: StoredUser[];
  portfolios: StoredPortfolioData[];
}

function createDefaultDemoUser(): StoredUser {
  return {
    id: "demo-aarav",
    name: "Aarav Mehta",
    email: "aarav.mehta@finsight.ai",
    passwordHash: "",
    tier: "Enterprise Tier",
    riskTolerance: "Moderate",
    marketFocus: "Both",
    currency: "INR",
    theme: "dark",
    fxRate: DEFAULT_FX_RATE,
    createdAt: new Date().toISOString(),
  };
}

function createDefaultPortfolio(userId: string): StoredPortfolioData {
  return {
    userId,
    holdings: structuredClone(INITIAL_HOLDINGS),
    transactions: structuredClone(INITIAL_TRANSACTIONS),
    watchlist: structuredClone(INITIAL_WATCHLIST),
    alerts: structuredClone(INITIAL_ALERTS),
    savedInsights: [],
    reports: [],
  };
}

function readStore(): StoreShape {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial: StoreShape = {
        users: [createDefaultDemoUser()],
        portfolios: [createDefaultPortfolio("demo-aarav")],
      };
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf-8");
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    const users = Array.isArray(parsed.users) ? parsed.users : [createDefaultDemoUser()];
    const portfolios = Array.isArray(parsed.portfolios)
      ? parsed.portfolios
      : [createDefaultPortfolio("demo-aarav")];
    return { users, portfolios };
  } catch {
    return {
      users: [createDefaultDemoUser()],
      portfolios: [createDefaultPortfolio("demo-aarav")],
    };
  }
}

function writeStore(store: StoreShape): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf-8");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf-8");
}

export interface JwtPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

export function signJwt(userId: string, email: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      email,
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    })
  );
  const signature = base64UrlEncode(
    crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest()
  );
  return `${header}.${payload}.${signature}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest()
    );
    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payload)) as JwtPayload;
    if (!decoded.sub || !decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    tier: user.tier,
    riskTolerance: user.riskTolerance,
    marketFocus: user.marketFocus,
    currency: user.currency,
    theme: user.theme,
    fxRate: user.fxRate,
    authProvider: (user.id === "demo-aarav" ? "demo" : "local") as "demo" | "local",
  };
}

export function getDemoSession() {
  const store = readStore();
  let demo = store.users.find((u) => u.id === "demo-aarav");
  if (!demo) {
    demo = createDefaultDemoUser();
    store.users.push(demo);
  }
  if (!store.portfolios.some((p) => p.userId === demo!.id)) {
    store.portfolios.push(createDefaultPortfolio(demo.id));
  }
  writeStore(store);
  return {
    token: signJwt(demo.id, demo.email),
    user: sanitizeUser(demo),
  };
}

export function registerUser(input: {
  name: string;
  email: string;
  password: string;
  currency: CurrencyCode;
  riskTolerance: RiskTolerance;
  marketFocus: "Both" | "NSE" | "NASDAQ";
}) {
  const store = readStore();
  const normalizedEmail = input.email.trim().toLowerCase();
  if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    throw new Error("EMAIL_EXISTS");
  }

  const userId = `usr-${crypto.randomUUID()}`;
  const newUser: StoredUser = {
    id: userId,
    name: input.name.trim(),
    email: normalizedEmail,
    passwordHash: hashPassword(input.password),
    tier: "Enterprise Tier",
    riskTolerance: input.riskTolerance,
    marketFocus: input.marketFocus,
    currency: input.currency,
    theme: "dark",
    fxRate: DEFAULT_FX_RATE,
    createdAt: new Date().toISOString(),
  };

  store.users.push(newUser);
  store.portfolios.push(createDefaultPortfolio(userId));
  writeStore(store);

  return {
    token: signJwt(newUser.id, newUser.email),
    user: sanitizeUser(newUser),
  };
}

export function authenticateUser(email: string, password: string) {
  const store = readStore();
  const normalizedEmail = email.trim().toLowerCase();
  const user = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);
  if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
    return null;
  }
  return {
    token: signJwt(user.id, user.email),
    user: sanitizeUser(user),
  };
}

export function getUserById(userId: string) {
  const store = readStore();
  return store.users.find((u) => u.id === userId) ?? null;
}

export function updateUserSettings(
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
) {
  const store = readStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx === -1) return null;

  const current = store.users[idx];
  const next: StoredUser = {
    ...current,
    name: typeof updates.name === "string" && updates.name.trim() ? updates.name.trim() : current.name,
    email:
      typeof updates.email === "string" && updates.email.trim()
        ? updates.email.trim().toLowerCase()
        : current.email,
    riskTolerance: updates.riskTolerance ?? current.riskTolerance,
    marketFocus: updates.marketFocus ?? current.marketFocus,
    currency: updates.currency ?? current.currency,
    theme: updates.theme ?? current.theme,
    fxRate:
      typeof updates.fxRate === "number" && updates.fxRate > 10 && updates.fxRate < 500
        ? updates.fxRate
        : current.fxRate,
  };
  store.users[idx] = next;
  writeStore(store);
  return sanitizeUser(next);
}

export function getUserPortfolio(userId: string): StoredPortfolioData {
  const store = readStore();
  let portfolio = store.portfolios.find((p) => p.userId === userId);
  if (!portfolio) {
    portfolio = createDefaultPortfolio(userId);
    store.portfolios.push(portfolio);
    writeStore(store);
  }
  return portfolio;
}

export function saveUserPortfolio(userId: string, nextData: Omit<StoredPortfolioData, "userId">) {
  const store = readStore();
  const idx = store.portfolios.findIndex((p) => p.userId === userId);
  const record: StoredPortfolioData = { userId, ...nextData };
  if (idx === -1) {
    store.portfolios.push(record);
  } else {
    store.portfolios[idx] = record;
  }
  writeStore(store);
  return record;
}

export function resetUserPortfolio(userId: string): StoredPortfolioData {
  const store = readStore();
  const fresh = createDefaultPortfolio(userId);
  const idx = store.portfolios.findIndex((p) => p.userId === userId);
  if (idx === -1) {
    store.portfolios.push(fresh);
  } else {
    store.portfolios[idx] = fresh;
  }
  writeStore(store);
  return fresh;
}
