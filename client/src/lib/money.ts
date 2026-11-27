// Money is integer minor units (cents) everywhere except at the input/display edge handled here.

export function formatMoney(cents: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/**
 * Parses user input like "12", "12.5" or "1,234.56" into integer cents WITHOUT going through floats
 * (0.1 + 0.2 style errors). Returns null for anything invalid, non-positive, or with > 2 decimals.
 */
export function parseAmountToCents(input: string): number | null {
  const s = input.trim().replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
  return cents > 0 && Number.isSafeInteger(cents) ? cents : null;
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(/\.00$/, '');
}

/** Dates are stored as UTC midnight, so format in UTC to avoid showing the previous day in negative offsets. */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const toDateInput = (iso: string) => iso.slice(0, 10);
