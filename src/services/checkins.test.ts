import { Timestamp } from 'firebase/firestore';
import {
  CHECKIN_QR_PREFIX,
  CheckIn,
  calculateStreak,
  countThisWeek,
  dayKey,
  isActiveVisit,
  parseCheckInQr,
} from './checkins';

const makeCheckIn = (day: string, extra: Partial<CheckIn> = {}): CheckIn => ({
  userId: 'u1',
  day,
  timestamp: Timestamp.fromDate(new Date(`${day}T08:00:00`)),
  method: 'qr',
  ...extra,
});

/** `n` days before today, as a day key. */
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayKey(d);
};

describe('dayKey', () => {
  it('formats as zero-padded local YYYY-MM-DD', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('uses local time, not UTC, so late-evening visits land on the right day', () => {
    // 23:30 local on the 5th is the 6th in UTC for positive offsets; the
    // member's own calendar day is what matters.
    const lateEvening = new Date(2026, 5, 5, 23, 30);
    expect(dayKey(lateEvening)).toBe('2026-06-05');
  });

  it('sorts lexicographically in date order', () => {
    const keys = [daysAgo(0), daysAgo(5), daysAgo(1)].sort();
    expect(keys).toEqual([daysAgo(5), daysAgo(1), daysAgo(0)]);
  });
});

describe('parseCheckInQr', () => {
  it('accepts a well-formed studio code and returns the location', () => {
    expect(parseCheckInQr(`${CHECKIN_QR_PREFIX}chettipalayam`)).toBe('chettipalayam');
  });

  it('tolerates surrounding whitespace and casing of the prefix', () => {
    expect(parseCheckInQr(`  ${CHECKIN_QR_PREFIX.toUpperCase()}front-desk  `)).toBe('front-desk');
  });

  it('rejects anything that is not a PowerHouse code', () => {
    expect(parseCheckInQr('https://example.com')).toBeNull();
    expect(parseCheckInQr('')).toBeNull();
    expect(parseCheckInQr('powerhouse:something:else')).toBeNull();
  });

  it('rejects a code with an empty location', () => {
    expect(parseCheckInQr(CHECKIN_QR_PREFIX)).toBeNull();
    expect(parseCheckInQr(`${CHECKIN_QR_PREFIX}   `)).toBeNull();
  });
});

describe('isActiveVisit', () => {
  it('is true only while a visit is open', () => {
    expect(isActiveVisit(makeCheckIn(daysAgo(0)))).toBe(true);
    expect(
      isActiveVisit(makeCheckIn(daysAgo(0), { checkOutAt: Timestamp.now(), durationMinutes: 45 })),
    ).toBe(false);
    expect(isActiveVisit(null)).toBe(false);
    expect(isActiveVisit(undefined)).toBe(false);
  });
});

describe('calculateStreak', () => {
  it('counts consecutive days ending today', () => {
    const history = [daysAgo(0), daysAgo(1), daysAgo(2)].map(d => makeCheckIn(d));
    expect(calculateStreak(history)).toBe(3);
  });

  it('still counts a streak that ends yesterday', () => {
    // Before training today, a streak should not read as broken.
    const history = [daysAgo(1), daysAgo(2)].map(d => makeCheckIn(d));
    expect(calculateStreak(history)).toBe(2);
  });

  it('is zero once two days have been missed', () => {
    const history = [daysAgo(2), daysAgo(3)].map(d => makeCheckIn(d));
    expect(calculateStreak(history)).toBe(0);
  });

  it('stops at the first gap rather than counting every visit', () => {
    const history = [daysAgo(0), daysAgo(1), daysAgo(4), daysAgo(5)].map(d => makeCheckIn(d));
    expect(calculateStreak(history)).toBe(2);
  });

  it('ignores duplicate days and input order', () => {
    const history = [daysAgo(1), daysAgo(0), daysAgo(1), daysAgo(0)].map(d => makeCheckIn(d));
    expect(calculateStreak(history)).toBe(2);
  });

  it('is zero with no history', () => {
    expect(calculateStreak([])).toBe(0);
  });
});

describe('countThisWeek', () => {
  it('counts the last seven days including today', () => {
    const history = [daysAgo(0), daysAgo(3), daysAgo(6)].map(d => makeCheckIn(d));
    expect(countThisWeek(history)).toBe(3);
  });

  it('excludes anything older than seven days', () => {
    const history = [daysAgo(0), daysAgo(7), daysAgo(30)].map(d => makeCheckIn(d));
    expect(countThisWeek(history)).toBe(1);
  });
});
