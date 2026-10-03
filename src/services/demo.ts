import { Timestamp } from 'firebase/firestore';

import catalogue from '../constants/catalogue.json';
import type { CheckIn } from './checkins';
import type { CustomWorkout } from './custom-workouts';
import type { Workout } from './firestore';
import type { MembershipRequest } from './membership';
import type { NewWorkoutLog, WorkoutLog } from './workout-logs';

/**
 * DEV-ONLY demo mode: lets the app run in Expo Go without a Firebase login,
 * entirely on in-memory data. Entered from the login screen's "Skip login"
 * button, which only renders when `__DEV__` is true, so release builds can
 * never reach it. Nothing here touches the real database, and everything
 * resets when the app reloads.
 */

let active = false;
export const isDemoMode = () => active;
export const setDemoMode = (on: boolean) => {
  active = on;
};

export const DEMO_USER_ID = 'demo-user';

type Listener<T> = (value: T) => void;

/** Tiny observable so screens subscribed to demo data update like Firestore snapshots. */
function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener<T>>();
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
      listeners.forEach(l => l(value));
    },
    subscribe: (listener: Listener<T>) => {
      listeners.add(listener);
      // Like onSnapshot: deliver the current value straight away.
      Promise.resolve().then(() => listener(value));
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const demoWorkouts: Workout[] = Object.entries(catalogue).map(
  ([id, w]) => ({ id, ...(w as unknown as Workout) }),
);

// ---- Sample history ---------------------------------------------------------

const daysAgo = (n: number, hour = 18) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
};

const sampleLog = (
  n: number,
  workoutId: string,
  extra: Partial<WorkoutLog> = {},
): WorkoutLog => {
  const workout = demoWorkouts.find(w => w.id === workoutId)!;
  const completed = daysAgo(n);
  const durationSeconds = (workout.durationMin ?? 30) * 60;
  return {
    id: `demo-log-${n}-${workoutId}`,
    userId: DEMO_USER_ID,
    workoutId,
    workoutTitle: workout.title,
    category: workout.category,
    format: workout.format,
    startedAt: Timestamp.fromMillis(completed.getTime() - durationSeconds * 1000),
    completedAt: Timestamp.fromDate(completed),
    durationSeconds,
    completedExercises: workout.exercises.length,
    totalExercises: workout.exercises.length,
    finished: true,
    ...extra,
  };
};

const lift = (name: string, weightKg: number, reps: number, sets = 3) => ({
  name,
  sets: Array.from({ length: sets }, () => ({ weightKg, reps })),
});

/** Three weeks of believable training so stats, PRs and recommendations have data. */
const SAMPLE_LOGS: WorkoutLog[] = [
  sampleLog(0, 'tabata-express'),
  sampleLog(1, 'upper-body-pump', {
    exercises: [lift('Bench Press', 62.5, 8, 4), lift('Overhead Press', 35, 10), lift('Bicep Curls', 12, 12)],
  }),
  sampleLog(2, 'treadmill-5k', { distanceKm: 5 }),
  sampleLog(4, 'leg-day-foundations', {
    exercises: [lift('Goblet Squat', 24, 12), lift('Romanian Deadlift', 40, 10)],
  }),
  sampleLog(5, 'cindy-amrap', { rounds: 14 }),
  sampleLog(7, 'upper-body-pump', {
    exercises: [lift('Bench Press', 60, 8, 4), lift('Overhead Press', 32.5, 10), lift('Bicep Curls', 10, 12)],
  }),
  sampleLog(9, 'full-body-hiit'),
  sampleLog(11, 'leg-day-foundations', {
    exercises: [lift('Goblet Squat', 22, 12), lift('Romanian Deadlift', 37.5, 10)],
  }),
  sampleLog(14, 'upper-body-pump', {
    exercises: [lift('Bench Press', 57.5, 8, 4), lift('Overhead Press', 30, 10), lift('Bicep Curls', 10, 10)],
  }),
  sampleLog(16, 'core-crusher'),
  sampleLog(18, 'leg-day-foundations', {
    exercises: [lift('Goblet Squat', 20, 12), lift('Romanian Deadlift', 35, 10)],
  }),
  sampleLog(21, 'upper-body-pump', {
    exercises: [lift('Bench Press', 55, 8, 4), lift('Overhead Press', 30, 8), lift('Bicep Curls', 8, 12)],
  }),
];

// ---- Stores -----------------------------------------------------------------

const logs = store<WorkoutLog[]>(SAMPLE_LOGS);
const custom = store<CustomWorkout[]>([]);
const checkIns = store<CheckIn[]>([]);
const membershipRequest = store<MembershipRequest | null>(null);

const byCompletedDesc = (a: WorkoutLog, b: WorkoutLog) =>
  b.completedAt.toMillis() - a.completedAt.toMillis();

export const demo = {
  // Workouts
  getWorkout: (id: string): Workout | null =>
    demoWorkouts.find(w => w.id === id) ?? custom.get().find(w => w.id === id) ?? null,

  // Logs
  getLogs: (count = 50) => [...logs.get()].sort(byCompletedDesc).slice(0, count),
  subscribeLogs: (onChange: (l: WorkoutLog[]) => void, count = 50) =>
    logs.subscribe(all => onChange([...all].sort(byCompletedDesc).slice(0, count))),
  addLog: (log: NewWorkoutLog): string => {
    const id = `demo-log-${Date.now()}`;
    logs.set([...logs.get(), { ...log, id, completedAt: Timestamp.now() }]);
    return id;
  },

  // Custom workouts
  subscribeCustom: (onChange: (w: CustomWorkout[]) => void) => custom.subscribe(onChange),
  getCustom: (id: string) => custom.get().find(w => w.id === id) ?? null,
  saveCustom: (workout: CustomWorkout) =>
    custom.set([workout, ...custom.get().filter(w => w.id !== workout.id)]),
  deleteCustom: (id: string) => custom.set(custom.get().filter(w => w.id !== id)),

  // Check-ins
  subscribeCheckIns: (onChange: (c: CheckIn[]) => void) => checkIns.subscribe(onChange),
  getCheckIns: () => checkIns.get(),
  putCheckIn: (record: CheckIn) =>
    checkIns.set([record, ...checkIns.get().filter(c => c.day !== record.day)]),

  // Membership request
  subscribeMembershipRequest: (onChange: (r: MembershipRequest | null) => void) =>
    membershipRequest.subscribe(onChange),
  setMembershipRequest: (r: MembershipRequest | null) => membershipRequest.set(r),
};
