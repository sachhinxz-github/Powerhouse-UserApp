import type { Workout } from '../services/firestore';
import {
  estimateDurationMin,
  extractJson,
  finalizeWorkout,
  sanitizeWorkout,
  validateWorkoutDraft,
} from './workout-builder';

const base: Workout = {
  title: 'Test',
  duration: '',
  intensity: 'Medium',
  calories: '',
  image: '',
  exercises: [],
};

describe('estimateDurationMin', () => {
  it('times interval workouts from their timeline', () => {
    // 2 rounds x 2 moves x 30s work + 3 rests x 15s = 165s -> 3 min
    expect(
      estimateDurationMin({
        ...base, format: 'interval', rounds: 2, workSeconds: 30, restSeconds: 15,
        exercises: ['A', 'B'],
      }),
    ).toBe(3);
  });

  it('uses the AMRAP cap', () => {
    expect(estimateDurationMin({ ...base, format: 'amrap', timeCapMin: 15, exercises: ['A'] })).toBe(15);
  });

  it('estimates strength from sets and rest', () => {
    // 3 sets x 40s + 2 rests x 60s = 240s = 4 min
    expect(
      estimateDurationMin({ ...base, format: 'sets', exercises: [{ name: 'Squat', sets: 3, restSeconds: 60 }] }),
    ).toBe(4);
  });

  it('assumes 6 min/km for distance work', () => {
    expect(
      estimateDurationMin({ ...base, format: 'distance', exercises: [{ name: 'Run', distanceKm: 5 }] }),
    ).toBe(30);
  });
});

describe('finalizeWorkout', () => {
  it('fills display strings from structured fields', () => {
    const w = finalizeWorkout({ ...base, category: 'yoga', level: 'beginner', exercises: [{ name: 'Cobra', durationSeconds: 120 }] });
    expect(w.format).toBe('timed');
    expect(w.duration).toBe('2 Min');
    expect(w.intensity).toBe('Low');
    expect(w.calories).toBe('8 kcal');
  });
});

describe('validateWorkoutDraft', () => {
  it('requires a name and an exercise', () => {
    expect(validateWorkoutDraft({ ...base, title: ' ' })).toEqual([
      'Give the workout a name.',
      'Add at least one exercise.',
    ]);
  });

  it('requires a distance for distance workouts', () => {
    expect(validateWorkoutDraft({ ...base, format: 'distance', exercises: ['Run'] })).toContain(
      'Give at least one exercise a distance.',
    );
  });

  it('passes a complete draft', () => {
    expect(validateWorkoutDraft({ ...base, exercises: ['Squat'] })).toEqual([]);
  });
});

describe('extractJson', () => {
  it('reads JSON inside code fences and surrounding prose', () => {
    expect(extractJson('Here you go:\n```json\n{"a": 1}\n```\nEnjoy!')).toEqual({ a: 1 });
    expect(extractJson('Sure! {"a": 2} hope that helps')).toEqual({ a: 2 });
  });

  it('returns null for unparseable text', () => {
    expect(extractJson('no json here')).toBeNull();
    expect(extractJson('{broken')).toBeNull();
  });
});

describe('sanitizeWorkout', () => {
  it('builds a valid workout from well-formed model output', () => {
    const w = sanitizeWorkout({
      title: 'Leg Blast',
      category: 'HIIT',
      format: 'interval',
      level: 'Advanced',
      rounds: 3,
      workSeconds: 40,
      restSeconds: 20,
      equipment: ['Dumbbells'],
      exercises: [{ name: 'Jump Squats' }, { name: 'Lunges', notes: 'Alternate legs' }],
    });
    expect(w).toMatchObject({ title: 'Leg Blast', category: 'hiit', format: 'interval', level: 'advanced', rounds: 3 });
    expect(w?.exercises).toHaveLength(2);
    expect(w?.durationMin).toBeGreaterThan(0);
  });

  it('clamps out-of-range numbers and drops junk fields', () => {
    const w = sanitizeWorkout({
      title: 'X', rounds: 999, exercises: [{ name: 'A', sets: 50, restSeconds: -5, evil: '<script>' }],
    });
    expect(w?.rounds).toBe(20);
    expect(w?.exercises[0]).toEqual({ name: 'A', sets: 10, restSeconds: 0 });
  });

  it('falls back to safe defaults for unknown enums', () => {
    const w = sanitizeWorkout({ title: 'X', category: 'zumba', format: 'chaos', exercises: ['A'] });
    expect(w?.category).toBe('strength');
    expect(w?.format).toBe('sets');
  });

  it('never leaves undefined values (Firestore rejects them)', () => {
    const w = sanitizeWorkout({ title: 'X', exercises: [{ name: 'A' }] })!;
    const hasUndefined = (o: object): boolean =>
      Object.values(o).some(v => v === undefined || (v && typeof v === 'object' && hasUndefined(v)));
    expect(hasUndefined(w)).toBe(false);
  });

  it('rejects output with no title or no exercises', () => {
    expect(sanitizeWorkout({ exercises: ['A'] })).toBeNull();
    expect(sanitizeWorkout({ title: 'X', exercises: [] })).toBeNull();
    expect(sanitizeWorkout('nope')).toBeNull();
  });
});
