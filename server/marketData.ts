import { INITIAL_INDICES, MARKET_UNIVERSE } from "../src/data/initialPortfolio.ts";
import type {
  HistoricalBar,
  MarketFeedMeta,
  MarketIndex,
  MarketUniverseItem,
} from "../src/types/investment.ts";
import { DEFAULT_FX_RATE } from "../src/utils/formatters.ts";

export type AssetHistoryRange = "1W" | "1M" | "3M" | "1Y";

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

let cachedQuotes: { expiresAt: number; payload: QuoteSnapshotResponse } | null = null;
const cachedHistory = new Map<string, { expiresAt: number; payload: HistoryResponse }>();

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
      "User-Agent": "FinSight-AI/1.0",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(3500),
  });

  if (!res.ok) {
    return null;
  }

  const json = (await res.json()) as {
    chart?: { result?: YahooChartResult[] };
  };
  return json.chart?.result?.[0] ?? null;
}

async function fetchFinnhubUsQuote(symbol: string): Promise<{ price: number; changePct: number } | null> {
  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey || apiKey === "MY_FINNHUB_API_KEY") return null;
  const res = await fetch(
    `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(
      apiKey
    )}`,
    { signal: AbortSignal.timeout(3000) }
  );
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

function buildDemoHistoryBars(symbol: string, range: AssetHistoryRange): HistoricalBar[] {
  const asset = MARKET_UNIVERSE.find((u) => u.symbol === symbol);
  const basePrice = asset?.ltpNative ?? 100;
  const beta = asset?.beta ?? 1.0;
  const change24hPct = asset?.change24hPct ?? 0.5;
  const isLiquid = asset?.exchange === "LIQUID";

  const counts: Record<AssetHistoryRange, number> = {
    "1W": 7,
    "1M": 21,
    "3M": 30,
    "1Y": 52,
  };
  const driftScale: Record<AssetHistoryRange, number> = {
    "1W": 0.025,
    "1M": 0.065,
    "3M": 0.14,
    "1Y": 0.28,
  };

  const n = counts[range];
  const seed = symbol.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const totalDrift = isLiquid ? 0.003 : (change24hPct >= 0 ? 1 : -0.6) * driftScale[range];
  const startPrice = basePrice / (1 + totalDrift);
  const stepDays = range === "1Y" ? 7 : range === "3M" ? 3 : 1;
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

function openOrPrev(prev: number, close: number): number {
  return Number(((prev + close) / 2).toFixed(2));
}

export async function getMarketQuotesSnapshot(forceRefresh = false): Promise<QuoteSnapshotResponse> {
  if (!forceRefresh && cachedQuotes && cachedQuotes.expiresAt > Date.now()) {
    return cachedQuotes.payload;
  }

  const fetchedAt = new Date().toISOString();
  const hasFinnhub =
    Boolean(process.env.FINNHUB_API_KEY) && process.env.FINNHUB_API_KEY !== "MY_FINNHUB_API_KEY";

  let liveQuoteHits = 0;
  let liveIndexHits = 0;
  let fxRate = DEFAULT_FX_RATE;
  let fxLive = false;

  // Attempt USD/INR FX + market quotes & indices with tight timeouts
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
          return { item, live: false };
        }
        try {
          if (item.exchange === "NASDAQ" && hasFinnhub) {
            const fh = await fetchFinnhubUsQuote(item.symbol);
            if (fh) {
              return {
                live: true,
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
                item: {
                  ...item,
                  ltpNative: Number(price.toFixed(2)),
                  change24hPct: changePct,
                },
              };
            }
          }
        } catch {
          // Fallback to demonstration data
        }
        return { item, live: false };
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
    return r.item;
  });

  const anyLive = liveQuoteHits > 0 || liveIndexHits > 0 || fxLive;
  const meta: MarketFeedMeta = anyLive
    ? {
        source: hasFinnhub ? "live" : "delayed",
        provider: hasFinnhub ? "Finnhub + Yahoo Finance" : "Yahoo Finance (Delayed)",
        fetchedAt,
        liveCount: liveQuoteHits + liveIndexHits,
        totalCount: MARKET_UNIVERSE.length + INITIAL_INDICES.length,
      }
    : {
        source: "demonstration",
        provider: "Demonstration Baseline",
        fetchedAt,
        fallbackReason:
          "External market data feed unavailable in current environment; displaying calibrated demonstration quotes.",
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
  const normalizedSymbol = symbol.toUpperCase();
  const cacheKey = `${normalizedSymbol}:${range}`;
  const existing = cachedHistory.get(cacheKey);
  if (!forceRefresh && existing && existing.expiresAt > Date.now()) {
    return existing.payload;
  }

  const fetchedAt = new Date().toISOString();
  const yahooSym = YAHOO_SYMBOL_MAP[normalizedSymbol];
  const rangeMap: Record<AssetHistoryRange, { yRange: string; interval: string }> = {
    "1W": { yRange: "5d", interval: "1d" },
    "1M": { yRange: "1mo", interval: "1d" },
    "3M": { yRange: "3mo", interval: "1d" },
    "1Y": { yRange: "1y", interval: "1wk" },
  };

  if (yahooSym) {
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
            meta: {
              source: "delayed",
              provider: "Yahoo Finance (Delayed)",
              fetchedAt,
            },
            bars,
          };
          cachedHistory.set(cacheKey, {
            expiresAt: Date.now() + HISTORY_CACHE_TTL_MS,
            payload,
          });
          return payload;
        }
      }
    } catch {
      // Fallback below
    }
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
  cachedHistory.set(cacheKey, {
    expiresAt: Date.now() + HISTORY_CACHE_TTL_MS,
    payload,
  });
  return payload;
}
