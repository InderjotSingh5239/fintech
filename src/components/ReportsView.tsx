import React, { useState } from "react";
import type { CurrencyCode, Holding, Transaction, UserProfile } from "../types/investment";
import { convertFromInr, formatCurrency, toInr } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";

interface ReportsViewProps {
  profile: UserProfile;
  holdings: Holding[];
  transactions: Transaction[];
  metrics: PortfolioMetrics;
  currency: CurrencyCode;
  fxRate: number;
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  profile,
  holdings,
  transactions,
  metrics,
  currency,
  fxRate,
}) => {
  const [lastDownloaded, setLastDownloaded] = useState<string | null>(null);

  const exportHoldingsCsv = () => {
    const header = "Symbol,Name,Exchange,AssetClass,Currency,Qty,AvgCost,LTP,ValueInINR,WeightPct\n";
    const rows = holdings
      .filter((h) => h.qty > 0)
      .map((h) => {
        const valInr = toInr(h.qty * h.ltpNative, h.nativeCurrency, fxRate);
        const weight = metrics.totalValueInr > 0 ? (valInr / metrics.totalValueInr) * 100 : 0;
        return `${h.symbol},"${h.name}",${h.exchange},"${h.assetClass}",${h.nativeCurrency},${h.qty},${h.avgCostNative},${h.ltpNative},${valInr.toFixed(2)},${weight.toFixed(2)}`;
      })
      .join("\n");
    downloadFile("finsight_holdings_valuation.csv", header + rows, "text/csv;charset=utf-8");
    setLastDownloaded("Holdings Valuation (CSV)");
  };

  const exportTransactionsCsv = () => {
    const header = "ID,Date,Symbol,Name,Exchange,Type,Qty,ExecutionPrice,Currency\n";
    const rows = transactions
      .map(
        (t) =>
          `${t.id},"${t.date}",${t.symbol},"${t.name}",${t.exchange},${t.type},${t.qty},${t.executionPriceNative},${t.nativeCurrency}`
      )
      .join("\n");
    downloadFile("finsight_transactions_ledger.csv", header + rows, "text/csv;charset=utf-8");
    setLastDownloaded("Transaction Ledger (CSV)");
  };

  const exportRiskAuditJson = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      accountHolder: profile.name,
      tier: profile.tier,
      fxRateInrPerUsd: fxRate,
      summary: {
        totalValueInr: Number(metrics.totalValueInr.toFixed(2)),
        investedCapitalInr: Number(metrics.investedCapitalInr.toFixed(2)),
        totalReturnsInr: Number(metrics.totalReturnsInr.toFixed(2)),
        weightedBeta: Number(metrics.weightedBeta.toFixed(2)),
        riskScore: metrics.riskScore,
        riskLabel: metrics.riskLabel,
      },
      allocation: metrics.allocation,
      sectorExposure: metrics.sectorExposure,
    };
    downloadFile(
      "finsight_risk_audit.json",
      JSON.stringify(payload, null, 2),
      "application/json"
    );
    setLastDownloaded("Risk & Allocation Audit (JSON)");
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-lg">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Holdings Valuation
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Complete position schedule across NSE, NASDAQ, ETFs, and liquid cash with INR weights.
            </p>
          </div>
          <button
            type="button"
            onClick={exportHoldingsCsv}
            className="w-full py-gutter-sm px-gutter-md rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
          >
            Download CSV
          </button>
        </article>

        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-lg">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Transaction Ledger
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Chronological BUY/SELL execution audit including newly recorded portfolio trades.
            </p>
          </div>
          <button
            type="button"
            onClick={exportTransactionsCsv}
            className="w-full py-gutter-sm px-gutter-md rounded bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-primary dark:text-dark-primary hover:opacity-90 cursor-pointer"
          >
            Download CSV
          </button>
        </article>

        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-lg">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Risk &amp; FX Audit
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Structured JSON snapshot of beta, composite risk score, and sector weights.
            </p>
          </div>
          <button
            type="button"
            onClick={exportRiskAuditJson}
            className="w-full py-gutter-sm px-gutter-md rounded bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-primary dark:text-dark-primary hover:opacity-90 cursor-pointer"
          >
            Download JSON
          </button>
        </article>
      </section>

      {lastDownloaded && (
        <div
          role="status"
          className="p-gutter-md rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md"
        >
          Exported {lastDownloaded} successfully.
        </div>
      )}

      {/* Statement Preview */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant pb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Consolidated Statement Summary
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {profile.name} · {profile.tier} · FX Reference 1 USD = ₹{fxRate.toFixed(2)}
            </p>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            FY 2026–27
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Gross Portfolio Value
            </p>
            <p className="font-mono text-mono-lg tabular-nums mt-1">
              {formatCurrency(convertFromInr(metrics.totalValueInr, currency, fxRate), currency)}
            </p>
          </div>
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Cost Basis
            </p>
            <p className="font-mono text-mono-lg tabular-nums mt-1">
              {formatCurrency(convertFromInr(metrics.investedCapitalInr, currency, fxRate), currency)}
            </p>
          </div>
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Unrealized Capital Gains
            </p>
            <p className="font-mono text-mono-lg tabular-nums text-light-secondary dark:text-dark-secondary mt-1">
              {formatCurrency(convertFromInr(metrics.totalReturnsInr, currency, fxRate), currency, {
                signed: true,
              })}
            </p>
          </div>
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Recorded Transactions
            </p>
            <p className="font-mono text-mono-lg tabular-nums mt-1">{transactions.length}</p>
          </div>
        </div>
      </section>
    </div>
  );
};
