import type {
  AnomalySignal,
  HistoricalBar,
  Holding,
  PredictiveHorizon,
  QuantDiagnostics,
  TrendSignal,
} from "../src/types/investment.ts";
import { toInr } from "../src/utils/formatters.ts";
import { computePortfolioMetrics } from "../src/utils/portfolioMath.ts";
import { getAssetHistory } from "./marketData.ts";

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stdDev(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  const variance = arr.reduce((sum, x) => sum + (x - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

// Ordinary least squares linear regression on log prices -> annualized trend & R^2
function olsTrend(closes: number[]): { annualizedSlopePct: number; rSquared: number } {
  const n = closes.length;
  if (n < 5) return { annualizedSlopePct: 0, rSquared: 0 };

  const ys = closes.map((c) => Math.log(Math.max(1e-4, c)));
  const xs = closes.map((_, i) => i);
  const mx = mean(xs);
  const my = mean(ys);

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }

  if (sxx <= 0 || syy <= 0) return { annualizedSlopePct: 0, rSquared: 0 };
  const slopePerBar = sxy / sxx;
  const rSquared = Math.min(1, Math.max(0, (sxy * sxy) / (sxx * syy)));
  // Approximate 252 trading days per year
  const annualizedSlopePct = (Math.exp(slopePerBar * 252) - 1) * 100;
  return {
    annualizedSlopePct: Number(Math.max(-95, Math.min(250, annualizedSlopePct)).toFixed(1)),
    rSquared: Number(rSquared.toFixed(2)),
  };
}

function analyzeTrendFromBars(
  holding: Holding,
  bars: HistoricalBar[],
  source: "live" | "delayed" | "demonstration"
): TrendSignal {
  const closes = bars.map((b) => b.close);
  const fastWindow = closes.slice(-Math.min(10, closes.length));
  const slowWindow = closes.slice(-Math.min(30, closes.length));
  const smaFast = mean(fastWindow);
  const smaSlow = mean(slowWindow);
  const smaSpreadPct = smaSlow > 0 ? ((smaFast - smaSlow) / smaSlow) * 100 : 0;

  const { annualizedSlopePct, rSquared } = olsTrend(closes);

  let regime: TrendSignal["regime"] = "Consolidating";
  if (smaSpreadPct > 1.1 && annualizedSlopePct > 6) {
    regime = "Uptrend";
  } else if (smaSpreadPct < -1.1 && annualizedSlopePct < -4) {
    regime = "Downtrend";
  }

  return {
    symbol: holding.symbol,
    exchange: holding.exchange,
    regime,
    smaSpreadPct: Number(smaSpreadPct.toFixed(2)),
    annualizedSlopePct,
    rSquared,
    source,
  };
}

function detectAnomaliesFromBars(symbol: string, bars: HistoricalBar[]): AnomalySignal[] {
  if (bars.length < 10) return [];
  const returns: { date: string; ret: number }[] = [];
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1].close;
    if (prev > 0) {
      returns.push({
        date: bars[i].date,
        ret: (bars[i].close - prev) / prev,
      });
    }
  }
  if (returns.length < 6) return [];

  const retValues = returns.map((r) => r.ret);
  const retMean = mean(retValues);
  const retStd = stdDev(retValues);

  const volValues = bars.map((b) => b.volume).filter((v) => v > 0);
  const volMean = mean(volValues);
  const volStd = stdDev(volValues);

  const anomalies: AnomalySignal[] = [];
  // Inspect most recent 10 bars for actionable anomalies
  const recentReturns = returns.slice(-10);
  for (const item of recentReturns) {
    if (retStd > 1e-5) {
      const z = (item.ret - retMean) / retStd;
      if (Math.abs(z) >= 1.85) {
        anomalies.push({
          symbol,
          date: item.date,
          kind: z < 0 ? "Drawdown Anomaly" : "Return Spike",
          zScore: Number(z.toFixed(2)),
          detail: `${(item.ret * 100 >= 0 ? "+" : "")}${(item.ret * 100).toFixed(
            2
          )}% single-session move (${z.toFixed(2)}σ vs trailing window)`,
        });
      }
    }
  }

  if (volStd > 10 && volValues.length >= 10) {
    const recentBars = bars.slice(-7);
    for (const bar of recentBars) {
      if (bar.volume <= 0) continue;
      const zv = (bar.volume - volMean) / volStd;
      if (zv >= 2.0) {
        anomalies.push({
          symbol,
          date: bar.date,
          kind: "Volume Surge",
          zScore: Number(zv.toFixed(2)),
          detail: `Volume ${bar.volume.toLocaleString("en-US")} (${zv.toFixed(
            2
          )}σ above 3M average)`,
        });
      }
    }
  }

  return anomalies.slice(-2);
}

// Parametric log-normal (GBM) predictive confidence intervals (P10 / P50 / P90)
function buildPredictiveHorizons(
  totalValueInr: number,
  annualizedReturnPct: number,
  annualizedVolatilityPct: number
): PredictiveHorizon[] {
  if (totalValueInr <= 0) return [];
  // Dampen historical return drift modestly toward realistic long-horizon prior
  const muAnnual = Math.max(-0.15, Math.min(0.22, (annualizedReturnPct / 100) * 0.72));
  const sigmaAnnual = Math.max(0.04, Math.min(0.65, annualizedVolatilityPct / 100));

  const horizons = [
    { horizonDays: 30, label: "30-Day Outlook" },
    { horizonDays: 90, label: "90-Day Outlook" },
    { horizonDays: 180, label: "180-Day Outlook" },
  ];

  const z90 = 1.2816; // 10th and 90th normal quantiles

  return horizons.map(({ horizonDays, label }) => {
    const tYears = horizonDays / 252;
    const drift = (muAnnual - 0.5 * sigmaAnnual * sigmaAnnual) * tYears;
    const volTerm = sigmaAnnual * Math.sqrt(tYears);

    const f10 = Math.exp(drift - z90 * volTerm);
    const f50 = Math.exp(drift);
    const f90 = Math.exp(drift + z90 * volTerm);

    return {
      horizonDays,
      label,
      p10ValueInr: Math.round(totalValueInr * f10),
      p50ValueInr: Math.round(totalValueInr * f50),
      p90ValueInr: Math.round(totalValueInr * f90),
      p10ReturnPct: Number(((f10 - 1) * 100).toFixed(2)),
      p50ReturnPct: Number(((f50 - 1) * 100).toFixed(2)),
      p90ReturnPct: Number(((f90 - 1) * 100).toFixed(2)),
    };
  });
}

export async function computeQuantDiagnostics(
  holdings: Holding[],
  fxRate: number
): Promise<QuantDiagnostics> {
  const metrics = computePortfolioMetrics(holdings, fxRate);

  const topEquityHoldings = [...holdings]
    .filter((h) => h.qty > 0 && h.assetClass !== "Cash & Liquid")
    .sort(
      (a, b) =>
        toInr(b.qty * b.ltpNative, b.nativeCurrency, fxRate) -
        toInr(a.qty * a.ltpNative, a.nativeCurrency, fxRate)
    )
    .slice(0, 6);

  const historyResults = await Promise.all(
    topEquityHoldings.map(async (h) => {
      try {
        const res = await getAssetHistory(h.symbol, "3M", false);
        return { holding: h, res };
      } catch {
        return null;
      }
    })
  );

  const trends: TrendSignal[] = [];
  const anomalies: AnomalySignal[] = [];

  for (const item of historyResults) {
    if (!item || item.res.bars.length < 5) continue;
    trends.push(analyzeTrendFromBars(item.holding, item.res.bars, item.res.meta.source));
    anomalies.push(...detectAnomaliesFromBars(item.holding.symbol, item.res.bars));
  }

  anomalies.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));

  const forecasts = buildPredictiveHorizons(
    metrics.totalValueInr,
    metrics.annualizedReturnPct,
    metrics.annualizedVolatilityPct
  );

  return {
    generatedAt: new Date().toISOString(),
    methodologyNote:
      "Trend regimes use OLS log-price regression & 10/30-bar SMA spreads; anomalies flag |z| ≥ 1.85σ moves; forward intervals model geometric Brownian motion quantiles (probabilistic estimates, not guaranteed returns).",
    trends,
    anomalies: anomalies.slice(0, 6),
    forecasts,
  };
}
