import AsyncStorage from '@react-native-async-storage/async-storage';
import * as firestore from 'firebase/firestore';

import { cacheWorkouts, flushPendingLogs, getCachedWorkouts, pendingLogCount, saveWorkoutLog } from './offline';
import type { NewWorkoutLog } from './workout-logs';

// Both hoisted above the imports by babel-jest.
jest.mock('@react-native-async-storage/async-storage', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('firebase/firestore', () => {
  const actual = jest.requireActual('./__mocks__/firebase-firestore');
  let n = 0;
  return {
    ...actual,
    doc: jest.fn((...args: unknown[]) => ({ id: typeof args[2] === 'string' ? args[2] : `auto${++n}` })),
    setDoc: jest.fn(),
    getDoc: jest.fn(),
  };
});

const setDoc = firestore.setDoc as unknown as jest.Mock;
const getDoc = firestore.getDoc as unknown as jest.Mock;

const log = (userId = 'u1'): NewWorkoutLog => ({
  userId,
  workoutId: 'w1',
  workoutTitle: 'Leg Day',
  startedAt: firestore.Timestamp.fromMillis(1_000),
  durationSeconds: 600,
  completedExercises: 3,
  totalExercises: 3,
  finished: true,
  rounds: undefined,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  setDoc.mockReset();
  getDoc.mockReset();
});

describe('catalogue cache', () => {
  it('round-trips the workout list', async () => {
    await cacheWorkouts([{ id: 'a', title: 'A' } as never]);
    expect(await getCachedWorkouts()).toEqual([{ id: 'a', title: 'A' }]);
  });

  it('returns null when nothing is cached or the cache is corrupt', async () => {
    expect(await getCachedWorkouts()).toBeNull();
    await AsyncStorage.setItem('offline.workouts.v1', '{not json');
    expect(await getCachedWorkouts()).toBeNull();
  });
});

describe('saveWorkoutLog', () => {
  it('saves directly when Firestore answers', async () => {
    setDoc.mockResolvedValueOnce(undefined);
    expect(await saveWorkoutLog(log())).toBe('saved');
    expect(await pendingLogCount('u1')).toBe(0);
    // Undefined fields are stripped before writing.
    expect(setDoc.mock.calls[0][1]).not.toHaveProperty('rounds');
  });

  it('queues the log when the write hangs', async () => {
    setDoc.mockReturnValueOnce(new Promise(() => {}));
    expect(await saveWorkoutLog(log(), 10)).toBe('queued');
    expect(await pendingLogCount('u1')).toBe(1);
  });

  it('queues the log when Firestore is unavailable', async () => {
    setDoc.mockRejectedValueOnce({ code: 'unavailable' });
    expect(await saveWorkoutLog(log())).toBe('queued');
  });

  it('rethrows real errors instead of queueing them forever', async () => {
    setDoc.mockRejectedValueOnce({ code: 'permission-denied' });
    await expect(saveWorkoutLog(log())).rejects.toEqual({ code: 'permission-denied' });
    expect(await pendingLogCount('u1')).toBe(0);
  });
});

describe('flushPendingLogs', () => {
  const queueOne = async (userId = 'u1') => {
    setDoc.mockRejectedValueOnce({ code: 'unavailable' });
    await saveWorkoutLog(log(userId));
  };

  it('writes queued logs and clears them', async () => {
    await queueOne();
    getDoc.mockResolvedValueOnce({ exists: () => false });
    setDoc.mockResolvedValueOnce(undefined);

    expect(await flushPendingLogs('u1')).toBe(1);
    expect(await pendingLogCount('u1')).toBe(0);
    const written = setDoc.mock.calls[setDoc.mock.calls.length - 1][1];
    expect(written.startedAt.toMillis()).toBe(1_000);
  });

  it('does not write twice if the original write landed after all', async () => {
    await queueOne();
    getDoc.mockResolvedValueOnce({ exists: () => true });
    const writesBefore = setDoc.mock.calls.length;

    expect(await flushPendingLogs('u1')).toBe(1);
    expect(setDoc.mock.calls.length).toBe(writesBefore);
  });

  it('keeps logs that still fail', async () => {
    await queueOne();
    getDoc.mockRejectedValueOnce({ code: 'unavailable' });
    expect(await flushPendingLogs('u1')).toBe(0);
    expect(await pendingLogCount('u1')).toBe(1);
  });

  it("leaves other members' queued logs alone", async () => {
    await queueOne('someone-else');
    expect(await flushPendingLogs('u1')).toBe(0);
    expect(await pendingLogCount('someone-else')).toBe(1);
  });
});
