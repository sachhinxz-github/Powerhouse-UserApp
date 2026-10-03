import type { Workout } from '../services/firestore';
import {
  EMPTY_FILTERS,
  filterWorkouts,
  hasActiveFilters,
  resolveCategory,
  resolveDurationMin,
  resolveFormat,
  resolveLevel,
} from './workout-types';

const workout = (overrides: Partial<Workout> = {}): Workout => ({
  id: 'w',
  title: 'Workout',
  duration: '30 Min',
  intensity: 'Medium',
  calories: '300 kcal',
  image: '',
  exercises: ['Squat'],
  ...overrides,
});

describe('resolveCategory', () => {
  it('prefers an explicit category', () => {
    expect(resolveCategory({ category: 'boxing', type: 'Strength' })).toBe('boxing');
  });

  it('maps the legacy free-text types already in Firestore', () => {
    expect(resolveCategory({ type: 'High Intensity' })).toBe('hiit');
    expect(resolveCategory({ type: 'Strength' })).toBe('strength');
    expect(resolveCategory({ type: 'Flexibility' })).toBe('stretching');
  });

  it('ignores an unknown category value rather than trusting it', () => {
    expect(resolveCategory({ category: 'zumba' as never, type: 'Yoga flow' })).toBe('yoga');
  });

  it('falls back to strength when nothing matches', () => {
    expect(resolveCategory({ type: 'Mystery' })).toBe('strength');
    expect(resolveCategory({})).toBe('strength');
  });
});

describe('resolveFormat', () => {
  it('uses the explicit format', () => {
    expect(resolveFormat({ category: 'strength', format: 'emom' })).toBe('emom');
  });

  it("defaults to the category's player", () => {
    expect(resolveFormat({ category: 'hiit' })).toBe('interval');
    expect(resolveFormat({ category: 'yoga' })).toBe('timed');
    expect(resolveFormat({ type: 'Strength' })).toBe('sets');
  });
});

describe('resolveLevel', () => {
  it('uses the explicit level', () => {
    expect(resolveLevel({ level: 'beginner', intensity: 'High' })).toBe('beginner');
  });

  it('derives a level from intensity on legacy documents', () => {
    expect(resolveLevel({ intensity: 'High' })).toBe('advanced');
    expect(resolveLevel({ intensity: 'Medium' })).toBe('intermediate');
    expect(resolveLevel({ intensity: 'Low' })).toBe('beginner');
  });
});

describe('resolveDurationMin', () => {
  it('prefers the numeric field', () => {
    expect(resolveDurationMin({ durationMin: 25, duration: '45 Min' })).toBe(25);
  });

  it('parses the legacy string', () => {
    expect(resolveDurationMin({ duration: '45 Min' })).toBe(45);
  });

  it('returns null when neither is usable', () => {
    expect(resolveDurationMin({ duration: 'a while' })).toBeNull();
  });
});

describe('filterWorkouts', () => {
  const catalogue = [
    workout({ id: 'a', title: 'Iron Hour', category: 'strength', level: 'advanced', durationMin: 60, equipment: ['Barbell'] }),
    workout({ id: 'b', title: 'Tabata Burn', category: 'hiit', level: 'intermediate', durationMin: 20, muscleGroups: ['Legs'] }),
    workout({ id: 'c', title: 'Sunrise Flow', type: 'Flexibility', intensity: 'Low', duration: '30 Min', exercises: ['Cobra'] }),
  ];
  const ids = (list: Workout[]) => list.map(w => w.id);

  it('returns everything with no filters', () => {
    expect(ids(filterWorkouts(catalogue, EMPTY_FILTERS))).toEqual(['a', 'b', 'c']);
  });

  it('filters by category, including legacy documents', () => {
    expect(ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, category: 'stretching' }))).toEqual(['c']);
  });

  it('filters by level', () => {
    expect(ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, level: 'beginner' }))).toEqual(['c']);
  });

  it('filters by maximum duration', () => {
    expect(ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, maxDuration: 30 }))).toEqual(['b', 'c']);
  });

  it('keeps only equipment-free workouts', () => {
    expect(ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, noEquipment: true }))).toEqual(['b', 'c']);
  });

  it('searches titles, exercises and muscle groups case-insensitively', () => {
    expect(ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, query: 'tabata' }))).toEqual(['b']);
    expect(ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, query: 'COBRA' }))).toEqual(['c']);
    expect(ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, query: 'legs' }))).toEqual(['b']);
  });

  it('combines filters', () => {
    expect(
      ids(filterWorkouts(catalogue, { ...EMPTY_FILTERS, maxDuration: 30, category: 'hiit' })),
    ).toEqual(['b']);
  });
});

describe('hasActiveFilters', () => {
  it('ignores a whitespace-only query', () => {
    expect(hasActiveFilters({ ...EMPTY_FILTERS, query: '   ' })).toBe(false);
    expect(hasActiveFilters({ ...EMPTY_FILTERS, noEquipment: true })).toBe(true);
  });
});
