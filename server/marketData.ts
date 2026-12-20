import { INITIAL_INDICES, MARKET_UNIVERSE } from "../src/data/initialPortfolio.ts";
import type {
  CompanyProfile,
  HistoricalBar,
  Holding,
  MarketFeedMeta,
  MarketFeedSource,
  MarketIndex,
  MarketNewsItem,
  MarketUniverseItem,
  TechnicalIndicators,
  TimeframeKey,
} from "../src/types/investment.ts";
import { DEFAULT_FX_RATE, toInr } from "../src/utils/formatters.ts";

export type AssetHistoryRange = "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";

interface QuoteSnapshotResponse {
  meta: MarketFeedMeta;
  fxRate: number;
  indices: MarketIndex[];
  quotes: MarketUniverseItem[];
}

interface HistoryResponse {
  symbol: string;
  range: AssetHistoryRange;
  meta: MarketFeedMeta;
  bars: HistoricalBar[];
}

const YAHOO_SYMBOL_MAP: Record<string, string> = {
  RELIANCE: "RELIANCE.NS",
  HDFCBANK: "HDFCBANK.NS",
  TCS: "TCS.NS",
  INFY: "INFY.NS",
  ICICIBANK: "ICICIBANK.NS",
  BHARTIARTL: "BHARTIARTL.NS",
  NIFTYBEES: "NIFTYBEES.NS",
  TATAMOTORS: "TATAMOTORS.NS",
  SUNPHARMA: "SUNPHARMA.NS",
  NVDA: "NVDA",
  MSFT: "MSFT",
  AAPL: "AAPL",
  AVGO: "AVGO",
  QQQM: "QQQM",
  GOOGL: "GOOGL",
  AMD: "AMD",
};

const INDEX_YAHOO_MAP: Record<string, string> = {
  nifty50: "^NSEI",
  sensex: "^BSESN",
  sp500: "^GSPC",
  nasdaq100: "^NDX",
};

const QUOTE_CACHE_TTL_MS = 60_000;
const HISTORY_CACHE_TTL_MS = 300_000;
const PROFILE_CACHE_TTL_MS = 24 * 60 * 60_000;
const NEWS_CACHE_TTL_MS = 10 * 60_000;
const SEARCH_CACHE_TTL_MS = 10 * 60_000;

let cachedQuotes: { expiresAt: number; payload: QuoteSnapshotResponse } | null = null;
const cachedHistory = new Map<string, { expiresAt: number; payload: HistoryResponse }>();
const cachedProfiles = new Map<string, { expiresAt: number; payload: CompanyProfile }>();
const cachedNews = new Map<string, { expiresAt: number; payload: { meta: MarketFeedMeta; items: MarketNewsItem[] } }>();
const cachedSearch = new Map<string, { expiresAt: number; payload: MarketUniverseItem[] }>();

// Simple sliding-window rate limiter tracking for Finnhub & Alpha Vantage
let finnhubRateLimitedUntil = 0;
let alphaVantageRateLimitedUntil = 0;

function getFinnhubKey(): string | null {
  const k = (process.env.FINNHUB_API_KEY || "").trim();
  if (!k || k === "MY_FINNHUB_API_KEY" || k === "api-key" || k === "your_finnhub_api_key") {
    return null;
  }
  return k;
}

function getAlphaVantageKey(): string | null {
  const k = (process.env.ALPHA_VANTAGE_API_KEY || "").trim();
  if (!k || k === "api-key" || k === "your_alpha_vantage_api_key") {
    return null;
  }
  return k;
}

interface YahooChartMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
}

interface YahooChartResult {
  meta?: YahooChartMeta;
  timestamp?: number[];
  indicators?: {
    quote?: Array<{
      open?: Array<number | null>;
      high?: Array<number | null>;
      low?: Array<number | null>;
      close?: Array<number | null>;
      volume?: Array<number | null>;
    }>;
  };
}

async function fetchYahooChart(
  providerSymbol: string,
  range: string,
  interval: string
): Promise<YahooChartResult | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    providerSymbol
  )}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;

  const res = await fetch(url, {
    headers: {
      "User-Agent": "FinSight-AI/2.0",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(4000),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as { chart?: { result?: YahooChartResult[] } };
  return json.chart?.result?.[0] ?? null;
}

async function fetchFinnhubQuote(symbol: string): Promise<{ price: number; changePct: number } | null> {
  const apiKey = getFinnhubKey();
  if (!apiKey || Date.now() < finnhubRateLimitedUntil) return null;

  const res = await fetch(
    `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(apiKey)}`,
    { signal: AbortSignal.timeout(3500) }
  );
  if (res.status === 429) {
    finnhubRateLimitedUntil = Date.now() + 60_000;
    return null;
  }
  if (!res.ok) return null;
  const data = (await res.json()) as { c?: number; dp?: number };
  if (typeof data.c === "number" && data.c > 0) {
    return {
      price: Number(data.c.toFixed(2)),
      changePct: typeof data.dp === "number" ? Number(data.dp.toFixed(2)) : 0,
    };
  }
  return null;
}

async function fetchFinnhubCandles(
  symbol: string,
  range: AssetHistoryRange
): Promise<HistoricalBar[] | null> {
  const apiKey = getFinnhubKey();
  if (!apiKey || Date.now() < finnhubRateLimitedUntil) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const daysMap: Record<AssetHistoryRange, number> = {
    "1W": 10,
    "1M": 32,
    "3M": 92,
    "6M": 185,
    "1Y": 365,
    ALL: 730,
  };
  const fromSec = nowSec - daysMap[range] * 86400;
  const resolution = range === "ALL" ? "W" : "D";

  const url = `https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(
    symbol
  )}&resolution=${resolution}&from=${fromSec}&to=${nowSec}&token=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (res.status === 429) {
    finnhubRateLimitedUntil = Date.now() + 60_000;
    return null;
  }
  if (!res.ok) return null;
  const data = (await res.json()) as {
    s?: string;
    t?: number[];
    o?: number[];
    h?: number[];
    l?: number[];
    c?: number[];
    v?: number[];
  };
  if (data.s !== "ok" || !Array.isArray(data.t) || !Array.isArray(data.c) || data.t.length < 4) {
    return null;
  }
  const bars: HistoricalBar[] = [];
  for (let i = 0; i < data.t.length; i++) {
    const close = data.c[i];
    if (typeof close !== "number" || !Number.isFinite(close)) continue;
    const d = new Date(data.t[i] * 1000);
    bars.push({
      date: d.toISOString().slice(0, 10),
      label:
        range === "1W"
          ? d.toLocaleDateString("en-US", { weekday: "short" })
          : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      open: Number((data.o?.[i] ?? close).toFixed(2)),
      high: Number((data.h?.[i] ?? close).toFixed(2)),
      low: Number((data.l?.[i] ?? close).toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: Math.round(data.v?.[i] ?? 0),
    });
  }
  return bars.length >= 4 ? bars : null;
}

async function fetchAlphaVantageHistory(
  symbol: string,
  range: AssetHistoryRange
): Promise<HistoricalBar[] | null> {
  const apiKey = getAlphaVantageKey();
  if (!apiKey || Date.now() < alphaVantageRateLimitedUntil) return null;

  const outputsize = range === "6M" || range === "1Y" || range === "ALL" ? "full" : "compact";
  const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(
    symbol
  )}&outputsize=${outputsize}&apikey=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return null;
  const json = (await res.json()) as Record<string, unknown>;
  if (json.Note || json.Information) {
    alphaVantageRateLimitedUntil = Date.now() + 5 * 60_000;
    return null;
  }
  const series = json["Time Series (Daily)"] as Record<string, Record<string, string>> | undefined;
  if (!series) return null;

  const limitMap: Record<AssetHistoryRange, number> = {
    "1W": 7,
    "1M": 22,
    "3M": 65,
    "6M": 130,
    "1Y": 252,
    ALL: 500,
  };

  const entries = Object.entries(series)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-limitMap[range]);

  const bars: HistoricalBar[] = entries.map(([dateStr, vals]) => {
    const d = new Date(`${dateStr}T00:00:00Z`);
    return {
      date: dateStr,
      label:
        range === "1W"
          ? d.toLocaleDateString("en-US", { weekday: "short" })
          : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      open: Number(Number(vals["1. open"]).toFixed(2)),
      high: Number(Number(vals["2. high"]).toFixed(2)),
      low: Number(Number(vals["3. low"]).toFixed(2)),
      close: Number(Number(vals["4. close"]).toFixed(2)),
      volume: Math.round(Number(vals["5. volume"] || 0)),
    };
  });

  return bars.length >= 4 ? bars : null;
}

function openOrPrev(prev: number, close: number): number {
  return Number(((prev + close) / 2).toFixed(2));
}

function buildDemoHistoryBars(symbol: string, range: AssetHistoryRange): HistoricalBar[] {
  const asset = MARKET_UNIVERSE.find((u) => u.symbol === symbol);
  const basePrice = asset?.ltpNative ?? 100;
  const beta = asset?.beta ?? 1.0;
  const change24hPct = asset?.change24hPct ?? 0.5;
  const isLiquid = asset?.exchange === "LIQUID";

  const counts: Record<AssetHistoryRange, number> = {
    "1W": 7,
    "1M": 21,
    "3M": 45,
    "6M": 64,
    "1Y": 52,
    ALL: 78,
  };
  const driftScale: Record<AssetHistoryRange, number> = {
    "1W": 0.025,
    "1M": 0.065,
    "3M": 0.14,
    "6M": 0.2,
    "1Y": 0.28,
    ALL: 0.42,
  };

  const n = counts[range];
  const seed = symbol.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const totalDrift = isLiquid ? 0.003 : (change24hPct >= 0 ? 1 : -0.6) * driftScale[range];
  const startPrice = basePrice / (1 + totalDrift);
  const stepDays = range === "ALL" ? 10 : range === "1Y" ? 7 : range === "6M" ? 3 : range === "3M" ? 2 : 1;
  const now = new Date();

  const bars: HistoricalBar[] = [];
  for (let i = 0; i < n; i++) {
    const progress = i / (n - 1);
    const wave = isLiquid
      ? 0
      : Math.sin(seed * 0.4 + i * 1.15) * 0.018 * beta * (1 - progress * 0.35);
    const close =
      i === n - 1
        ? basePrice
        : Number((startPrice * (1 + totalDrift * progress) * (1 + wave)).toFixed(2));
    const prevClose = i > 0 ? bars[i - 1].close : Number((close * 0.996).toFixed(2));
    const spread = isLiquid ? 0.0005 : 0.012 * beta;
    const high = Number((Math.max(openOrPrev(prevClose, close), close) * (1 + spread * 0.6)).toFixed(2));
    const low = Number((Math.min(openOrPrev(prevClose, close), close) * (1 - spread * 0.6)).toFixed(2));

    const barDate = new Date(now);
    barDate.setDate(now.getDate() - (n - 1 - i) * stepDays);
    const dateStr = barDate.toISOString().slice(0, 10);
    const label =
      range === "1W"
        ? barDate.toLocaleDateString("en-US", { weekday: "short" })
        : barDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });

    bars.push({
      date: dateStr,
      label,
      open: prevClose,
      high,
      low,
      close,
      volume: isLiquid
        ? 125_000
        : Math.round((850_000 + ((seed * (i + 3)) % 450_000)) * (0.85 + Math.abs(wave) * 8)),
    });
  }
  return bars;
}

export async function getMarketQuotesSnapshot(forceRefresh = false): Promise<QuoteSnapshotResponse> {
  if (!forceRefresh && cachedQuotes && cachedQuotes.expiresAt > Date.now()) {
    return cachedQuotes.payload;
  }

  const fetchedAt = new Date().toISOString();
  const hasFinnhub = Boolean(getFinnhubKey());

  let liveQuoteHits = 0;
  let liveIndexHits = 0;
  let finnhubHits = 0;
  let fxRate = DEFAULT_FX_RATE;
  let fxLive = false;

  const [fxResult, indexResults, quoteResults] = await Promise.all([
    fetchYahooChart("USDINR=X", "5d", "1d").catch(() => null),
    Promise.all(
      INITIAL_INDICES.map(async (idx) => {
        const yahooSym = INDEX_YAHOO_MAP[idx.id];
        if (!yahooSym) return { idx, live: false };
        try {
          const chart = await fetchYahooChart(yahooSym, "5d", "1d");
          const price = chart?.meta?.regularMarketPrice;
          const prevClose = chart?.meta?.chartPreviousClose ?? chart?.meta?.previousClose;
          const closes =
            chart?.indicators?.quote?.[0]?.close?.filter((v): v is number => typeof v === "number") ?? [];
          if (typeof price === "number" && price > 0) {
            const changePct =
              prevClose && prevClose > 0
                ? Number((((price - prevClose) / prevClose) * 100).toFixed(2))
                : idx.changePct;
            const series = closes.length >= 4 ? closes.slice(-8).map((v) => Number(v.toFixed(2))) : idx.series;
            return {
              live: true,
              idx: {
                ...idx,
                value: Number(price.toFixed(2)),
                changePct,
                high:
                  typeof chart?.meta?.regularMarketDayHigh === "number"
                    ? Number(chart.meta.regularMarketDayHigh.toFixed(2))
                    : Math.max(idx.high, price),
                low:
                  typeof chart?.meta?.regularMarketDayLow === "number"
                    ? Number(chart.meta.regularMarketDayLow.toFixed(2))
                    : Math.min(idx.low, price),
                series,
              },
            };
          }
        } catch {
          // Graceful fallback handled below
        }
        return { idx, live: false };
      })
    ),
    Promise.all(
      MARKET_UNIVERSE.map(async (item) => {
        if (item.exchange === "LIQUID") {
          return { item, live: false, viaFinnhub: false };
        }
        try {
          if (item.exchange === "NASDAQ" && hasFinnhub) {
            const fh = await fetchFinnhubQuote(item.symbol);
            if (fh) {
              return {
                live: true,
                viaFinnhub: true,
                item: { ...item, ltpNative: fh.price, change24hPct: fh.changePct },
              };
            }
          }
          const yahooSym = YAHOO_SYMBOL_MAP[item.symbol];
          if (yahooSym) {
            const chart = await fetchYahooChart(yahooSym, "2d", "1d");
            const price = chart?.meta?.regularMarketPrice;
            const prevClose = chart?.meta?.chartPreviousClose ?? chart?.meta?.previousClose;
            if (typeof price === "number" && price > 0) {
              const changePct =
                prevClose && prevClose > 0
                  ? Number((((price - prevClose) / prevClose) * 100).toFixed(2))
                  : item.change24hPct;
              return {
                live: true,
                viaFinnhub: false,
                item: {
                  ...item,
                  ltpNative: Number(price.toFixed(2)),
                  change24hPct: changePct,
                },
              };
            }
          }
        } catch {
          // Fallback to demonstration baseline
        }
        return { item, live: false, viaFinnhub: false };
      })
    ),
  ]);

  if (fxResult?.meta?.regularMarketPrice && fxResult.meta.regularMarketPrice > 20) {
    fxRate = Number(fxResult.meta.regularMarketPrice.toFixed(4));
    fxLive = true;
  }

  const indices = indexResults.map((r) => {
    if (r.live) liveIndexHits++;
    return r.idx;
  });
  const quotes = quoteResults.map((r) => {
    if (r.live) liveQuoteHits++;
    if (r.viaFinnhub) finnhubHits++;
    return r.item;
  });

  const anyLive = liveQuoteHits > 0 || liveIndexHits > 0 || fxLive;
  const meta: MarketFeedMeta = anyLive
    ? {
      source: finnhubHits > 0 ? "live" : "delayed",
      provider: finnhubHits > 0 ? "Finnhub (Live) + Yahoo Finance (NSE/FX)" : "Yahoo Finance (Delayed)",
      fetchedAt,
      liveCount: liveQuoteHits + liveIndexHits,
      totalCount: MARKET_UNIVERSE.length + INITIAL_INDICES.length,
      rateLimited: Date.now() < finnhubRateLimitedUntil,
    }
    : {
      source: "demonstration",
      provider: "Demonstration Baseline",
      fetchedAt,
      fallbackReason:
        "External market data providers unreachable in current network environment; displaying calibrated demonstration quotes.",
      liveCount: 0,
      totalCount: MARKET_UNIVERSE.length + INITIAL_INDICES.length,
    };

  const payload: QuoteSnapshotResponse = { meta, fxRate, indices, quotes };
  cachedQuotes = { expiresAt: Date.now() + QUOTE_CACHE_TTL_MS, payload };
  return payload;
}

export async function getAssetHistory(
  symbol: string,
  range: AssetHistoryRange,
  forceRefresh = false
): Promise<HistoryResponse> {
  const normalizedSymbol = symbol.trim().toUpperCase();
  const cacheKey = `${normalizedSymbol}:${range}`;
  const existing = cachedHistory.get(cacheKey);
  if (!forceRefresh && existing && existing.expiresAt > Date.now()) {
    return existing.payload;
  }

  const fetchedAt = new Date().toISOString();
  const isNse = MARKET_UNIVERSE.some((u) => u.symbol === normalizedSymbol && u.exchange === "NSE");

  // 1. Try Finnhub Candles for US / non-NSE symbols when key is active
  if (!isNse && getFinnhubKey()) {
    try {
      const fhBars = await fetchFinnhubCandles(normalizedSymbol, range);
      if (fhBars && fhBars.length >= 4) {
        const payload: HistoryResponse = {
          symbol: normalizedSymbol,
          range,
          meta: { source: "live", provider: "Finnhub Candles", fetchedAt },
          bars: fhBars,
        };
        cachedHistory.set(cacheKey, { expiresAt: Date.now() + HISTORY_CACHE_TTL_MS, payload });
        return payload;
      }
    } catch {
      // Fall through to Alpha Vantage / Yahoo
    }
  }

  // 2. Try Alpha Vantage TIME_SERIES_DAILY for US symbols if key is configured
  if (!isNse && getAlphaVantageKey()) {
    try {
      const avBars = await fetchAlphaVantageHistory(normalizedSymbol, range);
      if (avBars && avBars.length >= 4) {
        const payload: HistoryResponse = {
          symbol: normalizedSymbol,
          range,
          meta: { source: "delayed", provider: "Alpha Vantage Daily", fetchedAt },
          bars: avBars,
        };
        cachedHistory.set(cacheKey, { expiresAt: Date.now() + HISTORY_CACHE_TTL_MS * 4, payload });
        return payload;
      }
    } catch {
      // Fall through to Yahoo Finance
    }
  }

  // 3. Try Yahoo Finance chart API (works for both NSE .NS and US symbols)
  const yahooSym = YAHOO_SYMBOL_MAP[normalizedSymbol] ?? normalizedSymbol;
  const rangeMap: Record<AssetHistoryRange, { yRange: string; interval: string }> = {
    "1W": { yRange: "5d", interval: "1d" },
    "1M": { yRange: "1mo", interval: "1d" },
    "3M": { yRange: "3mo", interval: "1d" },
    "6M": { yRange: "6mo", interval: "1d" },
    "1Y": { yRange: "1y", interval: "1wk" },
    ALL: { yRange: "2y", interval: "1wk" },
  };

  try {
    const cfg = rangeMap[range];
    const chart = await fetchYahooChart(yahooSym, cfg.yRange, cfg.interval);
    const timestamps = chart?.timestamp ?? [];
    const quote = chart?.indicators?.quote?.[0];
    if (timestamps.length >= 4 && quote?.close) {
      const bars: HistoricalBar[] = [];
      for (let i = 0; i < timestamps.length; i++) {
        const close = quote.close[i];
        if (typeof close !== "number" || !Number.isFinite(close)) continue;
        const d = new Date(timestamps[i] * 1000);
        bars.push({
          date: d.toISOString().slice(0, 10),
          label:
            range === "1W"
              ? d.toLocaleDateString("en-US", { weekday: "short" })
              : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
          open: Number((quote.open?.[i] ?? close).toFixed(2)),
          high: Number((quote.high?.[i] ?? close).toFixed(2)),
          low: Number((quote.low?.[i] ?? close).toFixed(2)),
          close: Number(close.toFixed(2)),
          volume: Math.round(quote.volume?.[i] ?? 0),
        });
      }
      if (bars.length >= 4) {
        const payload: HistoryResponse = {
          symbol: normalizedSymbol,
          range,
          meta: { source: "delayed", provider: "Yahoo Finance (Delayed)", fetchedAt },
          bars,
        };
        cachedHistory.set(cacheKey, { expiresAt: Date.now() + HISTORY_CACHE_TTL_MS, payload });
        return payload;
      }
    }
  } catch {
    // Fall back to demonstration trajectory below
  }

  const payload: HistoryResponse = {
    symbol: normalizedSymbol,
    range,
    meta: {
      source: "demonstration",
      provider: "Demonstration Model",
      fetchedAt,
      fallbackReason:
        "Historical provider feed unavailable; rendering deterministic demonstration OHLCV trajectory.",
    },
    bars: buildDemoHistoryBars(normalizedSymbol, range),
  };
  cachedHistory.set(cacheKey, { expiresAt: Date.now() + HISTORY_CACHE_TTL_MS, payload });
  return payload;
}

export async function getCompanyProfile(symbol: string): Promise<CompanyProfile> {
  const normalized = symbol.trim().toUpperCase();
  const cached = cachedProfiles.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const local = MARKET_UNIVERSE.find((u) => u.symbol === normalized);
  const apiKey = getFinnhubKey();
  if (apiKey && Date.now() >= finnhubRateLimitedUntil && local?.exchange !== "NSE" && local?.exchange !== "LIQUID") {
    try {
      const res = await fetch(
        `https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(normalized)}&token=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (res.status === 429) {
        finnhubRateLimitedUntil = Date.now() + 60_000;
      } else if (res.ok) {
        const data = (await res.json()) as {
          name?: string;
          exchange?: string;
          finnhubIndustry?: string;
          country?: string;
          currency?: string;
          marketCapitalization?: number;
          weburl?: string;
          logo?: string;
          ipo?: string;
        };
        if (data.name) {
          const capMillions = Number(data.marketCapitalization || 0);
          const capLabel =
            capMillions >= 1_000_000
              ? `$${(capMillions / 1_000_000).toFixed(2)}T`
              : capMillions >= 1_000
                ? `$${(capMillions / 1_000).toFixed(1)}B`
                : local?.marketCapLabel ?? "—";
          const profile: CompanyProfile = {
            symbol: normalized,
            name: data.name,
            exchange: local?.exchange ?? (data.exchange?.includes("NASDAQ") ? "NASDAQ" : "NASDAQ"),
            sector: local?.sector ?? data.finnhubIndustry ?? "Equities",
            industry: data.finnhubIndustry,
            country: data.country,
            currency: data.currency,
            marketCapLabel: capLabel,
            weburl: data.weburl,
            logo: data.logo,
            ipo: data.ipo,
            peRatio: local?.peRatio ?? 0,
            beta: local?.beta ?? 1.0,
            feedSource: "live",
            provider: "Finnhub Company Profile",
          };
          cachedProfiles.set(normalized, { expiresAt: Date.now() + PROFILE_CACHE_TTL_MS, payload: profile });
          return profile;
        }
      }
    } catch {
      // Fallback below
    }
  }

  const fallback: CompanyProfile = {
    symbol: normalized,
    name: local?.name ?? normalized,
    exchange: local?.exchange ?? "NASDAQ",
    sector: local?.sector ?? "Equities",
    country: local?.exchange === "NSE" ? "IN" : "US",
    currency: local?.nativeCurrency ?? "USD",
    marketCapLabel: local?.marketCapLabel ?? "—",
    peRatio: local?.peRatio ?? 0,
    beta: local?.beta ?? 1.0,
    feedSource: "demonstration",
    provider: "FinSight Universe Metadata",
  };
  cachedProfiles.set(normalized, { expiresAt: Date.now() + PROFILE_CACHE_TTL_MS, payload: fallback });
  return fallback;
}

export async function getMarketNews(symbol?: string): Promise<{
  meta: MarketFeedMeta;
  items: MarketNewsItem[];
}> {
  const normalized = symbol?.trim().toUpperCase() || "GENERAL";
  const cached = cachedNews.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const fetchedAt = new Date().toISOString();
  const apiKey = getFinnhubKey();
  if (apiKey && Date.now() >= finnhubRateLimitedUntil) {
    try {
      let url = `https://finnhub.io/api/v1/news?category=general&token=${encodeURIComponent(apiKey)}`;
      if (normalized !== "GENERAL") {
        const toDate = new Date().toISOString().slice(0, 10);
        const fromDate = new Date(Date.now() - 14 * 86400 * 1000).toISOString().slice(0, 10);
        const isNse = MARKET_UNIVERSE.some((u) => u.symbol === normalized && u.exchange === "NSE");
        if (!isNse) {
          url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(
            normalized
          )}&from=${fromDate}&to=${toDate}&token=${encodeURIComponent(apiKey)}`;
        }
      }
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (res.status === 429) {
        finnhubRateLimitedUntil = Date.now() + 60_000;
      } else if (res.ok) {
        const raw = (await res.json()) as Array<{
          id?: number;
          headline?: string;
          summary?: string;
          source?: string;
          url?: string;
          datetime?: number;
          category?: string;
          related?: string;
          image?: string;
        }>;
        if (Array.isArray(raw) && raw.length > 0) {
          const items: MarketNewsItem[] = raw
            .filter((n) => n.headline && n.url)
            .slice(0, 12)
            .map((n, idx) => ({
              id: String(n.id ?? `${normalized}-${idx}`),
              headline: n.headline!,
              summary: (n.summary || "").slice(0, 260),
              source: n.source || "Market Wire",
              url: n.url!,
              datetime: n.datetime || Math.floor(Date.now() / 1000),
              category: n.category || "market",
              related: n.related,
              image: n.image,
              feedSource: "live" as MarketFeedSource,
            }));
          const payload = {
            meta: {
              source: "live" as MarketFeedSource,
              provider: "Finnhub Market News",
              fetchedAt,
            },
            items,
          };
          cachedNews.set(normalized, { expiresAt: Date.now() + NEWS_CACHE_TTL_MS, payload });
          return payload;
        }
      }
    } catch {
      // Fallback below
    }
  }

  const payload = {
    meta: {
      source: "demonstration" as MarketFeedSource,
      provider: "News Feed Unavailable",
      fetchedAt,
      fallbackReason:
        "Live financial news feed is unavailable or rate-limited. Configure FINNHUB_API_KEY and verify network access.",
    },
    items: [],
  };
  cachedNews.set(normalized, { expiresAt: Date.now() + 60_000, payload });
  return payload;
}

export async function searchMarketInstruments(query: string): Promise<MarketUniverseItem[]> {
  const q = query.trim();
  if (!q) return MARKET_UNIVERSE;

  const qLower = q.toLowerCase();
  const localMatches = MARKET_UNIVERSE.filter(
    (item) =>
      item.symbol.toLowerCase().includes(qLower) ||
      item.name.toLowerCase().includes(qLower) ||
      item.sector.toLowerCase().includes(qLower) ||
      item.exchange.toLowerCase().includes(qLower)
  );

  const cached = cachedSearch.get(qLower);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const apiKey = getFinnhubKey();
  if (!apiKey || q.length < 2 || Date.now() < finnhubRateLimitedUntil) {
    return localMatches;
  }

  try {
    const res = await fetch(
      `https://finnhub.io/api/v1/search?q=${encodeURIComponent(q)}&token=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (res.status === 429) {
      finnhubRateLimitedUntil = Date.now() + 60_000;
      return localMatches;
    }
    if (!res.ok) return localMatches;
    const data = (await res.json()) as {
      result?: Array<{ symbol?: string; description?: string; type?: string }>;
    };
    const seen = new Set(localMatches.map((m) => m.symbol));
    const extras: MarketUniverseItem[] = [];
    for (const r of data.result ?? []) {
      const sym = (r.symbol || "").trim().toUpperCase();
      if (!sym || sym.includes(".") || seen.has(sym) || r.type !== "Common Stock") continue;
      seen.add(sym);
      const quote = await fetchFinnhubQuote(sym).catch(() => null);
      if (!quote) continue;
      extras.push({
        symbol: sym,
        name: r.description || sym,
        exchange: "NASDAQ",
        assetClass: "US Equities",
        sector: "US Listed Equity",
        nativeCurrency: "USD",
        ltpNative: quote.price,
        change24hPct: quote.changePct,
        beta: 1.1,
        peRatio: 0,
        marketCapLabel: "Live Quote",
      });
      if (extras.length >= 4) break;
    }
    const merged = [...localMatches, ...extras];
    cachedSearch.set(qLower, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, payload: merged });
    return merged;
  } catch {
    return localMatches;
  }
}

function calcSma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return Number((slice.reduce((a, b) => a + b, 0) / period).toFixed(2));
}

function calcEmaSeries(values: number[], period: number): number[] {
  if (values.length < period) return [];
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const out = [ema];
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out.push(ema);
  }
  return out;
}

function calcRsi(closes: number[], period = 14): number | null {
  if (closes.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(2));
}

export async function getTechnicalIndicators(symbol: string): Promise<TechnicalIndicators> {
  const history = await getAssetHistory(symbol, "3M", false);
  const closes = history.bars.map((b) => b.close);
  const rsi14 = calcRsi(closes, 14);
  const sma20 = calcSma(closes, 20);
  const sma50 = calcSma(closes, Math.min(50, closes.length >= 30 ? closes.length : 50));
  const ema12Series = calcEmaSeries(closes, 12);
  const ema26Series = calcEmaSeries(closes, 26);
  const ema12 = ema12Series.length > 0 ? Number(ema12Series[ema12Series.length - 1].toFixed(2)) : null;
  const ema26 = ema26Series.length > 0 ? Number(ema26Series[ema26Series.length - 1].toFixed(2)) : null;
  const macd = ema12 !== null && ema26 !== null ? Number((ema12 - ema26).toFixed(2)) : null;

  let signal: TechnicalIndicators["signal"] = "Neutral";
  if ((macd !== null && macd > 0) && (rsi14 === null || (rsi14 >= 48 && rsi14 <= 72))) {
    signal = "Bullish";
  } else if ((macd !== null && macd < 0) && (rsi14 === null || rsi14 < 45)) {
    signal = "Bearish";
  }

  return {
    symbol: symbol.trim().toUpperCase(),
    rsi14,
    sma20,
    sma50,
    ema12,
    ema26,
    macd,
    signal,
    provider: `Computed from ${history.meta.provider}`,
    feedSource: history.meta.source,
  };
}

export async function getPortfolioPerformanceHistory(
  holdings: Holding[],
  fxRate: number,
  timeframe: TimeframeKey
): Promise<{
  timeframe: TimeframeKey;
  meta: MarketFeedMeta;
  points: Array<{ time: string; portfolioPct: number; benchmarkPct: number; portfolioValueInr: number }>;
}> {
  const active = holdings.filter((h) => h.qty > 0 && h.assetClass !== "Cash & Liquid");
  const totalValueInr = holdings.reduce(
    (sum, h) => sum + toInr(h.qty * h.ltpNative, h.nativeCurrency, fxRate),
    0
  );

  const rangeMap: Record<TimeframeKey, AssetHistoryRange> = {
    "1D": "1W",
    "1W": "1W",
    "1M": "1M",
    "3M": "3M",
    "6M": "6M",
    "1Y": "1Y",
    ALL: "ALL",
  };
  const range = rangeMap[timeframe];

  const topHoldings = [...active]
    .sort(
      (a, b) =>
        toInr(b.qty * b.ltpNative, b.nativeCurrency, fxRate) -
        toInr(a.qty * a.ltpNative, a.nativeCurrency, fxRate)
    )
    .slice(0, 6);

  const [histories, benchHistory] = await Promise.all([
    Promise.all(topHoldings.map((h) => getAssetHistory(h.symbol, range, false).catch(() => null))),
    getAssetHistory("QQQM", range, false).catch(() => null),
  ]);

  const valid = histories.filter((h): h is HistoryResponse => Boolean(h && h.bars.length >= 4));
  const benchBars = benchHistory?.bars ?? [];
  if (valid.length === 0 || totalValueInr <= 0) {
    return {
      timeframe,
      meta: {
        source: "demonstration",
        provider: "Portfolio Valuation Engine",
        fetchedAt: new Date().toISOString(),
      },
      points: [],
    };
  }

  // Align on dates from the primary series
  const refBars = valid[0].bars;
  const topWeightSum = topHoldings.reduce(
    (s, h) => s + toInr(h.qty * h.ltpNative, h.nativeCurrency, fxRate),
    0
  );

  const dateLookup = valid.map((hist) => {
    const map = new Map<string, number>();
    const firstClose = hist.bars[0].close || 1;
    for (const b of hist.bars) {
      map.set(b.date, ((b.close - firstClose) / firstClose) * 100);
    }
    return { symbol: hist.symbol, map };
  });

  const benchMap = new Map<string, number>();
  if (benchBars.length > 0) {
    const bFirst = benchBars[0].close || 1;
    for (const b of benchBars) {
      benchMap.set(b.date, ((b.close - bFirst) / bFirst) * 100);
    }
  }

  let lastBenchPct = 0;
  const points = refBars.map((bar) => {
    let weightedReturnPct = 0;
    for (let idx = 0; idx < topHoldings.length; idx++) {
      const h = topHoldings[idx];
      const w =
        topWeightSum > 0
          ? toInr(h.qty * h.ltpNative, h.nativeCurrency, fxRate) / topWeightSum
          : 0;
      const lookup = dateLookup.find((d) => d.symbol === h.symbol);
      const pct = lookup?.map.get(bar.date) ?? 0;
      weightedReturnPct += w * pct;
    }
    const benchPct = benchMap.get(bar.date) ?? lastBenchPct;
    lastBenchPct = benchPct;
    const baseStartValue = totalValueInr / (1 + (weightedReturnPct || 0) / 100);
    return {
      time: bar.date,
      portfolioPct: Number(weightedReturnPct.toFixed(2)),
      benchmarkPct: Number(benchPct.toFixed(2)),
      portfolioValueInr: Math.round(baseStartValue * (1 + weightedReturnPct / 100)),
    };
  });

  const anyLive = valid.some((v) => v.meta.source !== "demonstration");
  return {
    timeframe,
    meta: {
      source: anyLive ? valid[0].meta.source : "demonstration",
      provider: anyLive ? valid[0].meta.provider : "Demonstration Model",
      fetchedAt: new Date().toISOString(),
    },
    points,
  };
}
