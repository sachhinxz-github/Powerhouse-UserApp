import {
  addDays,
  bookableDates,
  bookingsOutsideHours,
  buildSlots,
  cellKey,
  cellsFor,
  checkRange,
  clock,
  ConflictError,
  conflicts,
  CONSECUTIVE_MESSAGE,
  customStarts,
  dayIndex,
  daySummary,
  discountOf,
  displayStatus,
  durationLabel,
  durationOptions,
  hhmm,
  hoursFor,
  isActive,
  isAligned,
  isDateKey,
  isLive,
  istNow,
  keyToMinutes,
  newBookingCode,
  normalizeTime,
  occupiedRanges,
  offerApplies,
  overlaps,
  priceRange,
  quote,
  rangeLabel,
  rangeState,
  rateAt,
  refundFor,
  releaseCells,
  startAtMs,
  takeCells,
  toggleSlot,
  toMinutes,
  weekdayOf,
} from './engine';
import {
  DEFAULT_SETTINGS,
  WEEKDAYS,
  type BookingOffer,
  type Cell,
  type DayHours,
  type DayLedger,
  type PricingRule,
  type Slot,
  type TurfBooking,
  type TurfContext,
  type TurfHours,
  type TurfSettings,
} from './types';

/**
 * The turf engine, case by case. Every test passes a fixed `nowMs`, and venue
 * times are written with an explicit +05:30 offset, so the results are the
 * same on any machine and in any time zone.
 */

/** Venue wall time as epoch ms: ist('2026-10-05 10:00'). */
const ist = (local: string) => Date.parse(`${local.replace(' ', 'T')}:00+05:30`);
/** '8:30' -> 510 minutes from midnight. */
const at = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

// October 2026: the 4th is a Sunday.
const SUN = '2026-10-04';
const MON = '2026-10-05';
const TUE = '2026-10-06';
const SAT = '2026-10-10';
/** Monday, 10:00 AM at the venue. */
const NOW = ist('2026-10-05 10:00');
/** Monday before opening: nothing on Monday has started yet. */
const EARLY = ist('2026-10-05 05:00');
const MINUTE = 60_000;

const ME = 'me';
const OTHER = 'someone-else';

const open = (from: string, to: string): DayHours => ({ open: true, from, to });
const everyDay = (hours: DayHours): TurfHours => ({ week: Object.fromEntries(WEEKDAYS.map(d => [d, hours])) });

const settingsWith = (over: Partial<TurfSettings> = {}): TurfSettings => ({
  ...DEFAULT_SETTINGS,
  basePricePerHour: 800,
  cancellationTiers: [
    { hoursBefore: 4, refundPercent: 100 },
    { hoursBefore: 2, refundPercent: 50 },
  ],
  ...over,
});

/** Open 6:00 AM - 10:00 PM every day, hour slots, 1 to 3 hours, a week ahead, 800 an hour. */
const contextWith = (over: Partial<TurfContext> = {}): TurfContext => ({
  settings: settingsWith(),
  hours: everyDay(open('06:00', '22:00')),
  specials: [],
  pricing: [],
  offers: [],
  ...over,
});

const booked = (b: string, u = OTHER): Cell => ({ b, u, s: 'booked' });
const held = (b: string, x: number, u = OTHER): Cell => ({ b, u, s: 'held', x });
const blocked = (b: string): Cell => ({ b, u: 'staff:desk', s: 'blocked' });

/** A day ledger from its "HHmm" keys: ledger({ '0800 0830': booked('A') }). */
const ledger = (groups: Record<string, Cell>, date = MON): DayLedger => ({
  date,
  cells: Object.fromEntries(Object.entries(groups).flatMap(([keys, cell]) => keys.split(' ').map(key => [key, { ...cell }]))),
});

const range = (date: string, from: string, to: string) => ({ date, startMin: at(from), endMin: at(to) });
const spans = (slots: Slot[]) => slots.map(s => [s.startMin, s.endMin]);

const booking = (over: Partial<TurfBooking> = {}): TurfBooking => ({
  id: 'TRF00000001',
  userId: ME,
  name: 'Asha',
  phone: '9840012345',
  sportId: 'football',
  sportName: 'Football',
  date: MON,
  startMin: at('18:00'),
  endMin: at('19:00'),
  cells: ['1800', '1830'],
  startAt: ist('2026-10-05 18:00'),
  status: 'confirmed',
  holdExpiresAt: null,
  payment: 'venue',
  paymentStatus: 'unpaid',
  pricing: { base: 1000, discount: 0, total: 1000 },
  source: 'app',
  createdAt: ist('2026-10-04 09:00'),
  ...over,
});

const PEAK: PricingRule = { id: 'peak', name: 'Evening peak', from: '18:00', to: '22:00', pricePerHour: 1200 };
const offer = (over: Partial<BookingOffer>): BookingOffer => ({ id: 'offer', title: 'Offer', ...over });
const TWENTY_PERCENT = offer({ id: 'p20', title: '20% off', discountType: 'percent', discountValue: 20 });
const FLAT_150 = offer({ id: 'f150', title: '150 off', discountType: 'flat', discountValue: 150 });

// ---- Time ---------------------------------------------------------------------

describe('times of day', () => {
  it('reads HH:mm, with or without a leading zero', () => {
    expect(toMinutes('06:00')).toBe(360);
    expect(toMinutes('6:30')).toBe(390);
    expect(toMinutes(' 09:30 ')).toBe(570);
    expect(toMinutes('00:00')).toBe(0);
    expect(toMinutes('23:59')).toBe(1439);
    expect(toMinutes('24:00')).toBe(1440);
  });

  it.each(['', '   ', 'six', '9', '0900', '09:5', '9:300', '12:60', '24:30', '25:00', '-1:00', '06:00:00'])(
    'finds %p unreadable',
    text => {
      expect(toMinutes(text)).toBe(-1);
    },
  );

  it('finds a missing time unreadable', () => {
    expect(toMinutes(undefined)).toBe(-1);
    expect(toMinutes(null)).toBe(-1);
  });

  it('writes minutes back as HH:mm and as a cell key', () => {
    expect(hhmm(0)).toBe('00:00');
    expect(hhmm(570)).toBe('09:30');
    expect(hhmm(1440)).toBe('24:00');
    expect(cellKey(0)).toBe('0000');
    expect(cellKey(570)).toBe('0930');
    expect(cellKey(1410)).toBe('2330');
    expect(keyToMinutes('0930')).toBe(570);
    for (let t = 0; t < 1440; t += 30) expect(keyToMinutes(cellKey(t))).toBe(t);
  });

  it('tidies what staff type and leaves unreadable text alone', () => {
    expect(normalizeTime('6:30')).toBe('06:30');
    expect(normalizeTime(' 18:00 ')).toBe('18:00');
    expect(normalizeTime('24:00')).toBe('24:00');
    expect(normalizeTime('half six')).toBe('half six');
    expect(normalizeTime('')).toBe('');
  });

  it('shows a 12-hour clock, with midnight at both ends of the day', () => {
    expect(clock(0)).toBe('12:00 AM');
    expect(clock(360)).toBe('6:00 AM');
    expect(clock(570)).toBe('9:30 AM');
    expect(clock(720)).toBe('12:00 PM');
    expect(clock(750)).toBe('12:30 PM');
    expect(clock(1410)).toBe('11:30 PM');
    expect(clock(1440)).toBe('12:00 AM');
    expect(rangeLabel(480, 540)).toBe('8:00 AM - 9:00 AM');
    expect(rangeLabel(1380, 1440)).toBe('11:00 PM - 12:00 AM');
  });

  it('labels durations', () => {
    expect(durationLabel(30)).toBe('30 min');
    expect(durationLabel(60)).toBe('1 hr');
    expect(durationLabel(90)).toBe('1.5 hr');
    expect(durationLabel(240)).toBe('4 hr');
  });

  it('knows the half-hour grid', () => {
    expect([0, 30, 570, 1440].every(isAligned)).toBe(true);
    expect([15, 575, 30.5, NaN].some(isAligned)).toBe(false);
  });
});

describe('venue time (Asia/Kolkata)', () => {
  it('reads the venue date and minute from an instant', () => {
    expect(istNow(NOW)).toEqual({ date: MON, minutes: 600 });
    // 8:00 PM UTC on Sunday is already 1:30 AM on Monday at the venue (and still Sunday afternoon in New York).
    expect(istNow(Date.UTC(2026, 9, 4, 20, 0))).toEqual({ date: MON, minutes: 90 });
    expect(istNow(Date.UTC(2026, 9, 4, 18, 29, 59, 999))).toEqual({ date: SUN, minutes: 1439 });
    expect(istNow(Date.UTC(2026, 9, 4, 18, 30))).toEqual({ date: MON, minutes: 0 });
  });

  it('turns over months, years and leap days at venue midnight', () => {
    expect(istNow(Date.UTC(2026, 9, 31, 18, 30))).toEqual({ date: '2026-11-01', minutes: 0 });
    expect(istNow(Date.UTC(2026, 11, 31, 18, 29))).toEqual({ date: '2026-12-31', minutes: 1439 });
    expect(istNow(Date.UTC(2026, 11, 31, 18, 30))).toEqual({ date: '2027-01-01', minutes: 0 });
    expect(istNow(Date.UTC(2028, 1, 28, 18, 30))).toEqual({ date: '2028-02-29', minutes: 0 });
  });

  it('turns a venue date and minute into an instant', () => {
    expect(startAtMs(MON, 600)).toBe(Date.UTC(2026, 9, 5, 4, 30));
    expect(startAtMs(MON, 0)).toBe(Date.UTC(2026, 9, 4, 18, 30));
    expect(startAtMs('2027-01-01', 0)).toBe(Date.UTC(2026, 11, 31, 18, 30));
    // Closing at midnight is the first instant of the next day.
    expect(startAtMs(MON, 1440)).toBe(startAtMs(TUE, 0));
    for (const date of [MON, '2026-12-31', '2027-01-01', '2028-02-29']) {
      for (const minutes of [0, 30, 330, 600, 1410]) expect(istNow(startAtMs(date, minutes))).toEqual({ date, minutes });
    }
  });

  it('adds days across month ends, year ends and leap days', () => {
    expect(addDays(MON, 0)).toBe(MON);
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-28', 2)).toBe('2028-03-01');
    expect(addDays(MON, 365)).toBe('2027-10-05');
  });

  it('names the weekday', () => {
    expect(dayIndex(SUN)).toBe(0);
    expect(dayIndex(MON)).toBe(1);
    expect(dayIndex(SAT)).toBe(6);
    expect([0, 1, 2, 3, 4, 5, 6].map(i => weekdayOf(addDays(SUN, i)))).toEqual(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
    expect(weekdayOf('2026-12-31')).toBe('thu');
    expect(weekdayOf('2027-01-01')).toBe('fri');
    expect(weekdayOf('2028-02-29')).toBe('tue');
  });

  it('walks the calendar one day at a time, with no gaps or repeats', () => {
    // 800 days, across a leap day and every daylight-saving change in between:
    // arithmetic on the machine's local time would slip on some of them.
    let date = SUN;
    for (let i = 0; i < 800; i += 1) {
      const next = addDays(date, 1);
      expect(isDateKey(next)).toBe(true);
      expect(dayIndex(next)).toBe((dayIndex(date) + 1) % 7);
      expect(startAtMs(next, 0) - startAtMs(date, 0)).toBe(86_400_000);
      date = next;
    }
    expect(date).toBe('2028-12-12');
  });

  it('accepts only real, zero-padded dates as keys', () => {
    expect(isDateKey(MON)).toBe(true);
    expect(isDateKey('2028-02-29')).toBe(true);
    for (const text of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-00-10', '2026-10-5', '05-10-2026', '2026-10-05T10:00', '']) {
      expect(isDateKey(text)).toBe(false);
    }
  });

  it('lists the dates members may book, starting from the venue date', () => {
    expect(bookableDates(7, NOW)).toEqual(['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11']);
    expect(bookableDates(7, ist('2026-10-05 23:59'))[0]).toBe(MON);
    expect(bookableDates(7, ist('2026-10-06 00:00'))[0]).toBe(TUE);
    expect(bookableDates(3, ist('2026-12-30 21:00'))).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });

  it('always offers today, whatever the advance setting', () => {
    for (const advanceDays of [1, 0, -3, 0.4]) expect(bookableDates(advanceDays, NOW)).toEqual([MON]);
    expect(bookableDates(2.9, NOW)).toEqual([MON, TUE]);
  });

  it('never asks the machine for the time or its time zone', () => {
    const local = ['getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getTimezoneOffset', 'toLocaleDateString', 'toLocaleTimeString', 'toLocaleString'] as const;
    const spies = [jest.spyOn(Date, 'now'), ...local.map(method => jest.spyOn(Date.prototype, method))];

    const ctx = contextWith({ pricing: [PEAK], offers: [TWENTY_PERCENT], specials: [{ date: TUE, open: true, from: '08:00', to: '20:00' }] });
    const day = ledger({ '1200 1230': booked('B1'), '1300 1330': held('H1', NOW + MINUTE) });
    istNow(NOW);
    startAtMs(MON, 600);
    addDays(MON, 45);
    weekdayOf(MON);
    isDateKey(MON);
    bookableDates(7, NOW);
    hoursFor(ctx, TUE);
    buildSlots(ctx, day, MON, ME, NOW);
    customStarts(ctx, day, MON, 90, ME, NOW);
    checkRange(ctx, day, range(MON, '11:00', '12:00'), NOW);
    quote(ctx, range(MON, '17:00', '19:00'));
    refundFor(ctx.settings, booking(), NOW);
    displayStatus(booking(), NOW);
    bookingsOutsideHours([booking()], ctx, NOW);
    daySummary(ctx, day, [booking()], MON, NOW);

    const calls = spies.map(spy => spy.mock.calls.length);
    spies.forEach(spy => spy.mockRestore());
    expect(calls).toEqual(spies.map(() => 0));
  });
});

// ---- Operating hours ----------------------------------------------------------

describe('hoursFor', () => {
  it('uses the weekly hours', () => {
    const ctx = contextWith({ hours: { week: { mon: open('06:00', '22:00'), tue: open('7:30', '21:00') } } });
    expect(hoursFor(ctx, MON)).toEqual({ open: true, fromMin: 360, toMin: 1320, special: false });
    expect(hoursFor(ctx, TUE)).toEqual({ open: true, fromMin: 450, toMin: 1260, special: false });
    expect(hoursFor(ctx, addDays(MON, 7))).toEqual({ open: true, fromMin: 360, toMin: 1320, special: false });
  });

  it('is closed on a day staff have switched off or never set', () => {
    const ctx = contextWith({ hours: { week: { mon: open('06:00', '22:00'), tue: { open: false, from: '06:00', to: '22:00' } } } });
    const closed = { open: false, fromMin: 0, toMin: 0, special: false, reason: 'Closed on this day.' };
    expect(hoursFor(ctx, TUE)).toEqual(closed);
    expect(hoursFor(ctx, '2026-10-07')).toEqual(closed);
    expect(hoursFor(contextWith({ hours: {} }), MON)).toEqual(closed);
  });

  it('lets a special date close the day, with its reason', () => {
    const ctx = contextWith({ specials: [{ date: MON, open: false, reason: ' Pitch maintenance ' }] });
    expect(hoursFor(ctx, MON)).toEqual({ open: false, fromMin: 0, toMin: 0, special: true, reason: 'Pitch maintenance' });
    expect(hoursFor(ctx, TUE)).toEqual({ open: true, fromMin: 360, toMin: 1320, special: false });
    expect(hoursFor(contextWith({ specials: [{ date: MON, open: false }] }), MON).reason).toBe('Turf unavailable on this date.');
  });

  it('lets a special date replace the hours, even on a day that is normally closed', () => {
    const ctx = contextWith({
      hours: { week: { mon: open('06:00', '22:00'), tue: { open: false, from: '', to: '' } } },
      specials: [
        { date: MON, open: true, from: '08:00', to: '20:00', reason: 'Tournament day' },
        { date: TUE, open: true, from: '10:00', to: '14:00' },
      ],
    });
    expect(hoursFor(ctx, MON)).toEqual({ open: true, fromMin: 480, toMin: 1200, special: true, reason: 'Tournament day' });
    expect(hoursFor(ctx, TUE)).toEqual({ open: true, fromMin: 600, toMin: 840, special: true });
    expect(hoursFor(ctx, addDays(MON, 7))).toEqual({ open: true, fromMin: 360, toMin: 1320, special: false });
  });

  it('is closed on every date while the turf is switched off', () => {
    const ctx = contextWith({
      settings: settingsWith({ status: 'closed', closedReason: 'Relaying the turf' }),
      specials: [{ date: MON, open: true, from: '08:00', to: '20:00' }],
    });
    expect(hoursFor(ctx, MON)).toEqual({ open: false, fromMin: 0, toMin: 0, reason: 'Relaying the turf' });
    expect(hoursFor(ctx, TUE)).toEqual({ open: false, fromMin: 0, toMin: 0, reason: 'Relaying the turf' });
    expect(hoursFor(contextWith({ settings: settingsWith({ status: 'closed', closedReason: '  ' }) }), MON).reason).toBe('Turf currently unavailable.');
  });

  it.each(['00:00', '24:00'])('reads a closing time of %s as midnight', to => {
    expect(hoursFor(contextWith({ hours: everyDay(open('06:00', to)) }), MON)).toEqual({ open: true, fromMin: 360, toMin: 1440, special: false });
  });

  it('runs to midnight when the closing time is not after the opening time', () => {
    expect(hoursFor(contextWith({ hours: everyDay(open('18:00', '06:00')) }), MON)).toMatchObject({ open: true, fromMin: 1080, toMin: 1440 });
    expect(hoursFor(contextWith({ hours: everyDay(open('06:00', '06:00')) }), MON)).toMatchObject({ open: true, fromMin: 360, toMin: 1440 });
    expect(hoursFor(contextWith({ hours: everyDay(open('00:00', '00:00')) }), MON)).toMatchObject({ open: true, fromMin: 0, toMin: 1440 });
  });

  it('is closed when the times cannot be read', () => {
    for (const hours of [open('', ''), open('six', '22:00'), open('06:00', 'late'), open('06:00', '25:00')]) {
      expect(hoursFor(contextWith({ hours: everyDay(hours) }), MON)).toMatchObject({ open: false, fromMin: 0, toMin: 0, reason: 'Opening hours are not set.' });
    }
    // A special date marked open but saved without its times.
    expect(hoursFor(contextWith({ specials: [{ date: MON, open: true }] }), MON)).toMatchObject({ open: false, reason: 'Opening hours are not set.' });
  });
});

// ---- Fixed slots ----------------------------------------------------------------

describe('slot generation', () => {
  const between = (from: string, to: string, slotMinutes = 60) =>
    contextWith({ hours: everyDay(open(from, to)), settings: settingsWith({ slotMinutes }) });

  it('cuts 6:00 - 11:00 into five hour slots', () => {
    const slots = buildSlots(between('06:00', '11:00'), null, MON, ME, EARLY);
    expect(slots.map(s => s.label)).toEqual([
      '6:00 AM - 7:00 AM',
      '7:00 AM - 8:00 AM',
      '8:00 AM - 9:00 AM',
      '9:00 AM - 10:00 AM',
      '10:00 AM - 11:00 AM',
    ]);
    expect(spans(slots)).toEqual([[360, 420], [420, 480], [480, 540], [540, 600], [600, 660]]);
    expect(slots.every(s => s.state === 'available' && s.price === 800)).toBe(true);
  });

  it('cuts the same hours into ten half-hour slots', () => {
    const slots = buildSlots(between('06:00', '11:00', 30), null, MON, ME, EARLY);
    expect(slots).toHaveLength(10);
    expect(slots.map(s => s.startMin)).toEqual([360, 390, 420, 450, 480, 510, 540, 570, 600, 630]);
    expect(slots.every(s => s.endMin - s.startMin === 30 && s.price === 400)).toBe(true);
    expect(slots[9].label).toBe('10:30 AM - 11:00 AM');
  });

  it('follows the opening hours when staff change them', () => {
    expect(spans(buildSlots(between('07:00', '10:00'), null, MON, ME, EARLY))).toEqual([[420, 480], [480, 540], [540, 600]]);
    expect(spans(buildSlots(between('16:00', '18:00'), null, MON, ME, EARLY))).toEqual([[960, 1020], [1020, 1080]]);
  });

  it('uses special hours on that date only', () => {
    const ctx = contextWith({
      hours: everyDay(open('06:00', '11:00')),
      specials: [{ date: TUE, open: true, from: '08:00', to: '10:00' }, { date: '2026-10-07', open: false, reason: 'Holiday' }],
    });
    expect(buildSlots(ctx, null, MON, ME, EARLY)).toHaveLength(5);
    expect(spans(buildSlots(ctx, null, TUE, ME, EARLY))).toEqual([[480, 540], [540, 600]]);
    expect(buildSlots(ctx, null, '2026-10-07', ME, EARLY)).toEqual([]);
  });

  it('drops the remainder when the slot length does not divide the day', () => {
    expect(spans(buildSlots(between('06:00', '11:00', 90), null, MON, ME, EARLY))).toEqual([[360, 450], [450, 540], [540, 630]]);
    expect(spans(buildSlots(between('06:00', '11:00', 120), null, MON, ME, EARLY))).toEqual([[360, 480], [480, 600]]);
    expect(buildSlots(between('06:00', '06:30'), null, MON, ME, EARLY)).toEqual([]);
  });

  it('ends the last slot at midnight when the turf closes at midnight', () => {
    for (const to of ['00:00', '24:00']) {
      const slots = buildSlots(between('21:00', to), null, MON, ME, EARLY);
      expect(spans(slots)).toEqual([[1260, 1320], [1320, 1380], [1380, 1440]]);
      expect(slots[2].label).toBe('11:00 PM - 12:00 AM');
    }
  });

  it('keeps slots on the half-hour grid when the hours are off it', () => {
    expect(spans(buildSlots(between('06:15', '08:45'), null, MON, ME, EARLY))).toEqual([[390, 450], [450, 510]]);
  });

  it('never makes a slot shorter than one cell, or off the grid', () => {
    expect(spans(buildSlots(between('06:00', '07:00', 0), null, MON, ME, EARLY))).toEqual([[360, 390], [390, 420]]);
    expect(spans(buildSlots(between('06:00', '07:00', 20), null, MON, ME, EARLY))).toEqual([[360, 390], [390, 420]]);
    expect(spans(buildSlots(between('06:00', '09:00', 100), null, MON, ME, EARLY))).toEqual([[360, 450], [450, 540]]);
  });

  it('has no slots when the day or the turf is closed', () => {
    expect(buildSlots(contextWith({ hours: {} }), null, MON, ME, EARLY)).toEqual([]);
    expect(buildSlots(contextWith({ settings: settingsWith({ status: 'closed' }) }), null, MON, ME, EARLY)).toEqual([]);
  });
});

// ---- Cells, ranges and conflicts ----------------------------------------------

describe('overlap', () => {
  // 8:00 - 10:00 is booked.
  const taken = ledger({ '0800 0830 0900 0930': booked('B1') });

  it.each([
    ['8:00', '9:00'],
    ['9:00', '10:00'],
    ['8:30', '9:30'],
    ['9:30', '11:00'],
    ['7:00', '8:30'],
  ])('%s - %s conflicts with a booking of 8:00 - 10:00', (from, to) => {
    expect(overlaps(at(from), at(to), at('8:00'), at('10:00'))).toBe(true);
    expect(conflicts(taken, at(from), at(to), NOW)).toHaveLength(1);
    expect(rangeState(taken, at(from), at(to), ME, NOW)).toBe('booked');
    expect(() => takeCells(taken, at(from), at(to), booked('B2', ME), NOW)).toThrow(ConflictError);
  });

  it.each([
    ['6:00', '8:00'],
    ['10:00', '11:00'],
  ])('%s - %s does not', (from, to) => {
    expect(overlaps(at(from), at(to), at('8:00'), at('10:00'))).toBe(false);
    expect(conflicts(taken, at(from), at(to), NOW)).toEqual([]);
    expect(rangeState(taken, at(from), at(to), ME, NOW)).toBe('available');
    expect(() => takeCells(taken, at(from), at(to), booked('B2', ME), NOW)).not.toThrow();
  });

  it('says what is in the way', () => {
    expect(conflicts(taken, at('7:00'), at('8:30'), NOW)).toEqual([
      { startMin: 480, endMin: 600, state: 'booked', bookingId: 'B1', userId: OTHER },
    ]);
    expect(conflicts(taken, at('8:00'), at('9:00'), NOW, 'B1')).toEqual([]);
  });

  it('makes fixed 8 - 9 and 9 - 10 unavailable around a custom 8:30 - 9:30 booking, and leaves 10 - 11', () => {
    const custom = ledger({ '0830 0900': booked('B1') });
    const slots = buildSlots(contextWith({ hours: everyDay(open('06:00', '11:00')) }), custom, MON, ME, EARLY);
    expect(slots.map(s => [clock(s.startMin), s.state])).toEqual([
      ['6:00 AM', 'available'],
      ['7:00 AM', 'available'],
      ['8:00 AM', 'booked'],
      ['9:00 AM', 'booked'],
      ['10:00 AM', 'available'],
    ]);
  });

  it('lists the half-hour cells of a range', () => {
    expect(cellsFor(at('9:30'), at('11:00'))).toEqual(['0930', '1000', '1030']);
    expect(cellsFor(at('8:00'), at('9:00'))).toEqual(['0800', '0830']);
    expect(cellsFor(at('23:00'), 1440)).toEqual(['2300', '2330']);
    expect(cellsFor(at('9:00'), at('9:00'))).toEqual([]);
  });
});

describe('occupiedRanges', () => {
  it('joins the cells of each booking into one range, in time order', () => {
    const day = ledger({ '1000 1030 1100': booked('B'), '0800 0830': booked('A', ME), '0900 0930': blocked('BLK') });
    expect(occupiedRanges(day, NOW)).toEqual([
      { startMin: 480, endMin: 540, state: 'booked', bookingId: 'A', userId: ME },
      { startMin: 540, endMin: 600, state: 'blocked', bookingId: 'BLK', userId: 'staff:desk' },
      { startMin: 600, endMin: 690, state: 'booked', bookingId: 'B', userId: OTHER },
    ]);
  });

  it('keeps a live hold, with its expiry, and ignores an expired one', () => {
    const day = ledger({ '0800 0830': held('LIVE', NOW + MINUTE), '0900 0930': held('GONE', NOW - 1) });
    expect(occupiedRanges(day, NOW)).toEqual([
      { startMin: 480, endMin: 540, state: 'held', bookingId: 'LIVE', userId: OTHER, expiresAt: NOW + MINUTE },
    ]);
    expect(occupiedRanges(day, NOW + MINUTE)).toEqual([]);
  });

  it('is empty for a day nobody has booked', () => {
    expect(occupiedRanges(null, NOW)).toEqual([]);
    expect(occupiedRanges(undefined, NOW)).toEqual([]);
    expect(occupiedRanges({ date: MON, cells: {} }, NOW)).toEqual([]);
  });
});

describe('range and slot states', () => {
  const day = ledger({
    '0800 0830': booked('PLAYED'),
    '1200 1230': booked('B1'),
    '1300 1330': held('H1', NOW + 5 * MINUTE),
    '1400 1430': held('H2', NOW - 1),
    '1500 1530': blocked('BLK'),
    '1600 1630': booked('M1', ME),
    '1700 1730': held('M2', NOW + MINUTE, ME),
    // A hold of mine that runs out this very millisecond.
    '1800 1830': held('M3', NOW, ME),
  });

  it('counts a held cell only while its hold is live', () => {
    expect(isLive(booked('B'), NOW)).toBe(true);
    expect(isLive(blocked('BLK'), NOW)).toBe(true);
    expect(isLive(held('H', NOW + 1), NOW)).toBe(true);
    expect(isLive(held('H', NOW), NOW)).toBe(false);
    expect(isLive(held('H', NOW - 1), NOW)).toBe(false);
    expect(isLive({ b: 'H', u: OTHER, s: 'held' }, NOW)).toBe(false);
  });

  it('describes a range the way one member sees it', () => {
    const state = (from: string, to: string, userId = ME, nowMs = NOW) => rangeState(day, at(from), at(to), userId, nowMs);
    expect(state('11:00', '12:00')).toBe('available');
    expect(state('12:00', '13:00')).toBe('booked');
    expect(state('13:00', '14:00')).toBe('held');
    expect(state('14:00', '15:00')).toBe('available');
    expect(state('15:00', '16:00')).toBe('blocked');
    expect(state('16:00', '17:00')).toBe('mine');
    expect(state('17:00', '18:00')).toBe('mine');
    expect(state('18:00', '19:00')).toBe('available');
    // Someone else looking at my booking and my hold.
    expect(state('16:00', '17:00', OTHER)).toBe('booked');
    expect(state('17:00', '18:00', OTHER)).toBe('held');
  });

  it('lets a hold go the instant it expires', () => {
    expect(rangeState(day, at('13:00'), at('14:00'), ME, NOW + 5 * MINUTE - 1)).toBe('held');
    expect(rangeState(day, at('13:00'), at('14:00'), ME, NOW + 5 * MINUTE)).toBe('available');
  });

  it('reports the strongest reason when a range touches several bookings', () => {
    const state = (from: string, to: string) => rangeState(day, at(from), at(to), ME, NOW);
    expect(state('12:30', '13:30')).toBe('booked');
    expect(state('13:30', '14:30')).toBe('held');
    expect(state('14:30', '15:30')).toBe('blocked');
    expect(state('15:30', '16:30')).toBe('blocked');
    expect(state('16:00', '18:00')).toBe('mine');
    expect(state('16:30', '17:30')).toBe('mine');
    expect(state('12:30', '16:30')).toBe('blocked');
  });

  it('shows every state on the slot grid', () => {
    const slots = buildSlots(contextWith(), day, MON, ME, NOW);
    expect(slots.map(s => [clock(s.startMin), s.state])).toEqual([
      ['6:00 AM', 'past'],
      ['7:00 AM', 'past'],
      ['8:00 AM', 'past'],
      ['9:00 AM', 'past'],
      // Starts exactly now: too late to book.
      ['10:00 AM', 'past'],
      ['11:00 AM', 'available'],
      ['12:00 PM', 'booked'],
      ['1:00 PM', 'held'],
      ['2:00 PM', 'available'],
      ['3:00 PM', 'blocked'],
      ['4:00 PM', 'mine'],
      ['5:00 PM', 'mine'],
      ['6:00 PM', 'available'],
      ['7:00 PM', 'available'],
      ['8:00 PM', 'available'],
      ['9:00 PM', 'available'],
    ]);
  });

  it('has no past slots on a later day, and only past slots on an earlier one', () => {
    expect(buildSlots(contextWith(), null, TUE, ME, NOW).every(s => s.state === 'available')).toBe(true);
    expect(buildSlots(contextWith(), null, SUN, ME, NOW).every(s => s.state === 'past')).toBe(true);
  });

  it('agrees with itself: an available slot can be taken, a taken one cannot', () => {
    const ctx = contextWith();
    for (const slot of buildSlots(ctx, day, MON, ME, NOW)) {
      const check = checkRange(ctx, day, { date: MON, startMin: slot.startMin, endMin: slot.endMin }, NOW);
      const take = () => takeCells(day, slot.startMin, slot.endMin, booked('NEW', 'newcomer'), NOW);
      if (slot.state === 'available') {
        expect(check).toEqual({ ok: true });
        expect(take).not.toThrow();
      } else if (slot.state === 'past') {
        expect(check.ok).toBe(false);
      } else {
        expect(check.code).toBe('taken');
        expect(take).toThrow(ConflictError);
      }
    }
  });
});

describe('checkRange', () => {
  const ctx = contextWith();

  it('accepts a free time inside opening hours', () => {
    expect(checkRange(ctx, null, range(MON, '11:00', '12:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, undefined, range(TUE, '6:30', '8:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, { date: TUE, cells: {} }, range(TUE, '19:00', '22:00'), NOW)).toEqual({ ok: true });
  });

  it.each([
    ['a start off the half hour', at('11:15'), at('12:15')],
    ['an end off the half hour', at('11:00'), at('11:45')],
    ['a fraction of a minute', 660.5, 720.5],
    ['a start before midnight', -30, 30],
    ['an end after midnight', at('23:30'), 1470],
    ['an empty range', at('11:00'), at('11:00')],
    ['a backwards range', at('12:00'), at('11:00')],
  ])('rejects %s, for staff too', (_what, startMin, endMin) => {
    const expected = { ok: false, code: 'misaligned', message: 'Times must be on the hour or half hour.' };
    expect(checkRange(ctx, null, { date: TUE, startMin, endMin }, NOW)).toEqual(expected);
    expect(checkRange(ctx, null, { date: TUE, startMin, endMin }, NOW, { staff: true })).toEqual(expected);
  });

  it('rejects a date that does not exist, for staff too', () => {
    // 30 February would otherwise be read as 2 March, with a ledger of its own.
    const lateFebruary = ist('2026-02-27 10:00');
    const expected = { ok: false, code: 'closed', message: 'That date is not valid.' };
    for (const date of ['2026-02-30', '2026-3-2', '02-03-2026', '']) {
      expect(checkRange(ctx, null, range(date, '18:00', '19:00'), lateFebruary)).toEqual(expected);
      expect(checkRange(ctx, null, range(date, '18:00', '19:00'), lateFebruary, { staff: true })).toEqual(expected);
    }
    expect(checkRange(ctx, null, range('2026-03-02', '18:00', '19:00'), lateFebruary)).toEqual({ ok: true });
  });

  it('rejects a time that is booked, held or blocked', () => {
    const day = ledger({
      '1200 1230': booked('B1'),
      '1400 1430': held('H1', NOW + MINUTE),
      '1600 1630': blocked('BLK'),
      '1800 1830': held('H2', NOW - 1),
    });
    expect(checkRange(ctx, day, range(MON, '12:30', '13:30'), NOW)).toEqual({ ok: false, code: 'taken', message: 'Selected time is already booked.' });
    expect(checkRange(ctx, day, range(MON, '14:00', '15:00'), NOW)).toEqual({ ok: false, code: 'taken', message: 'Selected time is already booked.' });
    expect(checkRange(ctx, day, range(MON, '15:30', '16:30'), NOW)).toEqual({ ok: false, code: 'taken', message: 'That time is blocked.' });
    // The expired hold no longer counts, and a booking does not conflict with itself.
    expect(checkRange(ctx, day, range(MON, '18:00', '19:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, day, range(MON, '12:00', '13:00'), NOW, { ignoreBookingId: 'B1' })).toEqual({ ok: true });
  });

  it('rejects a closed day, a special closure and a closed turf, each with its reason', () => {
    const closedMonday = contextWith({ hours: { week: { mon: { open: false, from: '06:00', to: '22:00' } } } });
    expect(checkRange(closedMonday, null, range(MON, '11:00', '12:00'), NOW)).toEqual({ ok: false, code: 'closed', message: 'Closed on this day.' });

    const closure = contextWith({ specials: [{ date: MON, open: false, reason: 'Pitch maintenance' }] });
    expect(checkRange(closure, null, range(MON, '11:00', '12:00'), NOW)).toEqual({ ok: false, code: 'closed', message: 'Pitch maintenance' });
    expect(checkRange(closure, null, range(TUE, '11:00', '12:00'), NOW)).toEqual({ ok: true });

    const turfClosed = contextWith({ settings: settingsWith({ status: 'closed', closedReason: 'Relaying the turf' }) });
    expect(checkRange(turfClosed, null, range(TUE, '11:00', '12:00'), NOW)).toEqual({ ok: false, code: 'closed', message: 'Relaying the turf' });
  });

  it('allows a booking exactly at opening and exactly up to closing, and nothing beyond', () => {
    const outside = { ok: false, code: 'outside-hours', message: 'Open 6:00 AM - 10:00 PM on this date.' };
    expect(checkRange(ctx, null, range(TUE, '6:00', '7:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, null, range(TUE, '21:00', '22:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, null, range(TUE, '5:30', '6:30'), NOW)).toEqual(outside);
    expect(checkRange(ctx, null, range(TUE, '5:00', '6:00'), NOW)).toEqual(outside);
    expect(checkRange(ctx, null, range(TUE, '21:30', '22:30'), NOW)).toEqual(outside);
    expect(checkRange(ctx, null, range(TUE, '22:00', '23:00'), NOW)).toEqual(outside);
  });

  it('allows the last hour before midnight when the turf closes at midnight', () => {
    for (const to of ['00:00', '24:00']) {
      const late = contextWith({ hours: everyDay(open('06:00', to)) });
      expect(checkRange(late, null, { date: TUE, startMin: at('23:00'), endMin: 1440 }, NOW)).toEqual({ ok: true });
      expect(checkRange(late, null, range(TUE, '5:00', '6:00'), NOW)).toEqual({ ok: false, code: 'outside-hours', message: 'Open 6:00 AM - 12:00 AM on this date.' });
    }
  });

  it('holds a special date to its own hours', () => {
    const special = contextWith({ specials: [{ date: TUE, open: true, from: '08:00', to: '20:00' }] });
    const outside = { ok: false, code: 'outside-hours', message: 'Open 8:00 AM - 8:00 PM on this date.' };
    expect(checkRange(special, null, range(TUE, '7:00', '8:00'), NOW)).toEqual(outside);
    expect(checkRange(special, null, range(TUE, '8:00', '9:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(special, null, range(TUE, '19:00', '20:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(special, null, range(TUE, '19:30', '20:30'), NOW)).toEqual(outside);
  });

  it('enforces the minimum and the maximum length', () => {
    expect(checkRange(ctx, null, range(TUE, '9:00', '9:30'), NOW)).toEqual({ ok: false, code: 'too-short', message: 'The minimum booking is 1 hr.' });
    expect(checkRange(ctx, null, range(TUE, '9:00', '10:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, null, range(TUE, '9:00', '12:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, null, range(TUE, '9:00', '12:30'), NOW)).toEqual({ ok: false, code: 'too-long', message: 'The maximum booking is 3 hr.' });

    const ninety = contextWith({ settings: settingsWith({ minMinutes: 90 }) });
    expect(checkRange(ninety, null, range(TUE, '9:00', '10:00'), NOW)).toEqual({ ok: false, code: 'too-short', message: 'The minimum booking is 1.5 hr.' });
  });

  it('never lets a member book more than four hours, whatever the setting', () => {
    const generous = contextWith({ settings: settingsWith({ maxMinutes: 600 }) });
    expect(checkRange(generous, null, range(TUE, '9:00', '13:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(generous, null, range(TUE, '9:00', '13:30'), NOW)).toEqual({ ok: false, code: 'too-long', message: 'The maximum booking is 4 hr.' });
  });

  it('rejects a time that has started, including one starting this instant', () => {
    const past = { ok: false, code: 'past', message: 'That time has already started.' };
    expect(checkRange(ctx, null, range(MON, '9:00', '10:00'), NOW)).toEqual(past);
    expect(checkRange(ctx, null, range(MON, '9:30', '10:30'), NOW)).toEqual(past);
    expect(checkRange(ctx, null, range(MON, '10:00', '11:00'), NOW)).toEqual(past);
    expect(checkRange(ctx, null, range(MON, '10:00', '11:00'), NOW - 1)).toEqual({ ok: true });
    expect(checkRange(ctx, null, range(MON, '10:30', '11:30'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, null, range(SUN, '18:00', '19:00'), NOW)).toEqual(past);
  });

  it('opens exactly the advance window, and moves it at venue midnight', () => {
    const tooFar = { ok: false, code: 'too-far', message: 'Bookings open 7 days ahead.' };
    expect(checkRange(ctx, null, range('2026-10-11', '18:00', '19:00'), NOW)).toEqual({ ok: true });
    expect(checkRange(ctx, null, range('2026-10-12', '18:00', '19:00'), NOW)).toEqual(tooFar);
    expect(checkRange(ctx, null, range('2026-10-12', '18:00', '19:00'), ist('2026-10-05 23:59'))).toEqual(tooFar);
    expect(checkRange(ctx, null, range('2026-10-12', '18:00', '19:00'), ist('2026-10-06 00:00'))).toEqual({ ok: true });
  });

  it('accepts every date it offers, and not the day after', () => {
    for (const advanceDays of [0, 1, 3, 7, 30]) {
      const window = contextWith({ settings: settingsWith({ advanceDays }) });
      const dates = bookableDates(advanceDays, NOW);
      for (const date of dates) expect(checkRange(window, null, range(date, '18:00', '19:00'), NOW)).toEqual({ ok: true });
      expect(checkRange(window, null, range(addDays(dates[dates.length - 1], 1), '18:00', '19:00'), NOW).code).toBe('too-far');
    }
  });

  describe('for staff', () => {
    const staff = { staff: true };

    it('allows a closed day, with a warning', () => {
      const closure = contextWith({ specials: [{ date: TUE, open: false, reason: 'Pitch maintenance' }] });
      expect(checkRange(closure, null, range(TUE, '11:00', '12:00'), NOW, staff)).toEqual({ ok: true, warning: 'Pitch maintenance' });
      const turfClosed = contextWith({ settings: settingsWith({ status: 'closed', closedReason: 'Relaying the turf' }) });
      expect(checkRange(turfClosed, null, range(TUE, '11:00', '12:00'), NOW, staff)).toEqual({ ok: true, warning: 'Relaying the turf' });
    });

    it('allows a time outside opening hours, with a warning', () => {
      expect(checkRange(ctx, null, range(TUE, '5:00', '6:00'), NOW, staff)).toEqual({ ok: true, warning: 'Open 6:00 AM - 10:00 PM on this date.' });
      expect(checkRange(ctx, null, range(TUE, '21:30', '23:00'), NOW, staff)).toEqual({ ok: true, warning: 'Open 6:00 AM - 10:00 PM on this date.' });
    });

    it('allows a time that has started, with a warning', () => {
      expect(checkRange(ctx, null, range(MON, '9:30', '10:30'), NOW, staff)).toEqual({ ok: true, warning: 'That time has already started.' });
    });

    it('is not held to the minimum, the maximum or the advance window', () => {
      expect(checkRange(ctx, null, range(TUE, '9:00', '9:30'), NOW, staff)).toEqual({ ok: true });
      expect(checkRange(ctx, null, range(TUE, '9:00', '15:00'), NOW, staff)).toEqual({ ok: true });
      expect(checkRange(ctx, null, range('2026-12-25', '9:00', '10:00'), NOW, staff)).toEqual({ ok: true });
    });

    it('still warns about a started time when the booking is also short or long', () => {
      const started = { ok: true, warning: 'That time has already started.' };
      expect(checkRange(ctx, null, range(MON, '9:30', '10:00'), NOW, staff)).toEqual(started);
      expect(checkRange(ctx, null, range(MON, '9:00', '15:00'), NOW, staff)).toEqual(started);
    });

    it('can never book over something else', () => {
      const day = ledger({ '1200 1230': booked('B1'), '1600 1630': blocked('BLK') });
      expect(checkRange(ctx, day, range(MON, '12:00', '13:00'), NOW, staff)).toEqual({ ok: false, code: 'taken', message: 'Selected time is already booked.' });
      expect(checkRange(ctx, day, range(MON, '16:30', '17:30'), NOW, staff)).toEqual({ ok: false, code: 'taken', message: 'That time is blocked.' });
      expect(checkRange(ctx, day, range(MON, '12:00', '13:00'), NOW, { staff: true, ignoreBookingId: 'B1' })).toEqual({ ok: true });
    });
  });
});

describe('takeCells and releaseCells', () => {
  it('adds the cells of a new booking and keeps everyone else', () => {
    const before = ledger({ '0800 0830': booked('A') });
    const cells = takeCells(before, at('9:00'), at('10:00'), booked('B', ME), NOW);
    expect(cells).toStrictEqual({ '0800': booked('A'), '0830': booked('A'), '0900': booked('B', ME), '0930': booked('B', ME) });
    expect(before.cells).toStrictEqual({ '0800': booked('A'), '0830': booked('A') });
  });

  it('starts the ledger of a day nobody has booked', () => {
    const expected = { '2300': blocked('BLK'), '2330': blocked('BLK') };
    expect(takeCells(null, at('23:00'), 1440, blocked('BLK'), NOW)).toStrictEqual(expected);
    expect(takeCells(undefined, at('23:00'), 1440, blocked('BLK'), NOW)).toStrictEqual(expected);
  });

  it('throws ConflictError when any part of the range is taken', () => {
    const day = ledger({ '0800 0830': booked('A'), '0900 0930': held('H', NOW + MINUTE), '1000 1030': blocked('BLK') });
    for (const [from, to] of [['8:30', '9:00'], ['9:00', '10:00'], ['10:30', '11:30'], ['7:00', '12:00']]) {
      expect(() => takeCells(day, at(from), at(to), booked('B', ME), NOW)).toThrow(ConflictError);
    }

    let caught: unknown;
    try {
      takeCells(day, at('7:00'), at('12:00'), booked('B', ME), NOW);
    } catch (error) {
      caught = error;
    }
    const conflict = caught as ConflictError;
    expect(conflict).toBeInstanceOf(Error);
    expect(conflict.name).toBe('ConflictError');
    expect(conflict.message).toBe('Selected time is already booked.');
    expect(conflict.conflicts.map(c => c.bookingId)).toEqual(['A', 'H', 'BLK']);
  });

  it('overwrites an expired hold without leaving its expiry behind', () => {
    const day = ledger({ '0800 0830': held('OLD', NOW - 1) });
    expect(takeCells(day, at('8:00'), at('9:00'), booked('B', ME), NOW)).toStrictEqual({
      '0800': { b: 'B', u: ME, s: 'booked' },
      '0830': { b: 'B', u: ME, s: 'booked' },
    });
    // A new hold over half of it carries its own expiry; the rest of the old hold stays dead.
    const cells = takeCells(day, at('8:00'), at('8:30'), held('NEW', NOW + 5 * MINUTE, ME), NOW);
    expect(cells).toStrictEqual({
      '0800': { b: 'NEW', u: ME, s: 'held', x: NOW + 5 * MINUTE },
      '0830': { b: 'OLD', u: OTHER, s: 'held', x: NOW - 1 },
    });
    expect(conflicts({ date: MON, cells }, at('8:30'), at('9:00'), NOW)).toEqual([]);
  });

  it('treats a hold as gone from the instant it expires', () => {
    const day = ledger({ '0800 0830': held('OLD', NOW) });
    expect(() => takeCells(day, at('8:00'), at('9:00'), booked('B', ME), NOW - 1)).toThrow(ConflictError);
    expect(() => takeCells(day, at('8:00'), at('9:00'), booked('B', ME), NOW)).not.toThrow();
  });

  it('lets a booking take its own cells again, which is how a hold is confirmed', () => {
    const day = ledger({ '0800 0830': held('H', NOW + MINUTE, ME), '0900': booked('A') });
    expect(takeCells(day, at('8:00'), at('9:00'), booked('H', ME), NOW)).toStrictEqual({
      '0800': { b: 'H', u: ME, s: 'booked' },
      '0830': { b: 'H', u: ME, s: 'booked' },
      '0900': booked('A'),
    });
  });

  it('releases the cells of that booking and nothing else', () => {
    const { cells } = ledger({ '0800 0830': booked('A'), '0900 0930': booked('B'), '1000': held('A', NOW + MINUTE) });
    expect(releaseCells(cells, 'A')).toStrictEqual({ '0900': booked('B'), '0930': booked('B') });
    expect(releaseCells(cells, 'NOBODY')).toStrictEqual(cells);
    expect(releaseCells(undefined, 'A')).toStrictEqual({});
    expect(Object.keys(cells)).toHaveLength(5);
  });

  it('frees the time for the next booking', () => {
    const day = ledger({ '0800 0830': booked('A') });
    const freed = { date: MON, cells: releaseCells(day.cells, 'A') };
    expect(() => takeCells(freed, at('8:00'), at('9:00'), booked('B', ME), NOW)).not.toThrow();
  });

  it('survives a damaged entry in the ledger', () => {
    const cells = { '0800': booked('A'), '0830': null, '0900': booked('B') } as unknown as Record<string, Cell>;
    expect(occupiedRanges({ date: MON, cells }, NOW)).toHaveLength(2);
    expect(releaseCells(cells, 'A')).toStrictEqual({ '0900': booked('B') });
  });
});

describe('toggleSlot', () => {
  const slot = (from: string, to: string): Slot => ({
    startMin: at(from),
    endMin: at(to),
    label: rangeLabel(at(from), at(to)),
    state: 'available',
    price: 800,
  });
  const six = slot('6:00', '7:00');
  const seven = slot('7:00', '8:00');
  const eight = slot('8:00', '9:00');
  const nine = slot('9:00', '10:00');

  it('starts a selection with any slot', () => {
    expect(toggleSlot([], eight)).toEqual({ selected: [eight] });
  });

  it('grows the selection forwards', () => {
    const two = toggleSlot([seven], eight);
    expect(two).toEqual({ selected: [seven, eight] });
    expect(toggleSlot(two.selected, nine)).toEqual({ selected: [seven, eight, nine] });
  });

  it('grows the selection backwards, keeping time order', () => {
    const two = toggleSlot([eight], seven);
    expect(two).toEqual({ selected: [seven, eight] });
    expect(toggleSlot(two.selected, six)).toEqual({ selected: [six, seven, eight] });
  });

  it('rejects a slot that would leave a gap', () => {
    expect(CONSECUTIVE_MESSAGE).toBe('Please select consecutive time slots.');
    expect(toggleSlot([six], eight)).toEqual({ selected: [six], error: CONSECUTIVE_MESSAGE });
    expect(toggleSlot([eight, nine], six)).toEqual({ selected: [eight, nine], error: CONSECUTIVE_MESSAGE });
  });

  it('removes a slot from either end', () => {
    expect(toggleSlot([six, seven, eight], six)).toEqual({ selected: [seven, eight] });
    expect(toggleSlot([six, seven, eight], eight)).toEqual({ selected: [six, seven] });
    expect(toggleSlot([six], six)).toEqual({ selected: [] });
  });

  it('does not remove a slot from the middle', () => {
    expect(toggleSlot([six, seven, eight], seven)).toEqual({
      selected: [six, seven, eight],
      error: 'Remove slots from either end of your selection.',
    });
  });

  it('leaves the selection it was given untouched', () => {
    const selected = Object.freeze([seven, eight]) as Slot[];
    expect(toggleSlot(selected, nine).selected).toHaveLength(3);
    expect(toggleSlot(selected, seven).selected).toHaveLength(1);
    expect(selected).toEqual([seven, eight]);
  });
});

// ---- Pricing ------------------------------------------------------------------

describe('pricing', () => {
  const WEEKDAYS_900: PricingRule = { id: 'weekday', name: 'Weekdays', days: [1, 2, 3, 4, 5], pricePerHour: 900 };
  const WEEKEND_1100: PricingRule = { id: 'weekend', name: 'Weekend', days: [0, 6], pricePerHour: 1100 };
  /** Diwali 2026, a Sunday. */
  const DIWALI = '2026-11-08';
  const DIWALI_1500: PricingRule = { id: 'diwali', name: 'Diwali', dates: [DIWALI], pricePerHour: 1500 };

  it('charges the base price where no rule matches', () => {
    const ctx = contextWith();
    expect(rateAt(ctx, MON, at('9:00'))).toEqual({ pricePerHour: 800 });
    expect(priceRange(ctx, MON, at('9:00'), at('10:00'))).toEqual({
      base: 800,
      lines: [{ fromMin: 540, toMin: 600, pricePerHour: 800, amount: 800 }],
    });
    expect(priceRange(ctx, MON, at('9:00'), at('9:30')).base).toBe(400);
    expect(priceRange(ctx, MON, at('9:00'), at('10:30')).base).toBe(1200);
  });

  it('has no price until staff set one', () => {
    for (const basePricePerHour of [null, 0]) {
      const ctx = contextWith({ settings: settingsWith({ basePricePerHour }) });
      expect(rateAt(ctx, MON, at('9:00'))).toBeNull();
      expect(priceRange(ctx, MON, at('9:00'), at('10:00'))).toEqual({ base: null, lines: [] });
      expect(buildSlots(ctx, null, MON, ME, EARLY).every(s => s.price === null)).toBe(true);
    }
  });

  it('tells weekdays from the weekend', () => {
    const ctx = contextWith({ pricing: [WEEKDAYS_900, WEEKEND_1100] });
    expect(rateAt(ctx, MON, at('9:00'))).toEqual({ pricePerHour: 900, ruleId: 'weekday' });
    expect(rateAt(ctx, '2026-10-09', at('9:00'))).toEqual({ pricePerHour: 900, ruleId: 'weekday' });
    expect(rateAt(ctx, SAT, at('9:00'))).toEqual({ pricePerHour: 1100, ruleId: 'weekend' });
    expect(rateAt(ctx, '2026-10-11', at('9:00'))).toEqual({ pricePerHour: 1100, ruleId: 'weekend' });
  });

  it('applies a peak window from its first cell up to, not including, its end', () => {
    const ctx = contextWith({ pricing: [PEAK] });
    expect(rateAt(ctx, MON, at('17:30'))).toEqual({ pricePerHour: 800 });
    expect(rateAt(ctx, MON, at('18:00'))).toEqual({ pricePerHour: 1200, ruleId: 'peak' });
    expect(rateAt(ctx, MON, at('21:30'))).toEqual({ pricePerHour: 1200, ruleId: 'peak' });
    expect(rateAt(ctx, MON, at('22:00'))).toEqual({ pricePerHour: 800 });
  });

  it('reads a window with one end blank, or ending at midnight', () => {
    const rate = (rule: Partial<PricingRule>, time: string) =>
      rateAt(contextWith({ pricing: [{ id: 'r', name: 'Rule', pricePerHour: 500, ...rule }] }), MON, at(time))?.pricePerHour;
    expect(rate({ from: '20:00', to: '00:00' }, '23:30')).toBe(500);
    expect(rate({ from: '20:00', to: '24:00' }, '19:30')).toBe(800);
    expect(rate({ from: '20:00' }, '23:30')).toBe(500);
    expect(rate({ to: '09:00' }, '6:00')).toBe(500);
    expect(rate({ to: '09:00' }, '9:00')).toBe(800);
    expect(rate({ from: '', to: '' }, '13:00')).toBe(500);
  });

  it('lets a special-date rule beat weekday and time rules of the same priority', () => {
    const ctx = contextWith({ pricing: [WEEKEND_1100, PEAK, DIWALI_1500] });
    expect(rateAt(ctx, DIWALI, at('10:00'))).toEqual({ pricePerHour: 1500, ruleId: 'diwali' });
    expect(rateAt(ctx, DIWALI, at('19:00'))).toEqual({ pricePerHour: 1500, ruleId: 'diwali' });
    // The Sunday after: the weekday rule is more specific than the time window.
    expect(rateAt(ctx, '2026-11-15', at('19:00'))).toEqual({ pricePerHour: 1100, ruleId: 'weekend' });
    expect(rateAt(ctx, MON, at('19:00'))).toEqual({ pricePerHour: 1200, ruleId: 'peak' });
  });

  it('puts priority before everything else', () => {
    const ctx = contextWith({ pricing: [DIWALI_1500, { ...PEAK, priority: 5 }] });
    expect(rateAt(ctx, DIWALI, at('19:00'))).toEqual({ pricePerHour: 1200, ruleId: 'peak' });
    expect(rateAt(ctx, DIWALI, at('10:00'))).toEqual({ pricePerHour: 1500, ruleId: 'diwali' });
  });

  it('falls back to staff order between equal rules', () => {
    const ctx = contextWith({
      pricing: [
        { id: 'second', name: 'B', pricePerHour: 700, order: 2 },
        { id: 'first', name: 'A', pricePerHour: 750, order: 1 },
      ],
    });
    expect(rateAt(ctx, MON, at('9:00'))).toEqual({ pricePerHour: 750, ruleId: 'first' });
  });

  it('prices a week the way the sample rules read', () => {
    // The shape the admin app saves: blank arrays and strings mean "any".
    const ctx = contextWith({
      pricing: [
        { id: 'evening', name: 'Evening peak', days: [], dates: [], from: '18:00', to: '22:00', pricePerHour: 1000, priority: 1, active: true, order: 0 },
        { id: 'weekend', name: 'Weekend', days: [0, 6], dates: [], from: '', to: '', pricePerHour: 1000, priority: 1, active: true, order: 1 },
        { id: 'weekend-evening', name: 'Weekend evening', days: [0, 6], dates: [], from: '18:00', to: '23:00', pricePerHour: 1200, priority: 2, active: true, order: 2 },
      ],
    });
    expect(rateAt(ctx, MON, at('10:00'))).toEqual({ pricePerHour: 800 });
    expect(rateAt(ctx, MON, at('19:00'))).toEqual({ pricePerHour: 1000, ruleId: 'evening' });
    expect(rateAt(ctx, SAT, at('10:00'))).toEqual({ pricePerHour: 1000, ruleId: 'weekend' });
    expect(rateAt(ctx, SAT, at('19:00'))).toEqual({ pricePerHour: 1200, ruleId: 'weekend-evening' });
    expect(rateAt(ctx, SAT, at('22:30'))).toEqual({ pricePerHour: 1200, ruleId: 'weekend-evening' });
  });

  it('ignores a rule that is switched off or has no usable price', () => {
    const broken = [{ ...PEAK, active: false }, { ...PEAK, id: 'negative', pricePerHour: -1 }, { ...PEAK, id: 'nan', pricePerHour: NaN }];
    expect(rateAt(contextWith({ pricing: broken }), MON, at('19:00'))).toEqual({ pricePerHour: 800 });
  });

  it('treats a rule priced at zero as a free hour, not as no price', () => {
    const ctx = contextWith({ pricing: [{ ...PEAK, id: 'free', pricePerHour: 0 }] });
    expect(rateAt(ctx, MON, at('19:00'))).toEqual({ pricePerHour: 0, ruleId: 'free' });
    expect(priceRange(ctx, MON, at('19:00'), at('20:00')).base).toBe(0);
  });

  it('splits a range that spans two rates into lines, and adds them up', () => {
    const ctx = contextWith({ pricing: [PEAK] });
    expect(priceRange(ctx, MON, at('17:00'), at('19:00'))).toEqual({
      base: 2000,
      lines: [
        { fromMin: 1020, toMin: 1080, pricePerHour: 800, amount: 800 },
        { fromMin: 1080, toMin: 1140, pricePerHour: 1200, amount: 1200, ruleId: 'peak' },
      ],
    });
    expect(priceRange(ctx, MON, at('17:30'), at('18:30'))).toEqual({
      base: 1000,
      lines: [
        { fromMin: 1050, toMin: 1080, pricePerHour: 800, amount: 400 },
        { fromMin: 1080, toMin: 1110, pricePerHour: 1200, amount: 600, ruleId: 'peak' },
      ],
    });
    // One rate throughout stays one line.
    expect(priceRange(ctx, MON, at('18:00'), at('20:00'))).toEqual({
      base: 2400,
      lines: [{ fromMin: 1080, toMin: 1200, pricePerHour: 1200, amount: 2400, ruleId: 'peak' }],
    });
  });

  it('gives no price at all when part of the range has none', () => {
    const ctx = contextWith({ settings: settingsWith({ basePricePerHour: null }), pricing: [PEAK] });
    expect(priceRange(ctx, MON, at('18:00'), at('19:00')).base).toBe(1200);
    expect(priceRange(ctx, MON, at('17:00'), at('19:00'))).toEqual({ base: null, lines: [] });
    expect(quote(ctx, range(MON, '17:00', '19:00'))).toEqual({ base: null, lines: [], discount: 0, total: null, offerId: null, offerTitle: null });
  });

  it('keeps amounts in whole rupees', () => {
    const ctx = contextWith({ settings: settingsWith({ basePricePerHour: 825 }) });
    expect(priceRange(ctx, MON, at('9:00'), at('9:30')).base).toBe(413);
    expect(priceRange(ctx, MON, at('9:00'), at('10:30')).base).toBe(1238);
  });

  it('puts the price of each slot on the grid', () => {
    const ctx = contextWith({ hours: everyDay(open('16:00', '20:00')), pricing: [PEAK] });
    expect(buildSlots(ctx, null, MON, ME, EARLY).map(s => s.price)).toEqual([800, 800, 1200, 1200]);
    // Half-hour starts: 5:30 - 6:30 PM is half an hour at each rate.
    expect(customStarts(ctx, null, MON, 60, ME, EARLY).map(s => s.price)).toEqual([800, 800, 800, 1000, 1200, 1200, 1200]);
  });
});

describe('offers', () => {
  const hour = range(MON, '9:00', '10:00');

  it('takes a percentage off', () => {
    expect(quote(contextWith({ offers: [TWENTY_PERCENT] }), hour)).toEqual({
      base: 800,
      lines: [{ fromMin: 540, toMin: 600, pricePerHour: 800, amount: 800 }],
      discount: 160,
      total: 640,
      offerId: 'p20',
      offerTitle: '20% off',
    });
  });

  it('takes a flat amount off', () => {
    expect(quote(contextWith({ offers: [FLAT_150] }), hour)).toMatchObject({ base: 800, discount: 150, total: 650, offerId: 'f150', offerTitle: '150 off' });
  });

  it('caps the discount', () => {
    const half = offer({ discountType: 'percent', discountValue: 50, maxDiscount: 300 });
    expect(discountOf(half, 1600)).toBe(300);
    expect(discountOf(half, 400)).toBe(200);
    expect(quote(contextWith({ offers: [half] }), range(MON, '9:00', '11:00'))).toMatchObject({ base: 1600, discount: 300, total: 1300 });
    // No cap when it is blank or zero.
    expect(discountOf(offer({ discountType: 'percent', discountValue: 50, maxDiscount: null }), 1600)).toBe(800);
    expect(discountOf(offer({ discountType: 'percent', discountValue: 50, maxDiscount: 0 }), 1600)).toBe(800);
  });

  it('needs the minimum amount', () => {
    const big = offer({ discountType: 'flat', discountValue: 100, minAmount: 1200 });
    expect(offerApplies(big, MON, at('9:00'), at('10:00'), 800, false)).toBe(false);
    expect(offerApplies(big, MON, at('9:00'), at('10:30'), 1200, false)).toBe(true);
    expect(quote(contextWith({ offers: [big] }), hour)).toMatchObject({ discount: 0, total: 800, offerId: null, offerTitle: null });
    expect(quote(contextWith({ offers: [big] }), range(MON, '9:00', '10:30'))).toMatchObject({ base: 1200, discount: 100, total: 1100 });
  });

  it('applies on its weekdays, to a booking that sits wholly inside its time window', () => {
    const mornings = offer({ discountType: 'percent', discountValue: 20, days: [1, 2, 3, 4, 5], from: '06:00', to: '15:00' });
    const applies = (date: string, from: string, to: string) => offerApplies(mornings, date, at(from), at(to), 800, false);
    expect(applies(MON, '9:00', '10:00')).toBe(true);
    expect(applies(MON, '6:00', '7:00')).toBe(true);
    expect(applies(MON, '14:00', '15:00')).toBe(true);
    expect(applies(MON, '14:30', '15:30')).toBe(false);
    expect(applies(MON, '5:30', '6:30')).toBe(false);
    expect(applies(MON, '15:00', '16:00')).toBe(false);
    expect(applies(SAT, '9:00', '10:00')).toBe(false);
    expect(applies(SUN, '9:00', '10:00')).toBe(false);
  });

  it('covers its date window, both ends included', () => {
    const festival = offer({ discountType: 'flat', discountValue: 100, startDate: '2026-10-05', endDate: '2026-10-07' });
    const applies = (date: string) => offerApplies(festival, date, at('9:00'), at('10:00'), 800, false);
    expect(['2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08'].map(applies)).toEqual([false, true, true, true, false]);
    expect(offerApplies(offer({ discountType: 'flat', discountValue: 100, startDate: '', endDate: '' }), MON, 540, 600, 800, false)).toBe(true);
  });

  it('keeps a first-booking offer for the first booking', () => {
    const welcome = offer({ id: 'welcome', title: 'Welcome', discountType: 'flat', discountValue: 200, firstBookingOnly: true });
    const ctx = contextWith({ offers: [welcome] });
    expect(quote(ctx, hour, { isFirstBooking: true })).toMatchObject({ discount: 200, total: 600, offerId: 'welcome' });
    expect(quote(ctx, hour, { isFirstBooking: false })).toMatchObject({ discount: 0, total: 800, offerId: null });
    expect(quote(ctx, hour)).toMatchObject({ discount: 0, total: 800, offerId: null });
  });

  it('applies the single best offer, not the sum', () => {
    const ten = offer({ id: 'p10', title: '10% off', discountType: 'percent', discountValue: 10 });
    const cappedHalf = offer({ id: 'p50', title: 'Half price', discountType: 'percent', discountValue: 50, maxDiscount: 100 });
    expect(quote(contextWith({ offers: [ten, FLAT_150, cappedHalf] }), hour)).toMatchObject({ discount: 150, total: 650, offerId: 'f150', offerTitle: '150 off' });
    // On a longer booking the percentage is worth more than the flat amount.
    expect(quote(contextWith({ offers: [TWENTY_PERCENT, FLAT_150] }), range(MON, '9:00', '11:00'))).toMatchObject({ base: 1600, discount: 320, offerId: 'p20' });
  });

  it('breaks a tie between offers by staff order', () => {
    const later = offer({ id: 'later', title: 'Later', discountType: 'flat', discountValue: 100, order: 2 });
    const sooner = offer({ id: 'sooner', title: 'Sooner', discountType: 'flat', discountValue: 100, order: 1 });
    expect(quote(contextWith({ offers: [later, sooner] }), hour)).toMatchObject({ discount: 100, offerId: 'sooner' });
  });

  it('never takes the price below zero', () => {
    expect(quote(contextWith({ offers: [offer({ discountType: 'flat', discountValue: 5000 })] }), hour)).toMatchObject({ base: 800, discount: 800, total: 0 });
    expect(quote(contextWith({ offers: [offer({ discountType: 'percent', discountValue: 150 })] }), hour)).toMatchObject({ base: 800, discount: 800, total: 0 });
    expect(discountOf(offer({ discountType: 'flat', discountValue: -50 }), 800)).toBe(0);
  });

  it('ignores an offer that is switched off or display-only', () => {
    const quiet = [
      { ...TWENTY_PERCENT, active: false },
      offer({ id: 'banner', title: 'Two sports, one fee' }),
      offer({ id: 'none', title: 'No discount', discountType: 'none', discountValue: 20 }),
      offer({ id: 'zero', title: 'Zero', discountType: 'percent', discountValue: 0 }),
    ];
    expect(quote(contextWith({ offers: quiet }), hour)).toMatchObject({ base: 800, discount: 0, total: 800, offerId: null, offerTitle: null });
    expect(quote(contextWith(), hour)).toMatchObject({ base: 800, discount: 0, total: 800, offerId: null, offerTitle: null });
  });

  it('gives no discount for a display-only offer, even one that still carries an old value', () => {
    expect(discountOf(offer({ discountType: 'none', discountValue: 20 }), 800)).toBe(0);
    expect(discountOf(offer({ discountValue: 20 }), 800)).toBe(0);
  });

  it('works out the discount on the whole booking when it spans two rates', () => {
    const ctx = contextWith({ pricing: [PEAK], offers: [TWENTY_PERCENT] });
    expect(quote(ctx, range(MON, '17:00', '19:00'))).toMatchObject({ base: 2000, discount: 400, total: 1600, offerId: 'p20' });
  });

  it('rounds a percentage to whole rupees', () => {
    expect(discountOf(offer({ discountType: 'percent', discountValue: 15 }), 850)).toBe(128);
  });
});

// ---- Bookings -------------------------------------------------------------------

describe('refundFor', () => {
  // A 1,000 rupee booking at 6:00 PM on Monday. More than 4 hours ahead refunds
  // everything, 2 to 4 hours half, less than 2 hours nothing; the app stops
  // taking cancellations 2 hours before.
  const settings = settingsWith();
  const evening = booking();
  const refundAt = (time: string) => refundFor(settings, evening, ist(`2026-10-05 ${time}`));

  it('refunds in full with more than four hours to go', () => {
    expect(refundAt('12:00')).toEqual({ allowed: true, hoursLeft: 6, percent: 100, amount: 1000 });
    expect(refundAt('14:00')).toEqual({ allowed: true, hoursLeft: 4, percent: 100, amount: 1000 });
  });

  it('refunds half between two and four hours before', () => {
    expect(refundAt('14:01')).toMatchObject({ allowed: true, percent: 50, amount: 500 });
    expect(refundAt('15:00')).toEqual({ allowed: true, hoursLeft: 3, percent: 50, amount: 500 });
    expect(refundAt('16:00')).toEqual({ allowed: true, hoursLeft: 2, percent: 50, amount: 500 });
  });

  it('refunds nothing, and closes cancellation, inside the last two hours', () => {
    expect(refundAt('16:01')).toMatchObject({ allowed: false, percent: 0, amount: 0 });
    expect(refundAt('17:30')).toEqual({ allowed: false, hoursLeft: 0.5, percent: 0, amount: 0 });
  });

  it('refunds nothing once the booking has started', () => {
    expect(refundAt('18:00')).toEqual({ allowed: false, hoursLeft: 0, percent: 0, amount: 0 });
    expect(refundAt('18:30')).toEqual({ allowed: false, hoursLeft: -0.5, percent: 0, amount: 0 });
  });

  it('keeps the cut-off separate from the refund tiers', () => {
    const strict = settingsWith({ cancelCutoffHours: 6 });
    expect(refundFor(strict, evening, ist('2026-10-05 13:00'))).toEqual({ allowed: false, hoursLeft: 5, percent: 100, amount: 1000 });
    const relaxed = settingsWith({ cancelCutoffHours: 0 });
    expect(refundFor(relaxed, evening, ist('2026-10-05 17:59'))).toMatchObject({ allowed: true, percent: 0 });
    expect(refundFor(relaxed, evening, ist('2026-10-05 18:00'))).toMatchObject({ allowed: false });
  });

  it('reads the tiers in any order, without reordering the settings', () => {
    const tiers = Object.freeze([
      { hoursBefore: 2, refundPercent: 50 },
      { hoursBefore: 24, refundPercent: 100 },
      { hoursBefore: 4, refundPercent: 75 },
    ]);
    const shuffled = settingsWith({ cancellationTiers: tiers as TurfSettings['cancellationTiers'] });
    expect(refundFor(shuffled, evening, ist('2026-10-04 12:00')).percent).toBe(100);
    expect(refundFor(shuffled, evening, ist('2026-10-05 10:00')).percent).toBe(75);
    expect(refundFor(shuffled, evening, ist('2026-10-05 15:00')).percent).toBe(50);
    expect(tiers.map(t => t.hoursBefore)).toEqual([2, 24, 4]);
  });

  it('refunds nothing without a policy or a price', () => {
    expect(refundFor(settingsWith({ cancellationTiers: [] }), evening, ist('2026-10-05 10:00'))).toMatchObject({ allowed: true, percent: 0, amount: 0 });
    const unpriced = booking({ pricing: { base: null, discount: 0, total: null } });
    expect(refundFor(settings, unpriced, ist('2026-10-05 10:00'))).toMatchObject({ allowed: true, percent: 100, amount: 0 });
  });

  it('keeps the percentage between 0 and 100 and the amount in whole rupees', () => {
    const odd = settingsWith({ cancellationTiers: [{ hoursBefore: 4, refundPercent: 150 }, { hoursBefore: 1, refundPercent: -20 }] });
    expect(refundFor(odd, evening, ist('2026-10-05 12:00'))).toMatchObject({ percent: 100, amount: 1000 });
    expect(refundFor(odd, evening, ist('2026-10-05 16:30'))).toMatchObject({ percent: 0, amount: 0 });
    const cheap = booking({ pricing: { base: 825, discount: 0, total: 825 } });
    expect(refundFor(settings, cheap, ist('2026-10-05 15:00')).amount).toBe(413);
  });
});

describe('displayStatus', () => {
  it('shows a hold until the instant it expires', () => {
    const hold = booking({ status: 'held', holdExpiresAt: NOW + 5 * MINUTE });
    expect(displayStatus(hold, NOW)).toBe('held');
    expect(displayStatus(hold, NOW + 5 * MINUTE - 1)).toBe('held');
    expect(displayStatus(hold, NOW + 5 * MINUTE)).toBe('expired');
    expect(displayStatus(hold, NOW + 6 * MINUTE)).toBe('expired');
    expect(displayStatus(booking({ status: 'held', holdExpiresAt: null }), NOW)).toBe('expired');
  });

  it('shows a confirmed booking until it has finished', () => {
    const evening = booking();
    expect(displayStatus(evening, NOW)).toBe('confirmed');
    expect(displayStatus(evening, ist('2026-10-05 18:30'))).toBe('confirmed');
    expect(displayStatus(evening, ist('2026-10-05 19:00') - 1)).toBe('confirmed');
    expect(displayStatus(evening, ist('2026-10-05 19:00'))).toBe('completed');
    expect(displayStatus(evening, ist('2026-10-06 08:00'))).toBe('completed');
  });

  it('finishes a booking that runs to midnight at midnight', () => {
    const late = booking({ startMin: at('23:00'), endMin: 1440, cells: ['2300', '2330'] });
    expect(displayStatus(late, ist('2026-10-05 23:59'))).toBe('confirmed');
    expect(displayStatus(late, ist('2026-10-06 00:00'))).toBe('completed');
  });

  it('shows cancelled, expired and archived bookings as such', () => {
    expect(displayStatus(booking({ status: 'cancelled' }), NOW)).toBe('cancelled');
    expect(displayStatus(booking({ status: 'cancelled' }), ist('2026-10-06 08:00'))).toBe('cancelled');
    expect(displayStatus(booking({ status: 'expired' }), NOW)).toBe('expired');
    expect(displayStatus(booking({ archived: true }), NOW)).toBe('archived');
    expect(displayStatus(booking({ status: 'cancelled', archived: true }), NOW)).toBe('archived');
    expect(displayStatus(booking({ status: 'held', holdExpiresAt: NOW + MINUTE, archived: true }), NOW)).toBe('archived');
  });

  it('counts only live holds and unfinished bookings as active', () => {
    expect(isActive(booking(), NOW)).toBe(true);
    expect(isActive(booking({ status: 'held', holdExpiresAt: NOW + 1 }), NOW)).toBe(true);
    expect(isActive(booking({ status: 'held', holdExpiresAt: NOW }), NOW)).toBe(false);
    expect(isActive(booking(), ist('2026-10-05 19:00'))).toBe(false);
    expect(isActive(booking({ status: 'cancelled' }), NOW)).toBe(false);
    expect(isActive(booking({ status: 'expired' }), NOW)).toBe(false);
    expect(isActive(booking({ archived: true }), NOW)).toBe(false);
  });
});

describe('bookingsOutsideHours', () => {
  const on = (id: string, from: string, to: string, over: Partial<TurfBooking> = {}) =>
    booking({ id, date: TUE, startMin: at(from), endMin: at(to), ...over });
  const bookings = [
    on('EARLY', '6:00', '7:00'),
    on('MIDDAY', '12:00', '13:00'),
    on('LATE', '21:00', '22:00'),
    on('HOLD', '6:30', '7:30', { status: 'held', holdExpiresAt: NOW + MINUTE }),
    on('OLD-HOLD', '6:00', '7:00', { status: 'held', holdExpiresAt: NOW - 1 }),
    on('CANCELLED', '6:00', '7:00', { status: 'cancelled' }),
    on('BLOCK', '6:00', '7:00', { source: 'block' }),
    on('ARCHIVED', '6:00', '7:00', { archived: true }),
    booking({ id: 'PLAYED', date: SUN, startMin: at('6:00'), endMin: at('7:00') }),
  ];
  const stranded = (ctx: TurfContext) => bookingsOutsideHours(bookings, ctx, NOW).map(b => b.id);

  it('finds nothing while the hours still cover every booking', () => {
    expect(stranded(contextWith())).toEqual([]);
    expect(stranded(contextWith({ hours: everyDay(open('06:00', '00:00')) }))).toEqual([]);
  });

  it('finds the active bookings that shorter hours would strand', () => {
    expect(stranded(contextWith({ hours: everyDay(open('07:00', '21:30')) }))).toEqual(['EARLY', 'LATE', 'HOLD']);
    expect(stranded(contextWith({ hours: everyDay(open('06:30', '22:00')) }))).toEqual(['EARLY']);
  });

  it('finds every active booking on a date being closed', () => {
    const active = ['EARLY', 'MIDDAY', 'LATE', 'HOLD'];
    expect(stranded(contextWith({ specials: [{ date: TUE, open: false, reason: 'Holiday' }] }))).toEqual(active);
    expect(stranded(contextWith({ settings: settingsWith({ status: 'closed' }) }))).toEqual(active);
    expect(stranded(contextWith({ specials: [{ date: TUE, open: true, from: '12:00', to: '13:00' }] }))).toEqual(['EARLY', 'LATE', 'HOLD']);
  });
});

describe('daySummary', () => {
  const day = ledger({
    // A staff booking that starts half an hour before opening.
    '0530 0600': booked('E', 'staff:desk'),
    '0800 0830 0900 0930': booked('A'),
    '1030 1100': held('H', NOW + MINUTE),
    '1200 1230': held('GONE', NOW - 1),
    '1600 1630': blocked('BLK'),
    // And one wholly after closing.
    '2200 2230': booked('L', 'staff:desk'),
  });
  const bookings = [
    booking({ id: 'A', pricing: { base: 1600, discount: 0, total: 1600 } }),
    booking({ id: 'E', source: 'walkin', pricing: { base: 1000, discount: 100, total: 900 } }),
    booking({ id: 'L', source: 'phone', pricing: { base: null, discount: 0, total: null } }),
    booking({ id: 'H', status: 'held', holdExpiresAt: NOW + MINUTE }),
    booking({ id: 'C', status: 'cancelled' }),
    booking({ id: 'BLK', source: 'block', pricing: { base: null, discount: 0, total: null } }),
    booking({ id: 'R', archived: true }),
    booking({ id: 'T', date: TUE }),
  ];

  it('adds up the day', () => {
    expect(daySummary(contextWith(), day, bookings, MON, NOW)).toEqual({
      open: true,
      fromMin: 360,
      toMin: 1320,
      reason: undefined,
      openMinutes: 960,
      // Only time inside opening hours counts: 30 minutes of E, all of A, none of L.
      bookedMinutes: 150,
      heldMinutes: 60,
      blockedMinutes: 60,
      availableMinutes: 690,
      bookings: 3,
      revenue: 2500,
      cancelled: 1,
    });
  });

  it('gives the time of a hold back once it expires', () => {
    expect(daySummary(contextWith(), day, bookings, MON, NOW + MINUTE)).toMatchObject({ heldMinutes: 0, availableMinutes: 750 });
  });

  it('is all free time on an empty day', () => {
    expect(daySummary(contextWith(), null, [], MON, NOW)).toEqual({
      open: true,
      fromMin: 360,
      toMin: 1320,
      reason: undefined,
      openMinutes: 960,
      bookedMinutes: 0,
      heldMinutes: 0,
      blockedMinutes: 0,
      availableMinutes: 960,
      bookings: 0,
      revenue: 0,
      cancelled: 0,
    });
  });

  it('has no free time on a closed day, but still counts its bookings', () => {
    const closure = contextWith({ specials: [{ date: MON, open: false, reason: 'Pitch maintenance' }] });
    expect(daySummary(closure, day, bookings, MON, NOW)).toEqual({
      open: false,
      fromMin: 0,
      toMin: 0,
      reason: 'Pitch maintenance',
      openMinutes: 0,
      bookedMinutes: 0,
      heldMinutes: 0,
      blockedMinutes: 0,
      availableMinutes: 0,
      bookings: 3,
      revenue: 2500,
      cancelled: 1,
    });
  });
});

// ---- Custom times ---------------------------------------------------------------

describe('customStarts', () => {
  const ctx = contextWith({ hours: everyDay(open('06:00', '11:00')) });

  it('offers every half-hour start that still fits before closing', () => {
    expect(customStarts(ctx, null, MON, 60, ME, EARLY).map(s => s.startMin)).toEqual([360, 390, 420, 450, 480, 510, 540, 570, 600]);
    const ninety = customStarts(ctx, null, MON, 90, ME, EARLY);
    expect(ninety.map(s => s.startMin)).toEqual([360, 390, 420, 450, 480, 510, 540, 570]);
    expect(ninety[7]).toEqual({ startMin: 570, endMin: 660, label: '9:30 AM - 11:00 AM', state: 'available', price: 1200 });
    expect(customStarts(ctx, null, MON, 330, ME, EARLY)).toEqual([]);
  });

  it('marks the starts that would run into a booking', () => {
    const custom = ledger({ '0830 0900': booked('B1') });
    expect(customStarts(ctx, custom, MON, 60, ME, EARLY).map(s => [clock(s.startMin), s.state])).toEqual([
      ['6:00 AM', 'available'],
      ['6:30 AM', 'available'],
      ['7:00 AM', 'available'],
      ['7:30 AM', 'available'],
      ['8:00 AM', 'booked'],
      ['8:30 AM', 'booked'],
      ['9:00 AM', 'booked'],
      ['9:30 AM', 'available'],
      ['10:00 AM', 'available'],
    ]);
  });

  it('marks the starts that have passed', () => {
    const states = customStarts(ctx, null, MON, 60, ME, ist('2026-10-05 08:30')).map(s => s.state);
    expect(states).toEqual(['past', 'past', 'past', 'past', 'past', 'past', 'available', 'available', 'available']);
  });

  it('reaches midnight when the turf closes at midnight, and has nothing on a closed day', () => {
    const late = contextWith({ hours: everyDay(open('22:00', '00:00')) });
    expect(spans(customStarts(late, null, MON, 60, ME, EARLY))).toEqual([[1320, 1380], [1350, 1410], [1380, 1440]]);
    expect(customStarts(contextWith({ hours: {} }), null, MON, 60, ME, EARLY)).toEqual([]);
  });
});

describe('durationOptions', () => {
  it('steps by half an hour from the minimum to the maximum', () => {
    expect(durationOptions(settingsWith())).toEqual([60, 90, 120, 150, 180]);
    expect(durationOptions(settingsWith({ minMinutes: 30, maxMinutes: 60 }))).toEqual([30, 60]);
  });

  it('stops at four hours, the longest a member can book', () => {
    expect(durationOptions(settingsWith({ maxMinutes: 600 }))).toEqual([60, 90, 120, 150, 180, 210, 240]);
  });

  it('rounds an odd minimum up to the grid', () => {
    expect(durationOptions(settingsWith({ minMinutes: 45, maxMinutes: 120 }))).toEqual([60, 90, 120]);
    expect(durationOptions(settingsWith({ minMinutes: 0, maxMinutes: 60 }))).toEqual([30, 60]);
  });

  it('only offers lengths the booking check accepts', () => {
    for (const settings of [settingsWith(), settingsWith({ minMinutes: 30, maxMinutes: 600 }), settingsWith({ minMinutes: 90, maxMinutes: 150 })]) {
      const ctx = contextWith({ settings });
      for (const length of durationOptions(settings)) {
        expect(checkRange(ctx, null, { date: TUE, startMin: 600, endMin: 600 + length }, NOW)).toEqual({ ok: true });
      }
    }
  });
});

describe('newBookingCode', () => {
  it('is TRF and eight digits', () => {
    expect(newBookingCode(0)).toBe('TRF00000000');
    expect(newBookingCode(0.03125)).toBe('TRF03125000');
    expect(newBookingCode(0.5)).toBe('TRF50000000');
    // The largest value Math.random() can return.
    expect(newBookingCode(1 - 2 ** -53)).toBe('TRF99999999');
    for (let i = 0; i < 128; i += 1) expect(newBookingCode(i / 128)).toMatch(/^TRF\d{8}$/);
  });
});
