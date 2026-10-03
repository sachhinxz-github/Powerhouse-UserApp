import { demo, demoWorkouts, isDemoMode, setDemoMode } from './demo';
import { getWorkoutById, getWorkouts, saveUserProfile } from './firestore';
import { getWorkoutLogs } from './workout-logs';

afterEach(() => setDemoMode(false));

describe('demo mode', () => {
  it('is off by default', () => {
    expect(isDemoMode()).toBe(false);
  });

  it('serves the full seed catalogue locally', async () => {
    setDemoMode(true);
    expect(demoWorkouts).toHaveLength(18);
    expect(await getWorkouts()).toBe(demoWorkouts);
    expect((await getWorkoutById('cindy-amrap'))?.format).toBe('amrap');
  });

  it('ships sample history with weights so stats and PRs have data', async () => {
    setDemoMode(true);
    const logs = await getWorkoutLogs('anyone');
    expect(logs.length).toBeGreaterThan(5);
    expect(logs.some(l => l.exercises?.length)).toBe(true);
  });

  it('records new sessions and notifies subscribers', async () => {
    setDemoMode(true);
    const seen: number[] = [];
    const unsubscribe = demo.subscribeLogs(l => seen.push(l.length), 100);
    await Promise.resolve();
    const before = seen[seen.length - 1];
    demo.addLog({
      userId: 'demo-user', workoutId: 'tabata-express', workoutTitle: 'Tabata Express',
      startedAt: (await getWorkoutLogs('x'))[0].startedAt, durationSeconds: 60,
      completedExercises: 1, totalExercises: 3, finished: false,
    });
    expect(seen[seen.length - 1]).toBe(before + 1);
    unsubscribe();
  });

  it('never writes profiles to Firestore', async () => {
    setDemoMode(true);
    // The Firestore mock throws on setDoc, so resolving proves no write happened.
    await expect(saveUserProfile('demo-user', { name: 'x' })).resolves.toBeUndefined();
  });
});
