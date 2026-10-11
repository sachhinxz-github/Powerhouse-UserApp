import {
  collection,
  deleteField,
  doc,
  FirestoreError,
  onSnapshot,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';

import {
  cellsFor,
  ConflictError,
  DEFAULT_SETTINGS,
  newBookingCode,
  releaseCells,
  startAtMs,
  takeCells,
  type BookingPricing,
  type Cell,
  type DayLedger,
  type PricingRule,
  type SpecialDate,
  type TurfBooking,
  type TurfSettings,
} from '@/turf-engine';
import { db } from './firebaseConfig';
import { DEMO_USER_ID, isDemoMode } from './demo';
import { demoTurfData } from './turf';

/**
 * Turf bookings for the member app.
 *
 * The rules of availability live in src/turf-engine (shared with the admin
 * app). This file only moves data: it listens to the day ledger, and writes
 * bookings inside Firestore transactions that take or release ledger cells.
 * The security rules re-check every write on the server (a cell can never be
 * taken twice, a booking must own exactly its cells), so two people booking
 * the same time can never both succeed, whatever the app shows.
 *
 * Transactions need a connection, which is deliberate: an offline booking
 * fails immediately instead of landing later without the member knowing.
 */

/** The member lost the race, or the time stopped being bookable. */
export class SlotTakenError extends Error {
  constructor(message = 'Sorry, this slot was just booked by another user.') {
    super(message);
    this.name = 'SlotTakenError';
  }
}

/** The checkout hold ran out before the booking was confirmed. */
export class HoldExpiredError extends Error {
  constructor() {
    super('Your hold on this time has expired. Please pick a time again.');
    this.name = 'HoldExpiredError';
  }
}

type Unsubscribe = () => void;
const DAYS = 'turfDays';
const BOOKINGS = 'turfBookings';

const fromDoc = (id: string, data: object) => ({ ...(data as Omit<TurfBooking, 'id'>), id });
const withoutId = ({ id: _id, ...rest }: TurfBooking) => rest;
const byTime = (a: TurfBooking, b: TurfBooking) => a.date.localeCompare(b.date) || a.startMin - b.startMin;

// ---- Demo mode (DEV only): an in-memory database running the same engine --------

const demo = (() => {
  let seeded = false;
  const days = new Map<string, DayLedger>();
  const bookings = new Map<string, TurfBooking>();
  const listeners = new Set<() => void>();
  return {
    days,
    bookings,
    changed: () => listeners.forEach(l => l()),
    watch(emit: () => void): Unsubscribe {
      if (!seeded) {
        seeded = true;
        // A few slots taken by "other people" so the grid shows every state.
        const data = demoTurfData();
        Object.entries(data.turfDays ?? {}).forEach(([date, ledger]) => days.set(date, ledger as DayLedger));
      }
      listeners.add(emit);
      Promise.resolve().then(emit);
      return () => {
        listeners.delete(emit);
      };
    },
  };
})();

// ---- Live data ---------------------------------------------------------------

/** The taken cells of one day, live. This is what turns a booked slot red for everyone else. */
export const subscribeToDay = (
  date: string,
  onChange: (ledger: DayLedger | null) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) return demo.watch(() => onChange(demo.days.get(date) ?? null));
  return onSnapshot(doc(db, DAYS, date), snapshot => onChange(snapshot.exists() ? (snapshot.data() as DayLedger) : null), onError);
};

export const subscribeToMyBookings = (
  userId: string,
  onChange: (bookings: TurfBooking[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) return demo.watch(() => onChange([...demo.bookings.values()].filter(b => b.userId === DEMO_USER_ID).sort(byTime)));
  return onSnapshot(
    query(collection(db, BOOKINGS), where('userId', '==', userId)),
    snapshot => onChange(snapshot.docs.map(d => fromDoc(d.id, d.data())).sort(byTime)),
    onError,
  );
};

export const subscribeToBooking = (
  id: string,
  onChange: (booking: TurfBooking | null) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) return demo.watch(() => onChange(demo.bookings.get(id) ?? null));
  return onSnapshot(doc(db, BOOKINGS, id), snapshot => onChange(snapshot.exists() ? fromDoc(snapshot.id, snapshot.data()) : null), onError);
};

/**
 * Booking settings, pricing rules and special dates, live. `settings` is null
 * until staff have saved them: booking is not open before that.
 */
export const subscribeToBookingConfig = (
  onChange: (config: Partial<{ settings: TurfSettings | null; pricing: PricingRule[]; specials: SpecialDate[] }>) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) {
    const data = demoTurfData();
    const list = <T,>(name: string) => Object.entries(data[name] ?? {}).map(([id, d]) => ({ ...(d as object), id }) as T);
    Promise.resolve().then(() =>
      onChange({
        settings: { ...DEFAULT_SETTINGS, ...(data.turfConfig?.settings as Partial<TurfSettings>) },
        pricing: list<PricingRule>('turfPricingRules'),
        specials: list<SpecialDate>('turfSpecialDates'),
      }),
    );
    return () => {};
  }
  const unsubscribers = [
    onSnapshot(
      doc(db, 'turfConfig', 'settings'),
      snapshot => onChange({ settings: snapshot.exists() ? { ...DEFAULT_SETTINGS, ...(snapshot.data() as Partial<TurfSettings>) } : null }),
      onError,
    ),
    onSnapshot(
      collection(db, 'turfPricingRules'),
      snapshot => onChange({ pricing: snapshot.docs.map(d => ({ ...(d.data() as Omit<PricingRule, 'id'>), id: d.id })) }),
      onError,
    ),
    onSnapshot(
      collection(db, 'turfSpecialDates'),
      snapshot => onChange({ specials: snapshot.docs.map(d => ({ ...(d.data() as SpecialDate), date: d.id })) }),
      onError,
    ),
  ];
  return () => unsubscribers.forEach(unsubscribe => unsubscribe());
};

// ---- Writing bookings -----------------------------------------------------------

export interface BookingRequest {
  userId: string;
  name: string;
  phone: string;
  sportId: string;
  sportName: string;
  date: string;
  startMin: number;
  endMin: number;
  /** From the engine's quote() for exactly this range. */
  pricing: BookingPricing;
  /** settings.holdMinutes: above 0 the time is held for checkout, 0 books it straight away. */
  holdMinutes: number;
}

/** Firestore refuses the write when the rules find the time taken or no longer bookable. */
const asBookingError = (error: unknown): Error => {
  if (error instanceof ConflictError) return new SlotTakenError();
  if ((error as FirestoreError)?.code === 'permission-denied') return new SlotTakenError('That time is no longer available. Please pick another.');
  return error as Error;
};

/**
 * Takes [startMin, endMin) for the member: as a hold while they check out, or
 * as a confirmed booking when holds are switched off. Throws SlotTakenError
 * when any part of the range is held, booked or blocked.
 */
export const startBooking = async (r: BookingRequest): Promise<TurfBooking> => {
  const now = Date.now();
  const held = r.holdMinutes > 0;
  const id = newBookingCode(Math.random());
  const userId = isDemoMode() ? DEMO_USER_ID : r.userId;
  const holdExpiresAt = held ? now + r.holdMinutes * 60_000 : null;
  const booking: TurfBooking = {
    id,
    userId,
    name: r.name.trim(),
    phone: r.phone.trim(),
    sportId: r.sportId,
    sportName: r.sportName,
    date: r.date,
    startMin: r.startMin,
    endMin: r.endMin,
    cells: cellsFor(r.startMin, r.endMin),
    startAt: startAtMs(r.date, r.startMin),
    status: held ? 'held' : 'confirmed',
    holdExpiresAt,
    payment: 'venue',
    paymentStatus: 'unpaid',
    pricing: {
      base: r.pricing.base,
      discount: r.pricing.discount,
      total: r.pricing.total,
      offerId: r.pricing.offerId ?? null,
      offerTitle: r.pricing.offerTitle ?? null,
    },
    source: 'app',
    createdAt: now,
    ...(held ? {} : { confirmedAt: now }),
  };
  const cell: Cell = held ? { b: id, u: userId, s: 'held', x: holdExpiresAt! } : { b: id, u: userId, s: 'booked' };

  if (isDemoMode()) {
    try {
      const cells = takeCells(demo.days.get(r.date), r.startMin, r.endMin, cell, now);
      demo.days.set(r.date, { date: r.date, cells, via: id });
    } catch (error) {
      throw asBookingError(error);
    }
    demo.bookings.set(id, booking);
    demo.changed();
    return booking;
  }

  const dayRef = doc(db, DAYS, r.date);
  try {
    await runTransaction(db, async tx => {
      const snapshot = await tx.get(dayRef);
      // The engine's overlap check, on the freshest ledger. Throws ConflictError.
      takeCells(snapshot.exists() ? (snapshot.data() as DayLedger) : null, r.startMin, r.endMin, cell, Date.now());
      tx.set(doc(db, BOOKINGS, id), withoutId(booking));
      tx.set(
        dayRef,
        // Merge so other bookings' cells stay; `x` is written explicitly so an
        // expired hold being replaced never leaves its expiry behind.
        { date: r.date, via: id, cells: Object.fromEntries(booking.cells.map(key => [key, held ? cell : { ...cell, x: deleteField() }])) },
        { merge: true },
      );
    });
  } catch (error) {
    throw asBookingError(error);
  }
  return booking;
};

/** Turns a live hold into a confirmed booking. Throws HoldExpiredError once the hold has run out. */
export const confirmBooking = async (booking: TurfBooking, details: { name?: string; phone?: string } = {}) => {
  const now = Date.now();
  if (booking.status !== 'held' || (booking.holdExpiresAt ?? 0) <= now) throw new HoldExpiredError();
  const changes = {
    status: 'confirmed' as const,
    confirmedAt: now,
    name: (details.name ?? booking.name).trim(),
    phone: (details.phone ?? booking.phone).trim(),
  };
  const cell: Cell = { b: booking.id, u: booking.userId, s: 'booked' };

  if (isDemoMode()) {
    const ledger = demo.days.get(booking.date);
    demo.days.set(booking.date, { date: booking.date, via: booking.id, cells: takeCells(ledger, booking.startMin, booking.endMin, cell, now) });
    demo.bookings.set(booking.id, { ...booking, ...changes });
    demo.changed();
    return;
  }

  try {
    await runTransaction(db, async tx => {
      const bookingRef = doc(db, BOOKINGS, booking.id);
      const fresh = await tx.get(bookingRef);
      const current = fresh.exists() ? fromDoc(fresh.id, fresh.data()) : null;
      if (!current || current.status !== 'held' || (current.holdExpiresAt ?? 0) <= Date.now()) throw new HoldExpiredError();
      tx.update(bookingRef, changes);
      tx.set(
        doc(db, DAYS, booking.date),
        { date: booking.date, via: booking.id, cells: Object.fromEntries(booking.cells.map(key => [key, { ...cell, x: deleteField() }])) },
        { merge: true },
      );
    });
  } catch (error) {
    if (error instanceof HoldExpiredError) throw error;
    if ((error as FirestoreError)?.code === 'permission-denied') throw new HoldExpiredError();
    throw error;
  }
};

/**
 * Cancels a hold or a booking and frees its time. Only cells that still belong
 * to this booking are released, so an expired hold that someone else has since
 * taken over is never disturbed.
 */
export const cancelBooking = async (booking: TurfBooking, refund: { percent: number; amount: number } = { percent: 0, amount: 0 }, reason = '') => {
  const changes = { status: 'cancelled' as const, cancelledAt: Date.now(), cancelledBy: 'member' as const, cancelReason: reason.trim(), refund };

  if (isDemoMode()) {
    const ledger = demo.days.get(booking.date);
    if (ledger) demo.days.set(booking.date, { ...ledger, cells: releaseCells(ledger.cells, booking.id) });
    demo.bookings.set(booking.id, { ...booking, ...changes });
    demo.changed();
    return;
  }

  await runTransaction(db, async tx => {
    const dayRef = doc(db, DAYS, booking.date);
    const snapshot = await tx.get(dayRef);
    const cells = snapshot.exists() ? (snapshot.data() as DayLedger).cells ?? {} : {};
    const mine = booking.cells.filter(key => cells[key]?.b === booking.id);
    tx.update(doc(db, BOOKINGS, booking.id), changes);
    if (mine.length) tx.update(dayRef, { via: booking.id, ...Object.fromEntries(mine.map(key => [`cells.${key}`, deleteField()])) });
  });
};
