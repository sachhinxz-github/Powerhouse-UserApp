import { Timestamp } from 'firebase/firestore';
import { describeExercise, normalizeExercises } from './firestore';
import { summarizeLogs, WorkoutLog } from './workout-logs';

describe('normalizeExercises', () => {
  it('widens legacy string exercises into the structured shape', () => {
    expect(normalizeExercises(['Bench Press', 'Pull-ups'])).toEqual([
      { name: 'Bench Press' },
      { name: 'Pull-ups' },
    ]);
  });

  it('passes structured exercises through untouched', () => {
    const structured = [{ name: 'Squat', sets: 3, reps: '12', restSeconds: 60 }];
    expect(normalizeExercises(structured)).toEqual(structured);
  });

  it('handles a catalogue that mixes both shapes', () => {
    expect(normalizeExercises(['Plank', { name: 'Squat', sets: 3 }])).toEqual([
      { name: 'Plank' },
      { name: 'Squat', sets: 3 },
    ]);
  });

  it('drops entries with no name instead of rendering blanks', () => {
    expect(normalizeExercises(['', { name: '' } as never, 'Burpees'])).toEqual([
      { name: 'Burpees' },
    ]);
  });

  it('returns an empty list when the field is missing', () => {
    expect(normalizeExercises(undefined)).toEqual([]);
    expect(normalizeExercises([])).toEqual([]);
  });
});

describe('describeExercise', () => {
  it('renders sets and reps together', () => {
    expect(describeExercise({ name: 'Squat', sets: 3, reps: '12' })).toBe('3 x 12');
  });

  it('falls back to whichever half is present', () => {
    expect(describeExercise({ name: 'Plank', reps: '30s' })).toBe('30s');
    expect(describeExercise({ name: 'Rows', sets: 4 })).toBe('4 sets');
  });

  it('is empty when nothing is specified, so the UI can omit the line', () => {
    expect(describeExercise({ name: 'Stretch' })).toBe('');
  });
});

describe('summarizeLogs', () => {
  const log = (durationSeconds: number, finished: boolean): WorkoutLog => ({
    userId: 'u1',
    workoutId: 'w1',
    workoutTitle: 'Upper Body Pump',
    startedAt: Timestamp.now(),
    completedAt: Timestamp.now(),
    durationSeconds,
    completedExercises: finished ? 5 : 2,
    totalExercises: 5,
    finished,
  });

  it('totals sessions, completions and minutes', () => {
    const summary = summarizeLogs([log(600, true), log(300, false), log(900, true)]);
    expect(summary.sessions).toBe(3);
    expect(summary.finished).toBe(2);
    expect(summary.totalMinutes).toBe(30); // 1800s
  });

  it('rounds minutes rather than truncating', () => {
    expect(summarizeLogs([log(90, true)]).totalMinutes).toBe(2);
    expect(summarizeLogs([log(29, true)]).totalMinutes).toBe(0);
  });

  it('survives a log written without a duration', () => {
    const broken = { ...log(0, true), durationSeconds: undefined as never };
    expect(summarizeLogs([broken]).totalMinutes).toBe(0);
  });

  it('is all zeroes with no history', () => {
    expect(summarizeLogs([])).toEqual({ sessions: 0, finished: 0, totalMinutes: 0 });
  });
});
