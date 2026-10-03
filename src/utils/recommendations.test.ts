import { Timestamp } from 'firebase/firestore';

import { dayKeyFor, getProgram, PROGRAMS, programProgress } from '../constants/programs';
import type { Workout } from '../services/firestore';
import type { WorkoutLog } from '../services/workout-logs';
import { recommendWorkouts } from './recommendations';

const now = new Date(2026, 9, 20, 12);
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

const w = (id: string, category: Workout['category'], level: Workout['level'] = 'intermediate'): Workout => ({
  id, title: id, category, level, duration: '30 Min', intensity: 'Medium', calories: '', image: '', exercises: ['A'],
});

const log = (workoutId: string, category: WorkoutLog['category'], date: Date): WorkoutLog => ({
  userId: 'u', workoutId, workoutTitle: workoutId, category,
  startedAt: Timestamp.fromDate(date), completedAt: Timestamp.fromDate(date),
  durationSeconds: 1200, completedExercises: 1, totalExercises: 1, finished: true,
});

describe('recommendWorkouts', () => {
  const catalogue = [w('lift', 'strength'), w('flow', 'yoga', 'beginner'), w('burn', 'hiit', 'advanced')];

  it('does not suggest a workout done in the last two days', () => {
    const recs = recommendWorkouts(catalogue, [log('lift', 'strength', daysAgo(1))], {}, now);
    expect(recs[recs.length - 1].workout.id).toBe('lift');
  });

  it('surfaces a neglected category with a reason', () => {
    const logs = [log('flow', 'yoga', daysAgo(10)), log('lift', 'strength', daysAgo(1)), log('burn', 'hiit', daysAgo(1))];
    const [top] = recommendWorkouts(catalogue, logs, {}, now);
    expect(top.workout.id).toBe('flow');
    expect(top.reason).toBe('No Yoga in 10 days');
  });

  it('favours stated preferences and the member level', () => {
    const [top] = recommendWorkouts(catalogue, [], { workoutPreferences: ['Yoga'], fitnessLevel: 'Beginner' }, now);
    expect(top.workout.id).toBe('flow');
    expect(top.reason).toBe('You enjoy Yoga');
  });

  it('maps "Running" to cardio', () => {
    const [top] = recommendWorkouts([...catalogue, w('run', 'cardio')], [], { workoutPreferences: ['Running'] }, now);
    expect(top.workout.id).toBe('run');
  });

  it('pushes workouts two levels away down', () => {
    const recs = recommendWorkouts(catalogue, [], { fitnessLevel: 'Beginner' }, now);
    expect(recs[recs.length - 1].workout.id).toBe('burn');
  });

  it('respects the count and is stable', () => {
    expect(recommendWorkouts(catalogue, [], {}, now, 2)).toHaveLength(2);
    expect(recommendWorkouts(catalogue, [], {}, now).map(r => r.workout.id)).toEqual(
      recommendWorkouts(catalogue, [], {}, now).map(r => r.workout.id),
    );
  });
});

describe('programs', () => {
  it('have unique ids and at least one day each week', () => {
    expect(new Set(PROGRAMS.map(p => p.id)).size).toBe(PROGRAMS.length);
    expect(PROGRAMS.every(p => p.weeks.length > 0 && p.weeks.every(days => days.length > 0))).toBe(true);
  });

  it('reports progress and the next day', () => {
    const program = getProgram('beginner-strength')!;
    const progress = programProgress(program, [dayKeyFor(0, 0), dayKeyFor(0, 1)]);
    expect(progress.done).toBe(2);
    expect(progress.total).toBe(12);
    expect(progress.next).toMatchObject({ week: 0, day: 2, key: 'w1d3' });
  });

  it('has no next day once complete', () => {
    const program = getProgram('flexibility-reset')!;
    const all = program.weeks.flatMap((days, wk) => days.map((_, d) => dayKeyFor(wk, d)));
    expect(programProgress(program, all).next).toBeNull();
  });
});
