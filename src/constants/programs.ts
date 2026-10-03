import type { WorkoutLevel } from './workout-types';

/**
 * Multi-week training programs. Days point at catalogue workout ids written by
 * scripts/seed-firestore.mjs, so the seed must have run for days to open.
 */
export interface ProgramDay {
  workoutId: string;
  /** Shown before the workout has loaded, and if it is missing. */
  title: string;
}

export interface Program {
  id: string;
  title: string;
  emoji: string;
  level: WorkoutLevel;
  goal: string;
  description: string;
  /** weeks[w][d] */
  weeks: ProgramDay[][];
  /** Optional cover photo, uploaded from the admin app. */
  imageUrl?: string;
}

const day = (workoutId: string, title: string): ProgramDay => ({ workoutId, title });

export const PROGRAMS: Program[] = [
  {
    id: 'beginner-strength',
    title: 'Beginner Strength',
    emoji: '🏋️',
    level: 'beginner',
    goal: 'Build muscle',
    description: 'Three sessions a week to learn the main lifts and build a strength base safely.',
    weeks: Array.from({ length: 4 }, (_, w) => [
      day('leg-day-foundations', 'Leg Day Foundations'),
      day('bodyweight-strength', 'Bodyweight Strength'),
      w < 2 ? day('core-crusher', 'Core Crusher') : day('upper-body-pump', 'Upper Body Pump'),
    ]),
  },
  {
    id: 'fat-burn',
    title: 'Fat Burn',
    emoji: '🔥',
    level: 'intermediate',
    goal: 'Lose weight',
    description: 'Four high-energy sessions a week mixing HIIT, cardio and boxing.',
    weeks: Array.from({ length: 3 }, () => [
      day('full-body-hiit', 'Full Body HIIT'),
      day('treadmill-5k', 'Treadmill 5K'),
      day('tabata-express', 'Tabata Express'),
      day('shadow-boxing-hiit', 'Shadow Boxing Burn'),
    ]),
  },
  {
    id: 'flexibility-reset',
    title: 'Flexibility Reset',
    emoji: '🧘',
    level: 'beginner',
    goal: 'Stay active',
    description: 'Short daily mobility, yoga and Pilates to loosen up and move better.',
    weeks: Array.from({ length: 2 }, () => [
      day('recovery-yoga', 'Recovery Yoga'),
      day('desk-worker-mobility', 'Desk Worker Mobility'),
      day('pilates-core-flow', 'Pilates Core Flow'),
      day('post-run-stretch', 'Post-Run Stretch'),
      day('sun-salutation-flow', 'Sun Salutation Flow'),
    ]),
  },
  {
    id: 'conditioning-engine',
    title: 'Conditioning Engine',
    emoji: '⚡',
    level: 'advanced',
    goal: 'Improve endurance',
    description: 'CrossFit benchmarks, rowing and heavy bag rounds for serious conditioning.',
    weeks: Array.from({ length: 3 }, () => [
      day('cindy-amrap', 'Cindy'),
      day('rower-intervals', 'Rower 2K Test'),
      day('kettlebell-emom', 'Kettlebell EMOM'),
      day('boxing-bag-rounds', 'Heavy Bag Rounds'),
    ]),
  },
];

export const getProgram = (id: string, list: Program[] = PROGRAMS) => list.find(p => p.id === id) ?? null;

/** "w1d2" style key, 1-based, stable across app versions. */
export const dayKeyFor = (week: number, dayIndex: number) => `w${week + 1}d${dayIndex + 1}`;

export interface ProgramProgress {
  done: number;
  total: number;
  /** First unfinished day, or null when the program is complete. */
  next: { week: number; day: number; key: string; entry: ProgramDay } | null;
}

export const programProgress = (program: Program, completedDays: string[]): ProgramProgress => {
  const completed = new Set(completedDays);
  let next: ProgramProgress['next'] = null;
  let total = 0;
  let done = 0;

  program.weeks.forEach((days, w) =>
    days.forEach((entry, d) => {
      total += 1;
      const key = dayKeyFor(w, d);
      if (completed.has(key)) done += 1;
      else if (!next) next = { week: w, day: d, key, entry };
    }),
  );

  return { done, total, next };
};
