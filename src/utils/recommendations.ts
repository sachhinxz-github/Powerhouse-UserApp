import {
  CATEGORY_META,
  resolveCategory,
  resolveLevel,
  WORKOUT_LEVELS,
  type WorkoutCategory,
} from '@/constants/workout-types';
import type { Workout } from '../services/firestore';
import type { WorkoutLog } from '../services/workout-logs';

/**
 * Picks a few workouts to suggest, each with a human reason. Simple, explainable
 * scoring rather than anything clever: members should be able to see why.
 */

export interface RecommendationProfile {
  /** "Beginner" | "Intermediate" | "Advanced" as stored by onboarding. */
  fitnessLevel?: string;
  /** Onboarding labels like "Yoga", "HIIT", "Running". */
  workoutPreferences?: string[];
}

export interface Recommendation {
  workout: Workout;
  reason: string;
  score: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Onboarding preference labels -> categories. "Running" is not a category name. */
const PREFERENCE_CATEGORY: Record<string, WorkoutCategory> = {
  yoga: 'yoga',
  hiit: 'hiit',
  strength: 'strength',
  cardio: 'cardio',
  crossfit: 'crossfit',
  pilates: 'pilates',
  running: 'cardio',
};

const daysSince = (date: Date | null, now: Date) =>
  date ? Math.floor((now.getTime() - date.getTime()) / DAY_MS) : null;

export const recommendWorkouts = (
  workouts: Workout[],
  logs: WorkoutLog[],
  profile: RecommendationProfile,
  now: Date = new Date(),
  count = 3,
): Recommendation[] => {
  const lastByWorkout = new Map<string, Date>();
  const lastByCategory = new Map<WorkoutCategory, Date>();
  for (const log of logs) {
    const date = log.completedAt?.toDate?.();
    if (!date) continue;
    if (!lastByWorkout.has(log.workoutId) || date > lastByWorkout.get(log.workoutId)!) {
      lastByWorkout.set(log.workoutId, date);
    }
    if (log.category && (!lastByCategory.has(log.category) || date > lastByCategory.get(log.category)!)) {
      lastByCategory.set(log.category, date);
    }
  }

  const memberLevel = WORKOUT_LEVELS.indexOf(
    (profile.fitnessLevel ?? '').toLowerCase() as (typeof WORKOUT_LEVELS)[number],
  );
  const preferred = new Set(
    (profile.workoutPreferences ?? [])
      .map(p => PREFERENCE_CATEGORY[p.toLowerCase()])
      .filter(Boolean),
  );

  const scored = workouts
    .filter(w => w.id)
    .map(workout => {
      const category = resolveCategory(workout);
      const label = CATEGORY_META[category].label;
      const reasons: { weight: number; text: string }[] = [];
      let score = 0;

      const sinceWorkout = daysSince(lastByWorkout.get(workout.id!) ?? null, now);
      if (sinceWorkout !== null && sinceWorkout < 2) score -= 6; // just did it

      const sinceCategory = daysSince(lastByCategory.get(category) ?? null, now);
      if (logs.length > 0 && sinceCategory === null) {
        score += 2;
        reasons.push({ weight: 2, text: `Try something new: ${label}` });
      } else if (sinceCategory !== null && sinceCategory >= 7) {
        score += 3;
        reasons.push({ weight: 3, text: `No ${label} in ${sinceCategory} days` });
      }

      if (preferred.has(category)) {
        score += 2;
        reasons.push({ weight: 2.5, text: `You enjoy ${label}` });
      }

      if (memberLevel !== -1) {
        const gap = Math.abs(WORKOUT_LEVELS.indexOf(resolveLevel(workout)) - memberLevel);
        if (gap === 0) {
          score += 2;
          reasons.push({ weight: 1, text: 'Matches your level' });
        } else if (gap === 2) {
          score -= 3;
        }
      }

      if (sinceWorkout === null && logs.length > 0) score += 0.5; // a little novelty

      const reason = reasons.sort((a, b) => b.weight - a.weight)[0]?.text ?? 'Popular at PowerHouse';
      return { workout, reason, score };
    });

  // Stable tie-break on title keeps the list from shuffling between renders.
  return scored
    .sort((a, b) => b.score - a.score || a.workout.title.localeCompare(b.workout.title))
    .slice(0, count);
};
