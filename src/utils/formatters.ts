import type { CurrencyCode } from "../types/investment.ts";

export const DEFAULT_FX_RATE = 84.1778;

export function toInr(amount: number, nativeCurrency: CurrencyCode, fxRate: number): number {
  return nativeCurrency === "USD" ? amount * fxRate : amount;
}

export function convertFromInr(amountInr: number, targetCurrency: CurrencyCode, fxRate: number): number {
  return targetCurrency === "USD" ? amountInr / fxRate : amountInr;
}

export function formatCurrency(
  amount: number,
  currency: CurrencyCode,
  options?: { signed?: boolean; decimals?: number }
): string {
  const decimals = options?.decimals ?? 2;
  const absVal = Math.abs(amount);
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const symbol = currency === "INR" ? "₹" : "$";
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absVal);

  if (options?.signed) {
    const sign = amount >= 0 ? "+" : "-";
    return `${sign}${symbol}${formatted}`;
  }
  return amount < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatPct(value: number, signed = true): string {
  const abs = Math.abs(value).toFixed(2);
  if (!signed) return `${abs}%`;
  return `${value >= 0 ? "+" : "-"}${abs}%`;
}

export function formatIndexValue(value: number): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}
