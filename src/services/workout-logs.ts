import {
  addDoc,
  collection,
  getDocs,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  FirestoreError,
} from 'firebase/firestore';
import { db } from './firebaseConfig';
import { demo, isDemoMode } from './demo';
import type { WorkoutCategory, WorkoutFormat } from '../constants/workout-types';

/** One completed set. Either field may be missing (e.g. bodyweight moves). */
export interface SetEntry {
  weightKg?: number;
  reps?: number;
}

/** What was actually lifted for one exercise in a `sets` session. */
export interface ExerciseLog {
  name: string;
  sets: SetEntry[];
}

export interface WorkoutLog {
  id?: string;
  userId: string;
  workoutId: string;
  workoutTitle: string;
  startedAt: Timestamp;
  completedAt: Timestamp;
  /** Wall-clock seconds the member spent in the session player. */
  durationSeconds: number;
  completedExercises: number;
  totalExercises: number;
  /** True when every exercise was ticked off rather than finishing early. */
  finished: boolean;
  /** Snapshot of the workout's category and player at the time it was done. */
  category?: WorkoutCategory;
  format?: WorkoutFormat;
  /** amrap: full rounds completed. interval: rounds reached. */
  rounds?: number;
  /** distance: what the member actually covered. */
  distanceKm?: number;
  /** sets: per-set weight and reps, only for sets the member ticked off. */
  exercises?: ExerciseLog[];
}

export type NewWorkoutLog = Omit<WorkoutLog, 'id' | 'completedAt'>;

/** Records a finished (or abandoned) workout session. */
export const logWorkout = async (log: NewWorkoutLog): Promise<string> => {
  if (isDemoMode()) return demo.addLog(log);
  // Firestore rejects `undefined` values, and the optional per-format fields
  // are often absent.
  const fields = Object.fromEntries(Object.entries(log).filter(([, v]) => v !== undefined));
  const ref = await addDoc(collection(db, 'workoutLogs'), {
    ...fields,
    completedAt: Timestamp.now(),
  });
  return ref.id;
};

/** See checkins.ts - same reason: the composite index may not exist yet. */
const isMissingIndex = (error: unknown) =>
  // Duck-typed rather than `instanceof FirestoreError`: when the Firebase SDK
  // ends up bundled more than once, instanceof silently fails and the fallback
  // never runs.
  typeof (error as { code?: unknown })?.code === 'string' &&
  (error as { code: string }).code === 'failed-precondition';

const byCompletedDesc = (a: WorkoutLog, b: WorkoutLog) =>
  (b.completedAt?.toMillis?.() ?? 0) - (a.completedAt?.toMillis?.() ?? 0);

export const getWorkoutLogs = async (userId: string, count = 50): Promise<WorkoutLog[]> => {
  if (isDemoMode()) return demo.getLogs(count);
  const base = query(collection(db, 'workoutLogs'), where('userId', '==', userId));

  try {
    const snapshot = await getDocs(query(base, orderBy('completedAt', 'desc'), fsLimit(count)));
    return snapshot.docs.map(d => ({ id: d.id, ...d.data() }) as WorkoutLog);
  } catch (error) {
    if (!isMissingIndex(error)) throw error;
    console.warn('workoutLogs index missing - sorting on the client. Deploy firestore.indexes.json.');
    const snapshot = await getDocs(base);
    return snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }) as WorkoutLog)
      .sort(byCompletedDesc)
      .slice(0, count);
  }
};

export const subscribeToWorkoutLogs = (
  userId: string,
  onChange: (logs: WorkoutLog[]) => void,
  onError: (error: FirestoreError) => void,
  count = 50,
) => {
  if (isDemoMode()) return demo.subscribeLogs(onChange, count);
  const base = query(collection(db, 'workoutLogs'), where('userId', '==', userId));
  let fallback: (() => void) | null = null;

  const primary = onSnapshot(
    query(base, orderBy('completedAt', 'desc'), fsLimit(count)),
    snapshot => onChange(snapshot.docs.map(d => ({ id: d.id, ...d.data() }) as WorkoutLog)),
    error => {
      if (!isMissingIndex(error)) return onError(error);
      console.warn('workoutLogs index missing - sorting on the client. Deploy firestore.indexes.json.');
      fallback = onSnapshot(
        base,
        snapshot =>
          onChange(
            snapshot.docs
              .map(d => ({ id: d.id, ...d.data() }) as WorkoutLog)
              .sort(byCompletedDesc)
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

/** Totals shown on the profile, derived from real sessions rather than placeholders. */
export const summarizeLogs = (logs: WorkoutLog[]) => {
  const finished = logs.filter(l => l.finished);
  const totalSeconds = logs.reduce((sum, l) => sum + (l.durationSeconds || 0), 0);

  return {
    sessions: logs.length,
    finished: finished.length,
    totalMinutes: Math.round(totalSeconds / 60),
  };
};
