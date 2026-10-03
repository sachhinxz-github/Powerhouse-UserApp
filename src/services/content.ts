import { collection, doc, FirestoreError, onSnapshot, Timestamp } from 'firebase/firestore';

import type { LibraryExercise } from '@/constants/exercise-library';
import type { MembershipPlan } from '@/constants/membership';
import type { Program, ProgramDay } from '@/constants/programs';
import { db } from './firebaseConfig';
import { isDemoMode } from './demo';

/**
 * Staff-managed content, written by the PowerHouse admin app. Every type here
 * is the contract between the two apps; admin/src/shared/content.ts mirrors it.
 *
 * Collections (read: any signed-in member, write: staff only - firestore.rules):
 *   announcements/{id}   Home-screen news
 *   programs/{id}        Multi-week plans
 *   exercises/{id}       Exercise library entries
 *   config/app           Single document: plans, workout of the day, QR locations
 */

export interface Announcement {
  id: string;
  title: string;
  body: string;
  imageUrl?: string;
  pinned?: boolean;
  published: boolean;
  createdAt?: Timestamp;
  /** Hidden from members after this moment, if set. */
  expiresAt?: Timestamp | null;
}

export interface AppConfig {
  /** Admin-picked workout of the day; null means "rotate daily". */
  wodWorkoutId?: string | null;
  membershipPlans?: MembershipPlan[];
  /** Locations the admin prints check-in QR codes for. */
  checkInLocations?: string[];
}

/**
 * Firestore cannot store nested arrays, so a program's `weeks: ProgramDay[][]`
 * is stored as `weeks: { days: ProgramDay[] }[]`.
 */
export interface ProgramDocument extends Omit<Program, 'id' | 'weeks'> {
  weeks: { days: ProgramDay[] }[];
  published?: boolean;
  order?: number;
}

export const programFromDocument = (id: string, data: ProgramDocument): Program => ({
  ...data,
  id,
  weeks: (data.weeks ?? []).map(w => w.days ?? []).filter(days => days.length > 0),
});

/** Announcements a member should see right now, pinned first, newest next. */
export const visibleAnnouncements = (all: Announcement[], now: Date = new Date()): Announcement[] =>
  all
    .filter(a => a.published && (!a.expiresAt || a.expiresAt.toMillis() > now.getTime()))
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) ||
        (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
    );

type Unsubscribe = () => void;
const noop: Unsubscribe = () => {};

const watchCollection = <T>(
  name: string,
  map: (id: string, data: any) => T | null,
  onChange: (items: T[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) return noop;
  return onSnapshot(
    collection(db, name),
    snapshot =>
      onChange(snapshot.docs.map(d => map(d.id, d.data())).filter((x): x is T => x !== null)),
    onError,
  );
};

export const subscribeToAnnouncements = (
  onChange: (items: Announcement[]) => void,
  onError: (error: FirestoreError) => void,
) => watchCollection('announcements', (id, data) => ({ id, ...data }) as Announcement, onChange, onError);

export const subscribeToPrograms = (
  onChange: (items: Program[]) => void,
  onError: (error: FirestoreError) => void,
) =>
  watchCollection(
    'programs',
    (id, data: ProgramDocument) => (data.published === false ? null : programFromDocument(id, data)),
    items => onChange(items.sort((a, b) => ((a as any).order ?? 0) - ((b as any).order ?? 0))),
    onError,
  );

export const subscribeToExercises = (
  onChange: (items: LibraryExercise[]) => void,
  onError: (error: FirestoreError) => void,
) =>
  watchCollection(
    'exercises',
    (id, data) => (data?.name && Array.isArray(data.steps) ? ({ ...data, id } as LibraryExercise) : null),
    onChange,
    onError,
  );

export const subscribeToAppConfig = (
  onChange: (config: AppConfig) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe => {
  if (isDemoMode()) return noop;
  return onSnapshot(
    doc(db, 'config', 'app'),
    snapshot => onChange((snapshot.exists() ? snapshot.data() : {}) as AppConfig),
    onError,
  );
};
