// Euro formatting for the cost view (German style: "18.450 €", "22,50 €").

const whole = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const euro = (value: number) => whole.format(Math.round(value));
export const euroCents = (value: number) => cents.format(value);

/** "−360 €", "+120 €", "0 €" */
export function signedEuro(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) return euro(0);
  return (rounded > 0 ? "+" : "−") + euro(Math.abs(rounded));
}

/** Plain amount for an input field: 2900 -> "2.900", 2900.5 -> "2.900,5". */
export const amountText = (value: number) => value.toLocaleString("de-DE", { maximumFractionDigits: 2 });

/** Reads "2.900", "2900,50", "2900.5 €"; "" -> null (no amount), invalid -> undefined. */
export function parseAmount(text: string): number | null | undefined {
  let t = text.replace(/[\s€]/g, "");
  if (t === "") return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const value = Number(t);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}
