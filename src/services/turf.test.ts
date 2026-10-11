import {
  activeSorted,
  formatTime,
  inDateWindow,
  isTurfVisible,
  openStatus,
  phoneDigits,
  validateEnrolment,
  visibleSections,
  whatsappUrl,
  type TurfContent,
} from './turf';

const empty: TurfContent = {
  profile: null,
  ui: {},
  hours: {},
  sports: [],
  facilities: [],
  gallery: [],
  banners: [],
  offers: [],
  faqs: [],
  programs: [],
};
const withProfile: TurfContent = { ...empty, profile: { name: 'Sports Zone', phone: '6380440860' } };
const types = (c: TurfContent, now?: Date) => visibleSections(c, now).map(s => s.type);

describe('isTurfVisible', () => {
  it('stays hidden until staff publish a profile', () => {
    expect(isTurfVisible(empty)).toBe(false);
    expect(isTurfVisible(withProfile)).toBe(true);
  });

  it('can be switched off from the admin app', () => {
    expect(isTurfVisible({ ...withProfile, ui: { features: { turf: false } } })).toBe(false);
  });
});

describe('visibleSections', () => {
  it('never renders an empty block', () => {
    // Only the hero, the booking card and contact have something to show.
    expect(types(withProfile)).toEqual(['hero', 'book', 'contact']);
  });

  it('follows the staff order and skips disabled sections', () => {
    const c: TurfContent = {
      ...withProfile,
      faqs: [{ id: 'f', question: 'Q', answer: 'A' }],
      ui: {
        sections: [
          { id: 'faq', type: 'faq', enabled: true },
          { id: 'hero', type: 'hero', enabled: true },
          { id: 'contact', type: 'contact', enabled: false },
        ],
      },
    };
    expect(types(c)).toEqual(['faq', 'hero']);
  });

  it('respects feature switches', () => {
    const c: TurfContent = {
      ...withProfile,
      programs: [{ id: 'p', name: 'Kids' }],
      ui: { features: { coaching: false, booking: false } },
    };
    expect(types(c)).not.toContain('coaching');
    expect(types(c)).not.toContain('book');
  });

  it('hides banners outside their date window', () => {
    const c: TurfContent = {
      ...withProfile,
      banners: [{ id: 'b', title: 'Diwali', startDate: '2026-10-20', endDate: '2026-10-25' }],
    };
    expect(types(c, new Date(2026, 9, 4))).not.toContain('banners');
    expect(types(c, new Date(2026, 9, 21))).toContain('banners');
  });

  it('ignores section types this app version does not know', () => {
    const c: TurfContent = { ...withProfile, ui: { sections: [{ id: 'x', type: 'reviews' as never, enabled: true }] } };
    expect(types(c)).toEqual([]);
  });
});

describe('helpers', () => {
  it('sorts active items by staff order', () => {
    const items = [
      { id: 'b', order: 2 },
      { id: 'hidden', order: 0, active: false },
      { id: 'a', order: 1 },
    ];
    expect(activeSorted(items).map(i => i.id)).toEqual(['a', 'b']);
  });

  it('checks inclusive date windows', () => {
    expect(inDateWindow({}, '2026-10-04')).toBe(true);
    expect(inDateWindow({ endDate: '2026-10-04' }, '2026-10-04')).toBe(true);
    expect(inDateWindow({ endDate: '2026-10-03' }, '2026-10-04')).toBe(false);
  });

  it('formats times for people', () => {
    expect(formatTime('06:00')).toBe('6:00 AM');
    expect(formatTime('12:30')).toBe('12:30 PM');
    expect(formatTime('22:00')).toBe('10:00 PM');
    expect(formatTime('00:15')).toBe('12:15 AM');
  });

  it('works out open and closed', () => {
    const hours = { week: { sun: { open: true, from: '06:00', to: '22:00' }, mon: { open: false, from: '', to: '' } } };
    const sunday = (h: number) => new Date(2026, 9, 4, h, 0); // 4 Oct 2026 is a Sunday
    expect(openStatus(hours, sunday(5))).toEqual({ open: false, label: 'Opens at 6:00 AM' });
    expect(openStatus(hours, sunday(18))).toEqual({ open: true, label: 'Open until 10:00 PM' });
    expect(openStatus(hours, sunday(23))).toEqual({ open: false, label: 'Closed now' });
    expect(openStatus(hours, new Date(2026, 9, 5, 12))).toEqual({ open: false, label: 'Closed today' });
    expect(openStatus({}, sunday(12))).toBeNull();
  });

  it('builds phone links for Indian numbers', () => {
    expect(phoneDigits('63804 40860')).toBe('916380440860');
    expect(phoneDigits('+91 63804 40860')).toBe('916380440860');
    expect(whatsappUrl('6380440860', 'Hi there')).toBe('https://wa.me/916380440860?text=Hi%20there');
  });

  it('validates coaching sign-ups', () => {
    const ok = { studentName: 'Arjun', studentAge: '9', guardianName: 'Priya', phone: '98400 12345', note: '' };
    expect(validateEnrolment(ok)).toEqual([]);
    expect(validateEnrolment({ ...ok, studentAge: '2' })).toHaveLength(1);
    expect(validateEnrolment({ ...ok, phone: '12345', studentName: ' ' })).toHaveLength(2);
  });
});
