import { useEffect, useState } from 'react';

import { subscribeToBooking, subscribeToMyBookings } from '@/services/turf-booking';
import { displayStatus, type TurfBooking } from '@/turf-engine';

export interface MyBookings {
  /** Soonest first. Null until the first answer. */
  bookings: TurfBooking[] | null;
  /** The list could not be loaded (it is then empty). */
  failed: boolean;
}

/** The member's own bookings and holds, live. */
export function useMyBookings(userId: string | undefined): MyBookings {
  const [mine, setMine] = useState<MyBookings>({ bookings: null, failed: false });

  useEffect(() => {
    if (!userId) return;
    return subscribeToMyBookings(
      userId,
      bookings => setMine({ bookings, failed: false }),
      error => {
        console.warn('Could not load your bookings', error);
        setMine({ bookings: [], failed: true });
      },
    );
  }, [userId]);

  return mine;
}

/** One booking, live. `loading` until the first answer for this id. */
export function useBooking(id: string | undefined) {
  const [answer, setAnswer] = useState<{ id: string; booking: TurfBooking | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!id) return;
    return subscribeToBooking(
      id,
      booking => setAnswer({ id, booking, failed: false }),
      error => {
        console.warn('Could not load the booking', error);
        setAnswer({ id, booking: null, failed: true });
      },
    );
  }, [id]);

  // An answer for another id is stale: the screen moved on to a different booking.
  const current = answer?.id === id ? answer : null;
  return { booking: current?.booking ?? null, loading: !!id && !current, failed: !!current?.failed };
}

/**
 * What quote() needs for first-booking offers: true while the member has no
 * confirmed or completed booking. False until their bookings have loaded, so
 * an offer is never promised on a guess.
 */
export const isFirstBooking = (mine: MyBookings, nowMs: number) =>
  !mine.failed &&
  !!mine.bookings &&
  !mine.bookings.some(b => {
    const status = displayStatus(b, nowMs);
    return status === 'confirmed' || status === 'completed';
  });
