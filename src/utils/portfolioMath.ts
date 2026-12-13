import type { AssetClass, Holding, TimeframeKey } from "../types/investment.ts";
import { TIMEFRAME_CHART_DATA } from "../data/initialPortfolio.ts";
import { toInr } from "./formatters.ts";

export interface CorrelationMatrixData {
  symbols: string[];
  matrix: number[][]; // matrix[i][j] in [-1, 1]
}

export interface DiversificationMetrics {
  hhi: number; // 0..1
  effectiveN: number;
  diversificationRatio: number;
  topPositionSymbol: string;
  topPositionPct: number;
  status: "Well Diversified" | "Moderate Concentration" | "Concentrated";
}

export interface PortfolioMetrics {
  totalValueInr: number;
  investedCapitalInr: number;
  totalReturnsInr: number;
  totalReturnsPct: number;
  dailyPnlInr: number;
  dailyPnlPct: number;
  weightedBeta: number;
  annualizedVolatilityPct: number;
  annualizedReturnPct: number;
  sharpeRatio: number;
  sortinoRatio: number;
  maxDrawdownPct: number;
  var95MonthlyInr: number;
  riskScore: number;
  riskLabel: "Conservative" | "Moderate" | "Elevated";
  activeHoldingsCount: number;
  allocation: {
    assetClass: AssetClass;
    label: string;
    valueInr: number;
    pct: number;
    colorHex: string;
  }[];
  sectorExposure: {
    sector: string;
    valueInr: number;
    pct: number;
  }[];
  usdExposurePct: number;
  inrExposurePct: number;
  diversification: DiversificationMetrics;
  correlation: CorrelationMatrixData;
}

// Deterministic pseudo-random generator (Mulberry32) for reproducible historical return series
function createRng(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Box-Muller normal sample
function sampleNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function hashSymbol(sym: string): number {
  let h = 2166136261;
  for (let i = 0; i < sym.length; i++) {
    h ^= sym.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TRADING_DAYS = 252;

// Generate reproducible 252-day factor + idiosyncratic daily return series
function generateReturnSeries(holdings: Holding[]) {
  const niftyRng = createRng(10101);
  const spRng = createRng(20202);
  const fxRng = createRng(30303);

  const niftyDaily: number[] = [];
  const spDaily: number[] = [];
  const fxDaily: number[] = [];

  for (let t = 0; t < TRADING_DAYS; t++) {
    const commonGlobal = sampleNormal(niftyRng) * 0.0045;
    const niftyIdio = sampleNormal(niftyRng) * 0.0052;
    const spIdio = sampleNormal(spRng) * 0.0056;
    const fxMove = sampleNormal(fxRng) * 0.0022;

    niftyDaily.push(0.00042 + commonGlobal + niftyIdio);
    spDaily.push(0.00046 + commonGlobal * 0.88 + spIdio);
    fxDaily.push(0.00008 + fxMove);
  }

  const benchmarkDaily = niftyDaily.map((n, t) => 0.5 * n + 0.5 * spDaily[t]);

  const holdingSeries = new Map<string, number[]>();
  for (const h of holdings) {
    if (h.qty <= 0) continue;
    const rng = createRng(hashSymbol(h.symbol));
    const series: number[] = [];
    const costRatio =
      h.avgCostNative > 0 ? (h.ltpNative - h.avgCostNative) / h.avgCostNative : 0.12;
    const dailyMean =
      h.assetClass === "Cash & Liquid" ? 0.00024 : Math.min(0.0014, Math.max(-0.0005, costRatio / 252));

    for (let t = 0; t < TRADING_DAYS; t++) {
      if (h.assetClass === "Cash & Liquid") {
        series.push(dailyMean + sampleNormal(rng) * 0.0003);
        continue;
      }
      const marketFactor = h.exchange === "NASDAQ" ? spDaily[t] : niftyDaily[t];
      const sectorWave =
        h.sector === "Semiconductors"
          ? spDaily[t] * 0.35
          : h.sector === "IT Services"
          ? fxDaily[t] * 0.45
          : 0;
      const idioVol = h.beta * 0.0072;
      const r =
        dailyMean +
        h.beta * (marketFactor - 0.0004) +
        sectorWave +
        sampleNormal(rng) * idioVol;
      series.push(r);
    }
    holdingSeries.set(h.symbol, series);
  }

  return { benchmarkDaily, holdingSeries };
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  const variance = arr.reduce((sum, v) => sum + (v - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

function pearsonCorr(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  const denom = Math.sqrt(da * db);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, num / denom));
}

export function computePortfolioMetrics(holdings: Holding[], fxRate: number): PortfolioMetrics {
  const activeHoldings = holdings.filter((h) => h.qty > 0);
  let totalValueInr = 0;
  let investedCapitalInr = 0;
  let dailyPnlInr = 0;
  let weightedBetaSum = 0;
  let usdValueInr = 0;

  const classTotals: Record<AssetClass, number> = {
    "Indian Equities": 0,
    "US Equities": 0,
    "Index ETFs": 0,
    "Cash & Liquid": 0,
  };

  const sectorMap = new Map<string, number>();
  const positionValues: { holding: Holding; valInr: number }[] = [];

  for (const h of activeHoldings) {
    const valInr = toInr(h.qty * h.ltpNative, h.nativeCurrency, fxRate);
    const costInr = toInr(h.qty * h.avgCostNative, h.nativeCurrency, fxRate);
    const dayDeltaInr = valInr * (h.change24hPct / 100);

    totalValueInr += valInr;
    investedCapitalInr += costInr;
    dailyPnlInr += dayDeltaInr;
    weightedBetaSum += valInr * h.beta;

    if (h.nativeCurrency === "USD") {
      usdValueInr += valInr;
    }

    classTotals[h.assetClass] += valInr;
    sectorMap.set(h.sector, (sectorMap.get(h.sector) ?? 0) + valInr);
    positionValues.push({ holding: h, valInr });
  }

  const totalReturnsInr = totalValueInr - investedCapitalInr;
  const totalReturnsPct = investedCapitalInr > 0 ? (totalReturnsInr / investedCapitalInr) * 100 : 0;
  const dailyPnlPct = totalValueInr > 0 ? (dailyPnlInr / totalValueInr) * 100 : 0;
  const safeTotal = totalValueInr > 0 ? totalValueInr : 1;

  // Risk time-series computation
  const { benchmarkDaily, holdingSeries } = generateReturnSeries(activeHoldings);
  const portfolioDaily: number[] = new Array(TRADING_DAYS).fill(0);
  let weightedStandaloneVol = 0;
  let hhi = 0;
  let topPos = { symbol: "—", pct: 0 };

  for (const { holding, valInr } of positionValues) {
    const w = totalValueInr > 0 ? valInr / totalValueInr : 0;
    hhi += w * w;
    if (w * 100 > topPos.pct) {
      topPos = { symbol: holding.symbol, pct: w * 100 };
    }
    const series = holdingSeries.get(holding.symbol);
    if (series) {
      const assetAnnVol = stdDev(series) * Math.sqrt(TRADING_DAYS);
      weightedStandaloneVol += w * assetAnnVol;
      for (let t = 0; t < TRADING_DAYS; t++) {
        portfolioDaily[t] += w * series[t];
      }
    }
  }

  // Annualized volatility & downside deviation
  const dailyStd = totalValueInr > 0 ? stdDev(portfolioDaily) : 0;
  const annualizedVolatilityPct = dailyStd * Math.sqrt(TRADING_DAYS) * 100;

  const usdExposurePct = totalValueInr > 0 ? (usdValueInr / safeTotal) * 100 : 0;
  const inrExposurePct = totalValueInr > 0 ? 100 - usdExposurePct : 0;

  const blendedRf = (0.065 * (inrExposurePct / 100)) + (0.045 * (usdExposurePct / 100));
  const annualizedReturnPct = totalReturnsPct; // 1Y horizon portfolio return
  const sharpeRatio =
    annualizedVolatilityPct > 0.1
      ? (annualizedReturnPct / 100 - blendedRf) / (annualizedVolatilityPct / 100)
      : 0;

  const downsideDaily = portfolioDaily.filter((r) => r < 0);
  const downsideAnnVol =
    downsideDaily.length > 1 ? stdDev(downsideDaily) * Math.sqrt(TRADING_DAYS) : annualizedVolatilityPct / 100;
  const sortinoRatio =
    downsideAnnVol > 0.001 ? (annualizedReturnPct / 100 - blendedRf) / downsideAnnVol : 0;

  // Empirical beta from covariance with blended benchmark (falling back to weighted beta if empty)
  const benchMean = mean(benchmarkDaily);
  const portMean = mean(portfolioDaily);
  let cov = 0;
  let benchVar = 0;
  for (let t = 0; t < TRADING_DAYS; t++) {
    cov += (portfolioDaily[t] - portMean) * (benchmarkDaily[t] - benchMean);
    benchVar += (benchmarkDaily[t] - benchMean) ** 2;
  }
  const empiricalBeta = totalValueInr > 0 && benchVar > 0 ? cov / benchVar : 0;
  const weightedBeta =
    totalValueInr > 0
      ? Number(((0.6 * (weightedBetaSum / totalValueInr)) + (0.4 * empiricalBeta)).toFixed(2))
      : 0;

  // Peak-to-trough maximum drawdown
  let equity = 1.0;
  let peak = 1.0;
  let maxDd = 0;
  for (let t = 0; t < TRADING_DAYS; t++) {
    equity *= 1 + portfolioDaily[t];
    if (equity > peak) peak = equity;
    const dd = (equity - peak) / peak;
    if (dd < maxDd) maxDd = dd;
  }
  const maxDrawdownPct = totalValueInr > 0 ? maxDd * 100 : 0;

  // 95% 1-Month Parametric VaR (z = 1.645, sqrt(21) trading days)
  const monthlySigma = (annualizedVolatilityPct / 100) * Math.sqrt(21 / TRADING_DAYS);
  const var95MonthlyInr = totalValueInr * (1.645 * monthlySigma);

  // Composite Risk Score (0-100)
  const rawScore =
    totalValueInr > 0
      ? Math.round(
          Math.min(95, Math.max(12, weightedBeta * 36 + annualizedVolatilityPct * 1.4))
        )
      : 0;
  const riskLabel: "Conservative" | "Moderate" | "Elevated" =
    rawScore < 42 ? "Conservative" : rawScore <= 68 ? "Moderate" : "Elevated";

  // Diversification metrics
  const effectiveN = hhi > 0 ? 1 / hhi : 0;
  const annVolDecimal = annualizedVolatilityPct / 100;
  const diversificationRatio =
    annVolDecimal > 0.001 ? weightedStandaloneVol / annVolDecimal : 1.0;
  const divStatus: DiversificationMetrics["status"] =
    effectiveN >= 8 && topPos.pct <= 18
      ? "Well Diversified"
      : effectiveN >= 4 && topPos.pct <= 30
      ? "Moderate Concentration"
      : "Concentrated";

  // Correlation matrix for top 6 non-cash active holdings
  const corrHoldings = [...positionValues]
    .filter((p) => p.holding.assetClass !== "Cash & Liquid")
    .sort((a, b) => b.valInr - a.valInr)
    .slice(0, 6);
  const corrSymbols = corrHoldings.map((p) => p.holding.symbol);
  const corrMatrix = corrSymbols.map((symA) =>
    corrSymbols.map((symB) => {
      if (symA === symB) return 1.0;
      const sa = holdingSeries.get(symA) ?? [];
      const sb = holdingSeries.get(symB) ?? [];
      return Number(pearsonCorr(sa, sb).toFixed(2));
    })
  );

  const allocation: PortfolioMetrics["allocation"] = [
    {
      assetClass: "Indian Equities",
      label: "Indian Equities (NSE)",
      valueInr: classTotals["Indian Equities"],
      pct: totalValueInr > 0 ? (classTotals["Indian Equities"] / safeTotal) * 100 : 0,
      colorHex: "#89CEFF",
    },
    {
      assetClass: "US Equities",
      label: "US Equities (NASDAQ)",
      valueInr: classTotals["US Equities"],
      pct: totalValueInr > 0 ? (classTotals["US Equities"] / safeTotal) * 100 : 0,
      colorHex: "#4EDEA3",
    },
    {
      assetClass: "Index ETFs",
      label: "Index ETFs",
      valueInr: classTotals["Index ETFs"],
      pct: totalValueInr > 0 ? (classTotals["Index ETFs"] / safeTotal) * 100 : 0,
      colorHex: "#FFB86E",
    },
    {
      assetClass: "Cash & Liquid",
      label: "Cash & Liquid Funds",
      valueInr: classTotals["Cash & Liquid"],
      pct: totalValueInr > 0 ? (classTotals["Cash & Liquid"] / safeTotal) * 100 : 0,
      colorHex: "#88929B",
    },
  ];

  const sectorExposure = Array.from(sectorMap.entries())
    .map(([sector, valueInr]) => ({
      sector,
      valueInr,
      pct: totalValueInr > 0 ? (valueInr / safeTotal) * 100 : 0,
    }))
    .sort((a, b) => b.valueInr - a.valueInr);

  return {
    totalValueInr,
    investedCapitalInr,
    totalReturnsInr,
    totalReturnsPct,
    dailyPnlInr,
    dailyPnlPct,
    weightedBeta,
    annualizedVolatilityPct,
    annualizedReturnPct,
    sharpeRatio,
    sortinoRatio,
    maxDrawdownPct,
    var95MonthlyInr,
    riskScore: rawScore,
    riskLabel,
    activeHoldingsCount: activeHoldings.length,
    allocation,
    sectorExposure,
    usdExposurePct,
    inrExposurePct,
    diversification: {
      hhi,
      effectiveN,
      diversificationRatio,
      topPositionSymbol: topPos.symbol,
      topPositionPct: topPos.pct,
      status: divStatus,
    },
    correlation: {
      symbols: corrSymbols,
      matrix: corrMatrix,
    },
  };
}

// Compute live portfolio-adjusted performance chart data per timeframe
export function getDynamicChartSeries(timeframe: TimeframeKey, metrics: PortfolioMetrics) {
  const base = TIMEFRAME_CHART_DATA[timeframe];
  if (metrics.activeHoldingsCount === 0 || metrics.totalValueInr <= 0) {
    return {
      ret: "0.00%",
      bench: base.bench,
      sharpe: "0.00",
      maxDd: "0.0%",
      labels: base.labels,
      portfolioPoints: base.portfolioPoints.map((p) => ({ ...p, y: 210, pct: 0 })),
      benchmarkPoints: base.benchmarkPoints,
    };
  }

  // Scale endpoint of 1Y/1D dynamically to reflect current portfolio returns & beta
  const base1Y = 14.82;
  const returnScale = timeframe === "1D"
    ? (metrics.dailyPnlPct / 0.79)
    : timeframe === "1Y"
    ? (metrics.totalReturnsPct / base1Y)
    : (0.4 + 0.6 * (metrics.totalReturnsPct / base1Y));

  const clampedScale = Math.max(-2.5, Math.min(3.0, Number.isFinite(returnScale) ? returnScale : 1));

  const adjustedPortfolio = base.portfolioPoints.map((pt, idx) => {
    if (idx === 0) return { ...pt, pct: 0, y: 190 };
    const nextPct = Number((pt.pct * clampedScale).toFixed(2));
    // Map pct smoothly to SVG y coordinate [28..204]
    const baseDeltaY = 190 - pt.y;
    const scaledY = Math.max(24, Math.min(204, Math.round(190 - baseDeltaY * clampedScale)));
    return {
      ...pt,
      pct: nextPct,
      y: scaledY,
    };
  });

  const endPct = adjustedPortfolio[adjustedPortfolio.length - 1]?.pct ?? 0;

  return {
    ret: `${endPct >= 0 ? "+" : ""}${endPct.toFixed(2)}%`,
    bench: base.bench,
    sharpe: metrics.sharpeRatio.toFixed(2),
    maxDd: `${metrics.maxDrawdownPct.toFixed(1)}%`,
    labels: base.labels,
    portfolioPoints: adjustedPortfolio,
    benchmarkPoints: base.benchmarkPoints,
  };
}
