import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  onSnapshot,
  FirestoreError,
} from 'firebase/firestore';
import { db } from './firebaseConfig';

export interface PaymentMethod {
  id: string;
  brand: string;
  last4: string;
  expiryMonth: string;
  expiryYear: string;
  isDefault: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  isOnboarded?: boolean;
  age?: string;
  gender?: string;
  height?: string;
  weight?: string;
  fitnessGoal?: string;
  fitnessLevel?: string;
  workoutPreferences?: string[];
  membershipPlan: string;
  membershipExpiry: string;
  avatar: string | null;
  notificationPreferences?: {
    /** @deprecated Class booking was removed; retained so old documents still parse. */
    classReminders?: boolean;
    promotions: boolean;
    workoutSummaries: boolean;
  };
  /** Plan id the member last requested, pending staff confirmation. */
  pendingPlanId?: string | null;
  /** Which channels the member wants. Previously local-only, now persisted. */
  notificationChannels?: {
    push: boolean;
    email: boolean;
    sms: boolean;
  };
  /** Expo push token for this account, set once permission is granted. */
  pushToken?: string | null;
  paymentMethods?: PaymentMethod[];
}

/**
 * A single movement in a workout.
 *
 * Documents originally stored exercises as bare strings. Both shapes are
 * accepted on read and normalised by `normalizeExercises`, so the catalogue can
 * gain structure without a migration.
 */
export interface Exercise {
  name: string;
  sets?: number;
  /** Free-form so it can hold '12', '30s', 'AMRAP', or 'to failure'. */
  reps?: string;
  restSeconds?: number;
  notes?: string;
}

export type StoredExercise = string | Exercise;

export interface Workout {
  id?: string;
  title: string;
  type: string;
  duration: string;
  intensity: 'Low' | 'Medium' | 'High';
  calories: string;
  image: string;
  exercises: StoredExercise[];
  description?: string;
}

/** Widens legacy string exercises into the structured form. */
export const normalizeExercises = (exercises: StoredExercise[] = []): Exercise[] =>
  exercises
    .map(entry => (typeof entry === 'string' ? { name: entry } : entry))
    .filter(entry => !!entry?.name);

/** Human-readable target, e.g. "3 x 12" or "30s". Empty when unspecified. */
export const describeExercise = (exercise: Exercise): string => {
  if (exercise.sets && exercise.reps) return `${exercise.sets} x ${exercise.reps}`;
  if (exercise.reps) return exercise.reps;
  if (exercise.sets) return `${exercise.sets} sets`;
  return '';
};

/**
 * Firestore error codes worth retrying. Anything else (permission-denied,
 * not-found, invalid-argument) will fail again identically, so we surface it.
 */
const TRANSIENT_ERROR_CODES = new Set([
  'unavailable',
  'deadline-exceeded',
  'internal',
  'resource-exhausted',
  'aborted',
]);

const isTransient = (error: unknown) =>
  // Duck-typed for the same reason as isMissingIndex in checkins.ts.
  typeof (error as { code?: unknown })?.code === 'string' &&
  TRANSIENT_ERROR_CODES.has((error as { code: string }).code);

// User Functions
export const getUserProfile = async (userId: string, retries = 1): Promise<UserProfile | null> => {
  try {
    const docRef = doc(db, 'users', userId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as UserProfile;
    }
    return null;
  } catch (error: any) {
    // Only retry errors that might succeed on a second attempt.
    if (retries > 0 && isTransient(error)) {
      console.warn('Retrying getUserProfile after transient error:', error.code);
      await new Promise(resolve => setTimeout(resolve, 500));
      return getUserProfile(userId, retries - 1);
    }
    throw error;
  }
};

export const saveUserProfile = async (userId: string, data: Partial<UserProfile>) => {
  const docRef = doc(db, 'users', userId);
  await setDoc(docRef, data, { merge: true });
};

// Workout Functions
export const getWorkouts = async (): Promise<Workout[]> => {
  const querySnapshot = await getDocs(collection(db, 'workouts'));
  return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }) as Workout);
};

export const getWorkoutById = async (id: string): Promise<Workout | null> => {
  const docRef = doc(db, 'workouts', id);
  const docSnap = await getDoc(docRef);
  if (docSnap.exists()) {
    return { id: docSnap.id, ...docSnap.data() } as Workout;
  }
  return null;
};

/**
 * Live workout list. Calls `onChange` immediately with the cached/server value
 * and again whenever staff edit the catalogue. Returns an unsubscribe function.
 */
export const subscribeToWorkouts = (
  onChange: (workouts: Workout[]) => void,
  onError: (error: FirestoreError) => void,
) =>
  onSnapshot(
    collection(db, 'workouts'),
    snapshot => onChange(snapshot.docs.map(d => ({ id: d.id, ...d.data() }) as Workout)),
    onError,
  );
