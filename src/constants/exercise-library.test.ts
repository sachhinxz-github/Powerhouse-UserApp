import { EXERCISE_LIBRARY, findLibraryExercise, getLibraryExercise } from './exercise-library';

describe('findLibraryExercise', () => {
  it('matches by exact name, case-insensitively', () => {
    expect(findLibraryExercise('bench press')?.id).toBe('bench-press');
  });

  it('matches aliases', () => {
    expect(findLibraryExercise('Squat')?.id).toBe('back-squat');
    expect(findLibraryExercise('Squat Jumps')?.id).toBe('jump-squat');
  });

  it('ignores side qualifiers and simple plurals', () => {
    expect(findLibraryExercise('Side Plank (left)')?.id).toBe('side-plank');
    expect(findLibraryExercise('Calf Raises')?.id).toBe('calf-raise');
  });

  it('returns null for unknown moves', () => {
    expect(findLibraryExercise('Underwater basket weaving')).toBeNull();
  });
});

describe('library integrity', () => {
  it('has unique ids', () => {
    const ids = EXERCISE_LIBRARY.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every entry at least one step', () => {
    expect(EXERCISE_LIBRARY.every(e => e.steps.length > 0)).toBe(true);
  });

  it('looks entries up by id', () => {
    expect(getLibraryExercise('plank')?.name).toBe('Plank');
    expect(getLibraryExercise('nope')).toBeNull();
  });
});
