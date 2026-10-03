import type { WorkoutCategory } from '@/constants/workout-types';
import type { ExerciseLog, SetEntry, WorkoutLog } from '../services/workout-logs';

/**
 * Pure aggregations over workout logs for the stats screen, PR detection and
 * set prefill. Everything takes `now` explicitly so it is testable.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const logDate = (log: WorkoutLog): Date | null => {
  try {
    return log.completedAt?.toDate?.() ?? null;
  } catch {
    return null;
  }
};

/** Local calendar day, so a 23:30 session counts for that evening. */
export const localDayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const trainingDays = (logs: WorkoutLog[]) =>
  new Set(logs.map(logDate).filter((d): d is Date => d !== null).map(localDayKey));

/**
 * Consecutive days with at least one session, ending today. A streak survives
 * until the end of the day after the last session, so not having trained *yet*
 * today does not zero it.
 */
export const currentStreak = (logs: WorkoutLog[], now: Date = new Date()): number => {
  const days = trainingDays(logs);
  const cursor = startOfDay(now);
  if (!days.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);

  let streak = 0;
  while (days.has(localDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
};

export const longestStreak = (logs: WorkoutLog[]): number => {
  const sorted = [...trainingDays(logs)].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;

  for (const key of sorted) {
    const [y, m, d] = key.split('-').map(Number);
    const day = new Date(y, m - 1, d);
    // Round, because a DST change makes one "day" 23 or 25 hours long.
    run = prev && Math.round((day.getTime() - prev.getTime()) / DAY_MS) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return best;
};

/** Monday 00:00 of the week containing `date`. */
export const startOfWeek = (date: Date) => {
  const day = startOfDay(date);
  const offset = (day.getDay() + 6) % 7; // Mon=0 ... Sun=6
  day.setDate(day.getDate() - offset);
  return day;
};

export interface WeekBucket {
  weekStart: Date;
  minutes: number;
  sessions: number;
}

/** Oldest first, always `weeks` long, so the chart has stable bars. */
export const weeklyActivity = (logs: WorkoutLog[], weeks = 8, now: Date = new Date()): WeekBucket[] => {
  const thisWeek = startOfWeek(now);
  const buckets: WeekBucket[] = Array.from({ length: weeks }, (_, i) => {
    const weekStart = new Date(thisWeek);
    weekStart.setDate(weekStart.getDate() - (weeks - 1 - i) * 7);
    return { weekStart, minutes: 0, sessions: 0 };
  });

  for (const log of logs) {
    const date = logDate(log);
    if (!date) continue;
    const start = startOfWeek(date).getTime();
    const bucket = buckets.find(b => b.weekStart.getTime() === start);
    if (!bucket) continue;
    bucket.minutes += Math.round((log.durationSeconds || 0) / 60);
    bucket.sessions += 1;
  }
  return buckets;
};

/** Session count per category, most frequent first. Untagged legacy logs are skipped. */
export const categoryBreakdown = (logs: WorkoutLog[]): { category: WorkoutCategory; count: number }[] => {
  const counts = new Map<WorkoutCategory, number>();
  for (const log of logs) {
    if (log.category) counts.set(log.category, (counts.get(log.category) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);
};

/** Epley estimate. One rep is the weight itself; beyond 12 reps it is unreliable, so capped. */
export const estimateOneRepMax = (weightKg: number, reps: number) => {
  if (!(weightKg > 0) || !(reps > 0)) return 0;
  if (reps === 1) return weightKg;
  return Math.round(weightKg * (1 + Math.min(reps, 12) / 30) * 10) / 10;
};

/** Case- and whitespace-insensitive key, so "Bench press" and "Bench Press " match. */
export const exerciseKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

export interface PersonalRecord {
  name: string;
  /** Heaviest single set. */
  bestWeightKg: number;
  repsAtBest: number;
  /** Best estimated one-rep max across all sets. */
  bestOneRepMax: number;
  achievedAt: Date | null;
}

const bestSet = (sets: SetEntry[]) =>
  sets.reduce<{ weight: number; reps: number; e1rm: number }>(
    (best, s) => {
      const weight = s.weightKg ?? 0;
      const reps = s.reps ?? 0;
      const e1rm = estimateOneRepMax(weight, reps);
      return {
        weight: weight > best.weight ? weight : best.weight,
        reps: weight > best.weight ? reps : best.reps,
        e1rm: Math.max(best.e1rm, e1rm),
      };
    },
    { weight: 0, reps: 0, e1rm: 0 },
  );

/** Best lift per exercise, keyed by `exerciseKey`. Exercises with no weight logged are skipped. */
export const personalRecords = (logs: WorkoutLog[]): Map<string, PersonalRecord> => {
  const records = new Map<string, PersonalRecord>();
  for (const log of logs) {
    for (const exercise of log.exercises ?? []) {
      const best = bestSet(exercise.sets ?? []);
      if (best.weight <= 0) continue;
      const key = exerciseKey(exercise.name);
      const existing = records.get(key);
      if (!existing || best.weight > existing.bestWeightKg) {
        records.set(key, {
          name: exercise.name,
          bestWeightKg: best.weight,
          repsAtBest: best.reps,
          bestOneRepMax: Math.max(best.e1rm, existing?.bestOneRepMax ?? 0),
          achievedAt: logDate(log),
        });
      } else if (best.e1rm > existing.bestOneRepMax) {
        records.set(key, { ...existing, bestOneRepMax: best.e1rm });
      }
    }
  }
  return records;
};

export interface NewRecord {
  name: string;
  weightKg: number;
  reps: number;
  /** Previous best weight, or null for a first-ever logged lift. */
  previousKg: number | null;
}

/**
 * Lifts in this session that beat the member's previous heaviest set. A first
 * attempt at an exercise is not celebrated: there is nothing to beat yet.
 */
export const findNewRecords = (history: WorkoutLog[], session: ExerciseLog[]): NewRecord[] => {
  const previous = personalRecords(history);
  return session.flatMap(exercise => {
    const best = bestSet(exercise.sets);
    const before = previous.get(exerciseKey(exercise.name));
    if (best.weight <= 0 || !before || best.weight <= before.bestWeightKg) return [];
    return [{ name: exercise.name, weightKg: best.weight, reps: best.reps, previousKg: before.bestWeightKg }];
  });
};

/** Sets from the most recent session that included this exercise, for prefilling inputs. */
export const lastPerformance = (logs: WorkoutLog[], name: string): SetEntry[] | null => {
  const key = exerciseKey(name);
  const sorted = [...logs].sort(
    (a, b) => (logDate(b)?.getTime() ?? 0) - (logDate(a)?.getTime() ?? 0),
  );
  for (const log of sorted) {
    const match = log.exercises?.find(e => exerciseKey(e.name) === key && e.sets?.length);
    if (match) return match.sets;
  }
  return null;
};

export interface ProgressPoint {
  date: Date;
  topWeightKg: number;
  oneRepMax: number;
}

/** Heaviest set per session for one exercise, oldest first. */
export const exerciseProgress = (logs: WorkoutLog[], name: string): ProgressPoint[] => {
  const key = exerciseKey(name);
  return logs
    .flatMap(log => {
      const date = logDate(log);
      const match = log.exercises?.find(e => exerciseKey(e.name) === key);
      if (!date || !match) return [];
      const best = bestSet(match.sets ?? []);
      return best.weight > 0 ? [{ date, topWeightKg: best.weight, oneRepMax: best.e1rm }] : [];
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
};

/** Leading integer of a free-form rep target: "12" -> 12, "10 each" -> 10, "AMRAP" or "30s" -> null. */
export const parseRepTarget = (reps?: string): number | null => {
  // "30s" or "2 min" is a hold time, not a rep count.
  if (/^\s*\d+\s*(s|sec|secs|seconds?|min|mins|minutes?)\b/i.test(reps ?? '')) return null;
  const n = parseInt(reps ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
