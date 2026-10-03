import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';

import { db } from './firebaseConfig';
import { demo, isDemoMode } from './demo';
import type { Workout } from './firestore';
import type { NewWorkoutLog } from './workout-logs';

/**
 * Offline resilience, kept out of firestore.ts / workout-logs.ts so the pure
 * logic tested there does not pull in AsyncStorage.
 *
 * 1. The workout catalogue is cached on the device, so the Workouts tab opens
 *    with something even when the app starts with no signal.
 * 2. A finished session that cannot reach Firestore is queued on the device
 *    and synced later, instead of failing and losing the member's workout.
 */

const CATALOGUE_KEY = 'offline.workouts.v1';
const QUEUE_KEY = 'offline.pendingLogs.v1';

/** How long a save may hang before we assume there is no connection. */
export const SAVE_TIMEOUT_MS = 8000;

// ---- Catalogue cache -------------------------------------------------------

export const cacheWorkouts = async (workouts: Workout[]) => {
  try {
    await AsyncStorage.setItem(CATALOGUE_KEY, JSON.stringify(workouts));
  } catch {
    // Storage full or unavailable: the cache is a nicety, not a requirement.
  }
};

export const getCachedWorkouts = async (): Promise<Workout[] | null> => {
  try {
    const raw = await AsyncStorage.getItem(CATALOGUE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

// ---- Pending workout logs --------------------------------------------------

/** JSON-safe form of a log: Timestamps become epoch millis. */
interface PendingLog {
  id: string;
  log: Omit<NewWorkoutLog, 'startedAt'> & { startedAtMs: number };
  completedAtMs: number;
}

const readQueue = async (): Promise<PendingLog[]> => {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeQueue = (queue: PendingLog[]) => AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));

/** Firestore rejects undefined values. */
const definedOnly = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

const toDocument = (pending: PendingLog) => {
  const { startedAtMs, ...rest } = pending.log;
  return definedOnly({
    ...rest,
    startedAt: Timestamp.fromMillis(startedAtMs),
    completedAt: Timestamp.fromMillis(pending.completedAtMs),
  });
};

/** Errors that mean "no connection right now" rather than "this will never work". */
const isConnectivityError = (error: unknown) => {
  const code = (error as { code?: unknown })?.code;
  return code === 'unavailable' || code === 'deadline-exceeded' || code === 'timeout';
};

const withTimeout = <T>(promise: Promise<T>, ms: number) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject({ code: 'timeout' }), ms)),
  ]);

export type SaveOutcome = 'saved' | 'queued';

/**
 * Writes a workout log under an id chosen up front. If the write does not
 * complete in time, the log is queued locally. Using a fixed id makes the
 * later sync idempotent: the Firestore SDK may still deliver the original
 * write, and `flushPendingLogs` checks for that before writing again.
 */
export const saveWorkoutLog = async (
  log: NewWorkoutLog,
  timeoutMs = SAVE_TIMEOUT_MS,
): Promise<SaveOutcome> => {
  if (isDemoMode()) {
    demo.addLog(log);
    return 'saved';
  }
  const id = doc(collection(db, 'workoutLogs')).id;
  const { startedAt, ...rest } = log;
  const pending: PendingLog = {
    id,
    log: { ...rest, startedAtMs: startedAt.toMillis() },
    completedAtMs: Date.now(),
  };

  try {
    await withTimeout(setDoc(doc(db, 'workoutLogs', id), toDocument(pending)), timeoutMs);
    return 'saved';
  } catch (error) {
    if (!isConnectivityError(error)) throw error;
    await writeQueue([...(await readQueue()), pending]);
    return 'queued';
  }
};

export const pendingLogCount = async (userId: string) =>
  (await readQueue()).filter(p => p.log.userId === userId).length;

/**
 * Pushes queued logs for this member. Safe to call often: each item is
 * checked for existence first, and anything that still fails stays queued.
 * Returns how many were synced.
 */
export const flushPendingLogs = async (userId: string): Promise<number> => {
  if (isDemoMode()) return 0;
  const queue = await readQueue();
  const mine = queue.filter(p => p.log.userId === userId);
  if (mine.length === 0) return 0;

  const remaining: PendingLog[] = queue.filter(p => p.log.userId !== userId);
  let synced = 0;

  for (const pending of mine) {
    try {
      const ref = doc(db, 'workoutLogs', pending.id);
      const existing = await getDoc(ref);
      if (!existing.exists()) await setDoc(ref, toDocument(pending));
      synced += 1;
    } catch (error) {
      console.warn('Pending workout log still not synced:', error);
      remaining.push(pending);
    }
  }

  await writeQueue(remaining);
  return synced;
};
