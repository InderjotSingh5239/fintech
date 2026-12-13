from __future__ import annotations

import math
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from sklearn.linear_model import LinearRegression


def analyze_price_trends(bars: List[Dict[str, Any]], symbol: str, exchange: str) -> Dict[str, Any]:
    """Detect trend regime using Pandas SMAs and Scikit-learn log-price OLS regression."""
    df = pd.DataFrame(bars)
    if len(df) < 5:
        return {
            "symbol": symbol,
            "exchange": exchange,
            "regime": "Consolidating",
            "smaSpreadPct": 0.0,
            "annualizedSlopePct": 0.0,
            "rSquared": 0.0,
        }

    closes = df["close"].astype(float)
    sma_fast = float(closes.tail(min(10, len(closes))).mean())
    sma_slow = float(closes.tail(min(30, len(closes))).mean())
    sma_spread_pct = ((sma_fast - sma_slow) / sma_slow) * 100.0 if sma_slow > 0 else 0.0

    X = np.arange(len(closes)).reshape(-1, 1)
    y = np.log(np.maximum(closes.to_numpy(), 1e-4))
    reg = LinearRegression().fit(X, y)
    r_squared = float(max(0.0, min(1.0, reg.score(X, y))))
    slope_daily = float(reg.coef_[0])
    ann_slope = (math.exp(slope_daily * 252.0) - 1.0) * 100.0
    ann_slope = max(-95.0, min(250.0, ann_slope))

    regime = "Consolidating"
    if sma_spread_pct > 1.1 and ann_slope > 6.0:
        regime = "Uptrend"
    elif sma_spread_pct < -1.1 and ann_slope < -4.0:
        regime = "Downtrend"

    return {
        "symbol": symbol,
        "exchange": exchange,
        "regime": regime,
        "smaSpreadPct": round(sma_spread_pct, 2),
        "annualizedSlopePct": round(ann_slope, 1),
        "rSquared": round(r_squared, 2),
    }


def detect_anomalies(bars: List[Dict[str, Any]], symbol: str) -> List[Dict[str, Any]]:
    """Flag statistical return spikes/drawdowns and volume surges via z-score thresholds."""
    df = pd.DataFrame(bars)
    if len(df) < 10:
        return []

    df["ret"] = df["close"].astype(float).pct_change()
    rets = df.dropna(subset=["ret"]).copy()
    if len(rets) < 6:
        return []

    ret_mean = float(rets["ret"].mean())
    ret_std = float(rets["ret"].std(ddof=1))
    vol_series = df["volume"].astype(float)
    vol_mean = float(vol_series.mean())
    vol_std = float(vol_series.std(ddof=1))

    anomalies: List[Dict[str, Any]] = []
    if ret_std > 1e-5:
        for _, row in rets.tail(10).iterrows():
            z = (float(row["ret"]) - ret_mean) / ret_std
            if abs(z) >= 1.85:
                pct = float(row["ret"]) * 100.0
                anomalies.append(
                    {
                        "symbol": symbol,
                        "date": str(row["date"]),
                        "kind": "Drawdown Anomaly" if z < 0 else "Return Spike",
                        "zScore": round(z, 2),
                        "detail": f"{pct:+.2f}% single-session move ({z:.2f}σ vs trailing window)",
                    }
                )

    if vol_std > 10.0:
        for _, row in df.tail(7).iterrows():
            v = float(row["volume"])
            if v <= 0:
                continue
            zv = (v - vol_mean) / vol_std
            if zv >= 2.0:
                anomalies.append(
                    {
                        "symbol": symbol,
                        "date": str(row["date"]),
                        "kind": "Volume Surge",
                        "zScore": round(zv, 2),
                        "detail": f"Volume {int(v):,} ({zv:.2f}σ above 3M average)",
                    }
                )

    return anomalies[-2:]


def project_probabilistic_horizons(
    total_value_inr: float, annualized_return_pct: float, annualized_volatility_pct: float
) -> List[Dict[str, Any]]:
    """Compute log-normal GBM P10/P50/P90 probabilistic confidence bands (never guaranteed)."""
    if total_value_inr <= 0:
        return []

    mu = max(-0.15, min(0.22, (annualized_return_pct / 100.0) * 0.72))
    sigma = max(0.04, min(0.65, annualized_volatility_pct / 100.0))
    z90 = 1.2816

    horizons = [(30, "30-Day Outlook"), (90, "90-Day Outlook"), (180, "180-Day Outlook")]
    results: List[Dict[str, Any]] = []
    for days, label in horizons:
        t = days / 252.0
        drift = (mu - 0.5 * sigma * sigma) * t
        vol = sigma * math.sqrt(t)
        f10 = math.exp(drift - z90 * vol)
        f50 = math.exp(drift)
        f90 = math.exp(drift + z90 * vol)
        results.append(
            {
                "horizonDays": days,
                "label": label,
                "p10ValueInr": round(total_value_inr * f10),
                "p50ValueInr": round(total_value_inr * f50),
                "p90ValueInr": round(total_value_inr * f90),
                "p10ReturnPct": round((f10 - 1.0) * 100.0, 2),
                "p50ReturnPct": round((f50 - 1.0) * 100.0, 2),
                "p90ReturnPct": round((f90 - 1.0) * 100.0, 2),
            }
        )
    return results
