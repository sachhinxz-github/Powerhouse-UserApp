import { useEffect, useMemo, useRef, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { resolveFormat } from '@/constants/workout-types';
import {
  buildTimeline,
  formatClock,
  resolvePosition,
  totalRounds,
  totalSeconds,
  type Segment,
  type TimelineClock,
} from '@/utils/session-timeline';
import {
  haptic,
  playerStyles,
  SessionTopBar,
  useFinishSession,
  useSessionClock,
  useSessionCues,
  type PlayerProps,
} from './session-kit';

/**
 * Countdown player for `interval`, `timed` and `emom` workouts. The workout is
 * flattened into a list of work/rest segments up front; playback is then just
 * "which segment, and when does it end".
 */
export function TimerPlayer({ workout, exercises }: PlayerProps) {
  const { startedAt, nowMs, elapsed } = useSessionClock();
  const { finish, saving, confirmQuit } = useFinishSession(workout, startedAt, elapsed);
  const cues = useSessionCues();

  const format = resolveFormat(workout);
  const segments = useMemo(() => buildTimeline(format, workout, exercises), [format, workout, exercises]);
  const rounds = totalRounds(segments);
  const workTotal = segments.filter(s => s.kind === 'work').length;
  const sessionLength = totalSeconds(segments);

  const [clock, setClock] = useState<TimelineClock>({ kind: 'idle', index: 0 });
  const { index, remaining, done } = resolvePosition(clock, segments, nowMs);

  const started = clock.kind !== 'idle';
  const running = clock.kind === 'running' && !done;
  const segment: Segment | undefined = segments[index];

  // Haptic cue on every segment change. Effects only fire side effects here;
  // the position itself is derived above, never written back into state.
  const lastCue = useRef({ index, done });
  useEffect(() => {
    const prev = lastCue.current;
    lastCue.current = { index, done };
    if (done && !prev.done) cues.done();
    else if (!done && index !== prev.index && running) {
      if (segments[index]?.kind === 'work') cues.go();
      else cues.rest();
    }
    // `cues` is recreated each render; depending on it would re-fire cues.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, done, running, segments]);

  // Light tick for the final three seconds of each segment.
  const lastTick = useRef<string | null>(null);
  useEffect(() => {
    const key = `${index}:${remaining}`;
    if (!running || remaining > 3 || remaining < 1 || lastTick.current === key) return;
    lastTick.current = key;
    cues.tick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, index, remaining]);

  const start = () => {
    cues.go();
    setClock({ kind: 'running', index, endsAt: Date.now() + remaining * 1000 });
  };

  const pause = () => {
    haptic.tap();
    setClock({ kind: 'paused', index, left: remaining });
  };

  const skip = () => {
    haptic.tap();
    const next = index + 1;
    if (next >= segments.length) {
      setClock({ kind: 'done' });
      return;
    }
    const seconds = segments[next].seconds;
    setClock(
      running
        ? { kind: 'running', index: next, endsAt: Date.now() + seconds * 1000 }
        : { kind: 'paused', index: next, left: seconds },
    );
  };

  // A work segment counts once the member has moved past it.
  const workDone = done
    ? workTotal
    : segments.slice(0, index).filter(s => s.kind === 'work').length;

  const elapsedInTimeline = done
    ? sessionLength
    : totalSeconds(segments.slice(0, index)) + ((segment?.seconds ?? 0) - remaining);

  const save = (finished: boolean) =>
    finish(
      {
        completedExercises: workDone,
        totalExercises: workTotal,
        finished,
        rounds: done ? rounds : segment?.round,
      },
      format === 'interval'
        ? `${done ? rounds : Math.max(0, (segment?.round ?? 1) - 1)} of ${rounds} rounds.`
        : `${workDone} of ${workTotal} blocks.`,
    );

  if (!segment) return null;

  const isRest = segment.kind === 'rest';
  const upNext = segments.slice(index + 1).find(s => s.kind === 'work');
  const tone = done ? Colors.activeText : isRest ? Colors.expiringText : Colors.accent;
  const toneBg = done ? Colors.activeBg : isRest ? Colors.expiringBg : Colors.accentSoft;

  const phaseLabel = done
    ? 'Done'
    : isRest
      ? 'Rest'
      : format === 'emom'
        ? `Minute ${index + 1} of ${segments.length}`
        : 'Work';

  return (
    <>
      <SessionTopBar
        elapsed={elapsed}
        badge={rounds > 1 ? `Round ${segment.round}/${rounds}` : `${workDone}/${workTotal}`}
        onClose={() => confirmQuit(started, () => void save(false))}
        muted={cues.muted}
        onToggleMute={cues.toggleMute}
      />

      <ThemedText type="title" style={playerStyles.title} numberOfLines={1}>{workout.title}</ThemedText>

      <View style={playerStyles.progress}>
        <ProgressBar
          value={sessionLength > 0 ? elapsedInTimeline / sessionLength : 0}
          accessibilityLabel={`${formatClock(elapsedInTimeline)} of ${formatClock(sessionLength)}`}
        />
        <View style={styles.progressMeta}>
          <ThemedText type="caption" style={{ color: Colors.textMuted }}>
            {formatClock(elapsedInTimeline)}
          </ThemedText>
          <ThemedText type="caption" style={{ color: Colors.textMuted }}>
            {formatClock(sessionLength)}
          </ThemedText>
        </View>
      </View>

      <Animated.View entering={FadeIn} key={`${index}-${done}`}>
        <Card elevation="md" style={[styles.timerCard, { backgroundColor: toneBg }]}>
          <ThemedText type="label" style={{ color: tone }}>{phaseLabel.toUpperCase()}</ThemedText>

          <ThemedText
            style={[styles.countdown, { color: tone }]}
            accessibilityRole="timer"
            accessibilityLabel={`${remaining} seconds remaining`}
          >
            {formatClock(remaining)}
          </ThemedText>

          <ThemedText type="heading2" style={styles.segmentName} numberOfLines={2}>
            {done ? 'Great work!' : isRest ? `Next: ${segment.label}` : segment.label}
          </ThemedText>

          {!done && !isRest && exercises[segment.exerciseIndex]?.notes ? (
            <ThemedText type="small" style={{ color: Colors.textMuted, textAlign: 'center' }}>
              {exercises[segment.exerciseIndex].notes}
            </ThemedText>
          ) : null}

          {!done && upNext && !isRest ? (
            <ThemedText type="caption" style={{ color: Colors.textMuted, marginTop: Spacing.sm }}>
              Up next: {upNext.label}
            </ThemedText>
          ) : null}
        </Card>
      </Animated.View>

      {done ? (
        <Button
          label="Save workout"
          icon="flag-checkered"
          onPress={() => void save(true)}
          loading={saving}
          accessibilityHint="Saves this session to your history"
        />
      ) : (
        <View style={styles.controls}>
          <Button
            label={running ? 'Pause' : started ? 'Resume' : 'Start'}
            icon={running ? 'pause' : 'play'}
            onPress={running ? pause : start}
          />
          <View style={styles.secondaryRow}>
            <Button label="Skip" icon="skip-next" variant="ghost" size="sm" fullWidth={false} onPress={skip} />
            <Button
              label="End early"
              variant="ghost"
              size="sm"
              fullWidth={false}
              disabled={!started}
              loading={saving}
              onPress={() => void save(false)}
            />
          </View>
        </View>
      )}

      <ThemedText type="subtitle" style={[playerStyles.listTitle, { marginTop: Spacing.xl }]}>
        {format === 'emom' ? 'Each minute' : 'Circuit'}
      </ThemedText>

      {exercises.map((exercise, i) => {
        const isCurrent = !done && !isRest && segment.exerciseIndex === i;
        return (
          <View
            key={`${exercise.name}-${i}`}
            style={[playerStyles.listRow, isCurrent && playerStyles.listRowCurrent]}
          >
            <MaterialCommunityIcons
              name={isCurrent ? 'play-circle' : 'circle-outline'}
              size={22}
              color={isCurrent ? Colors.accent : Colors.border}
            />
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary, flex: 1 }}>
              {exercise.name}
            </ThemedText>
            {format !== 'emom' ? (
              <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                {formatClock(segments.find(s => s.kind === 'work' && s.exerciseIndex === i)?.seconds ?? 0)}
              </ThemedText>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
  },
  timerCard: {
    alignItems: 'center',
    paddingVertical: Spacing.xxl,
    marginBottom: Spacing.xl,
    borderRadius: Layout.radius.xl,
  },
  countdown: {
    fontSize: 72,
    lineHeight: 84,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginVertical: Spacing.sm,
  },
  segmentName: {
    color: Colors.primary,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  controls: {
    gap: Spacing.sm,
  },
  secondaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
}));
