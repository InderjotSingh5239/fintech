import React, { useMemo, useState } from "react";
import type { AssetClass, CurrencyCode, Holding, Transaction } from "../types/investment";
import { convertFromInr, formatCurrency, formatPct, toInr } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";

interface PortfolioViewProps {
  holdings: Holding[];
  transactions: Transaction[];
  metrics: PortfolioMetrics;
  currency: CurrencyCode;
  fxRate: number;
  onInspectAsset: (symbol: string) => void;
  onQuickTrade: (symbol: string) => void;
}

type FilterTab = "ALL" | AssetClass;
type SortKey = "value" | "pnl" | "change" | "weight";

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  holdings,
  transactions,
  metrics,
  currency,
  fxRate,
  onInspectAsset,
  onQuickTrade,
}) => {
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("value");
  const [txFilter, setTxFilter] = useState<"ALL" | "BUY" | "SELL">("ALL");

  const enrichedHoldings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return holdings
      .filter((h) => h.qty > 0)
      .filter((h) => (filter === "ALL" ? true : h.assetClass === filter))
      .filter(
        (h) =>
          !q ||
          h.symbol.toLowerCase().includes(q) ||
          h.name.toLowerCase().includes(q) ||
          h.sector.toLowerCase().includes(q)
      )
      .map((h) => {
        const valueInr = toInr(h.qty * h.ltpNative, h.nativeCurrency, fxRate);
        const costInr = toInr(h.qty * h.avgCostNative, h.nativeCurrency, fxRate);
        const pnlInr = valueInr - costInr;
        const pnlPct = costInr > 0 ? (pnlInr / costInr) * 100 : 0;
        const weightPct = metrics.totalValueInr > 0 ? (valueInr / metrics.totalValueInr) * 100 : 0;
        return {
          ...h,
          valueInr,
          costInr,
          pnlInr,
          pnlPct,
          weightPct,
        };
      })
      .sort((a, b) => {
        if (sortBy === "pnl") return b.pnlInr - a.pnlInr;
        if (sortBy === "change") return b.change24hPct - a.change24hPct;
        if (sortBy === "weight") return b.weightPct - a.weightPct;
        return b.valueInr - a.valueInr;
      });
  }, [holdings, filter, search, sortBy, fxRate, metrics.totalValueInr]);

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => (txFilter === "ALL" ? true : t.type === txFilter));
  }, [transactions, txFilter]);

  const filterOptions: { id: FilterTab; label: string }[] = [
    { id: "ALL", label: "All Holdings" },
    { id: "Indian Equities", label: "Indian Equities" },
    { id: "US Equities", label: "US Equities" },
    { id: "Index ETFs", label: "Index ETFs" },
    { id: "Cash & Liquid", label: "Cash & Liquid" },
  ];

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Portfolio Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Total Market Value
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1 text-light-on-surface dark:text-dark-on-surface">
            {formatCurrency(convertFromInr(metrics.totalValueInr, currency, fxRate), currency)}
          </p>
        </article>
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Net Unrealized P&amp;L
          </p>
          <p
            className={`font-headline text-headline-md tabular-nums mt-1 ${
              metrics.totalReturnsInr >= 0
                ? "text-light-secondary dark:text-dark-secondary"
                : "text-light-error dark:text-dark-error"
            }`}
          >
            {formatCurrency(convertFromInr(metrics.totalReturnsInr, currency, fxRate), currency, {
              signed: true,
            })}{" "}
            <span className="font-mono text-mono-sm">({formatPct(metrics.totalReturnsPct)})</span>
          </p>
        </article>
        <article className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-lg">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            FX Allocation Split
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1 text-light-on-surface dark:text-dark-on-surface">
            {metrics.inrExposurePct.toFixed(1)}% INR · {metrics.usdExposurePct.toFixed(1)}% USD
          </p>
        </article>
      </section>

      {/* Holdings Filter Toolbar + Table */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
            {filterOptions.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`px-gutter-md py-gutter-xs rounded-sm font-label text-label-md transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-gutter-sm flex-wrap">
            <input
              type="search"
              placeholder="Filter holdings..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter holdings"
              className="px-gutter-md py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary w-48"
            />
            <select
              aria-label="Sort holdings"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-gutter-md py-gutter-xs rounded bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
            >
              <option value="value">Sort: Market Value</option>
              <option value="pnl">Sort: Unrealized P&amp;L</option>
              <option value="change">Sort: 24h Change</option>
              <option value="weight">Sort: Weight %</option>
            </select>
          </div>
        </div>

        <div className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
                <th scope="col" className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Instrument
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Qty
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Avg Cost
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  LTP
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  24h
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Value ({currency})
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Unrealized P&amp;L
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Weight
                </th>
                <th scope="col" className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {enrichedHoldings.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-gutter-xl px-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    No holdings match the active filter.
                  </td>
                </tr>
              ) : (
                enrichedHoldings.map((h) => (
                  <tr
                    key={h.symbol}
                    className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors duration-state-change"
                  >
                    <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectAsset(h.symbol)}
                        className="text-left hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                      >
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          {h.symbol}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {h.name} · {h.exchange}
                        </p>
                      </button>
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {Number.isInteger(h.qty) ? h.qty : h.qty.toFixed(2)}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(h.avgCostNative, h.nativeCurrency)}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(h.ltpNative, h.nativeCurrency)}
                    </td>
                    <td
                      className={`py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                        h.change24hPct >= 0
                          ? "text-light-secondary dark:text-dark-secondary"
                          : "text-light-error dark:text-dark-error"
                      }`}
                    >
                      {formatPct(h.change24hPct)}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(convertFromInr(h.valueInr, currency, fxRate), currency)}
                    </td>
                    <td
                      className={`py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                        h.pnlInr >= 0
                          ? "text-light-secondary dark:text-dark-secondary"
                          : "text-light-error dark:text-dark-error"
                      }`}
                    >
                      {formatCurrency(convertFromInr(h.pnlInr, currency, fxRate), currency, {
                        signed: true,
                      })}{" "}
                      ({formatPct(h.pnlPct)})
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {h.weightPct.toFixed(1)}%
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onQuickTrade(h.symbol)}
                        className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer"
                      >
                        Trade
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Complete Transaction Ledger */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between flex-wrap gap-gutter-sm">
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Transaction Ledger ({filteredTx.length})
          </h2>
          <div className="inline-flex items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(["ALL", "BUY", "SELL"] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => setTxFilter(side)}
                className={`px-gutter-sm py-gutter-xs rounded-sm font-mono text-mono-sm cursor-pointer ${
                  txFilter === side
                    ? "bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {side}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
                <th className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Date</th>
                <th className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Asset</th>
                <th className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Type</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Qty</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Execution Price</th>
                <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Total Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {filteredTx.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-gutter-xl px-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    No transactions match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                <tr
                  key={tx.id}
                  className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                >
                  <td className="py-gutter-md px-gutter-lg font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                    {tx.date}
                  </td>
                  <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                    <span className="font-title text-title-md">{tx.symbol}</span>{" "}
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      · {tx.exchange}
                    </span>
                  </td>
                  <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                    <span
                      className={`font-label text-label-sm px-gutter-sm py-gutter-xs rounded-full ${
                        tx.type === "BUY"
                          ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
                          : "bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
                      }`}
                    >
                      {tx.type}
                    </span>
                  </td>
                  <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                    {tx.qty}
                  </td>
                  <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                    {formatCurrency(tx.executionPriceNative, tx.nativeCurrency)}
                  </td>
                  <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                    {formatCurrency(tx.qty * tx.executionPriceNative, tx.nativeCurrency)}
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
