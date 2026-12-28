import { formatNumber } from "@earendil-works/pi-roam/v1";

export function formatShare(share: number): string {
  return formatNumber(share, { style: "percent", maximumFractionDigits: 0 });
}

export function formatTokens(tokens: number): string {
  return formatNumber(tokens, {
    notation: "compact",
    maximumFractionDigits: tokens < 100_000 ? 1 : 0,
  });
}

export function formatCost(dollars: number): string {
  return formatNumber(dollars, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: dollars > 0 && dollars < 0.1 ? 5 : 2,
  });
}
