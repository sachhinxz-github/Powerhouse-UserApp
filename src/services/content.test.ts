import { Timestamp } from 'firebase/firestore';

import { programFromDocument, visibleAnnouncements, type Announcement } from './content';

const at = (ms: number) => Timestamp.fromMillis(ms);

describe('visibleAnnouncements', () => {
  const now = new Date(10_000);
  const make = (over: Partial<Announcement>): Announcement => ({
    id: Math.random().toString(), title: 't', body: 'b', published: true, ...over,
  });

  it('hides drafts and expired items', () => {
    const items = [
      make({ id: 'draft', published: false }),
      make({ id: 'expired', expiresAt: at(5_000) }),
      make({ id: 'live', expiresAt: at(20_000) }),
      make({ id: 'forever', expiresAt: null }),
    ];
    expect(visibleAnnouncements(items, now).map(a => a.id).sort()).toEqual(['forever', 'live']);
  });

  it('puts pinned first, then newest', () => {
    const items = [
      make({ id: 'old', createdAt: at(1_000) }),
      make({ id: 'new', createdAt: at(9_000) }),
      make({ id: 'pinned-old', pinned: true, createdAt: at(500) }),
    ];
    expect(visibleAnnouncements(items, now).map(a => a.id)).toEqual(['pinned-old', 'new', 'old']);
  });
});

describe('programFromDocument', () => {
  it('converts the Firestore weeks shape back to nested days and drops empty weeks', () => {
    const program = programFromDocument('p1', {
      title: 'Plan', emoji: '🔥', level: 'beginner', goal: 'g', description: 'd',
      weeks: [{ days: [{ workoutId: 'w1', title: 'One' }] }, { days: [] }],
    });
    expect(program.id).toBe('p1');
    expect(program.weeks).toEqual([[{ workoutId: 'w1', title: 'One' }]]);
  });
});
