import {
  amrapCapSeconds,
  buildTimeline,
  DEFAULTS,
  formatClock,
  formatPace,
  resolvePosition,
  totalRounds,
  totalSeconds,
} from './session-timeline';

const moves = (...names: string[]) => names.map(name => ({ name }));

describe('buildTimeline: interval', () => {
  it('repeats the circuit for each round with rest between every block', () => {
    const segments = buildTimeline('interval', { rounds: 2, workSeconds: 30, restSeconds: 10 }, moves('A', 'B'));

    expect(segments.map(s => `${s.kind}:${s.label}:${s.round}`)).toEqual([
      'work:A:1', 'rest:B:1', 'work:B:1', 'rest:A:2',
      'work:A:2', 'rest:B:2', 'work:B:2',
    ]);
    expect(totalSeconds(segments)).toBe(4 * 30 + 3 * 10);
    expect(totalRounds(segments)).toBe(2);
  });

  it('never ends on a rest', () => {
    const segments = buildTimeline('interval', {}, moves('A'));
    expect(segments[segments.length - 1].kind).toBe('work');
  });

  it('lets an exercise override the workout defaults', () => {
    const [work, rest] = buildTimeline(
      'interval',
      { rounds: 1, workSeconds: 30, restSeconds: 10 },
      [{ name: 'A', durationSeconds: 50, restSeconds: 5 }, { name: 'B' }],
    );
    expect(work.seconds).toBe(50);
    expect(rest.seconds).toBe(5);
  });

  it('falls back to the defaults', () => {
    const segments = buildTimeline('interval', {}, moves('A', 'B'));
    expect(totalRounds(segments)).toBe(DEFAULTS.intervalRounds);
    expect(segments[0].seconds).toBe(DEFAULTS.intervalWork);
    expect(segments[1].seconds).toBe(DEFAULTS.intervalRest);
  });
});

describe('buildTimeline: timed', () => {
  it('holds each move once and only rests when asked to', () => {
    const segments = buildTimeline('timed', {}, [
      { name: 'Cobra', durationSeconds: 30 },
      { name: 'Child pose', durationSeconds: 60, restSeconds: 10 },
      { name: 'Tree' },
    ]);
    expect(segments.map(s => `${s.kind}:${s.label}:${s.seconds}`)).toEqual([
      'work:Cobra:30',
      'work:Child pose:60',
      'rest:Tree:10',
      `work:Tree:${DEFAULTS.timedHold}`,
    ]);
  });
});

describe('buildTimeline: emom', () => {
  it('runs one 60s block per minute, cycling the moves', () => {
    const segments = buildTimeline('emom', { timeCapMin: 5 }, moves('A', 'B'));
    expect(segments).toHaveLength(5);
    expect(segments.every(s => s.seconds === 60 && s.kind === 'work')).toBe(true);
    expect(segments.map(s => s.label)).toEqual(['A', 'B', 'A', 'B', 'A']);
    expect(segments.map(s => s.round)).toEqual([1, 1, 2, 2, 3]);
  });
});

describe('buildTimeline: edge cases', () => {
  it('is empty without exercises or for non-timer formats', () => {
    expect(buildTimeline('interval', {}, [])).toEqual([]);
    expect(buildTimeline('sets', {}, moves('A'))).toEqual([]);
  });
});

describe('resolvePosition', () => {
  // work A 30s, rest 10s, work B 30s
  const segments = buildTimeline('interval', { rounds: 1, workSeconds: 30, restSeconds: 10 }, moves('A', 'B'));

  it('shows the full first segment before starting', () => {
    expect(resolvePosition({ kind: 'idle', index: 0 }, segments, 0)).toEqual({ index: 0, remaining: 30, done: false });
  });

  it('counts down inside the running segment', () => {
    expect(resolvePosition({ kind: 'running', index: 0, endsAt: 30_000 }, segments, 12_500)).toEqual({
      index: 0, remaining: 18, done: false,
    });
  });

  it('rolls over into later segments without drifting', () => {
    // 35s in: 30s work done, 5s into the 10s rest.
    expect(resolvePosition({ kind: 'running', index: 0, endsAt: 30_000 }, segments, 35_000)).toEqual({
      index: 1, remaining: 5, done: false,
    });
    // 45s in: rest done at 40s, 5s into B.
    expect(resolvePosition({ kind: 'running', index: 0, endsAt: 30_000 }, segments, 45_000)).toEqual({
      index: 2, remaining: 25, done: false,
    });
  });

  it('is done once the last segment runs out, even after a long background', () => {
    expect(resolvePosition({ kind: 'running', index: 0, endsAt: 30_000 }, segments, 999_000).done).toBe(true);
  });

  it('freezes while paused', () => {
    expect(resolvePosition({ kind: 'paused', index: 1, left: 7 }, segments, 999_000)).toEqual({
      index: 1, remaining: 7, done: false,
    });
  });
});

describe('amrapCapSeconds', () => {
  it('uses the time cap or the default', () => {
    expect(amrapCapSeconds({ timeCapMin: 15 })).toBe(900);
    expect(amrapCapSeconds({})).toBe(DEFAULTS.amrapMinutes * 60);
  });
});

describe('formatClock', () => {
  it('pads minutes and seconds and clamps negatives', () => {
    expect(formatClock(65)).toBe('01:05');
    expect(formatClock(-3)).toBe('00:00');
  });
});

describe('formatPace', () => {
  it('reports minutes per km', () => {
    expect(formatPace(5, 1500)).toBe('5:00 /km');
    expect(formatPace(4.2, 1500)).toBe('5:57 /km');
  });

  it('is null when it cannot be worked out', () => {
    expect(formatPace(0, 600)).toBeNull();
    expect(formatPace(5, 0)).toBeNull();
  });
});
