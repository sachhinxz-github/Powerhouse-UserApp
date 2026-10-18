/**
 * Membership expiry, as staff set it in the admin app: "Jan 15, 2027", or
 * "N/A" when there is no plan. Keep in step with the admin app's
 * src/shared/format.ts, which writes and reads the same strings.
 */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Parses "Jan 15, 2027" (or an ISO "2027-01-15") to that local calendar day.
 * Parsed by hand rather than with `new Date(text)`: non-ISO date strings are
 * implementation-defined and Hermes, the engine on phones, does not promise
 * to read them. Null for "N/A", empty, or anything that is not a real date.
 */
export const parseExpiry = (text?: string | null): Date | null => {
  if (!text) return null;
  const value = text.trim();

  let year: number;
  let month: number;
  let day: number;

  const named = /^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (named) {
    month = MONTHS.indexOf(named[1].toLowerCase());
    day = Number(named[2]);
    year = Number(named[3]);
  } else if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]) - 1;
    day = Number(iso[3]);
  } else {
    return null;
  }

  if (month < 0) return null;
  const date = new Date(year, month, day);
  // Rejects "Feb 30" and the like, which Date would quietly roll into March.
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
  return date;
};

export type ExpiryStatus = 'none' | 'active' | 'expiring' | 'expired';

/** Days left counting the expiry day itself: 0 means it ends today. */
export const daysUntil = (text?: string | null, now: Date = new Date()): number | null => {
  const date = parseExpiry(text);
  if (!date) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((date.getTime() - today.getTime()) / 86_400_000);
};

/**
 * A plan "until Jan 15" still covers all of Jan 15, so it only expires the day
 * after. Within a week of the end it is `expiring`.
 */
export const expiryStatus = (text?: string | null, now: Date = new Date()): ExpiryStatus => {
  const days = daysUntil(text, now);
  if (days === null) return 'none';
  if (days < 0) return 'expired';
  if (days <= 7) return 'expiring';
  return 'active';
};

/** Badge copy and tone for a plan's status, shared by every membership card. */
export const expiryBadge = (
  status: ExpiryStatus,
): { label: string; tone: 'success' | 'warning' | 'danger' } | null => {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'success' };
    case 'expiring':
      return { label: 'Ending soon', tone: 'warning' };
    case 'expired':
      return { label: 'Expired', tone: 'danger' };
    default:
      return null;
  }
};

/** One line under the plan name, e.g. "Active until Jan 15, 2027". */
export const expiryLine = (text?: string | null, now: Date = new Date()): string | null => {
  const status = expiryStatus(text, now);
  if (status === 'none') return null;
  if (status === 'expired') return `Expired on ${text}. Renew at the front desk.`;
  const days = daysUntil(text, now)!;
  if (status === 'expiring') {
    return days === 0 ? `Ends today (${text})` : `Ends in ${days} day${days === 1 ? '' : 's'} (${text})`;
  }
  return `Active until ${text}`;
};
