import React, { useMemo, useState } from "react";
import type { AlertRule, MarketUniverseItem, WatchlistItem } from "../types/investment";
import { formatCurrency, formatPct } from "../utils/formatters";

interface WatchlistViewProps {
  watchlist: WatchlistItem[];
  universe: MarketUniverseItem[];
  alerts: AlertRule[];
  onAddSymbol: (item: MarketUniverseItem) => void;
  onRemoveSymbol: (symbol: string) => void;
  onUpdateTarget: (symbol: string, targetPrice: number) => void;
  onAddAlert: (alert: Omit<AlertRule, "id" | "timestamp" | "triggered">) => void;
  onDeleteAlert: (id: string) => void;
  onInspectAsset: (symbol: string) => void;
  onQuickTrade: (symbol: string) => void;
}

export const WatchlistView: React.FC<WatchlistViewProps> = ({
  watchlist,
  universe,
  alerts,
  onAddSymbol,
  onRemoveSymbol,
  onUpdateTarget,
  onAddAlert,
  onDeleteAlert,
  onInspectAsset,
  onQuickTrade,
}) => {
  const [selectedToAdd, setSelectedToAdd] = useState("");
  const [editingSymbol, setEditingSymbol] = useState<string | null>(null);
  const [targetInput, setTargetInput] = useState("");

  const [alertSymbol, setAlertSymbol] = useState(universe[0]?.symbol ?? "NVDA");
  const [alertDirection, setAlertDirection] = useState<"above" | "below">("above");
  const [alertPrice, setAlertPrice] = useState("145.00");

  const availableToAdd = useMemo(() => {
    const existing = new Set(watchlist.map((w) => w.symbol));
    return universe.filter((u) => !existing.has(u.symbol));
  }, [watchlist, universe]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = selectedToAdd || availableToAdd[0]?.symbol;
    const item = universe.find((u) => u.symbol === sym);
    if (item) {
      onAddSymbol(item);
      setSelectedToAdd("");
    }
  };

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const asset = universe.find((u) => u.symbol === alertSymbol);
    const val = Number(alertPrice);
    if (!asset || !Number.isFinite(val) || val <= 0) return;

    onAddAlert({
      symbol: asset.symbol,
      conditionType: alertDirection,
      targetPrice: val,
      condition: `Price crosses ${alertDirection} ${formatCurrency(val, asset.nativeCurrency)}`,
      active: true,
    });
  };

  return (
    <div className="flex flex-col gap-gutter-xl">
      {/* Add Ticker Toolbar */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Tracked Instruments ({watchlist.length})
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Monitor NSE &amp; NASDAQ prices and configure price target alerts
          </p>
        </div>

        <form onSubmit={handleAdd} className="flex items-center gap-gutter-sm flex-wrap">
          <select
            aria-label="Select ticker to add to watchlist"
            value={selectedToAdd || availableToAdd[0]?.symbol || ""}
            onChange={(e) => setSelectedToAdd(e.target.value)}
            disabled={availableToAdd.length === 0}
            className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none"
          >
            {availableToAdd.length === 0 ? (
              <option value="">All instruments tracked</option>
            ) : (
              availableToAdd.map((item) => (
                <option key={item.symbol} value={item.symbol}>
                  {item.symbol} — {item.name} ({item.exchange})
                </option>
              ))
            )}
          </select>
          <button
            type="submit"
            disabled={availableToAdd.length === 0}
            className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Add to Watchlist
          </button>
        </form>
      </section>

      {/* Watchlist Table */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
              <th className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Instrument</th>
              <th className="py-gutter-md px-gutter-lg font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Sector</th>
              <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">LTP</th>
              <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">24h</th>
              <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Target Price</th>
              <th className="py-gutter-md px-gutter-lg text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {watchlist.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="py-gutter-xl px-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Your watchlist is empty. Select an instrument above to start tracking.
                </td>
              </tr>
            ) : (
              watchlist.map((w) => {
                const isEditing = editingSymbol === w.symbol;
                return (
                  <tr
                    key={w.symbol}
                    className="hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors"
                  >
                    <td className="py-gutter-md px-gutter-lg whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectAsset(w.symbol)}
                        className="text-left hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                      >
                        <p className="font-title text-title-md">{w.symbol}</p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {w.name} · {w.exchange}
                        </p>
                      </button>
                    </td>
                    <td className="py-gutter-md px-gutter-lg font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                      {w.sector}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap">
                      {formatCurrency(w.ltpNative, w.nativeCurrency)}
                    </td>
                    <td
                      className={`py-gutter-md px-gutter-lg text-right font-mono text-mono-sm tabular-nums whitespace-nowrap ${
                        w.change24hPct >= 0
                          ? "text-light-secondary dark:text-dark-secondary"
                          : "text-light-error dark:text-dark-error"
                      }`}
                    >
                      {formatPct(w.change24hPct)}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-gutter-xs">
                          <input
                            type="number"
                            step="any"
                            value={targetInput}
                            onChange={(e) => setTargetInput(e.target.value)}
                            className="w-24 px-2 py-1 rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-primary dark:border-dark-primary font-mono text-mono-sm tabular-nums text-right"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const val = Number(targetInput);
                              if (Number.isFinite(val) && val > 0) {
                                onUpdateTarget(w.symbol, val);
                              }
                              setEditingSymbol(null);
                            }}
                            className="font-label text-label-sm text-light-secondary dark:text-dark-secondary cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSymbol(w.symbol);
                            setTargetInput(
                              String(w.targetPriceNative ?? (w.ltpNative * 1.08).toFixed(2))
                            );
                          }}
                          className="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                        >
                          {w.targetPriceNative
                            ? formatCurrency(w.targetPriceNative, w.nativeCurrency)
                            : "Set target"}
                        </button>
                      )}
                    </td>
                    <td className="py-gutter-md px-gutter-lg text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-gutter-sm">
                        <button
                          type="button"
                          onClick={() => onInspectAsset(w.symbol)}
                          className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary cursor-pointer"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickTrade(w.symbol)}
                          className="px-gutter-sm py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 cursor-pointer"
                        >
                          Trade
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveSymbol(w.symbol)}
                          className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-error dark:text-dark-error hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </section>

      {/* Price Alerts Manager */}
      <section className="bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Price Alerts ({alerts.length})
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Create conditional price triggers evaluated against market feed updates
            </p>
          </div>

          <form onSubmit={handleCreateAlert} className="flex flex-wrap items-center gap-gutter-sm">
            <select
              aria-label="Alert instrument"
              value={alertSymbol}
              onChange={(e) => {
                const sym = e.target.value;
                setAlertSymbol(sym);
                const found = universe.find((u) => u.symbol === sym);
                if (found) setAlertPrice((found.ltpNative * 1.05).toFixed(2));
              }}
              className="px-gutter-md py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
            >
              {universe.map((u) => (
                <option key={u.symbol} value={u.symbol}>
                  {u.symbol} ({u.nativeCurrency})
                </option>
              ))}
            </select>
            <select
              aria-label="Alert condition"
              value={alertDirection}
              onChange={(e) => setAlertDirection(e.target.value as "above" | "below")}
              className="px-gutter-md py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
            >
              <option value="above">Crosses Above</option>
              <option value="below">Drops Below</option>
            </select>
            <input
              type="number"
              step="any"
              min="0.01"
              value={alertPrice}
              onChange={(e) => setAlertPrice(e.target.value)}
              aria-label="Alert target price"
              className="w-28 px-gutter-md py-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm tabular-nums"
            />
            <button
              type="submit"
              className="px-gutter-md py-gutter-xs rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 cursor-pointer"
            >
              Create Alert
            </button>
          </form>
        </div>

        <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
          {alerts.length === 0 ? (
            <p className="py-gutter-md font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No active price alerts configured.
            </p>
          ) : (
            alerts.map((al) => (
              <div
                key={al.id}
                className="py-gutter-md flex items-center justify-between gap-gutter-md flex-wrap"
              >
                <div className="flex items-center gap-gutter-md">
                  <button
                    type="button"
                    onClick={() => onInspectAsset(al.symbol)}
                    className="font-title text-title-md text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                  >
                    {al.symbol}
                  </button>
                  <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    {al.condition}
                  </span>
                </div>
                <div className="flex items-center gap-gutter-md">
                  <span
                    className={`font-mono text-mono-sm ${
                      al.triggered
                        ? "text-light-tertiary dark:text-dark-tertiary"
                        : "text-light-secondary dark:text-dark-secondary"
                    }`}
                  >
                    {al.triggered ? `Triggered · ${al.timestamp}` : al.timestamp}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteAlert(al.id)}
                    className="font-label text-label-sm text-light-error dark:text-dark-error hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
