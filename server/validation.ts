import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Full name must be at least 2 characters.").max(80),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters.").max(128),
  currency: z.enum(["INR", "USD"]).optional().default("INR"),
  riskTolerance: z.enum(["Conservative", "Moderate", "Aggressive"]).optional().default("Moderate"),
  marketFocus: z.enum(["Both", "NSE", "NASDAQ"]).optional().default("Both"),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export const profilePatchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().optional(),
  riskTolerance: z.enum(["Conservative", "Moderate", "Aggressive"]).optional(),
  marketFocus: z.enum(["Both", "NSE", "NASDAQ"]).optional(),
  currency: z.enum(["INR", "USD"]).optional(),
  theme: z.enum(["dark", "light"]).optional(),
  fxRate: z.number().gt(10).lt(500).optional(),
});

export const tradeSchema = z.object({
  symbol: z.string().trim().min(1).max(20),
  type: z.enum(["BUY", "SELL"]),
  qty: z.number().positive("Quantity must be positive."),
  executionPriceNative: z.number().positive("Execution price must be positive."),
});

export const holdingUpsertSchema = z.object({
  symbol: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(120).optional(),
  exchange: z.enum(["NSE", "NASDAQ", "LIQUID"]).optional(),
  assetClass: z.enum(["Indian Equities", "US Equities", "Index ETFs", "Cash & Liquid"]).optional(),
  sector: z.string().trim().min(1).max(60).optional(),
  nativeCurrency: z.enum(["INR", "USD"]).optional(),
  qty: z.number().min(0, "Quantity cannot be negative."),
  avgCostNative: z.number().positive("Purchase price must be positive."),
  ltpNative: z.number().positive().optional(),
  beta: z.number().min(0).max(5).optional(),
});

export const holdingPatchSchema = z.object({
  qty: z.number().min(0).optional(),
  avgCostNative: z.number().positive().optional(),
  sector: z.string().trim().min(1).max(60).optional(),
  beta: z.number().min(0).max(5).optional(),
});

export const watchlistAddSchema = z.object({
  symbol: z.string().trim().min(1).max(20),
  name: z.string().trim().max(120).optional(),
  exchange: z.enum(["NSE", "NASDAQ", "LIQUID"]).optional(),
  nativeCurrency: z.enum(["INR", "USD"]).optional(),
  ltpNative: z.number().positive().optional(),
  change24hPct: z.number().optional(),
  sector: z.string().trim().max(60).optional(),
});

export const alertCreateSchema = z.object({
  symbol: z.string().trim().min(1).max(20),
  conditionType: z.enum(["above", "below"]).default("above"),
  targetPrice: z.number().positive("Target price must be positive."),
  condition: z.string().trim().min(1).max(160),
});

export const saveInsightSchema = z.object({
  category: z.enum(["portfolio_insight", "chat_analysis", "news_summary"]).default("portfolio_insight"),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(4000),
  confidencePct: z.number().int().min(0).max(100).optional(),
});

export const reportLogSchema = z.object({
  reportType: z.string().trim().min(1).max(120),
  format: z.enum(["CSV", "JSON", "HTML", "PRINT"]),
  summary: z.record(z.string(), z.unknown()).optional(),
});
