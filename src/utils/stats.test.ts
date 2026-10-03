import { Timestamp } from 'firebase/firestore';

import type { ExerciseLog, WorkoutLog } from '../services/workout-logs';
import {
  categoryBreakdown,
  currentStreak,
  estimateOneRepMax,
  exerciseProgress,
  findNewRecords,
  lastPerformance,
  longestStreak,
  parseRepTarget,
  personalRecords,
  startOfWeek,
  weeklyActivity,
} from './stats';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

const log = (date: Date, overrides: Partial<WorkoutLog> = {}): WorkoutLog => ({
  userId: 'u1',
  workoutId: 'w1',
  workoutTitle: 'Workout',
  startedAt: Timestamp.fromDate(date),
  completedAt: Timestamp.fromDate(date),
  durationSeconds: 1800,
  completedExercises: 3,
  totalExercises: 3,
  finished: true,
  ...overrides,
});

const lifts = (date: Date, exercises: ExerciseLog[]) => log(date, { exercises });

describe('currentStreak', () => {
  const now = at(2026, 10, 10, 9);

  it('counts consecutive days ending today', () => {
    const logs = [log(at(2026, 10, 10)), log(at(2026, 10, 9)), log(at(2026, 10, 8)), log(at(2026, 10, 6))];
    expect(currentStreak(logs, now)).toBe(3);
  });

  it('survives not having trained yet today', () => {
    expect(currentStreak([log(at(2026, 10, 9)), log(at(2026, 10, 8))], now)).toBe(2);
  });

  it('breaks after a missed day', () => {
    expect(currentStreak([log(at(2026, 10, 8))], now)).toBe(0);
  });

  it('counts two sessions on one day once', () => {
    expect(currentStreak([log(at(2026, 10, 10, 7)), log(at(2026, 10, 10, 19))], now)).toBe(1);
  });
});

describe('longestStreak', () => {
  it('finds the longest run anywhere in history', () => {
    const logs = [1, 2, 3, 4, 10, 11].map(d => log(at(2026, 3, d)));
    expect(longestStreak(logs)).toBe(4);
  });

  it('runs across a month boundary', () => {
    expect(longestStreak([log(at(2026, 1, 31)), log(at(2026, 2, 1))])).toBe(2);
  });

  it('is zero with no logs', () => {
    expect(longestStreak([])).toBe(0);
  });
});

describe('weeklyActivity', () => {
  it('starts weeks on Monday', () => {
    // 2026-10-04 is a Sunday; its week starts Monday 2026-09-28.
    expect(startOfWeek(at(2026, 10, 4)).getDate()).toBe(28);
  });

  it('buckets minutes and sessions, oldest week first', () => {
    const now = at(2026, 10, 7); // Wednesday
    const buckets = weeklyActivity(
      [
        log(at(2026, 10, 6), { durationSeconds: 1200 }),
        log(at(2026, 10, 5), { durationSeconds: 600 }),
        log(at(2026, 9, 29), { durationSeconds: 3000 }),
        log(at(2025, 1, 1)), // outside the window
      ],
      3,
      now,
    );
    expect(buckets.map(b => b.minutes)).toEqual([0, 50, 30]);
    expect(buckets.map(b => b.sessions)).toEqual([0, 1, 2]);
  });
});

describe('categoryBreakdown', () => {
  it('counts tagged logs, most frequent first', () => {
    const d = at(2026, 10, 1);
    expect(
      categoryBreakdown([
        log(d, { category: 'yoga' }),
        log(d, { category: 'strength' }),
        log(d, { category: 'strength' }),
        log(d),
      ]),
    ).toEqual([
      { category: 'strength', count: 2 },
      { category: 'yoga', count: 1 },
    ]);
  });
});

describe('estimateOneRepMax', () => {
  it('uses Epley, returns the weight for a single, and caps high reps', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(100, 10)).toBe(133.3);
    expect(estimateOneRepMax(100, 30)).toBe(estimateOneRepMax(100, 12));
    expect(estimateOneRepMax(0, 5)).toBe(0);
  });
});

describe('personal records', () => {
  const history = [
    lifts(at(2026, 9, 1), [{ name: 'Bench Press', sets: [{ weightKg: 60, reps: 8 }, { weightKg: 70, reps: 5 }] }]),
    lifts(at(2026, 9, 8), [{ name: 'bench press ', sets: [{ weightKg: 72.5, reps: 3 }] }]),
    lifts(at(2026, 9, 8), [{ name: 'Push-ups', sets: [{ reps: 20 }] }]),
  ];

  it('tracks the heaviest set per exercise, ignoring case and spacing', () => {
    const records = personalRecords(history);
    expect(records.get('bench press')).toMatchObject({ bestWeightKg: 72.5, repsAtBest: 3 });
  });

  it('skips bodyweight-only exercises', () => {
    expect(personalRecords(history).has('push-ups')).toBe(false);
  });

  it('flags a heavier lift as a new record', () => {
    expect(findNewRecords(history, [{ name: 'Bench Press', sets: [{ weightKg: 75, reps: 2 }] }])).toEqual([
      { name: 'Bench Press', weightKg: 75, reps: 2, previousKg: 72.5 },
    ]);
  });

  it('does not flag a tie, a lighter lift, or a first attempt', () => {
    expect(findNewRecords(history, [{ name: 'Bench Press', sets: [{ weightKg: 72.5, reps: 5 }] }])).toEqual([]);
    expect(findNewRecords(history, [{ name: 'Squat', sets: [{ weightKg: 100, reps: 5 }] }])).toEqual([]);
  });
});

describe('lastPerformance', () => {
  it('returns the most recent sets for an exercise', () => {
    const logs = [
      lifts(at(2026, 9, 1), [{ name: 'Squat', sets: [{ weightKg: 80, reps: 5 }] }]),
      lifts(at(2026, 9, 5), [{ name: 'Squat', sets: [{ weightKg: 85, reps: 5 }] }]),
      lifts(at(2026, 9, 9), [{ name: 'Deadlift', sets: [{ weightKg: 120, reps: 3 }] }]),
    ];
    expect(lastPerformance(logs, 'squat')).toEqual([{ weightKg: 85, reps: 5 }]);
    expect(lastPerformance(logs, 'Lunge')).toBeNull();
  });
});

describe('exerciseProgress', () => {
  it('returns the top set per session, oldest first', () => {
    const logs = [
      lifts(at(2026, 9, 5), [{ name: 'Squat', sets: [{ weightKg: 85, reps: 5 }, { weightKg: 90, reps: 2 }] }]),
      lifts(at(2026, 9, 1), [{ name: 'Squat', sets: [{ weightKg: 80, reps: 5 }] }]),
    ];
    expect(exerciseProgress(logs, 'Squat').map(p => p.topWeightKg)).toEqual([80, 90]);
  });
});

describe('parseRepTarget', () => {
  it('reads the leading number of a free-form target', () => {
    expect(parseRepTarget('12')).toBe(12);
    expect(parseRepTarget('10 each')).toBe(10);
    expect(parseRepTarget('to failure')).toBeNull();
    expect(parseRepTarget(undefined)).toBeNull();
    expect(parseRepTarget('30s')).toBeNull();
    expect(parseRepTarget('2 min')).toBeNull();
  });
});
