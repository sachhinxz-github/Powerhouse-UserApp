import { keyToMinutes, type DayLedger, type TurfBooking } from '@/turf-engine';
import type { BookingRequest } from './turf-booking';

/**
 * The booking service in demo mode: an in-memory database running the same
 * engine as the live path. Every test loads a fresh copy of the service, so
 * nothing leaks from one to the next, and the clock stands still at Monday
 * 5 October 2026, 10:00 AM venue time until a test moves it.
 */

type Service = typeof import('./turf-booking');

const NOW = Date.parse('2026-10-05T10:00:00+05:30');
const MINUTE = 60_000;
const TODAY = '2026-10-05';
/** A day the demo data leaves empty. */
const DATE = '2026-10-07';

let service: Service;
let demoUser: string;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  // Booking codes come from Math.random(): make them predictable and distinct.
  let codes = 0;
  jest.spyOn(Math, 'random').mockImplementation(() => ((codes += 1) % 4096) / 4096);
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const demo = require('./demo') as typeof import('./demo');
    service = require('./turf-booking') as Service;
    /* eslint-enable @typescript-eslint/no-require-imports */
    demo.setDemoMode(true);
    demoUser = demo.DEMO_USER_ID;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** 6:00 - 7:00 PM on the empty day, held for five minutes. */
const request = (over: Partial<BookingRequest> = {}): BookingRequest => ({
  userId: 'member-1',
  name: ' Asha ',
  phone: ' 98400 12345 ',
  sportId: 'football',
  sportName: 'Football',
  date: DATE,
  startMin: 18 * 60,
  endMin: 19 * 60,
  pricing: { base: 1000, discount: 0, total: 1000 },
  holdMinutes: 5,
  ...over,
});

/** Collects what a subscription sends; `last()` is what a screen would be showing. */
function watch<T>() {
  const seen: T[] = [];
  return {
    seen,
    next: (value: T) => {
      seen.push(value);
    },
    last: () => seen[seen.length - 1],
  };
}

const unexpected = (error: unknown) => {
  throw error;
};

/** Like a Firestore snapshot, the first value arrives just after subscribing. */
const firstValues = () => Promise.resolve();

const watchDay = async (date = DATE) => {
  const day = watch<DayLedger | null>();
  const stop = service.subscribeToDay(date, day.next, unexpected);
  await firstValues();
  return { ...day, stop };
};

const watchMine = async () => {
  const mine = watch<TurfBooking[]>();
  const stop = service.subscribeToMyBookings('member-1', mine.next, unexpected);
  await firstValues();
  return { ...mine, stop };
};

describe('holding a time and confirming it', () => {
  it('holds the time for checkout, then books it', async () => {
    const day = await watchDay();
    const mine = await watchMine();
    expect(day.seen).toEqual([null]);
    expect(mine.seen).toEqual([[]]);

    const hold = await service.startBooking(request());
    expect(hold.id).toMatch(/^TRF\d{8}$/);
    expect(hold).toEqual({
      id: hold.id,
      userId: demoUser,
      name: 'Asha',
      phone: '98400 12345',
      sportId: 'football',
      sportName: 'Football',
      date: DATE,
      startMin: 1080,
      endMin: 1140,
      cells: ['1800', '1830'],
      startAt: Date.parse('2026-10-07T18:00:00+05:30'),
      status: 'held',
      holdExpiresAt: NOW + 5 * MINUTE,
      payment: 'venue',
      paymentStatus: 'unpaid',
      pricing: { base: 1000, discount: 0, total: 1000, offerId: null, offerTitle: null },
      source: 'app',
      createdAt: NOW,
    });
    const held = { b: hold.id, u: demoUser, s: 'held', x: NOW + 5 * MINUTE };
    expect(day.last()).toStrictEqual({ date: DATE, via: hold.id, cells: { '1800': held, '1830': held } });
    expect(mine.last()).toEqual([hold]);

    jest.setSystemTime(NOW + 2 * MINUTE);
    await service.confirmBooking(hold, { name: ' Asha K ', phone: ' 98400 54321 ' });
    // Booked cells carry no expiry.
    const booked = { b: hold.id, u: demoUser, s: 'booked' };
    expect(day.last()).toStrictEqual({ date: DATE, via: hold.id, cells: { '1800': booked, '1830': booked } });
    expect(mine.last()).toEqual([
      { ...hold, status: 'confirmed', confirmedAt: NOW + 2 * MINUTE, name: 'Asha K', phone: '98400 54321' },
    ]);
  });

  it('keeps the name and phone it was held with when none are given', async () => {
    const mine = await watchMine();
    const hold = await service.startBooking(request());
    await service.confirmBooking(hold);
    expect(mine.last()).toEqual([{ ...hold, status: 'confirmed', confirmedAt: NOW }]);
  });

  it('books straight away when holds are switched off', async () => {
    const day = await watchDay();
    const booking = await service.startBooking(request({ holdMinutes: 0 }));
    expect(booking).toMatchObject({ status: 'confirmed', holdExpiresAt: null, confirmedAt: NOW, createdAt: NOW });
    const booked = { b: booking.id, u: demoUser, s: 'booked' };
    expect(day.last()).toStrictEqual({ date: DATE, via: booking.id, cells: { '1800': booked, '1830': booked } });
  });

  it('confirms up to the last millisecond of the hold', async () => {
    const hold = await service.startBooking(request());
    jest.setSystemTime(NOW + 5 * MINUTE - 1);
    await expect(service.confirmBooking(hold)).resolves.toBeUndefined();
  });

  it('refuses to confirm once the hold has run out', async () => {
    const day = await watchDay();
    const mine = await watchMine();
    const hold = await service.startBooking(request());
    const before = day.last();

    // The instant it expires, and long after.
    jest.setSystemTime(NOW + 5 * MINUTE);
    await expect(service.confirmBooking(hold)).rejects.toBeInstanceOf(service.HoldExpiredError);
    jest.setSystemTime(NOW + 60 * MINUTE);
    await expect(service.confirmBooking(hold)).rejects.toThrow('Your hold on this time has expired. Please pick a time again.');

    // Nothing was written.
    expect(day.last()).toBe(before);
    expect(mine.last()).toEqual([hold]);
  });
});

describe('two bookings for the same time', () => {
  it('gives the time to the first and tells the second it is taken', async () => {
    const day = await watchDay();
    const mine = await watchMine();
    const first = await service.startBooking(request({ holdMinutes: 0 }));
    const taken = day.last();

    // The same hour, a custom time across either edge, and a longer booking around it.
    for (const [startMin, endMin] of [[1080, 1140], [1110, 1170], [1050, 1110], [1020, 1200]]) {
      await expect(service.startBooking(request({ startMin, endMin }))).rejects.toBeInstanceOf(service.SlotTakenError);
    }
    await expect(service.startBooking(request())).rejects.toThrow('Sorry, this slot was just booked by another user.');

    // The loser leaves nothing behind.
    expect(day.last()).toBe(taken);
    expect(mine.last()).toEqual([first]);
  });

  it('leaves the hours either side free', async () => {
    const day = await watchDay();
    await service.startBooking(request({ holdMinutes: 0 }));
    await service.startBooking(request({ startMin: 1020, endMin: 1080, holdMinutes: 0 }));
    await service.startBooking(request({ startMin: 1140, endMin: 1200, holdMinutes: 0 }));
    expect(Object.keys(day.last()?.cells ?? {}).sort()).toEqual(['1700', '1730', '1800', '1830', '1900', '1930']);
  });

  it('keeps each day in its own ledger', async () => {
    const day = await watchDay();
    const next = await watchDay('2026-10-08');
    const booking = await service.startBooking(request({ date: '2026-10-08', holdMinutes: 0 }));
    expect(day.last()).toBeNull();
    expect(next.last()).toMatchObject({ date: '2026-10-08', via: booking.id });
    await expect(service.startBooking(request())).resolves.toMatchObject({ date: DATE, status: 'held' });
  });

  it('counts a hold as taken until it expires', async () => {
    await service.startBooking(request());
    jest.setSystemTime(NOW + 5 * MINUTE - 1);
    await expect(service.startBooking(request({ holdMinutes: 0 }))).rejects.toBeInstanceOf(service.SlotTakenError);
  });

  it('lets the next booking take a hold that has expired', async () => {
    const day = await watchDay();
    // 6:00 - 8:00 PM held and abandoned; then 7:00 - 8:00 PM booked by the next person.
    const abandoned = await service.startBooking(request({ startMin: 1080, endMin: 1200 }));
    jest.setSystemTime(NOW + 5 * MINUTE);
    const next = await service.startBooking(request({ startMin: 1140, endMin: 1200, holdMinutes: 0 }));

    // The new cells carry no leftover expiry; the rest of the dead hold counts for nothing.
    const dead = { b: abandoned.id, u: demoUser, s: 'held', x: NOW + 5 * MINUTE };
    const booked = { b: next.id, u: demoUser, s: 'booked' };
    expect(day.last()).toStrictEqual({
      date: DATE,
      via: next.id,
      cells: { '1800': dead, '1830': dead, '1900': booked, '1930': booked },
    });
    await expect(service.confirmBooking(abandoned)).rejects.toBeInstanceOf(service.HoldExpiredError);
    await expect(service.startBooking(request({ holdMinutes: 0 }))).resolves.toMatchObject({ status: 'confirmed' });
  });
});

describe('cancelling', () => {
  it('frees the time and records the refund and the reason', async () => {
    const day = await watchDay();
    const mine = await watchMine();
    const booking = await service.startBooking(request({ holdMinutes: 0 }));

    jest.setSystemTime(NOW + 10 * MINUTE);
    await service.cancelBooking(booking, { percent: 50, amount: 500 }, ' Change of plans ');
    expect(day.last()).toStrictEqual({ date: DATE, via: booking.id, cells: {} });
    expect(mine.last()).toEqual([
      {
        ...booking,
        status: 'cancelled',
        cancelledAt: NOW + 10 * MINUTE,
        cancelledBy: 'member',
        cancelReason: 'Change of plans',
        refund: { percent: 50, amount: 500 },
      },
    ]);

    // The same hour can be booked again.
    const again = await service.startBooking(request({ holdMinutes: 0 }));
    expect(again.id).not.toBe(booking.id);
    expect(day.last()?.cells).toStrictEqual({
      '1800': { b: again.id, u: demoUser, s: 'booked' },
      '1830': { b: again.id, u: demoUser, s: 'booked' },
    });
  });

  it('cancels a hold with no refund and no reason by default', async () => {
    const mine = await watchMine();
    const hold = await service.startBooking(request());
    await service.cancelBooking(hold);
    expect(mine.last()).toEqual([
      { ...hold, status: 'cancelled', cancelledAt: NOW, cancelledBy: 'member', cancelReason: '', refund: { percent: 0, amount: 0 } },
    ]);
    await expect(service.startBooking(request())).resolves.toMatchObject({ status: 'held' });
  });

  it('releases only its own cells, never a later booking that took over an expired hold', async () => {
    const day = await watchDay();
    const abandoned = await service.startBooking(request({ startMin: 1080, endMin: 1200 }));
    jest.setSystemTime(NOW + 5 * MINUTE);
    const next = await service.startBooking(request({ startMin: 1140, endMin: 1200, holdMinutes: 0 }));

    await service.cancelBooking(abandoned);
    const booked = { b: next.id, u: demoUser, s: 'booked' };
    expect(day.last()?.cells).toStrictEqual({ '1900': booked, '1930': booked });
  });

  it('leaves other bookings on the day alone', async () => {
    const day = await watchDay();
    const early = await service.startBooking(request({ startMin: 420, endMin: 480, holdMinutes: 0 }));
    const late = await service.startBooking(request({ holdMinutes: 0 }));
    await service.cancelBooking(early);
    const booked = { b: late.id, u: demoUser, s: 'booked' };
    expect(day.last()?.cells).toStrictEqual({ '1800': booked, '1830': booked });
  });
});

describe('live updates', () => {
  it('sends each change to the day, the booking list and the booking itself', async () => {
    const day = watch<DayLedger | null>();
    const mine = watch<TurfBooking[]>();
    const stopDay = service.subscribeToDay(DATE, day.next, unexpected);
    const stopMine = service.subscribeToMyBookings('member-1', mine.next, unexpected);
    expect(day.seen).toEqual([]);
    await firstValues();
    expect(day.seen).toEqual([null]);
    expect(mine.seen).toEqual([[]]);

    const hold = await service.startBooking(request());
    const one = watch<TurfBooking | null>();
    const stopOne = service.subscribeToBooking(hold.id, one.next, unexpected);
    await firstValues();
    expect(one.seen).toEqual([hold]);
    expect(mine.last()).toEqual([hold]);
    expect(day.last()?.cells['1800'].s).toBe('held');

    await service.confirmBooking(hold);
    expect(one.last()?.status).toBe('confirmed');
    expect(mine.last().map(b => b.status)).toEqual(['confirmed']);
    expect(day.last()?.cells['1800'].s).toBe('booked');

    await service.cancelBooking(mine.last()[0]);
    expect(one.last()?.status).toBe('cancelled');
    expect(mine.last().map(b => b.status)).toEqual(['cancelled']);
    expect(day.last()?.cells).toEqual({});
    expect([day.seen.length, mine.seen.length, one.seen.length]).toEqual([4, 4, 3]);

    // Nothing more arrives after unsubscribing.
    stopDay();
    stopMine();
    stopOne();
    await service.startBooking(request());
    expect([day.seen.length, mine.seen.length, one.seen.length]).toEqual([4, 4, 3]);
  });

  it('lists my bookings in date and time order', async () => {
    const mine = await watchMine();
    await service.startBooking(request({ date: '2026-10-08', startMin: 600, endMin: 660 }));
    await service.startBooking(request({ startMin: 1140, endMin: 1200 }));
    await service.startBooking(request({ startMin: 420, endMin: 480 }));
    expect(mine.last().map(b => [b.date, b.startMin])).toEqual([
      [DATE, 420],
      [DATE, 1140],
      ['2026-10-08', 600],
    ]);
    expect(mine.last().every(b => b.userId === demoUser)).toBe(true);
  });

  it('has nothing to show for a booking code that does not exist', async () => {
    const one = watch<TurfBooking | null>();
    service.subscribeToBooking('TRF00000000', one.next, unexpected);
    await firstValues();
    expect(one.seen).toEqual([null]);
  });
});

describe('demo data', () => {
  it('starts with part of today already taken by other people', async () => {
    const today = await watchDay(TODAY);
    const taken = Object.keys(today.last()?.cells ?? {}).sort();
    expect(taken.length).toBeGreaterThan(0);
    expect(Object.values(today.last()?.cells ?? {}).every(cell => cell.u !== demoUser)).toBe(true);

    const startMin = keyToMinutes(taken[0]);
    await expect(service.startBooking(request({ date: TODAY, startMin, endMin: startMin + 60 }))).rejects.toBeInstanceOf(
      service.SlotTakenError,
    );
  });
});
