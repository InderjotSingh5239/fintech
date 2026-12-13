import React, { useEffect, useState } from "react";
import type {
  CurrencyCode,
  Holding,
  MarketUniverseItem,
} from "../types/investment";
import { convertFromInr, formatCurrency, toInr } from "../utils/formatters";

interface RecordTradeModalProps {
  isOpen: boolean;
  initialSymbol?: string;
  onClose: () => void;
  universe: MarketUniverseItem[];
  holdings: Holding[];
  currency: CurrencyCode;
  fxRate: number;
  onSubmitTrade: (trade: {
    symbol: string;
    type: "BUY" | "SELL";
    qty: number;
    executionPriceNative: number;
  }) => void;
}

export const RecordTradeModal: React.FC<RecordTradeModalProps> = ({
  isOpen,
  initialSymbol,
  onClose,
  universe,
  holdings,
  currency,
  fxRate,
  onSubmitTrade,
}) => {
  const [symbol, setSymbol] = useState(initialSymbol || universe[0]?.symbol || "NVDA");
  const [type, setType] = useState<"BUY" | "SELL">("BUY");
  const [qtyStr, setQtyStr] = useState("5");
  const [priceStr, setPriceStr] = useState("");
  const [error, setError] = useState("");
  const wasOpenRef = React.useRef(false);

  const selectedAsset = universe.find((u) => u.symbol === symbol) ?? universe[0];
  const existingHolding = holdings.find((h) => h.symbol === symbol);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const target = initialSymbol || universe[0]?.symbol || "NVDA";
      setSymbol(target);
      const asset = universe.find((u) => u.symbol === target);
      if (asset) {
        setPriceStr(asset.ltpNative.toFixed(2));
      }
      setQtyStr("5");
      setType("BUY");
      setError("");
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialSymbol, universe]);

  const handleSymbolChange = (nextSym: string) => {
    setSymbol(nextSym);
    const asset = universe.find((u) => u.symbol === nextSym);
    if (asset) {
      setPriceStr(asset.ltpNative.toFixed(2));
    }
    setError("");
  };

  if (!isOpen || !selectedAsset) return null;

  const qty = Number(qtyStr);
  const executionPrice = Number(priceStr);
  const validNums = Number.isFinite(qty) && qty > 0 && Number.isFinite(executionPrice) && executionPrice > 0;
  const totalNative = validNums ? qty * executionPrice : 0;
  const totalDisplay = convertFromInr(
    toInr(totalNative, selectedAsset.nativeCurrency, fxRate),
    currency,
    fxRate
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validNums) {
      setError("Enter a valid positive quantity and execution price.");
      return;
    }
    if (type === "SELL") {
      const heldQty = existingHolding?.qty ?? 0;
      if (qty > heldQty + 1e-6) {
        setError(`Insufficient position. You currently hold ${heldQty.toFixed(2)} units of ${symbol}.`);
        return;
      }
    }
    onSubmitTrade({
      symbol,
      type,
      qty,
      executionPriceNative: executionPrice,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-trade-title"
    >
      <div className="w-full max-w-md rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl overflow-hidden">
        <div className="px-gutter-xl py-gutter-lg bg-light-surface-container dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
          <div>
            <h2
              id="record-trade-title"
              className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface"
            >
              Record Trade
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Update portfolio positions and transaction ledger
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-gutter-xl flex flex-col gap-gutter-lg">
          {/* BUY / SELL Segmented Control */}
          <div className="grid grid-cols-2 gap-gutter-xs p-gutter-xs rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(["BUY", "SELL"] as const).map((side) => {
              const active = type === side;
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => {
                    setType(side);
                    setError("");
                  }}
                  className={`py-gutter-sm rounded-sm font-label text-label-lg transition-colors duration-state-change cursor-pointer ${
                    active
                      ? side === "BUY"
                        ? "bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container"
                        : "bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {side}
                </button>
              );
            })}
          </div>

          {/* Asset Selector */}
          <div className="flex flex-col gap-gutter-xs">
            <label
              htmlFor="trade-asset"
              className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Instrument
            </label>
            <select
              id="trade-asset"
              value={symbol}
              onChange={(e) => handleSymbolChange(e.target.value)}
              className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
            >
              {universe.map((item) => (
                <option key={item.symbol} value={item.symbol}>
                  {item.symbol} — {item.name} ({item.exchange})
                </option>
              ))}
            </select>
            <div className="flex items-center justify-between text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span>
                Current LTP:{" "}
                <strong className="font-mono tabular-nums text-light-on-surface dark:text-dark-on-surface">
                  {formatCurrency(selectedAsset.ltpNative, selectedAsset.nativeCurrency)}
                </strong>
              </span>
              <span>
                Held:{" "}
                <strong className="font-mono tabular-nums text-light-on-surface dark:text-dark-on-surface">
                  {existingHolding ? existingHolding.qty.toFixed(2).replace(/\.00$/, "") : "0"}
                </strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="trade-qty"
                  className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Quantity
                </label>
                {type === "SELL" && existingHolding && existingHolding.qty > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setQtyStr(String(existingHolding.qty));
                      setError("");
                    }}
                    className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                  >
                    Max
                  </button>
                )}
              </div>
              <input
                id="trade-qty"
                type="number"
                step="any"
                min="0.0001"
                value={qtyStr}
                onChange={(e) => {
                  setQtyStr(e.target.value);
                  setError("");
                }}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label
                htmlFor="trade-price"
                className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Execution Price ({selectedAsset.nativeCurrency})
              </label>
              <input
                id="trade-price"
                type="number"
                step="any"
                min="0.01"
                value={priceStr}
                onChange={(e) => {
                  setPriceStr(e.target.value);
                  setError("");
                }}
                className="px-gutter-md py-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface tabular-nums focus:outline-none focus:border-light-primary dark:focus:border-dark-primary"
              />
            </div>
          </div>

          {/* Order Summary */}
          <div className="p-gutter-md rounded bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Estimated Value ({currency})
            </span>
            <span className="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {formatCurrency(totalDisplay, currency)}
            </span>
          </div>

          {error && (
            <p className="font-body text-body-sm text-light-error dark:text-dark-error" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-gutter-md pt-gutter-xs">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-lg py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-gutter-lg py-gutter-sm rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 cursor-pointer"
            >
              Confirm {type}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
