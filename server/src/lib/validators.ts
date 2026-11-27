import { z } from 'zod';

/**
 * An ISO 8601 date ("2026-11-27") or datetime ("2026-11-27T10:00:00Z", offsets allowed), returned as a Date.
 *
 * Deliberately NOT bare `z.coerce.date()`: that runs `new Date(input)` on anything, so `null`, `0`, `true` and `false`
 * all silently became 1970-01-01. Requiring a string in ISO format first rejects those.
 */
export const isoDateInput = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })], { error: 'Must be an ISO date (YYYY-MM-DD) or datetime' })
  .pipe(z.coerce.date());

/** ISO 4217-shaped currency code: exactly three letters, normalised to upper case (Intl.NumberFormat needs this shape). */
export const currencyCode = z
  .string()
  .regex(/^[A-Za-z]{3}$/, 'Must be a 3-letter currency code')
  .transform((s) => s.toUpperCase());
