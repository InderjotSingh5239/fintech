import React, { useMemo, useState } from "react";
import type {
  AssetClass,
  CurrencyCode,
  Exchange,
  Holding,
  MarketUniverseItem,
  Transaction,
} from "../types/investment";
import { convertFromInr, formatCurrency, formatPct, toInr } from "../utils/formatters";
import type { PortfolioMetrics } from "../utils/portfolioMath";

interface PortfolioViewProps {
  holdings: Holding[];
  transactions: Transaction[];
  universe: MarketUniverseItem[];
  metrics: PortfolioMetrics;
  currency: CurrencyCode;
  fxRate: number;
  onInspectAsset: (symbol: string) => void;
  onQuickTrade: (symbol: string) => void;
  onUpsertHolding: (holding: {
    symbol: string;
    name?: string;
    exchange?: Exchange;
    assetClass?: AssetClass;
    sector?: string;
    nativeCurrency?: CurrencyCode;
    qty: number;
    avgCostNative: number;
  }) => Promise<void>;
  onDeleteHolding: (symbol: string) => Promise<void>;
}

type FilterTab = "ALL" | AssetClass;
type SortKey = "value" | "pnl" | "change" | "weight";

export const PortfolioView: React.FC<PortfolioViewProps> = ({
  holdings,
  transactions,
  universe,
  metrics,
  currency,
  fxRate,
  onInspectAsset,
  onQuickTrade,
  onUpsertHolding,
  onDeleteHolding,
}) => {
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("value");
  const [txFilter, setTxFilter] = useState<"ALL" | "BUY" | "SELL">("ALL");

  // Add Holding drawer/panel state
  const [addOpen, setAddOpen] = useState(false);
  const [newSymbol, setNewSymbol] = useState(universe[0]?.symbol || "NVDA");
  const [newQty, setNewQty] = useState("10");
  const [newAvgCost, setNewAvgCost] = useState("125.00");
  const [busySymbol, setBusySymbol] = useState<string | null>(null);
  const [editingSymbol, setEditingSymbol] = useState<string | null>(null);
  const [editQty, setEditQty] = useState("");
  const [editAvgCost, setEditAvgCost] = useState("");
  const [formError, setFormError] = useState("");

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
        return { ...h, valueInr, costInr, pnlInr, pnlPct, weightPct };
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

  const handleAddHoldingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const sym = newSymbol.trim().toUpperCase();
    const qty = Number(newQty);
    const avgCost = Number(newAvgCost);
    if (!sym || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(avgCost) || avgCost <= 0) {
      setFormError("Provide a valid ticker, positive quantity, and positive purchase price.");
      return;
    }
    const meta = universe.find((u) => u.symbol === sym);
    setBusySymbol(sym);
    try {
      await onUpsertHolding({
        symbol: sym,
        name: meta?.name,
        exchange: meta?.exchange,
        assetClass: meta?.assetClass,
        sector: meta?.sector,
        nativeCurrency: meta?.nativeCurrency,
        qty,
        avgCostNative: avgCost,
      });
      setAddOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save holding.");
    } finally {
      setBusySymbol(null);
    }
  };

  const handleSaveEdit = async (h: Holding) => {
    const qty = Number(editQty);
    const avgCost = Number(editAvgCost);
    if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(avgCost) || avgCost <= 0) {
      setFormError("Quantity must be >= 0 and average cost must be positive.");
      return;
    }
    setFormError("");
    setBusySymbol(h.symbol);
    try {
      if (qty === 0) {
        await onDeleteHolding(h.symbol);
      } else {
        await onUpsertHolding({
          symbol: h.symbol,
          name: h.name,
          exchange: h.exchange,
          assetClass: h.assetClass,
          sector: h.sector,
          nativeCurrency: h.nativeCurrency,
          qty,
          avgCostNative: avgCost,
        });
      }
      setEditingSymbol(null);
    } finally {
      setBusySymbol(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Portfolio Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <article className="fs-card p-4">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Current Value
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1">
            {formatCurrency(convertFromInr(metrics.totalValueInr, currency, fxRate), currency)}
          </p>
        </article>
        <article className="fs-card p-4">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Invested Capital
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1">
            {formatCurrency(convertFromInr(metrics.investedCapitalInr, currency, fxRate), currency)}
          </p>
        </article>
        <article className="fs-card p-4">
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
            {formatCurrency(convertFromInr(metrics.totalReturnsInr, currency, fxRate), currency, { signed: true })}{" "}
            <span className="font-mono text-mono-sm">({formatPct(metrics.totalReturnsPct)})</span>
          </p>
        </article>
        <article className="fs-card p-4">
          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Currency Allocation
          </p>
          <p className="font-headline text-headline-md tabular-nums mt-1">
            {metrics.inrExposurePct.toFixed(1)}% INR · {metrics.usdExposurePct.toFixed(1)}% USD
          </p>
        </article>
      </section>

      {/* Asset Allocation Bar */}
      <section className="fs-card p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            Asset Class Allocation
          </h2>
          <button
            type="button"
            onClick={() => {
              const first = universe[0];
              if (first) {
                setNewSymbol(first.symbol);
                setNewAvgCost(first.ltpNative.toFixed(2));
              }
              setFormError("");
              setAddOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              {addOpen ? "close" : "add_circle"}
            </span>
            <span>{addOpen ? "Close Form" : "Add / Edit Holding"}</span>
          </button>
        </div>

        <div className="w-full h-3 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden flex">
          {metrics.allocation
            .filter((a) => a.pct > 0)
            .map((a) => (
              <div
                key={a.assetClass}
                title={`${a.label}: ${a.pct.toFixed(1)}%`}
                style={{ width: `${a.pct}%`, backgroundColor: a.colorHex }}
                className="h-full"
              />
            ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {metrics.allocation.map((a) => (
            <span key={a.assetClass} className="inline-flex items-center gap-1.5 font-mono text-mono-sm">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: a.colorHex }} />
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">{a.label}:</span>
              <span>{a.pct.toFixed(1)}%</span>
            </span>
          ))}
        </div>

        {/* Direct Add/Update Holding Panel */}
        {addOpen && (
          <form
            onSubmit={handleAddHoldingSubmit}
            className="mt-2 p-4 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Ticker Symbol
              </label>
              <input
                list="portfolio-universe-symbols"
                value={newSymbol}
                onChange={(e) => {
                  const sym = e.target.value.toUpperCase();
                  setNewSymbol(sym);
                  const found = universe.find((u) => u.symbol === sym);
                  if (found) setNewAvgCost(found.ltpNative.toFixed(2));
                }}
                placeholder="NVDA or RELIANCE"
                className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/10 font-mono text-mono-sm"
              />
              <datalist id="portfolio-universe-symbols">
                {universe.map((u) => (
                  <option key={u.symbol} value={u.symbol}>
                    {u.name} ({u.exchange})
                  </option>
                ))}
              </datalist>
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Quantity
              </label>
              <input
                type="number"
                step="any"
                min="0.0001"
                value={newQty}
                onChange={(e) => setNewQty(e.target.value)}
                className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/10 font-mono text-mono-sm tabular-nums"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Purchase Price (Native)
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={newAvgCost}
                onChange={(e) => setNewAvgCost(e.target.value)}
                className="px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/10 font-mono text-mono-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={busySymbol !== null}
              className="px-4 py-2 rounded-lg bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {busySymbol ? "Saving..." : "Save Position"}
            </button>
            {formError && (
              <p className="sm:col-span-4 font-body text-body-sm text-light-error dark:text-dark-error" role="alert">
                {formError}
              </p>
            )}
          </form>
        )}
      </section>

      {/* Holdings Filter Toolbar + Table */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10 overflow-x-auto">
            {filterOptions.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-md font-label text-label-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="search"
              placeholder="Filter holdings..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter holdings"
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/10 font-body text-body-md focus:outline-none focus:border-light-primary dark:focus:border-dark-primary w-48"
            />
            <select
              aria-label="Sort holdings"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="px-3 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-white/10 font-label text-label-md focus:outline-none"
            >
              <option value="value">Sort: Market Value</option>
              <option value="pnl">Sort: Unrealized P&amp;L</option>
              <option value="change">Sort: 24h Change</option>
              <option value="weight">Sort: Weight %</option>
            </select>
          </div>
        </div>

        <div className="fs-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-white/10">
                <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Instrument</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Qty</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Avg Cost</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">LTP</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">24h</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Value ({currency})</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Return</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Weight</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-white/10">
              {enrichedHoldings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 px-4 text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    No holdings match the active filter. Use &ldquo;Add / Edit Holding&rdquo; or &ldquo;Record Trade&rdquo; to add positions.
                  </td>
                </tr>
              ) : (
                enrichedHoldings.map((h) => {
                  const isEditing = editingSymbol === h.symbol;
                  return (
                    <tr key={h.symbol} className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectAsset(h.symbol)}
                          className="text-left hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                        >
                          <p className="font-title text-title-md">{h.symbol}</p>
                          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {h.name} · {h.exchange}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={editQty}
                            onChange={(e) => setEditQty(e.target.value)}
                            className="w-20 px-2 py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-dark-primary text-right font-mono text-mono-sm"
                          />
                        ) : Number.isInteger(h.qty) ? (
                          h.qty
                        ) : (
                          h.qty.toFixed(2)
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={editAvgCost}
                            onChange={(e) => setEditAvgCost(e.target.value)}
                            className="w-24 px-2 py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-dark-primary text-right font-mono text-mono-sm"
                          />
                        ) : (
                          formatCurrency(h.avgCostNative, h.nativeCurrency)
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {formatCurrency(h.ltpNative, h.nativeCurrency)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                          h.change24hPct >= 0
                            ? "text-light-secondary dark:text-dark-secondary"
                            : "text-light-error dark:text-dark-error"
                        }`}
                      >
                        {formatPct(h.change24hPct)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {formatCurrency(convertFromInr(h.valueInr, currency, fxRate), currency)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                          h.pnlInr >= 0
                            ? "text-light-secondary dark:text-dark-secondary"
                            : "text-light-error dark:text-dark-error"
                        }`}
                      >
                        {formatCurrency(convertFromInr(h.pnlInr, currency, fxRate), currency, { signed: true })}{" "}
                        ({formatPct(h.pnlPct)})
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                        {h.weightPct.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                disabled={busySymbol === h.symbol}
                                onClick={() => handleSaveEdit(h)}
                                className="px-2 py-1 rounded bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary font-label text-label-sm cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSymbol(null)}
                                className="px-2 py-1 rounded border border-light-outline-variant dark:border-white/10 font-label text-label-sm cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onQuickTrade(h.symbol)}
                                className="px-2.5 py-1 rounded bg-light-primary/10 dark:bg-dark-primary/15 border border-dark-primary/30 font-label text-label-sm text-light-primary dark:text-dark-primary cursor-pointer"
                              >
                                Trade
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSymbol(h.symbol);
                                  setEditQty(String(h.qty));
                                  setEditAvgCost(String(h.avgCostNative));
                                }}
                                aria-label={`Edit ${h.symbol}`}
                                className="px-2 py-1 rounded border border-light-outline-variant dark:border-white/10 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={busySymbol === h.symbol}
                                onClick={() => onDeleteHolding(h.symbol)}
                                aria-label={`Delete ${h.symbol}`}
                                className="px-2 py-1 rounded border border-light-outline-variant dark:border-white/10 font-label text-label-sm text-light-error dark:text-dark-error hover:bg-dark-error/10 cursor-pointer"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Complete Transaction Ledger */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Transaction Ledger ({filteredTx.length})
          </h2>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
            {(["ALL", "BUY", "SELL"] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => setTxFilter(side)}
                className={`px-3 py-1 rounded-md font-mono text-mono-sm cursor-pointer ${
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

        <div className="fs-card overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-white/10">
                <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Date</th>
                <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Asset</th>
                <th className="py-3 px-4 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Type</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Qty</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Execution Price</th>
                <th className="py-3 px-4 text-right font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Total Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-white/10">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    No transactions match the selected filter.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container">
                    <td className="py-3 px-4 font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {tx.date}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-title text-title-md">{tx.symbol}</span>{" "}
                      <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        · {tx.exchange}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`font-mono text-[11px] px-2 py-0.5 rounded-full ${
                          tx.type === "BUY"
                            ? "bg-light-secondary-container dark:bg-dark-secondary/15 text-light-on-secondary-container dark:text-dark-secondary"
                            : "bg-light-error-container dark:bg-dark-error/15 text-light-on-error-container dark:text-dark-error"
                        }`}
                      >
                        {tx.type}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums">{tx.qty}</td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums">
                      {formatCurrency(tx.executionPriceNative, tx.nativeCurrency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-mono-sm tabular-nums">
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
