import {
  CATEGORY_META,
  resolveFormat,
  WORKOUT_CATEGORIES,
  WORKOUT_FORMATS,
  WORKOUT_LEVELS,
  type WorkoutCategory,
  type WorkoutFormat,
  type WorkoutLevel,
} from '@/constants/workout-types';
import { normalizeExercises, type Exercise, type Workout } from '../services/firestore';
import { amrapCapSeconds, buildTimeline, totalSeconds } from './session-timeline';

/**
 * Shared by the custom-workout editor and the AI builder: estimating length,
 * validating a draft, and turning untrusted JSON into a safe Workout.
 */

/** Rough seconds for one set of a strength move, before rest. */
const SECONDS_PER_SET = 40;

export const estimateDurationMin = (workout: Workout): number => {
  const exercises = normalizeExercises(workout.exercises);
  const format = resolveFormat(workout);
  let seconds: number;

  switch (format) {
    case 'interval':
    case 'timed':
    case 'emom':
      seconds = totalSeconds(buildTimeline(format, workout, exercises));
      break;
    case 'amrap':
      seconds = amrapCapSeconds(workout);
      break;
    case 'distance': {
      // Assume an easy 6 min/km plus any timed warm-up/cool-down blocks.
      const km = exercises.reduce((sum, e) => sum + (e.distanceKm ?? 0), 0);
      const timed = exercises.reduce((sum, e) => sum + (e.distanceKm ? 0 : (e.durationSeconds ?? 0)), 0);
      seconds = km * 360 + timed;
      break;
    }
    default:
      seconds = exercises.reduce((sum, e) => {
        const sets = Math.max(e.sets ?? 1, 1);
        return sum + sets * SECONDS_PER_SET + Math.max(sets - 1, 0) * (e.restSeconds ?? 60);
      }, 0);
  }
  return Math.max(1, Math.round(seconds / 60));
};

const INTENSITY_FOR_LEVEL: Record<WorkoutLevel, Workout['intensity']> = {
  beginner: 'Low',
  intermediate: 'Medium',
  advanced: 'High',
};

/** Rough kcal/min by category, for a display-only estimate. */
const KCAL_PER_MIN: Record<WorkoutCategory, number> = {
  strength: 7, hiit: 12, cardio: 10, crossfit: 12, core: 6,
  yoga: 4, pilates: 5, mobility: 3, stretching: 3, boxing: 11,
};

/** Fills the display strings (duration, calories, intensity) from the structured fields. */
export const finalizeWorkout = (workout: Workout): Workout => {
  const durationMin = estimateDurationMin(workout);
  const category = workout.category ?? 'strength';
  const level = workout.level ?? 'intermediate';
  return {
    ...workout,
    category,
    level,
    format: workout.format ?? CATEGORY_META[category].defaultFormat,
    durationMin,
    duration: `${durationMin} Min`,
    calories: `${Math.round(durationMin * KCAL_PER_MIN[category])} kcal`,
    intensity: INTENSITY_FOR_LEVEL[level],
    image: workout.image ?? '',
  };
};

export const validateWorkoutDraft = (workout: Workout): string[] => {
  const errors: string[] = [];
  const exercises = normalizeExercises(workout.exercises);
  if (!workout.title?.trim()) errors.push('Give the workout a name.');
  if (workout.title && workout.title.length > 60) errors.push('Keep the name under 60 characters.');
  if (exercises.length === 0) errors.push('Add at least one exercise.');
  if (exercises.length > 30) errors.push('A workout can have at most 30 exercises.');
  if (resolveFormat(workout) === 'distance' && !exercises.some(e => e.distanceKm)) {
    errors.push('Give at least one exercise a distance.');
  }
  return errors;
};

// ---------------------------------------------------------------------------
// Untrusted input (AI output)
// ---------------------------------------------------------------------------

/** Pulls the first JSON object out of a reply that may be wrapped in prose or ``` fences. */
export const extractJson = (text: string): unknown => {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
};

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

/** Whole number inside [min, max], else undefined. */
const int = (v: unknown, min: number, max: number) => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : undefined;
};

const num = (v: unknown, min: number, max: number) => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};

const oneOf = <T extends string>(v: unknown, options: readonly T[]): T | undefined => {
  const s = typeof v === 'string' ? v.toLowerCase().trim() : '';
  return (options as readonly string[]).includes(s) ? (s as T) : undefined;
};

/** Drops undefined keys: Firestore rejects them. */
const compact = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

const sanitizeExercise = (raw: unknown): Exercise | null => {
  if (typeof raw === 'string') return raw.trim() ? { name: raw.trim().slice(0, 60) } : null;
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = str(r.name, 60);
  if (!name) return null;
  return compact({
    name,
    sets: int(r.sets, 1, 10),
    reps: r.reps !== undefined ? str(String(r.reps), 20) : undefined,
    restSeconds: int(r.restSeconds, 0, 600),
    durationSeconds: int(r.durationSeconds, 5, 1800),
    distanceKm: num(r.distanceKm, 0.1, 100),
    notes: str(r.notes, 160),
  });
};

/**
 * Turns arbitrary parsed JSON into a valid Workout, or null if nothing usable
 * is there. Every field is type-checked and clamped: the model's output is
 * treated like user input, never trusted as-is.
 */
export const sanitizeWorkout = (raw: unknown): Workout | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const exercises = (Array.isArray(r.exercises) ? r.exercises : [])
    .map(sanitizeExercise)
    .filter((e): e is Exercise => e !== null)
    .slice(0, 30);
  const title = str(r.title, 60);
  if (!title || exercises.length === 0) return null;

  const category = oneOf<WorkoutCategory>(r.category, WORKOUT_CATEGORIES) ?? 'strength';
  const format: WorkoutFormat = oneOf(r.format, WORKOUT_FORMATS) ?? CATEGORY_META[category].defaultFormat;

  const toList = (v: unknown) =>
    Array.isArray(v) ? v.map(x => str(x, 30)).filter((x): x is string => !!x).slice(0, 8) : undefined;

  return finalizeWorkout(
    compact({
      title,
      description: str(r.description, 240),
      category,
      format,
      level: oneOf<WorkoutLevel>(r.level, WORKOUT_LEVELS) ?? 'intermediate',
      equipment: toList(r.equipment) ?? [],
      muscleGroups: toList(r.muscleGroups),
      rounds: int(r.rounds, 1, 20),
      workSeconds: int(r.workSeconds, 5, 600),
      restSeconds: int(r.restSeconds, 0, 600),
      timeCapMin: int(r.timeCapMin, 1, 90),
      exercises,
      // Filled by finalizeWorkout.
      duration: '',
      calories: '',
      intensity: 'Medium',
      image: '',
    }),
  );
};
