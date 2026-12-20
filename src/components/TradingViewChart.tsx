import React, { useEffect, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import type { HistoricalBar, ThemeMode } from "../types/investment";

export type ChartDisplayMode = "candlestick" | "area" | "line";

export interface LineComparisonPoint {
  time: string;
  value: number;
  compareValue?: number;
}

interface AssetTradingViewChartProps {
  bars: HistoricalBar[];
  mode: ChartDisplayMode;
  theme?: ThemeMode;
  height?: number;
  showVolume?: boolean;
  currencySymbol?: string;
}

export const AssetTradingViewChart: React.FC<AssetTradingViewChartProps> = ({
  bars,
  mode,
  theme = "dark",
  height = 300,
  showVolume = true,
  currencySymbol = "$",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [hoveredBar, setHoveredBar] = useState<HistoricalBar | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || bars.length === 0) return;

    const isDark = theme === "dark";
    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: isDark ? "#94A3B8" : "#475569",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? "rgba(148, 163, 184, 0.08)" : "rgba(15, 23, 42, 0.06)" },
        horzLines: { color: isDark ? "rgba(148, 163, 184, 0.08)" : "rgba(15, 23, 42, 0.06)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: isDark ? "rgba(34, 211, 238, 0.45)" : "rgba(2, 132, 199, 0.45)" },
        horzLine: { color: isDark ? "rgba(34, 211, 238, 0.45)" : "rgba(2, 132, 199, 0.45)" },
      },
      rightPriceScale: {
        borderColor: isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.12)",
      },
      timeScale: {
        borderColor: isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.12)",
        timeVisible: false,
      },
      handleScroll: true,
      handleScale: true,
    });
    chartRef.current = chart;

    // Deduplicate & sort bars strictly ascending by YYYY-MM-DD
    const uniqueMap = new Map<string, HistoricalBar>();
    for (const b of bars) {
      if (b.date) uniqueMap.set(b.date, b);
    }
    const sorted = Array.from(uniqueMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    let mainSeries: ReturnType<IChartApi["addSeries"]>;

    if (mode === "candlestick") {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#34D399",
        downColor: "#FB7185",
        borderUpColor: "#34D399",
        borderDownColor: "#FB7185",
        wickUpColor: "#34D399",
        wickDownColor: "#FB7185",
      });
      mainSeries.setData(
        sorted.map((b) => ({
          time: b.date as Time,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
    } else if (mode === "area") {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: isDark ? "#22D3EE" : "#0284C7",
        topColor: isDark ? "rgba(34, 211, 238, 0.28)" : "rgba(2, 132, 199, 0.24)",
        bottomColor: "rgba(34, 211, 238, 0.0)",
        lineWidth: 2,
      });
      mainSeries.setData(sorted.map((b) => ({ time: b.date as Time, value: b.close })));
    } else {
      mainSeries = chart.addSeries(LineSeries, {
        color: isDark ? "#A78BFA" : "#7C3AED",
        lineWidth: 2,
      });
      mainSeries.setData(sorted.map((b) => ({ time: b.date as Time, value: b.close })));
    }

    if (showVolume && sorted.some((b) => b.volume > 0)) {
      const volumeSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volumeSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.78, bottom: 0 },
      });
      volumeSeries.setData(
        sorted.map((b) => ({
          time: b.date as Time,
          value: b.volume,
          color:
            b.close >= b.open
              ? isDark
                ? "rgba(52, 211, 153, 0.28)"
                : "rgba(5, 150, 105, 0.25)"
              : isDark
              ? "rgba(251, 113, 133, 0.28)"
              : "rgba(220, 38, 38, 0.25)",
        }))
      );
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoveredBar(null);
        return;
      }
      const key = String(param.time);
      const match = uniqueMap.get(key);
      setHoveredBar(match ?? null);
    });

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) chart.applyOptions({ width: w });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, mode, theme, height, showVolume]);

  const latest = hoveredBar ?? bars[bars.length - 1];

  return (
    <div className="relative w-full">
      {latest && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span className="text-light-on-surface dark:text-dark-on-surface">{latest.date}</span>
          <span>
            O {currencySymbol}
            {latest.open.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
          <span className="text-light-secondary dark:text-dark-secondary">
            H {currencySymbol}
            {latest.high.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
          <span className="text-light-error dark:text-dark-error">
            L {currencySymbol}
            {latest.low.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
          <span className="text-light-primary dark:text-dark-primary">
            C {currencySymbol}
            {latest.close.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
          {latest.volume > 0 && <span>Vol {latest.volume.toLocaleString("en-US")}</span>}
        </div>
      )}
      <div ref={containerRef} className="w-full" style={{ height }} />
    </div>
  );
};

interface PortfolioComparisonChartProps {
  points: LineComparisonPoint[];
  theme?: ThemeMode;
  height?: number;
  primaryLabel?: string;
  compareLabel?: string;
  valueSuffix?: string;
}

export const PortfolioComparisonChart: React.FC<PortfolioComparisonChartProps> = ({
  points,
  theme = "dark",
  height = 250,
  primaryLabel = "FinSight Portfolio",
  compareLabel = "Benchmark",
  valueSuffix = "%",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<LineComparisonPoint | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || points.length === 0) return;

    const isDark = theme === "dark";
    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: isDark ? "#94A3B8" : "#475569",
        fontFamily: "JetBrains Mono, monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isDark ? "rgba(148, 163, 184, 0.08)" : "rgba(15, 23, 42, 0.06)" },
        horzLines: { color: isDark ? "rgba(148, 163, 184, 0.08)" : "rgba(15, 23, 42, 0.06)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: isDark ? "rgba(34, 211, 238, 0.45)" : "rgba(2, 132, 199, 0.45)" },
        horzLine: { color: isDark ? "rgba(34, 211, 238, 0.45)" : "rgba(2, 132, 199, 0.45)" },
      },
      rightPriceScale: {
        borderColor: isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.12)",
      },
      timeScale: {
        borderColor: isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.12)",
      },
    });

    const uniqueMap = new Map<string, LineComparisonPoint>();
    for (const p of points) {
      if (p.time) uniqueMap.set(p.time, p);
    }
    const sorted = Array.from(uniqueMap.values()).sort((a, b) => a.time.localeCompare(b.time));

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: isDark ? "#22D3EE" : "#0284C7",
      topColor: isDark ? "rgba(34, 211, 238, 0.25)" : "rgba(2, 132, 199, 0.22)",
      bottomColor: "rgba(34, 211, 238, 0.0)",
      lineWidth: 2,
      priceFormat: {
        type: "custom",
        formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}${valueSuffix}`,
      },
    });
    areaSeries.setData(sorted.map((p) => ({ time: p.time as Time, value: p.value })));

    if (sorted.some((p) => typeof p.compareValue === "number")) {
      const benchSeries = chart.addSeries(LineSeries, {
        color: isDark ? "#A78BFA" : "#7C3AED",
        lineWidth: 2,
        lineStyle: 2,
        priceFormat: {
          type: "custom",
          formatter: (price: number) => `${price >= 0 ? "+" : ""}${price.toFixed(2)}${valueSuffix}`,
        },
      });
      benchSeries.setData(
        sorted
          .filter((p) => typeof p.compareValue === "number")
          .map((p) => ({ time: p.time as Time, value: p.compareValue! }))
      );
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHovered(null);
        return;
      }
      setHovered(uniqueMap.get(String(param.time)) ?? null);
    });

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) chart.applyOptions({ width: w });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
    };
  }, [points, theme, height, valueSuffix]);

  const active = hovered ?? points[points.length - 1];

  return (
    <div className="relative w-full">
      {active && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-mono-sm">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {primaryLabel}:
              </span>
              <span
                className={
                  active.value >= 0
                    ? "text-light-secondary dark:text-dark-secondary"
                    : "text-light-error dark:text-dark-error"
                }
              >
                {active.value >= 0 ? "+" : ""}
                {active.value.toFixed(2)}
                {valueSuffix}
              </span>
            </span>
            {typeof active.compareValue === "number" && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-light-violet dark:bg-dark-violet" />
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {compareLabel}:
                </span>
                <span className="text-light-on-surface dark:text-dark-on-surface">
                  {active.compareValue >= 0 ? "+" : ""}
                  {active.compareValue.toFixed(2)}
                  {valueSuffix}
                </span>
              </span>
            )}
          </div>
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {active.time}
          </span>
        </div>
      )}
      <div ref={containerRef} className="w-full" style={{ height }} />
    </div>
  );
};
