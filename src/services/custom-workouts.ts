import {
  collection,
  deleteDoc,
  doc,
  FirestoreError,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from './firebaseConfig';
import { demo, isDemoMode } from './demo';
import type { Workout } from './firestore';

/**
 * Member-built workouts (hand-made or from the AI builder), private to their
 * owner. Ids carry a `custom_` prefix so `getWorkoutById` knows which
 * collection to read without a second round trip, and so the existing workout
 * and session screens work for both kinds unchanged.
 */
export const CUSTOM_PREFIX = 'custom_';

export const isCustomWorkoutId = (id: string) => id.startsWith(CUSTOM_PREFIX);

export interface CustomWorkout extends Workout {
  ownerId: string;
  source: 'manual' | 'ai';
  createdAt: Timestamp;
}

const COLLECTION = 'customWorkouts';

/** Firestore rejects undefined anywhere in a document. */
const stripUndefined = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Creates (no id) or overwrites (id given) a custom workout. Returns its id. */
export const saveCustomWorkout = async (
  ownerId: string,
  workout: Workout,
  source: CustomWorkout['source'],
  id?: string,
): Promise<string> => {
  const workoutId = id ?? `${CUSTOM_PREFIX}${isDemoMode() ? Date.now() : doc(collection(db, COLLECTION)).id}`;
  const { id: _ignored, ...fields } = workout;
  if (isDemoMode()) {
    demo.saveCustom({ ...fields, id: workoutId, ownerId, source, createdAt: Timestamp.now() });
    return workoutId;
  }
  await setDoc(
    doc(db, COLLECTION, workoutId),
    stripUndefined({ ...fields, ownerId, source, createdAt: Timestamp.now() }),
  );
  return workoutId;
};

export const deleteCustomWorkout = async (id: string) =>
  isDemoMode() ? demo.deleteCustom(id) : deleteDoc(doc(db, COLLECTION, id));

export const getCustomWorkout = async (id: string): Promise<CustomWorkout | null> => {
  if (isDemoMode()) return demo.getCustom(id);
  const snap = await getDoc(doc(db, COLLECTION, id));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as CustomWorkout) : null;
};

export const subscribeToCustomWorkouts = (
  ownerId: string,
  onChange: (workouts: CustomWorkout[]) => void,
  onError: (error: FirestoreError) => void,
) =>
  isDemoMode()
    ? demo.subscribeCustom(onChange)
    : onSnapshot(
    query(collection(db, COLLECTION), where('ownerId', '==', ownerId)),
    snapshot =>
      onChange(
        snapshot.docs
          .map(d => ({ id: d.id, ...d.data() }) as CustomWorkout)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)),
      ),
    onError,
  );
