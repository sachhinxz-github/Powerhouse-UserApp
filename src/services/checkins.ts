import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  Timestamp,
  where,
  FirestoreError,
} from 'firebase/firestore';
import { db } from './firebaseConfig';
import { demo, isDemoMode } from './demo';

export type CheckInMethod = 'qr' | 'manual';

export interface CheckIn {
  id?: string;
  userId: string;
  /** Local calendar day, `YYYY-MM-DD`. Also the second half of the doc id. */
  day: string;
  timestamp: Timestamp;
  method: CheckInMethod;
  /** Which gym door/location the QR belonged to. */
  location?: string;
  /** Set when the member checks out. Absent while they are still in the gym. */
  checkOutAt?: Timestamp;
  /** Minutes between check-in and check-out, stored so history needs no maths. */
  durationMinutes?: number;
  /** Set by staff in the admin app once they have confirmed the visit. */
  verified?: boolean;
}

/** A member is "in the gym" when today's record exists without a check-out. */
export const isActiveVisit = (checkIn: CheckIn | null | undefined): boolean =>
  !!checkIn && !checkIn.checkOutAt;

/**
 * QR codes displayed at the gym encode `powerhouse:checkin:<locationId>`.
 *
 * NOTE: a static printed code can be photographed and reused off-site. That is
 * an acceptable trade for attendance stats, but if check-in ever gates entry or
 * billing it needs a rotating signed code or a geofence.
 */
export const CHECKIN_QR_PREFIX = 'powerhouse:checkin:';

export const parseCheckInQr = (raw: string): string | null => {
  const value = raw.trim();
  if (!value.toLowerCase().startsWith(CHECKIN_QR_PREFIX)) return null;
  const location = value.slice(CHECKIN_QR_PREFIX.length).trim();
  return location.length > 0 ? location : null;
};

/** Local calendar day key. Uses local time so "today" matches the member's day. */
/**
 * Whether a scanned location is one the studio actually prints codes for
 * (Settings -> Check-in locations in the admin app). With nothing configured,
 * every location is accepted so a fresh project still works.
 */
export const isKnownLocation = (location: string, configured: string[] = []) => {
  if (configured.length === 0) return true;
  const key = location.trim().toLowerCase();
  return configured.some(l => l.trim().toLowerCase() === key);
};

export const dayKey = (date: Date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * One check-in per member per day, enforced by a deterministic document id.
 * Re-scanning the same code is therefore harmless rather than duplicating rows.
 */
const checkInId = (userId: string, day: string) => `${userId}__${day}`;

export const getCheckInForDay = async (
  userId: string,
  day: string = dayKey(),
): Promise<CheckIn | null> => {
  if (isDemoMode()) return demo.getCheckIns().find(c => c.day === day) ?? null;
  const snap = await getDoc(doc(db, 'checkins', checkInId(userId, day)));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as CheckIn) : null;
};

/**
 * Records today's check-in. Returns `already` when the member had already
 * checked in, so the UI can say so instead of pretending it did something.
 */
export const checkIn = async (
  userId: string,
  method: CheckInMethod,
  location?: string,
): Promise<{ created: boolean; checkIn: CheckIn }> => {
  const day = dayKey();
  if (isDemoMode()) {
    const existing = demo.getCheckIns().find(c => c.day === day);
    if (existing) return { created: false, checkIn: existing };
    const record: CheckIn = {
      id: checkInId(userId, day),
      userId,
      day,
      timestamp: Timestamp.now(),
      method,
      ...(location ? { location } : {}),
    };
    demo.putCheckIn(record);
    return { created: true, checkIn: record };
  }
  const ref = doc(db, 'checkins', checkInId(userId, day));

  return runTransaction(db, async transaction => {
    const existing = await transaction.get(ref);
    if (existing.exists()) {
      return { created: false, checkIn: { id: existing.id, ...existing.data() } as CheckIn };
    }

    const record: CheckIn = {
      userId,
      day,
      timestamp: Timestamp.now(),
      method,
      ...(location ? { location } : {}),
    };

    transaction.set(ref, record);
    return { created: true, checkIn: { id: ref.id, ...record } };
  });
};

/**
 * Firestore rejects a filter+order query until its composite index exists
 * (see firestore.indexes.json). Rather than failing the whole screen while an
 * index builds, fall back to an unordered read and sort on the client - these
 * collections are per-member and small.
 */
const isMissingIndex = (error: unknown) =>
  // Duck-typed rather than `instanceof FirestoreError`: when the Firebase SDK
  // ends up bundled more than once, instanceof silently fails and the fallback
  // never runs.
  typeof (error as { code?: unknown })?.code === 'string' &&
  (error as { code: string }).code === 'failed-precondition';

const byDayDesc = (a: CheckIn, b: CheckIn) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0);

/**
 * Closes today's visit. Returns `already` when the member had already checked
 * out, so a double tap reports the truth instead of overwriting the first time.
 */
export const checkOut = async (
  userId: string,
): Promise<{ closed: boolean; checkIn: CheckIn | null }> => {
  const day = dayKey();
  if (isDemoMode()) {
    const record = demo.getCheckIns().find(c => c.day === day);
    if (!record || record.checkOutAt) return { closed: false, checkIn: record ?? null };
    const checkOutAt = Timestamp.now();
    const durationMinutes = Math.max(
      0,
      Math.round((checkOutAt.toMillis() - record.timestamp.toMillis()) / 60000),
    );
    const closed = { ...record, checkOutAt, durationMinutes };
    demo.putCheckIn(closed);
    return { closed: true, checkIn: closed };
  }
  const ref = doc(db, 'checkins', checkInId(userId, day));

  return runTransaction(db, async transaction => {
    const snap = await transaction.get(ref);

    if (!snap.exists()) {
      return { closed: false, checkIn: null };
    }

    const record = { id: snap.id, ...snap.data() } as CheckIn;
    if (record.checkOutAt) {
      return { closed: false, checkIn: record };
    }

    const checkOutAt = Timestamp.now();
    const durationMinutes = Math.max(
      0,
      Math.round((checkOutAt.toMillis() - record.timestamp.toMillis()) / 60000),
    );

    transaction.update(ref, { checkOutAt, durationMinutes });
    return { closed: true, checkIn: { ...record, checkOutAt, durationMinutes } };
  });
};

export const getRecentCheckIns = async (userId: string, count = 30): Promise<CheckIn[]> => {
  if (isDemoMode()) return demo.getCheckIns().slice(0, count);
  const base = query(collection(db, 'checkins'), where('userId', '==', userId));

  try {
    const snapshot = await getDocs(query(base, orderBy('day', 'desc'), fsLimit(count)));
    return snapshot.docs.map(d => ({ id: d.id, ...d.data() }) as CheckIn);
  } catch (error) {
    if (!isMissingIndex(error)) throw error;
    console.warn('checkins index missing - sorting on the client. Deploy firestore.indexes.json.');
    const snapshot = await getDocs(base);
    return snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }) as CheckIn)
      .sort(byDayDesc)
      .slice(0, count);
  }
};

export const subscribeToRecentCheckIns = (
  userId: string,
  onChange: (checkIns: CheckIn[]) => void,
  onError: (error: FirestoreError) => void,
  count = 30,
) => {
  if (isDemoMode()) return demo.subscribeCheckIns(records => onChange(records.slice(0, count)));
  const base = query(collection(db, 'checkins'), where('userId', '==', userId));
  let fallback: (() => void) | null = null;

  const primary = onSnapshot(
    query(base, orderBy('day', 'desc'), fsLimit(count)),
    snapshot => onChange(snapshot.docs.map(d => ({ id: d.id, ...d.data() }) as CheckIn)),
    error => {
      if (!isMissingIndex(error)) return onError(error);
      console.warn('checkins index missing - sorting on the client. Deploy firestore.indexes.json.');
      fallback = onSnapshot(
        base,
        snapshot =>
          onChange(
            snapshot.docs
              .map(d => ({ id: d.id, ...d.data() }) as CheckIn)
              .sort(byDayDesc)
              .slice(0, count),
          ),
        onError,
      );
    },
  );

  return () => {
    primary();
    fallback?.();
  };
};

/**
 * Consecutive days ending today or yesterday. Yesterday still counts so the
 * streak does not read as broken before the member has trained today.
 */
export const calculateStreak = (checkIns: CheckIn[]): number => {
  if (checkIns.length === 0) return 0;

  const days = new Set(checkIns.map(c => c.day));
  const cursor = new Date();

  // Allow the streak to start yesterday if today is not logged yet.
  if (!days.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dayKey(cursor))) return 0;
  }

  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
};

/** Check-ins falling in the last 7 calendar days, including today. */
export const countThisWeek = (checkIns: CheckIn[]): number => {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 6);
  const cutoffKey = dayKey(cutoff);
  return checkIns.filter(c => c.day >= cutoffKey).length;
};
