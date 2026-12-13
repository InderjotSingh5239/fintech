from __future__ import annotations

from typing import Any, Dict, List

from fastapi import FastAPI
from pydantic import BaseModel

from analytics import (
    analyze_price_trends,
    detect_anomalies,
    project_probabilistic_horizons,
)

app = FastAPI(title="FinSight AI Quantitative Analytics Service", version="1.0.0")


class AnalyticsPayload(BaseModel):
    totalValueInr: float
    annualizedReturnPct: float
    annualizedVolatilityPct: float
    holdingsBars: Dict[str, List[Dict[str, Any]]]


@app.get("/health")
def health() -> Dict[str, Any]:
    return {"ok": True, "engine": "fastapi-pandas-sklearn"}


@app.post("/analytics/portfolio")
def analyze_portfolio(payload: AnalyticsPayload) -> Dict[str, Any]:
    trends: List[Dict[str, Any]] = []
    anomalies: List[Dict[str, Any]] = []

    for symbol, bars in payload.holdingsBars.items():
        trends.append(analyze_price_trends(bars, symbol, "NSE/NASDAQ"))
        anomalies.extend(detect_anomalies(bars, symbol))

    forecasts = project_probabilistic_horizons(
        payload.totalValueInr,
        payload.annualizedReturnPct,
        payload.annualizedVolatilityPct,
    )

    return {
        "trends": trends,
        "anomalies": sorted(anomalies, key=lambda x: abs(x["zScore"]), reverse=True)[:6],
        "forecasts": forecasts,
    }
