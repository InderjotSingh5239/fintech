export type NavRoute =
  | "dashboard"
  | "portfolio"
  | "markets"
  | "risk"
  | "ai-assistant"
  | "watchlist"
  | "reports"
  | "settings"
  | "asset-detail";

export type CurrencyCode = "INR" | "USD";
export type ThemeMode = "dark" | "light";
export type TimeframeKey = "1D" | "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";
export type AssetClass = "Indian Equities" | "US Equities" | "Index ETFs" | "Cash & Liquid";
export type Exchange = "NSE" | "NASDAQ" | "LIQUID";
export type RiskTolerance = "Conservative" | "Moderate" | "Aggressive";

export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  tier: string;
  riskTolerance: RiskTolerance;
  marketFocus: "Both" | "NSE" | "NASDAQ";
  onboarded: boolean;
  authProvider?: "supabase" | "local" | "demo";
}

export interface Holding {
  symbol: string;
  name: string;
  exchange: Exchange;
  assetClass: AssetClass;
  sector: string;
  nativeCurrency: CurrencyCode;
  qty: number;
  avgCostNative: number;
  ltpNative: number;
  change24hPct: number;
  beta: number;
}

export interface Transaction {
  id: string;
  date: string;
  symbol: string;
  name: string;
  exchange: Exchange;
  type: "BUY" | "SELL";
  qty: number;
  executionPriceNative: number;
  nativeCurrency: CurrencyCode;
}

export interface WatchlistItem {
  symbol: string;
  name: string;
  exchange: Exchange;
  nativeCurrency: CurrencyCode;
  ltpNative: number;
  change24hPct: number;
  targetPriceNative?: number;
  sector: string;
}

export interface MarketIndex {
  id: string;
  name: string;
  region: "India" | "US" | "FX";
  value: number;
  changePct: number;
  high: number;
  low: number;
  series: number[];
}

export interface AiInsightItem {
  title: string;
  body: string;
}

export interface AiInsightsState {
  confidencePct: number;
  insights: AiInsightItem[];
  updatedAt: string;
}

export interface AlertRule {
  id: string;
  symbol: string;
  conditionType?: "above" | "below";
  targetPrice?: number;
  condition: string;
  triggered: boolean;
  active?: boolean;
  timestamp: string;
}

export interface MarketUniverseItem {
  symbol: string;
  name: string;
  exchange: Exchange;
  assetClass: AssetClass;
  sector: string;
  nativeCurrency: CurrencyCode;
  ltpNative: number;
  change24hPct: number;
  beta: number;
  peRatio: number;
  marketCapLabel: string;
}

export type MarketFeedSource = "live" | "delayed" | "demonstration";

export interface MarketFeedMeta {
  source: MarketFeedSource;
  provider: string;
  fetchedAt: string;
  fallbackReason?: string;
  liveCount?: number;
  totalCount?: number;
  rateLimited?: boolean;
}

export interface MarketNewsItem {
  id: string;
  headline: string;
  summary: string;
  source: string;
  url: string;
  datetime: number;
  category: string;
  related?: string;
  image?: string;
  feedSource: MarketFeedSource;
}

export interface CompanyProfile {
  symbol: string;
  name: string;
  exchange: string;
  sector: string;
  industry?: string;
  country?: string;
  currency?: string;
  marketCapLabel: string;
  weburl?: string;
  logo?: string;
  ipo?: string;
  peRatio: number;
  beta: number;
  feedSource: MarketFeedSource;
  provider: string;
}

export interface TechnicalIndicators {
  symbol: string;
  rsi14: number | null;
  sma20: number | null;
  sma50: number | null;
  ema12: number | null;
  ema26: number | null;
  macd: number | null;
  signal: "Bullish" | "Neutral" | "Bearish";
  provider: string;
  feedSource: MarketFeedSource;
}

export interface SavedAiInsight {
  id: string;
  category: "portfolio_insight" | "chat_analysis" | "news_summary";
  title: string;
  body: string;
  confidencePct?: number;
  createdAt: string;
}

export interface ReportRecord {
  id: string;
  reportType: string;
  format: "CSV" | "JSON" | "HTML" | "PRINT";
  generatedAt: string;
}

export interface HistoricalBar {
  date: string;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TrendSignal {
  symbol: string;
  exchange: string;
  regime: "Uptrend" | "Consolidating" | "Downtrend";
  smaSpreadPct: number;
  annualizedSlopePct: number;
  rSquared: number;
  source: MarketFeedSource;
}

export interface AnomalySignal {
  symbol: string;
  date: string;
  kind: "Return Spike" | "Volume Surge" | "Drawdown Anomaly";
  zScore: number;
  detail: string;
}

export interface PredictiveHorizon {
  horizonDays: number;
  label: string;
  p10ValueInr: number;
  p50ValueInr: number;
  p90ValueInr: number;
  p10ReturnPct: number;
  p50ReturnPct: number;
  p90ReturnPct: number;
}

export interface QuantDiagnostics {
  generatedAt: string;
  methodologyNote: string;
  trends: TrendSignal[];
  anomalies: AnomalySignal[];
  forecasts: PredictiveHorizon[];
}


