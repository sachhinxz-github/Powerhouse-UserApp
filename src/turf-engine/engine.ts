import {
  CELL_MINUTES,
  DAY_MINUTES,
  IST_OFFSET_MINUTES,
  MAX_MEMBER_CELLS,
  WEEKDAYS,
  type BookingOffer,
  type Cell,
  type CellState,
  type DayLedger,
  type DisplayStatus,
  type PriceLine,
  type PricingRule,
  type Quote,
  type Slot,
  type SlotState,
  type TurfBooking,
  type TurfContext,
  type TurfSettings,
  type Weekday,
} from './types';

// ---- Time -------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0');

/** "06:00", "6:30" or "24:00" -> minutes from midnight. -1 when unreadable. */
export const toMinutes = (time: string | undefined | null): number => {
  const match = /^(\d{1,2}):(\d{2})$/.exec((time ?? '').trim());
  if (!match) return -1;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 24 || m > 59 || (h === 24 && m !== 0)) return -1;
  return h * 60 + m;
};

/** 570 -> "09:30". */
export const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
/** "6:30" -> "06:30"; unreadable input is returned unchanged. */
export const normalizeTime = (time: string) => (toMinutes(time) < 0 ? time : hhmm(toMinutes(time)));
/** 570 -> "0930", the key of a cell inside a day ledger. */
export const cellKey = (minutes: number) => `${pad(Math.floor(minutes / 60))}${pad(minutes % 60)}`;
export const keyToMinutes = (key: string) => Number(key.slice(0, 2)) * 60 + Number(key.slice(2, 4));

/** 570 -> "9:30 AM"; 1440 -> "12:00 AM". */
export const clock = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(minutes % 60)} ${h >= 12 ? 'PM' : 'AM'}`;
};
export const rangeLabel = (startMin: number, endMin: number) => `${clock(startMin)} - ${clock(endMin)}`;
export const durationLabel = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : minutes % 60 === 0 ? `${minutes / 60} hr` : `${(minutes / 60).toFixed(1)} hr`;

const utcMidnight = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const dateOf = (utcMs: number) => {
  const d = new Date(utcMs);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

/** Today's date and the minutes since midnight at the venue, whatever the device time zone. */
export const istNow = (nowMs: number) => {
  const shifted = new Date(nowMs + IST_OFFSET_MINUTES * 60_000);
  return { date: dateOf(shifted.getTime()), minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes() };
};
/** Epoch ms of a venue-local date and minute. */
export const startAtMs = (date: string, minutes: number) => utcMidnight(date) + (minutes - IST_OFFSET_MINUTES) * 60_000;
export const addDays = (date: string, days: number) => dateOf(utcMidnight(date) + days * 86_400_000);
/** 0 = Sunday ... 6 = Saturday. */
export const dayIndex = (date: string) => new Date(utcMidnight(date)).getUTCDay();
export const weekdayOf = (date: string): Weekday => WEEKDAYS[(dayIndex(date) + 6) % 7];
export const isDateKey = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && dateOf(utcMidnight(text)) === text;

/** The dates members may book: today and the days ahead. */
export const bookableDates = (advanceDays: number, nowMs: number) => {
  const today = istNow(nowMs).date;
  return Array.from({ length: Math.max(1, Math.floor(advanceDays)) }, (_, i) => addDays(today, i));
};

// ---- Operating hours ----------------------------------------------------------

export interface DayOpening {
  open: boolean;
  fromMin: number;
  toMin: number;
  /** Why it is closed, or the note on a special date. */
  reason?: string;
  /** A special date overrides the weekly hours. */
  special?: boolean;
}

const CLOSED = { open: false, fromMin: 0, toMin: 0 };

/** Opening hours for one date: turf status, then a special date, then the weekly hours. */
export const hoursFor = (ctx: Pick<TurfContext, 'settings' | 'hours' | 'specials'>, date: string): DayOpening => {
  if (ctx.settings.status === 'closed') {
    return { ...CLOSED, reason: ctx.settings.closedReason?.trim() || 'Turf currently unavailable.' };
  }
  const special = ctx.specials.find(s => s.date === date);
  const day = special ?? ctx.hours.week?.[weekdayOf(date)];
  if (!day || !day.open) {
    return { ...CLOSED, special: !!special, reason: special ? special.reason?.trim() || 'Turf unavailable on this date.' : 'Closed on this day.' };
  }
  const fromMin = toMinutes(day.from);
  let toMin = toMinutes(day.to);
  if (fromMin < 0 || toMin < 0) return { ...CLOSED, reason: 'Opening hours are not set.' };
  // "6 AM - 12 AM": a closing time at or before the opening time means midnight.
  if (toMin <= fromMin) toMin = DAY_MINUTES;
  return { open: true, fromMin, toMin, special: !!special, reason: special?.reason?.trim() || undefined };
};

// ---- Cells, ranges and conflicts ----------------------------------------------

export const isAligned = (minutes: number) => Number.isInteger(minutes) && minutes % CELL_MINUTES === 0;

/** The cell keys covering [startMin, endMin). */
export const cellsFor = (startMin: number, endMin: number) => {
  const keys: string[] = [];
  for (let t = startMin; t < endMin; t += CELL_MINUTES) keys.push(cellKey(t));
  return keys;
};

/** The one overlap test used everywhere: two ranges overlap when each starts before the other ends. */
export const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd && aEnd > bStart;

/** A held cell stops counting once its hold has expired; booked and blocked cells always count. */
export const isLive = (cell: Cell, nowMs: number) => cell.s !== 'held' || (cell.x ?? 0) > nowMs;

export interface Occupied {
  startMin: number;
  endMin: number;
  state: CellState;
  bookingId: string;
  userId: string;
  expiresAt?: number;
}

/** The ledger as time ranges, one per booking, ignoring expired holds. */
export const occupiedRanges = (ledger: DayLedger | null | undefined, nowMs: number): Occupied[] => {
  const live = Object.entries(ledger?.cells ?? {})
    .filter(([, cell]) => !!cell && isLive(cell, nowMs))
    .map(([key, cell]) => ({ t: keyToMinutes(key), cell }))
    .sort((a, b) => a.t - b.t);
  const ranges: Occupied[] = [];
  for (const { t, cell } of live) {
    const last = ranges[ranges.length - 1];
    if (last && last.bookingId === cell.b && last.state === cell.s && last.endMin === t) last.endMin = t + CELL_MINUTES;
    else ranges.push({ startMin: t, endMin: t + CELL_MINUTES, state: cell.s, bookingId: cell.b, userId: cell.u, expiresAt: cell.x });
  }
  return ranges;
};

/** Everything that truly overlaps [startMin, endMin), fixed slot or custom range alike. */
export const conflicts = (
  ledger: DayLedger | null | undefined,
  startMin: number,
  endMin: number,
  nowMs: number,
  ignoreBookingId?: string,
) => occupiedRanges(ledger, nowMs).filter(o => o.bookingId !== ignoreBookingId && overlaps(startMin, endMin, o.startMin, o.endMin));

/** How a range looks to one member. */
export const rangeState = (
  ledger: DayLedger | null | undefined,
  startMin: number,
  endMin: number,
  userId: string,
  nowMs: number,
): Exclude<SlotState, 'past'> => {
  const hits = conflicts(ledger, startMin, endMin, nowMs);
  if (!hits.length) return 'available';
  if (hits.some(h => h.state === 'blocked')) return 'blocked';
  if (hits.every(h => h.userId === userId)) return 'mine';
  return hits.some(h => h.state === 'booked') ? 'booked' : 'held';
};

export type RangeProblem = 'misaligned' | 'taken' | 'closed' | 'outside-hours' | 'too-short' | 'too-long' | 'past' | 'too-far';

export interface RangeCheck {
  ok: boolean;
  code?: RangeProblem;
  message?: string;
  /** Staff only: allowed, but worth a second look (outside opening hours, for example). */
  warning?: string;
}

/**
 * Can [startMin, endMin) on `date` be booked right now? Conflicts, and a date
 * or times that do not exist, are always fatal. Members must also be inside
 * opening hours, the booking rules and the advance window; staff may override
 * those (walk-ins, private events) and get a warning instead.
 */
export const checkRange = (
  ctx: Pick<TurfContext, 'settings' | 'hours' | 'specials'>,
  ledger: DayLedger | null | undefined,
  range: { date: string; startMin: number; endMin: number },
  nowMs: number,
  options: { staff?: boolean; ignoreBookingId?: string } = {},
): RangeCheck => {
  const fail = (code: RangeProblem, message: string): RangeCheck => ({ ok: false, code, message });
  const { date, startMin, endMin } = range;
  // "2026-02-30" or "2026-3-2" would otherwise be booked into a ledger of its own.
  if (!isDateKey(date)) return fail('closed', 'That date is not valid.');
  if (!isAligned(startMin) || !isAligned(endMin) || startMin < 0 || endMin > DAY_MINUTES || endMin <= startMin) {
    return fail('misaligned', 'Times must be on the hour or half hour.');
  }
  const hits = conflicts(ledger, startMin, endMin, nowMs, options.ignoreBookingId);
  if (hits.length) {
    return fail('taken', hits.some(h => h.state === 'blocked') ? 'That time is blocked.' : 'Selected time is already booked.');
  }

  const day = hoursFor(ctx, date);
  const length = endMin - startMin;
  const maxMinutes = Math.min(ctx.settings.maxMinutes, MAX_MEMBER_CELLS * CELL_MINUTES);
  // The minimum, the maximum and the advance window bind members only. Staff
  // skip them, so they never hide a warning staff should see (a short walk-in
  // that has already started).
  const member = !options.staff;
  const problem: RangeCheck | null = !day.open
    ? fail('closed', day.reason ?? 'The turf is closed on this date.')
    : startMin < day.fromMin || endMin > day.toMin
      ? fail('outside-hours', `Open ${rangeLabel(day.fromMin, day.toMin)} on this date.`)
      : member && length < ctx.settings.minMinutes
        ? fail('too-short', `The minimum booking is ${durationLabel(ctx.settings.minMinutes)}.`)
        : member && length > maxMinutes
          ? fail('too-long', `The maximum booking is ${durationLabel(maxMinutes)}.`)
          : startAtMs(date, startMin) <= nowMs
            ? fail('past', 'That time has already started.')
            : member && date >= addDays(istNow(nowMs).date, Math.max(1, ctx.settings.advanceDays))
              ? fail('too-far', `Bookings open ${ctx.settings.advanceDays} days ahead.`)
              : null;
  if (!problem) return { ok: true };
  return options.staff ? { ok: true, warning: problem.message } : problem;
};

/** Thrown when a range cannot be taken because something already holds part of it. */
export class ConflictError extends Error {
  readonly conflicts: Occupied[];
  constructor(hits: Occupied[]) {
    super('Selected time is already booked.');
    this.name = 'ConflictError';
    this.conflicts = hits;
  }
}

/**
 * The ledger cells after `cell.b` takes [startMin, endMin). Throws
 * ConflictError on any overlap. Expired holds are simply overwritten.
 */
export const takeCells = (
  ledger: DayLedger | null | undefined,
  startMin: number,
  endMin: number,
  cell: Cell,
  nowMs: number,
): Record<string, Cell> => {
  const hits = conflicts(ledger, startMin, endMin, nowMs, cell.b);
  if (hits.length) throw new ConflictError(hits);
  const cells = { ...(ledger?.cells ?? {}) };
  for (const key of cellsFor(startMin, endMin)) cells[key] = { ...cell };
  return cells;
};

/** The ledger cells without anything held by `bookingId` (or any empty entry, which holds nothing). */
export const releaseCells = (cells: Record<string, Cell> | undefined, bookingId: string): Record<string, Cell> =>
  Object.fromEntries(Object.entries(cells ?? {}).filter(([, cell]) => !!cell && cell.b !== bookingId));

// ---- Pricing ----------------------------------------------------------------

type PricingCtx = Pick<TurfContext, 'settings' | 'pricing'>;

const windowOf = (from?: string, to?: string) => {
  const f = toMinutes(from);
  const t = toMinutes(to);
  const start = f < 0 ? 0 : f;
  return { start, end: t < 0 || t <= start ? DAY_MINUTES : t };
};

const ruleMatches = (rule: PricingRule, date: string, cellStart: number) => {
  if (rule.active === false || !(rule.pricePerHour >= 0)) return false;
  if (rule.dates?.length && !rule.dates.includes(date)) return false;
  if (rule.days?.length && !rule.days.includes(dayIndex(date))) return false;
  const { start, end } = windowOf(rule.from, rule.to);
  return cellStart >= start && cellStart < end;
};

/** Special-date rules beat weekday rules, which beat general ones, when priorities tie. */
const specificity = (rule: PricingRule) =>
  (rule.dates?.length ? 4 : 0) + (rule.days?.length ? 2 : 0) + (toMinutes(rule.from) >= 0 || toMinutes(rule.to) >= 0 ? 1 : 0);

/** The hourly rate in force for one cell, or null when staff have set no price for it. */
export const rateAt = (ctx: PricingCtx, date: string, cellStart: number): { pricePerHour: number; ruleId?: string } | null => {
  const best = ctx.pricing
    .filter(rule => ruleMatches(rule, date, cellStart))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || specificity(b) - specificity(a) || (a.order ?? 0) - (b.order ?? 0))[0];
  if (best) return { pricePerHour: best.pricePerHour, ruleId: best.id };
  const base = ctx.settings.basePricePerHour;
  return typeof base === 'number' && base > 0 ? { pricePerHour: base } : null;
};

/** Price of a range before offers, cell by cell. `base` is null when any part of it has no price. */
export const priceRange = (ctx: PricingCtx, date: string, startMin: number, endMin: number): { base: number | null; lines: PriceLine[] } => {
  const lines: PriceLine[] = [];
  for (let t = startMin; t < endMin; t += CELL_MINUTES) {
    const rate = rateAt(ctx, date, t);
    if (!rate) return { base: null, lines: [] };
    const last = lines[lines.length - 1];
    if (last && last.toMin === t && last.pricePerHour === rate.pricePerHour && last.ruleId === rate.ruleId) last.toMin = t + CELL_MINUTES;
    else lines.push({ fromMin: t, toMin: t + CELL_MINUTES, pricePerHour: rate.pricePerHour, ruleId: rate.ruleId, amount: 0 });
  }
  for (const line of lines) line.amount = Math.round((line.pricePerHour * (line.toMin - line.fromMin)) / 60);
  return { base: lines.reduce((sum, line) => sum + line.amount, 0), lines };
};

const hasDiscount = (offer: BookingOffer) =>
  (offer.discountType === 'percent' || offer.discountType === 'flat') && (offer.discountValue ?? 0) > 0;

/** Does this offer apply to a booking of [startMin, endMin) on `date` costing `base`? */
export const offerApplies = (
  offer: BookingOffer,
  date: string,
  startMin: number,
  endMin: number,
  base: number,
  isFirstBooking: boolean,
) => {
  if (offer.active === false || !hasDiscount(offer)) return false;
  if (offer.startDate && date < offer.startDate) return false;
  if (offer.endDate && date > offer.endDate) return false;
  if (offer.days?.length && !offer.days.includes(dayIndex(date))) return false;
  if (toMinutes(offer.from) >= 0 || toMinutes(offer.to) >= 0) {
    // A time-based offer covers bookings that sit wholly inside its window.
    const { start, end } = windowOf(offer.from, offer.to);
    if (startMin < start || endMin > end) return false;
  }
  if (offer.minAmount && base < offer.minAmount) return false;
  return !offer.firstBookingOnly || isFirstBooking;
};

/** Rupees off, never more than the price or the offer's cap. A display-only offer takes nothing off. */
export const discountOf = (offer: BookingOffer, base: number) => {
  if (!hasDiscount(offer)) return 0;
  const value = offer.discountValue ?? 0;
  const raw = offer.discountType === 'percent' ? Math.round((base * Math.min(value, 100)) / 100) : value;
  const capped = offer.maxDiscount && offer.maxDiscount > 0 ? Math.min(raw, offer.maxDiscount) : raw;
  return Math.max(0, Math.min(Math.round(capped), base));
};

/** Full price of a booking: base from the pricing rules, then the single best automatic offer. */
export const quote = (
  ctx: Pick<TurfContext, 'settings' | 'pricing' | 'offers'>,
  range: { date: string; startMin: number; endMin: number },
  options: { isFirstBooking?: boolean } = {},
): Quote => {
  const { base, lines } = priceRange(ctx, range.date, range.startMin, range.endMin);
  if (base === null) return { base: null, lines: [], discount: 0, total: null, offerId: null, offerTitle: null };
  const best = ctx.offers
    .filter(o => offerApplies(o, range.date, range.startMin, range.endMin, base, !!options.isFirstBooking))
    .map(offer => ({ offer, discount: discountOf(offer, base) }))
    .sort((a, b) => b.discount - a.discount || (a.offer.order ?? 0) - (b.offer.order ?? 0))[0];
  const discount = best?.discount ?? 0;
  return { base, lines, discount, total: base - discount, offerId: discount ? best!.offer.id : null, offerTitle: discount ? best!.offer.title : null };
};

// ---- Slots --------------------------------------------------------------------

/** The fixed slots of a day, generated from the opening hours and slot length, with live state and price. */
export const buildSlots = (ctx: TurfContext, ledger: DayLedger | null | undefined, date: string, userId: string, nowMs: number): Slot[] => {
  const day = hoursFor(ctx, date);
  if (!day.open) return [];
  const step = Math.max(CELL_MINUTES, Math.round(ctx.settings.slotMinutes / CELL_MINUTES) * CELL_MINUTES);
  const first = Math.ceil(day.fromMin / CELL_MINUTES) * CELL_MINUTES;
  const slots: Slot[] = [];
  for (let start = first; start + step <= day.toMin; start += step) {
    const end = start + step;
    slots.push({
      startMin: start,
      endMin: end,
      label: rangeLabel(start, end),
      state: startAtMs(date, start) <= nowMs ? 'past' : rangeState(ledger, start, end, userId, nowMs),
      price: priceRange(ctx, date, start, end).base,
    });
  }
  return slots;
};

/** Booking lengths a member may choose, shortest first. */
export const durationOptions = (settings: TurfSettings) => {
  const min = Math.max(CELL_MINUTES, Math.ceil(settings.minMinutes / CELL_MINUTES) * CELL_MINUTES);
  const max = Math.min(Math.floor(settings.maxMinutes / CELL_MINUTES), MAX_MEMBER_CELLS) * CELL_MINUTES;
  const options: number[] = [];
  for (let d = min; d <= max; d += CELL_MINUTES) options.push(d);
  return options.length ? options : [min];
};

/** Every half-hour start that fits a custom booking of `lengthMin`, with its state. */
export const customStarts = (
  ctx: TurfContext,
  ledger: DayLedger | null | undefined,
  date: string,
  lengthMin: number,
  userId: string,
  nowMs: number,
): Slot[] => {
  const day = hoursFor(ctx, date);
  if (!day.open) return [];
  const first = Math.ceil(day.fromMin / CELL_MINUTES) * CELL_MINUTES;
  const starts: Slot[] = [];
  for (let start = first; start + lengthMin <= day.toMin; start += CELL_MINUTES) {
    const end = start + lengthMin;
    starts.push({
      startMin: start,
      endMin: end,
      label: rangeLabel(start, end),
      state: startAtMs(date, start) <= nowMs ? 'past' : rangeState(ledger, start, end, userId, nowMs),
      price: priceRange(ctx, date, start, end).base,
    });
  }
  return starts;
};

export const CONSECUTIVE_MESSAGE = 'Please select consecutive time slots.';

/**
 * Adds or removes a fixed slot from a selection that must stay one consecutive
 * block. `selected` holds the slots chosen so far, in time order.
 */
export const toggleSlot = (selected: Slot[], slot: Slot): { selected: Slot[]; error?: string } => {
  if (!selected.length) return { selected: [slot] };
  const first = selected[0];
  const last = selected[selected.length - 1];
  if (selected.some(s => s.startMin === slot.startMin)) {
    if (slot.startMin === first.startMin) return { selected: selected.slice(1) };
    if (slot.startMin === last.startMin) return { selected: selected.slice(0, -1) };
    return { selected, error: 'Remove slots from either end of your selection.' };
  }
  if (slot.endMin === first.startMin) return { selected: [slot, ...selected] };
  if (slot.startMin === last.endMin) return { selected: [...selected, slot] };
  return { selected, error: CONSECUTIVE_MESSAGE };
};

// ---- Bookings -------------------------------------------------------------------

/** Booking codes double as document ids: TRF + 8 digits. Pass Math.random(). */
export const newBookingCode = (random: number) => `TRF${String(Math.floor(random * 1e8)).padStart(8, '0')}`;

export const displayStatus = (
  booking: Pick<TurfBooking, 'status' | 'date' | 'endMin' | 'holdExpiresAt' | 'archived'>,
  nowMs: number,
): DisplayStatus => {
  if (booking.archived) return 'archived';
  if (booking.status === 'cancelled') return 'cancelled';
  if (booking.status === 'expired') return 'expired';
  if (booking.status === 'held') return (booking.holdExpiresAt ?? 0) > nowMs ? 'held' : 'expired';
  return startAtMs(booking.date, booking.endMin) <= nowMs ? 'completed' : 'confirmed';
};

/** Still holding its time: a live hold or a confirmed booking that has not finished. */
export const isActive = (booking: Parameters<typeof displayStatus>[0], nowMs: number) => {
  const status = displayStatus(booking, nowMs);
  return status === 'held' || status === 'confirmed';
};

/**
 * What a cancellation right now would mean, from the staff-set policy.
 * `allowed` is the member rule (staff can always cancel).
 */
export const refundFor = (
  settings: Pick<TurfSettings, 'cancelCutoffHours' | 'cancellationTiers'>,
  booking: Pick<TurfBooking, 'date' | 'startMin' | 'pricing'>,
  nowMs: number,
) => {
  const hoursLeft = (startAtMs(booking.date, booking.startMin) - nowMs) / 3_600_000;
  const tier = [...(settings.cancellationTiers ?? [])].sort((a, b) => b.hoursBefore - a.hoursBefore).find(t => hoursLeft >= t.hoursBefore);
  const percent = Math.max(0, Math.min(100, tier?.refundPercent ?? 0));
  return {
    allowed: hoursLeft > 0 && hoursLeft >= (settings.cancelCutoffHours ?? 0),
    hoursLeft,
    percent,
    amount: Math.round(((booking.pricing?.total ?? 0) * percent) / 100),
  };
};

/**
 * Active customer bookings that would fall outside the opening hours in `ctx`.
 * Used before saving new hours or a closure, so existing bookings are never
 * dropped silently: staff decide what happens to each one.
 */
export const bookingsOutsideHours = (bookings: TurfBooking[], ctx: Pick<TurfContext, 'settings' | 'hours' | 'specials'>, nowMs: number) =>
  bookings.filter(b => {
    if (b.source === 'block' || !isActive(b, nowMs)) return false;
    const day = hoursFor(ctx, b.date);
    return !day.open || b.startMin < day.fromMin || b.endMin > day.toMin;
  });

/** One day at a glance for the dashboard: hours open, booked, held, blocked, free, and takings. */
export const daySummary = (
  ctx: Pick<TurfContext, 'settings' | 'hours' | 'specials'>,
  ledger: DayLedger | null | undefined,
  bookings: TurfBooking[],
  date: string,
  nowMs: number,
) => {
  const day = hoursFor(ctx, date);
  const inside = (o: Occupied) => (day.open ? Math.max(0, Math.min(o.endMin, day.toMin) - Math.max(o.startMin, day.fromMin)) : 0);
  const occupied = occupiedRanges(ledger, nowMs);
  const minutes = (state: CellState) => occupied.filter(o => o.state === state).reduce((sum, o) => sum + inside(o), 0);
  const openMinutes = day.open ? day.toMin - day.fromMin : 0;
  const bookedMinutes = minutes('booked');
  const heldMinutes = minutes('held');
  const blockedMinutes = minutes('blocked');
  const customers = bookings.filter(b => b.date === date && b.source !== 'block' && !b.archived);
  const confirmed = customers.filter(b => b.status === 'confirmed');
  return {
    open: day.open,
    fromMin: day.fromMin,
    toMin: day.toMin,
    reason: day.reason,
    openMinutes,
    bookedMinutes,
    heldMinutes,
    blockedMinutes,
    availableMinutes: Math.max(0, openMinutes - bookedMinutes - heldMinutes - blockedMinutes),
    bookings: confirmed.length,
    revenue: confirmed.reduce((sum, b) => sum + (b.pricing?.total ?? 0), 0),
    cancelled: customers.filter(b => b.status === 'cancelled').length,
  };
};
