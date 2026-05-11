import { useMe } from "@/hooks/use-me";

/**
 * Compact, locale-aware currency formatter. Uses Intl.NumberFormat so the
 * correct symbol (£/€/¥/$) and grouping render automatically for any
 * 3-letter ISO 4217 code stored on the org.
 *
 * Switches to "1.2K" / "3.4M" style for values ≥ 1,000 to keep KPI tiles
 * compact. Pass `{ compact: false }` to force full digits.
 */
export function formatMoney(
  amount: number,
  currency: string,
  options: { compact?: boolean } = {},
): string {
  const compact = options.compact ?? true;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      notation: compact && Math.abs(amount) >= 1000 ? "compact" : "standard",
      maximumFractionDigits: Math.abs(amount) >= 1000 && compact ? 1 : 0,
    }).format(amount);
  } catch {
    // Unsupported currency code — fall back to a raw display so the dashboard
    // never crashes on a typo. The Settings UI restricts the choice to known
    // codes so this branch is paranoia, not expected.
    return `${currency} ${amount.toFixed(0)}`;
  }
}

/** Subset of currencies we surface in the Settings dropdown. */
export const CURRENCY_OPTIONS: { code: string; label: string }[] = [
  { code: "USD", label: "US Dollar ($)" },
  { code: "GBP", label: "British Pound (£)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "AUD", label: "Australian Dollar (A$)" },
  { code: "CAD", label: "Canadian Dollar (C$)" },
  { code: "CHF", label: "Swiss Franc (CHF)" },
  { code: "JPY", label: "Japanese Yen (¥)" },
  { code: "SEK", label: "Swedish Krona (kr)" },
  { code: "NOK", label: "Norwegian Krone (kr)" },
  { code: "DKK", label: "Danish Krone (kr)" },
];

/** Hook: the active org's currency, with a USD fallback while /api/me is loading. */
export function useCurrency(): string {
  const { data } = useMe();
  return data?.currency ?? "USD";
}
