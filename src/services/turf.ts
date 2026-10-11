import {
  addDoc,
  collection,
  doc,
  FirestoreError,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';

import { addDays, istNow } from '@/turf-engine';
import { db } from './firebaseConfig';
import { isDemoMode } from './demo';

/**
 * Sports Zone (turf + coaching) content, written by the admin app's Sports Zone
 * pages. Unlike the gym catalogue there are NO built-in fallbacks: everything a
 * member sees comes from Firestore, and a section with no data is hidden.
 * admin/src/shared/turf.ts mirrors these types; change both together.
 *
 * Firestore (read: signed-in members, write: staff - firestore.rules):
 *   turfConfig/profile    name, contact, address, cover, rules
 *   turfConfig/ui         tab title, feature switches, home sections (order = array order)
 *   turfConfig/hours      weekly opening hours
 *   turfSports, turfFacilities, turfGallery, turfBanners, turfOffers, turfFaqs,
 *   coachingPrograms      ordered lists with `order` and `active`
 *   coachingEnrolments    a member creates `pending` sign-ups, staff decide
 */

export type TurfFeature = 'turf' | 'booking' | 'coaching' | 'offers' | 'facilities' | 'gallery' | 'faq';

export type TurfSectionType =
  | 'hero'
  | 'banners'
  | 'book'
  | 'coaching'
  | 'sports'
  | 'offers'
  | 'facilities'
  | 'gallery'
  | 'hours'
  | 'faq'
  | 'contact';

export type CtaKind = 'book' | 'coaching' | 'call' | 'whatsapp' | 'directions' | 'url';
export interface CtaAction {
  kind: CtaKind;
  /** Program id for `coaching`, a link for `url`. */
  target?: string;
}

export interface TurfSection {
  id: string;
  type: TurfSectionType;
  enabled: boolean;
  title?: string;
  subtitle?: string;
  ctaLabel?: string;
  ctaAction?: CtaAction;
}

export interface TurfUi {
  tabTitle?: string;
  bookingNote?: string;
  features?: Partial<Record<TurfFeature, boolean>>;
  sections?: TurfSection[];
}

export interface TurfProfile {
  name: string;
  subtitle?: string;
  description?: string;
  logoUrl?: string;
  coverUrl?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  mapsUrl?: string;
  supportHours?: string;
  rules?: string[];
}

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export interface DayHours {
  open: boolean;
  from: string;
  to: string;
}
export interface TurfHours {
  week?: Partial<Record<Weekday, DayHours>>;
  note?: string;
}

interface Ordered {
  id: string;
  order?: number;
  active?: boolean;
}
export interface TurfSport extends Ordered {
  name: string;
  icon?: string;
  imageUrl?: string;
  description?: string;
}
export interface TurfFacility extends Ordered {
  name: string;
  icon?: string;
  description?: string;
}
export interface TurfPhoto extends Ordered {
  imageUrl: string;
  caption?: string;
}
export interface TurfBanner extends Ordered {
  title: string;
  subtitle?: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaAction?: CtaAction;
  /** YYYY-MM-DD, inclusive; blank means no limit. */
  startDate?: string;
  endDate?: string;
}
export interface TurfOffer extends Ordered {
  title: string;
  description?: string;
  badge?: string;
  imageUrl?: string;
  startDate?: string;
  endDate?: string;
  /** With a discount the offer is applied automatically at booking (see turf-engine quote()). */
  discountType?: 'none' | 'percent' | 'flat';
  discountValue?: number;
  maxDiscount?: number | null;
  minAmount?: number | null;
  days?: number[];
  from?: string;
  to?: string;
  firstBookingOnly?: boolean;
}
export interface TurfFaq extends Ordered {
  question: string;
  answer: string;
}
export interface CoachingProgram extends Ordered {
  name: string;
  tagline?: string;
  sports?: string[];
  description?: string;
  ageGroup?: string;
  level?: string;
  sessionsPerWeek?: number;
  sessionMinutes?: number;
  monthlyFee?: number;
  maxStudents?: number;
  schedule?: string;
  coachName?: string;
  coachPhotoUrl?: string;
  imageUrl?: string;
  highlights?: string[];
  registrationOpen?: boolean;
}

export type EnrolmentStatus = 'pending' | 'approved' | 'rejected';
export interface CoachingEnrolment {
  id: string;
  programId: string;
  programName: string;
  userId: string;
  studentName: string;
  studentAge: number;
  guardianName: string;
  phone: string;
  note?: string;
  status: EnrolmentStatus;
  createdAt?: Timestamp;
}

export interface TurfContent {
  profile: TurfProfile | null;
  ui: TurfUi;
  hours: TurfHours;
  sports: TurfSport[];
  facilities: TurfFacility[];
  gallery: TurfPhoto[];
  banners: TurfBanner[];
  offers: TurfOffer[];
  faqs: TurfFaq[];
  programs: CoachingProgram[];
}

// ---- Pure helpers (unit-tested) ---------------------------------------------

/** Order used only when staff have not arranged the home screen yet. */
export const DEFAULT_SECTION_ORDER: TurfSectionType[] = [
  'hero', 'banners', 'book', 'coaching', 'sports', 'offers', 'facilities', 'gallery', 'hours', 'faq', 'contact',
];

/** Which feature switch (if any) controls each section. */
const SECTION_FEATURE: Partial<Record<TurfSectionType, TurfFeature>> = {
  book: 'booking',
  coaching: 'coaching',
  offers: 'offers',
  facilities: 'facilities',
  gallery: 'gallery',
  faq: 'faq',
};

export const featureOn = (ui: TurfUi, feature: TurfFeature) => ui.features?.[feature] !== false;

/** The Sports tab shows once staff have published a profile and not switched the area off. */
export const isTurfVisible = (content: Pick<TurfContent, 'profile' | 'ui'>) =>
  !!content.profile?.name?.trim() && featureOn(content.ui, 'turf');

/** Active items in staff order. */
export const activeSorted = <T extends Ordered>(items: T[]): T[] =>
  items.filter(i => i.active !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

/** Local YYYY-MM-DD (the venue and the phone share a time zone). */
export const dayKeyOf = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Inside an optional inclusive YYYY-MM-DD window. */
export const inDateWindow = (item: { startDate?: string; endDate?: string }, today: string) =>
  (!item.startDate || item.startDate <= today) && (!item.endDate || item.endDate >= today);

const hasContent = (type: TurfSectionType, c: TurfContent, today: string): boolean => {
  switch (type) {
    case 'hero':
      return !!c.profile;
    case 'banners':
      return c.banners.some(b => inDateWindow(b, today));
    case 'book':
      return true;
    case 'coaching':
      return c.programs.length > 0;
    case 'sports':
      return c.sports.length > 0;
    case 'offers':
      return c.offers.some(o => inDateWindow(o, today));
    case 'facilities':
      return c.facilities.length > 0;
    case 'gallery':
      return c.gallery.length > 0;
    case 'hours':
      return WEEKDAYS.some(d => c.hours.week?.[d]);
    case 'faq':
      return c.faqs.length > 0;
    case 'contact':
      return !!(c.profile?.address || c.profile?.phone || c.profile?.whatsapp || c.profile?.email);
  }
};

/**
 * The sections to draw, in staff order: enabled, allowed by their feature
 * switch, and with something to show. Never an empty block.
 */
export const visibleSections = (c: TurfContent, now: Date = new Date()): TurfSection[] => {
  const today = dayKeyOf(now);
  const configured = c.ui.sections?.length
    ? c.ui.sections
    : DEFAULT_SECTION_ORDER.map(type => ({ id: type, type, enabled: true }));
  return configured.filter(s => {
    if (!s.enabled || !DEFAULT_SECTION_ORDER.includes(s.type)) return false;
    const feature = SECTION_FEATURE[s.type];
    if (feature && !featureOn(c.ui, feature)) return false;
    return hasContent(s.type, c, today);
  });
};

export const weekdayOf = (date: Date): Weekday => WEEKDAYS[(date.getDay() + 6) % 7];

/** "18:30" -> "6:30 PM"; anything unparseable is returned as is. */
export const formatTime = (hhmm: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h = Number(match[1]);
  const suffix = h >= 12 && h < 24 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${match[2]} ${suffix}`;
};

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Open / closed right now, from the weekly hours. Null when hours are not set. */
export const openStatus = (hours: TurfHours, now: Date = new Date()) => {
  const today = hours.week?.[weekdayOf(now)];
  if (!today) return null;
  if (!today.open) return { open: false, label: 'Closed today' };
  const current = now.getHours() * 60 + now.getMinutes();
  const from = minutesOf(today.from);
  const to = minutesOf(today.to);
  if (current < from) return { open: false, label: `Opens at ${formatTime(today.from)}` };
  if (current >= to) return { open: false, label: 'Closed now' };
  return { open: true, label: `Open until ${formatTime(today.to)}` };
};

/** Digits for tel: and wa.me links; a bare 10-digit Indian number gets +91. */
export const phoneDigits = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
};
export const telUrl = (phone: string) => `tel:+${phoneDigits(phone)}`;
export const whatsappUrl = (phone: string, text?: string) =>
  `https://wa.me/${phoneDigits(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;

export interface EnrolmentDraft {
  studentName: string;
  studentAge: string;
  guardianName: string;
  phone: string;
  note: string;
}

/** Problems with a coaching sign-up, as member-facing messages. */
export const validateEnrolment = (d: EnrolmentDraft): string[] => {
  const age = Number(d.studentAge);
  return [
    !d.studentName.trim() && "Add the student's name.",
    (!Number.isInteger(age) || age < 3 || age > 80) && 'Enter an age between 3 and 80.',
    !d.guardianName.trim() && 'Add a parent or guardian name.',
    d.phone.replace(/\D/g, '').length < 10 && 'Enter a 10-digit phone number.',
  ].filter(Boolean) as string[];
};

// ---- Live data ---------------------------------------------------------------

type Unsubscribe = () => void;

/** DEV-only demo mode serves the starter content from memory. */
let demoEnrolments: CoachingEnrolment[] = [];
const demoEnrolmentListeners = new Set<(items: CoachingEnrolment[]) => void>();

type DemoData = { turfConfig: Record<string, any>; [collection: string]: Record<string, any> };
let demoCache: DemoData | null = null;

/**
 * Demo database: the starter content, the sample prices and offers, and a few
 * taken slots and special dates placed relative to today.
 */
export const demoTurfData = (): DemoData => {
  if (demoCache) return demoCache;
  const sources = [require('../../scripts/data/turf-starter.json'), require('../../scripts/data/turf-sample.json')];
  const merged: DemoData = { turfConfig: {} };
  for (const source of sources) {
    for (const [name, docs] of Object.entries(source as Record<string, Record<string, object>>)) {
      if (name.startsWith('_')) continue;
      merged[name] = { ...(merged[name] ?? {}) };
      for (const [id, data] of Object.entries(docs)) merged[name][id] = { ...(merged[name][id] ?? {}), ...data };
    }
  }
  const today = istNow(Date.now()).date;
  const other = (b: string, s: 'booked' | 'blocked') => ({ b, u: 'someone-else', s });
  merged.turfDays = {
    [today]: {
      date: today,
      cells: { '1600': other('DEMO-BLOCK', 'blocked'), '1630': other('DEMO-BLOCK', 'blocked'), '1800': other('DEMO-1', 'booked'), '1830': other('DEMO-1', 'booked'), '1930': other('DEMO-2', 'booked'), '2000': other('DEMO-2', 'booked') },
    },
    [addDays(today, 1)]: {
      date: addDays(today, 1),
      cells: { '0700': other('DEMO-3', 'booked'), '0730': other('DEMO-3', 'booked'), '0800': other('DEMO-3', 'booked'), '0830': other('DEMO-3', 'booked') },
    },
  };
  merged.turfSpecialDates = {
    [addDays(today, 3)]: { date: addDays(today, 3), open: false, reason: 'Closed for maintenance' },
    [addDays(today, 5)]: { date: addDays(today, 5), open: true, from: '08:00', to: '20:00', reason: 'Special hours' },
  };
  demoCache = merged;
  return merged;
};

export const TURF_COLLECTIONS = {
  sports: 'turfSports',
  facilities: 'turfFacilities',
  gallery: 'turfGallery',
  banners: 'turfBanners',
  offers: 'turfOffers',
  faqs: 'turfFaqs',
  programs: 'coachingPrograms',
} as const;
export type TurfListKey = keyof typeof TURF_COLLECTIONS;

export const subscribeToTurfList = <K extends TurfListKey>(
  key: K,
  onChange: (items: TurfContent[K]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  const name = TURF_COLLECTIONS[key];
  if (isDemoMode()) {
    const docs = demoTurfData()[name] ?? {};
    Promise.resolve().then(() =>
      onChange(activeSorted(Object.entries(docs).map(([id, d]) => ({ ...d, id }))) as TurfContent[K]),
    );
    return () => {};
  }
  return onSnapshot(
    collection(db, name),
    snapshot =>
      onChange(activeSorted(snapshot.docs.map(d => ({ ...(d.data() as object), id: d.id }) as Ordered)) as TurfContent[K]),
    onError,
  );
};

export const subscribeToTurfConfig = <T>(
  id: 'profile' | 'ui' | 'hours',
  onChange: (value: T | null) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) {
    const value = demoTurfData().turfConfig[id] ?? null;
    Promise.resolve().then(() => onChange(value as T | null));
    return () => {};
  }
  return onSnapshot(
    doc(db, 'turfConfig', id),
    snapshot => onChange(snapshot.exists() ? (snapshot.data() as T) : null),
    onError,
  );
};

export const subscribeToMyEnrolments = (
  userId: string,
  onChange: (items: CoachingEnrolment[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) {
    demoEnrolmentListeners.add(onChange);
    Promise.resolve().then(() => onChange(demoEnrolments));
    return () => {
      demoEnrolmentListeners.delete(onChange);
    };
  }
  return onSnapshot(
    query(collection(db, 'coachingEnrolments'), where('userId', '==', userId)),
    snapshot =>
      onChange(
        snapshot.docs
          .map(d => ({ ...(d.data() as Omit<CoachingEnrolment, 'id'>), id: d.id }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)),
      ),
    onError,
  );
};

/** Sends a coaching sign-up for staff to approve in the admin app. */
export const requestCoaching = async (
  userId: string,
  program: Pick<CoachingProgram, 'id' | 'name'>,
  draft: EnrolmentDraft,
) => {
  const data = {
    programId: program.id,
    programName: program.name,
    userId,
    studentName: draft.studentName.trim(),
    studentAge: Number(draft.studentAge),
    guardianName: draft.guardianName.trim(),
    phone: draft.phone.trim(),
    note: draft.note.trim(),
    status: 'pending' as const,
    createdAt: Timestamp.now(),
  };
  if (isDemoMode()) {
    demoEnrolments = [{ ...data, id: `demo-${demoEnrolments.length + 1}` }, ...demoEnrolments];
    demoEnrolmentListeners.forEach(l => l(demoEnrolments));
    return;
  }
  await addDoc(collection(db, 'coachingEnrolments'), data);
};
