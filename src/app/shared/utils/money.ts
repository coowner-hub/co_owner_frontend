/** The API sends money as decimal strings ("20000.00"); these turn them into numbers and display text. */

export function toAmount(value: string | number | null | undefined): number {
  const amount = typeof value === 'number' ? value : Number.parseFloat(value ?? '');
  return Number.isFinite(amount) ? amount : 0;
}

/** "₹20,000" (paise shown only when there are any: "₹1,234.50"). */
export function formatMoney(value: string | number | null | undefined, currency = 'INR'): string {
  const amount = toAmount(value);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    // Unknown currency code: fall back to the number with the code.
    return `${currency} ${amount.toLocaleString('en-IN')}`;
  }
}
