import type { MaterialCommunityIcons } from '@expo/vector-icons';

import type { Workout } from '../services/firestore';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/**
 * How a workout is played back. Each format has its own session player:
 * - sets:     sets x reps with rest between exercises (strength)
 * - interval: work/rest countdown repeated for N rounds (HIIT, Tabata)
 * - timed:    hold each exercise for a fixed time, auto-advance (yoga, stretching)
 * - amrap:    as many rounds as possible inside a time cap
 * - emom:     every minute on the minute, cycling through the exercises
 * - distance: free-form cardio logged as distance and time
 */
export const WORKOUT_FORMATS = ['sets', 'interval', 'timed', 'amrap', 'emom', 'distance'] as const;
export type WorkoutFormat = (typeof WORKOUT_FORMATS)[number];

export const WORKOUT_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type WorkoutLevel = (typeof WORKOUT_LEVELS)[number];

export const LEVEL_LABELS: Record<WorkoutLevel, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

export const WORKOUT_CATEGORIES = [
  'strength',
  'hiit',
  'cardio',
  'crossfit',
  'core',
  'yoga',
  'pilates',
  'mobility',
  'stretching',
  'boxing',
] as const;
export type WorkoutCategory = (typeof WORKOUT_CATEGORIES)[number];

export interface CategoryMeta {
  label: string;
  emoji: string;
  icon: IconName;
  /** Player used when a workout does not set `format` itself. */
  defaultFormat: WorkoutFormat;
}

export const CATEGORY_META: Record<WorkoutCategory, CategoryMeta> = {
  strength:   { label: 'Strength',   emoji: '🏋️‍♂️', icon: 'dumbbell',              defaultFormat: 'sets' },
  hiit:       { label: 'HIIT',       emoji: '⚡',     icon: 'lightning-bolt',        defaultFormat: 'interval' },
  cardio:     { label: 'Cardio',     emoji: '🏃‍♂️', icon: 'run-fast',              defaultFormat: 'distance' },
  crossfit:   { label: 'CrossFit',   emoji: '🔥',     icon: 'kettlebell',            defaultFormat: 'amrap' },
  core:       { label: 'Core',       emoji: '🎯',     icon: 'target',                defaultFormat: 'timed' },
  yoga:       { label: 'Yoga',       emoji: '🧘‍♀️', icon: 'yoga',                  defaultFormat: 'timed' },
  pilates:    { label: 'Pilates',    emoji: '🤸',     icon: 'human-handsup',         defaultFormat: 'timed' },
  mobility:   { label: 'Mobility',   emoji: '🦵',     icon: 'human-greeting-variant', defaultFormat: 'timed' },
  stretching: { label: 'Stretching', emoji: '🙆',     icon: 'human',                 defaultFormat: 'timed' },
  boxing:     { label: 'Boxing',     emoji: '🥊',     icon: 'boxing-glove',          defaultFormat: 'interval' },
};

const isCategory = (value: unknown): value is WorkoutCategory =>
  typeof value === 'string' && (WORKOUT_CATEGORIES as readonly string[]).includes(value);

const isFormat = (value: unknown): value is WorkoutFormat =>
  typeof value === 'string' && (WORKOUT_FORMATS as readonly string[]).includes(value);

const isLevel = (value: unknown): value is WorkoutLevel =>
  typeof value === 'string' && (WORKOUT_LEVELS as readonly string[]).includes(value);

/**
 * Keyword fallbacks for catalogue documents written before `category` existed,
 * when `type` was free text like "High Intensity" or "Flexibility". Order
 * matters: the first match wins.
 */
const LEGACY_TYPE_KEYWORDS: [string[], WorkoutCategory][] = [
  [['hiit', 'intensity', 'tabata', 'interval'], 'hiit'],
  [['crossfit', 'wod', 'amrap', 'emom'], 'crossfit'],
  [['box', 'kickbox'], 'boxing'],
  [['pilates'], 'pilates'],
  [['yoga'], 'yoga'],
  [['stretch', 'flexib'], 'stretching'],
  [['mobility', 'recovery'], 'mobility'],
  [['core', 'abs'], 'core'],
  [['cardio', 'run', 'cycle', 'row', 'endurance'], 'cardio'],
  [['strength', 'pump', 'power', 'weight', 'muscle'], 'strength'],
];

type CategorySource = Pick<Workout, 'category' | 'type'>;

export const resolveCategory = (workout: CategorySource): WorkoutCategory => {
  if (isCategory(workout.category)) return workout.category;
  const type = (workout.type ?? '').toLowerCase();
  const match = LEGACY_TYPE_KEYWORDS.find(([keywords]) => keywords.some(k => type.includes(k)));
  return match ? match[1] : 'strength';
};

export const getCategoryMeta = (workout: CategorySource): CategoryMeta =>
  CATEGORY_META[resolveCategory(workout)];

export const resolveFormat = (workout: Pick<Workout, 'format' | 'category' | 'type'>): WorkoutFormat =>
  isFormat(workout.format) ? workout.format : getCategoryMeta(workout).defaultFormat;

/** Legacy documents carry intensity but no level; intensity is a fair proxy. */
export const resolveLevel = (workout: Pick<Workout, 'level' | 'intensity'>): WorkoutLevel => {
  if (isLevel(workout.level)) return workout.level;
  if (workout.intensity === 'High') return 'advanced';
  if (workout.intensity === 'Low') return 'beginner';
  return 'intermediate';
};

/** Minutes as a number, parsed from the legacy "45 Min" string when needed. */
export const resolveDurationMin = (workout: Pick<Workout, 'durationMin' | 'duration'>): number | null => {
  if (typeof workout.durationMin === 'number' && workout.durationMin > 0) return workout.durationMin;
  const parsed = parseInt(workout.duration ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const FORMAT_LABELS: Record<WorkoutFormat, string> = {
  sets: 'Sets & reps',
  interval: 'Intervals',
  timed: 'Timed holds',
  amrap: 'AMRAP',
  emom: 'EMOM',
  distance: 'Distance',
};

export interface WorkoutFilters {
  category: WorkoutCategory | null;
  level: WorkoutLevel | null;
  /** Upper bound in minutes; null means any length. */
  maxDuration: number | null;
  /** Only workouts that list no equipment. */
  noEquipment: boolean;
  query: string;
}

export const EMPTY_FILTERS: WorkoutFilters = {
  category: null,
  level: null,
  maxDuration: null,
  noEquipment: false,
  query: '',
};

export const hasActiveFilters = (filters: WorkoutFilters) =>
  filters.category !== null ||
  filters.level !== null ||
  filters.maxDuration !== null ||
  filters.noEquipment ||
  filters.query.trim() !== '';

/** Pure so the Workouts tab and tests share one definition of "matches". */
export const filterWorkouts = (workouts: Workout[], filters: WorkoutFilters): Workout[] => {
  const q = filters.query.trim().toLowerCase();

  return workouts.filter(w => {
    if (filters.category && resolveCategory(w) !== filters.category) return false;
    if (filters.level && resolveLevel(w) !== filters.level) return false;

    if (filters.maxDuration !== null) {
      const minutes = resolveDurationMin(w);
      if (minutes === null || minutes > filters.maxDuration) return false;
    }

    if (filters.noEquipment && (w.equipment?.length ?? 0) > 0) return false;

    if (q) {
      const haystack = [
        w.title,
        w.description,
        w.type,
        getCategoryMeta(w).label,
        ...(w.muscleGroups ?? []),
        ...(w.equipment ?? []),
        ...(w.exercises ?? []).map(e => (typeof e === 'string' ? e : e?.name)),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
};
