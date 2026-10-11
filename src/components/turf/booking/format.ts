import { dayIndex } from '@/turf-engine';

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A venue date (YYYY-MM-DD) in pieces for display. Read from the key itself,
 * so the phone's time zone never shifts the day.
 */
export const dateParts = (date: string) => ({
  weekday: WEEKDAY[dayIndex(date)] ?? '',
  day: Number(date.slice(8, 10)),
  month: MONTH[Number(date.slice(5, 7)) - 1] ?? '',
  year: date.slice(0, 4),
});

/** "2026-10-04" -> "Sun, 4 Oct". */
export const prettyDate = (date: string) => {
  const d = dateParts(date);
  return `${d.weekday}, ${d.day} ${d.month}`;
};

/** With the year, for a booking's own details: "Sun, 4 Oct 2026". */
export const fullDate = (date: string) => `${prettyDate(date)} ${dateParts(date).year}`;

/** Milliseconds left on a hold -> "04:05". Never below "00:00". */
export const countdown = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

/** 1 -> "1 hour", 2 -> "2 hours". */
export const hoursText = (hours: number) => `${hours} hour${hours === 1 ? '' : 's'}`;
