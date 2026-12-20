import React, { useState } from "react";
import type {
  CurrencyCode,
  Holding,
  ReportRecord,
  Transaction,
  UserProfile,
} from "../types/investment";
import { convertFromInr, formatCurrency, formatPct, toInr } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";

interface ReportsViewProps {
  profile: UserProfile;
  holdings: Holding[];
  transactions: Transaction[];
  reports: ReportRecord[];
  metrics: PortfolioMetrics;
  currency: CurrencyCode;
  fxRate: number;
  onLogReport: (reportType: string, format: ReportRecord["format"]) => Promise<void>;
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
  reports,
  metrics,
  currency,
  fxRate,
  onLogReport,
}) => {
  const [lastDownloaded, setLastDownloaded] = useState<string | null>(null);

  const exportHoldingsCsv = async () => {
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
    await onLogReport("Holdings Valuation", "CSV");
  };

  const exportTransactionsCsv = async () => {
    const header = "ID,Date,Symbol,Name,Exchange,Type,Qty,ExecutionPrice,Currency\n";
    const rows = transactions
      .map(
        (t) =>
          `${t.id},"${t.date}",${t.symbol},"${t.name}",${t.exchange},${t.type},${t.qty},${t.executionPriceNative},${t.nativeCurrency}`
      )
      .join("\n");
    downloadFile("finsight_transactions_ledger.csv", header + rows, "text/csv;charset=utf-8");
    setLastDownloaded("Transaction Ledger (CSV)");
    await onLogReport("Transaction Ledger", "CSV");
  };

  const exportRiskAuditJson = async () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      accountHolder: profile.name,
      tier: profile.tier,
      fxRateInrPerUsd: fxRate,
      summary: {
        totalValueInr: Number(metrics.totalValueInr.toFixed(2)),
        investedCapitalInr: Number(metrics.investedCapitalInr.toFixed(2)),
        totalReturnsInr: Number(metrics.totalReturnsInr.toFixed(2)),
        totalReturnsPct: Number(metrics.totalReturnsPct.toFixed(2)),
        weightedBeta: Number(metrics.weightedBeta.toFixed(2)),
        sharpeRatio: Number(metrics.sharpeRatio.toFixed(2)),
        maxDrawdownPct: Number(metrics.maxDrawdownPct.toFixed(2)),
        riskScore: metrics.riskScore,
        riskLabel: metrics.riskLabel,
      },
      allocation: metrics.allocation,
      sectorExposure: metrics.sectorExposure,
    };
    downloadFile("finsight_risk_audit.json", JSON.stringify(payload, null, 2), "application/json");
    setLastDownloaded("Risk & Allocation Audit (JSON)");
    await onLogReport("Risk & Allocation Audit", "JSON");
  };

  const printStatement = async () => {
    window.print();
    setLastDownloaded("Consolidated Statement (Print / PDF)");
    await onLogReport("Consolidated Performance Statement", "PRINT");
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <article className="fs-card p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-title text-title-lg">Holdings Valuation</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Complete position schedule across NSE, NASDAQ, ETFs, and liquid cash.
            </p>
          </div>
          <button
            type="button"
            onClick={exportHoldingsCsv}
            className="w-full py-2 px-3 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
          >
            Download CSV
          </button>
        </article>

        <article className="fs-card p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-title text-title-lg">Transaction Ledger</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Chronological BUY/SELL execution audit including recorded trades.
            </p>
          </div>
          <button
            type="button"
            onClick={exportTransactionsCsv}
            className="w-full py-2 px-3 rounded-lg bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-white/10 font-label text-label-md text-light-primary dark:text-dark-primary hover:opacity-90 cursor-pointer"
          >
            Download CSV
          </button>
        </article>

        <article className="fs-card p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-title text-title-lg">Risk &amp; Allocation Audit</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Structured JSON snapshot of beta, Sharpe, drawdown, and sector weights.
            </p>
          </div>
          <button
            type="button"
            onClick={exportRiskAuditJson}
            className="w-full py-2 px-3 rounded-lg bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-white/10 font-label text-label-md text-light-primary dark:text-dark-primary hover:opacity-90 cursor-pointer"
          >
            Download JSON
          </button>
        </article>

        <article className="fs-card p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-title text-title-lg">Print / Save PDF</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Print-ready consolidated portfolio performance &amp; allocation statement.
            </p>
          </div>
          <button
            type="button"
            onClick={printStatement}
            className="w-full py-2 px-3 rounded-lg bg-dark-violet/15 border border-dark-violet/30 font-label text-label-md text-light-violet dark:text-dark-violet hover:opacity-90 cursor-pointer"
          >
            Print Statement
          </button>
        </article>
      </section>

      {lastDownloaded && (
        <div
          role="status"
          className="p-3 rounded-lg bg-light-secondary-container dark:bg-dark-secondary/15 text-light-on-secondary-container dark:text-dark-secondary border border-dark-secondary/30 font-label text-label-md"
        >
          Exported {lastDownloaded} successfully.
        </div>
      )}

      {/* Statement Summary */}
      <section className="fs-card p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant dark:border-white/10 pb-3">
          <div>
            <h2 className="font-title text-title-lg">Consolidated Statement Summary</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {profile.name} · {profile.tier} · FX Reference 1 USD = ₹{fxRate.toFixed(2)}
            </p>
          </div>
          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            FY 2026–27
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Gross Portfolio Value</p>
            <p className="font-mono text-mono-lg tabular-nums mt-1">
              {formatCurrency(convertFromInr(metrics.totalValueInr, currency, fxRate), currency)}
            </p>
          </div>
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Cost Basis</p>
            <p className="font-mono text-mono-lg tabular-nums mt-1">
              {formatCurrency(convertFromInr(metrics.investedCapitalInr, currency, fxRate), currency)}
            </p>
          </div>
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Unrealized Return</p>
            <p className="font-mono text-mono-lg tabular-nums text-light-secondary dark:text-dark-secondary mt-1">
              {formatCurrency(convertFromInr(metrics.totalReturnsInr, currency, fxRate), currency, { signed: true })} (
              {formatPct(metrics.totalReturnsPct)})
            </p>
          </div>
          <div>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Risk / Sharpe</p>
            <p className="font-mono text-mono-lg tabular-nums mt-1">
              {metrics.riskScore}/100 · {metrics.sharpeRatio.toFixed(2)}
            </p>
          </div>
        </div>
      </section>

      {/* Export Audit Log */}
      <section className="fs-card p-5 flex flex-col gap-3">
        <h3 className="font-title text-title-lg">Report Generation History ({reports.length})</h3>
        {reports.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No reports exported in this session yet. Click any export button above to generate and log a report.
          </p>
        ) : (
          <div className="divide-y divide-light-outline-variant dark:divide-white/10">
            {reports.map((rep) => (
              <div key={rep.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-label text-label-md">{rep.reportType}</p>
                  <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {new Date(rep.generatedAt).toLocaleString()}
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full font-mono text-[11px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
                  {rep.format}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
