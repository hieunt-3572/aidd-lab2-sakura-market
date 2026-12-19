const yen = new Intl.NumberFormat("ja-JP");

export function formatYen(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return `${yen.format(Number(value))}円`;
}

export function formatQty(value: number | string | null | undefined, unit = "kg"): string {
  if (value === null || value === undefined || value === "") return "—";
  return `${Number(value).toLocaleString("ja-JP", { maximumFractionDigits: 1 })}${unit}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" });
}

export function formatRate(rate: number | string): string {
  return `${(Number(rate) * 100).toFixed(2)}%`;
}

export function todayInTokyo(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
}

export function formatTaxFactor(factor: number | string): string {
  return `${Math.round(Number(factor) * 100)}/100`;
}
