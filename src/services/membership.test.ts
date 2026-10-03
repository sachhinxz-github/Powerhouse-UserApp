import { Timestamp } from 'firebase/firestore';

import { isKnownLocation } from './checkins';
import { recentDecision, type MembershipRequest } from './membership';

const now = new Date(2026, 9, 4, 12);
const daysAgo = (n: number) => Timestamp.fromMillis(now.getTime() - n * 86_400_000);

const request = (over: Partial<MembershipRequest>): MembershipRequest => ({
  userId: 'u1',
  userName: 'Aarav',
  userEmail: 'a@x',
  planId: 'gym-3m',
  planName: '3 Months',
  months: 3,
  priceInr: 2500,
  status: 'pending',
  requestedAt: daysAgo(3),
  ...over,
});

describe('recentDecision', () => {
  it('reports a staff approval or decline', () => {
    expect(recentDecision(request({ status: 'approved', decidedBy: 'staff', decidedAt: daysAgo(1) }), now)).toEqual({
      kind: 'approved',
      planName: '3 Months',
    });
    expect(recentDecision(request({ status: 'rejected', decidedBy: 'staff', decidedAt: daysAgo(1) }), now)?.kind).toBe('declined');
  });

  it('ignores pending requests and the member withdrawing their own', () => {
    expect(recentDecision(request({}), now)).toBeNull();
    expect(recentDecision(request({ status: 'rejected' }), now)).toBeNull();
    expect(recentDecision(null, now)).toBeNull();
  });

  it('stops showing after two weeks', () => {
    expect(recentDecision(request({ status: 'approved', decidedBy: 'staff', decidedAt: daysAgo(15) }), now)).toBeNull();
  });
});

describe('isKnownLocation', () => {
  it('accepts any location until staff configure some', () => {
    expect(isKnownLocation('Back gate', [])).toBe(true);
    expect(isKnownLocation('Back gate')).toBe(true);
  });

  it('only accepts configured locations, ignoring case and spaces', () => {
    expect(isKnownLocation(' main ENTRANCE ', ['Main entrance'])).toBe(true);
    expect(isKnownLocation('My printed code', ['Main entrance'])).toBe(false);
  });
});
