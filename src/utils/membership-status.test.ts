import { daysUntil, expiryBadge, expiryLine, expiryStatus, parseExpiry } from './membership-status';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

describe('parseExpiry', () => {
  it('reads the admin app format and ISO dates as local calendar days', () => {
    expect(parseExpiry('Jan 15, 2027')).toEqual(new Date(2027, 0, 15));
    expect(parseExpiry('Sept 01 2026')).toEqual(new Date(2026, 8, 1));
    expect(parseExpiry('2027-01-15')).toEqual(new Date(2027, 0, 15));
  });

  it('returns null for missing, placeholder and impossible dates', () => {
    expect(parseExpiry(undefined)).toBeNull();
    expect(parseExpiry('')).toBeNull();
    expect(parseExpiry('N/A')).toBeNull();
    expect(parseExpiry('Feb 30, 2027')).toBeNull();
    expect(parseExpiry('Foo 1, 2027')).toBeNull();
  });
});

describe('expiryStatus', () => {
  it('keeps a plan active through its last day', () => {
    expect(expiryStatus('Jan 15, 2027', at(2027, 1, 15, 23))).toBe('expiring');
    expect(daysUntil('Jan 15, 2027', at(2027, 1, 15, 23))).toBe(0);
    expect(expiryStatus('Jan 15, 2027', at(2027, 1, 16, 0))).toBe('expired');
  });

  it('warns in the last week and is active before that', () => {
    expect(expiryStatus('Jan 15, 2027', at(2027, 1, 8))).toBe('expiring');
    expect(expiryStatus('Jan 15, 2027', at(2027, 1, 7))).toBe('active');
  });

  it('is none without a date', () => {
    expect(expiryStatus('N/A')).toBe('none');
    expect(expiryBadge('none')).toBeNull();
  });
});

describe('expiryLine', () => {
  it('describes each state in words', () => {
    expect(expiryLine('Jan 15, 2027', at(2026, 12, 1))).toBe('Active until Jan 15, 2027');
    expect(expiryLine('Jan 15, 2027', at(2027, 1, 14))).toBe('Ends in 1 day (Jan 15, 2027)');
    expect(expiryLine('Jan 15, 2027', at(2027, 1, 15))).toBe('Ends today (Jan 15, 2027)');
    expect(expiryLine('Jan 15, 2027', at(2027, 2, 1))).toBe('Expired on Jan 15, 2027. Renew at the front desk.');
    expect(expiryLine('N/A')).toBeNull();
  });
});
