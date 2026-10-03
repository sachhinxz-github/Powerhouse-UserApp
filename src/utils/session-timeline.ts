import type { WorkoutFormat } from '@/constants/workout-types';
import type { Exercise, Workout } from '../services/firestore';

/** One countdown block in a timer-driven session. */
export interface Segment {
  kind: 'work' | 'rest';
  /** What the member is doing (work) or about to do (rest). */
  label: string;
  seconds: number;
  /** Exercise performed in this segment, or coming up next during rest. */
  exerciseIndex: number;
  /** 1-based. */
  round: number;
}

export const DEFAULTS = {
  timedHold: 45,
  intervalWork: 40,
  intervalRest: 20,
  intervalRounds: 3,
  emomMinutes: 10,
  amrapMinutes: 12,
};

type TimelineSource = Pick<Workout, 'rounds' | 'workSeconds' | 'restSeconds' | 'timeCapMin'>;

const positive = (...values: (number | undefined)[]) =>
  values.find((v): v is number => typeof v === 'number' && v > 0);

/** timed: each exercise once, held for its duration, optional rest between. */
const buildTimed = (workout: TimelineSource, exercises: Exercise[]): Segment[] =>
  exercises.flatMap((exercise, i) => {
    const work: Segment = {
      kind: 'work',
      label: exercise.name,
      seconds: positive(exercise.durationSeconds, workout.workSeconds) ?? DEFAULTS.timedHold,
      exerciseIndex: i,
      round: 1,
    };
    const restSeconds = positive(exercise.restSeconds, workout.restSeconds);
    if (!restSeconds || i === exercises.length - 1) return [work];
    return [
      work,
      { kind: 'rest', label: exercises[i + 1].name, seconds: restSeconds, exerciseIndex: i + 1, round: 1 },
    ];
  });

/** interval: the full exercise list repeated `rounds` times, rest after every block. */
const buildInterval = (workout: TimelineSource, exercises: Exercise[]): Segment[] => {
  const rounds = positive(workout.rounds) ?? DEFAULTS.intervalRounds;
  const segments: Segment[] = [];

  for (let round = 1; round <= rounds; round++) {
    exercises.forEach((exercise, i) => {
      segments.push({
        kind: 'work',
        label: exercise.name,
        seconds: positive(exercise.durationSeconds, workout.workSeconds) ?? DEFAULTS.intervalWork,
        exerciseIndex: i,
        round,
      });

      const isLast = round === rounds && i === exercises.length - 1;
      if (isLast) return;

      const nextIndex = (i + 1) % exercises.length;
      segments.push({
        kind: 'rest',
        label: exercises[nextIndex].name,
        seconds: positive(exercise.restSeconds, workout.restSeconds) ?? DEFAULTS.intervalRest,
        exerciseIndex: nextIndex,
        round: nextIndex === 0 ? round + 1 : round,
      });
    });
  }

  return segments;
};

/** emom: one 60-second block per minute, cycling through the exercises. */
const buildEmom = (workout: TimelineSource, exercises: Exercise[]): Segment[] => {
  const minutes = positive(workout.timeCapMin) ?? DEFAULTS.emomMinutes;
  return Array.from({ length: minutes }, (_, minute) => {
    const exerciseIndex = minute % exercises.length;
    return {
      kind: 'work' as const,
      label: exercises[exerciseIndex].name,
      seconds: 60,
      exerciseIndex,
      round: Math.floor(minute / exercises.length) + 1,
    };
  });
};

export const buildTimeline = (
  format: WorkoutFormat,
  workout: TimelineSource,
  exercises: Exercise[],
): Segment[] => {
  if (exercises.length === 0) return [];
  switch (format) {
    case 'timed':
      return buildTimed(workout, exercises);
    case 'interval':
      return buildInterval(workout, exercises);
    case 'emom':
      return buildEmom(workout, exercises);
    default:
      return [];
  }
};

/**
 * Playback state for a timeline. Only the anchor is stored; where the member
 * is *now* is derived from the clock by `resolvePosition`, so no state needs
 * writing as segments roll over.
 */
export type TimelineClock =
  | { kind: 'idle'; index: number }
  /** Segment `index` ends at `endsAt` (epoch ms). */
  | { kind: 'running'; index: number; endsAt: number }
  | { kind: 'paused'; index: number; left: number }
  | { kind: 'done' };

export interface TimelinePosition {
  index: number;
  /** Whole seconds left in the segment. */
  remaining: number;
  done: boolean;
}

export const resolvePosition = (
  clock: TimelineClock,
  segments: Segment[],
  nowMs: number,
): TimelinePosition => {
  const last = segments.length - 1;
  switch (clock.kind) {
    case 'done':
      return { index: last, remaining: 0, done: true };
    case 'idle':
      return { index: clock.index, remaining: segments[clock.index]?.seconds ?? 0, done: false };
    case 'paused':
      return { index: clock.index, remaining: clock.left, done: false };
    case 'running': {
      // Chain each end time off the previous one, not off "now", so there is no
      // drift and a long background stint catches up across several segments.
      let index = clock.index;
      let end = clock.endsAt;
      while (end <= nowMs) {
        index += 1;
        if (index > last) return { index: last, remaining: 0, done: true };
        end += segments[index].seconds * 1000;
      }
      return { index, remaining: Math.ceil((end - nowMs) / 1000), done: false };
    }
  }
};

export const totalSeconds = (segments: Segment[]) =>
  segments.reduce((sum, s) => sum + s.seconds, 0);

export const totalRounds = (segments: Segment[]) =>
  segments.reduce((max, s) => Math.max(max, s.round), 0);

export const amrapCapSeconds = (workout: TimelineSource) =>
  (positive(workout.timeCapMin) ?? DEFAULTS.amrapMinutes) * 60;

/** mm:ss, always two-digit minutes. */
export const formatClock = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
};

/** Minutes per km, e.g. "5:42 /km". Null when either input is unusable. */
export const formatPace = (distanceKm: number, durationSeconds: number): string | null => {
  if (!(distanceKm > 0) || !(durationSeconds > 0)) return null;
  const secPerKm = Math.round(durationSeconds / distanceKm);
  const mins = Math.floor(secPerKm / 60);
  const secs = secPerKm % 60;
  return `${mins}:${String(secs).padStart(2, '0')} /km`;
};
