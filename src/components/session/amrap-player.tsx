import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Colors, Layout, Spacing, themed } from '@/constants/theme';
import { amrapCapSeconds, formatClock } from '@/utils/session-timeline';
import { describeExercise } from '../../services/firestore';
import {
  haptic,
  playerStyles,
  SessionTopBar,
  useFinishSession,
  useSessionClock,
  useSessionCues,
  type PlayerProps,
} from './session-kit';

/** As many rounds as possible: one countdown, and a tap per finished round. */
export function AmrapPlayer({ workout, exercises }: PlayerProps) {
  const { startedAt, nowMs, elapsed } = useSessionClock();
  const { finish, saving, confirmQuit } = useFinishSession(workout, startedAt, elapsed);

  const cues = useSessionCues();
  const cap = amrapCapSeconds(workout);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [pausedLeft, setPausedLeft] = useState<number | null>(null);
  const [rounds, setRounds] = useState(0);

  const started = endsAt !== null || pausedLeft !== null;
  const running = endsAt !== null;
  const remaining =
    endsAt !== null ? Math.max(0, Math.ceil((endsAt - nowMs) / 1000)) : (pausedLeft ?? cap);
  const timeUp = started && remaining === 0;

  useEffect(() => {
    if (timeUp) cues.done();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);

  // Count down the final three seconds.
  useEffect(() => {
    if (running && remaining <= 3 && remaining >= 1) cues.tick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, remaining]);

  const start = () => {
    cues.go();
    setEndsAt(Date.now() + (pausedLeft ?? cap) * 1000);
    setPausedLeft(null);
  };

  const pause = () => {
    haptic.tap();
    setPausedLeft(remaining);
    setEndsAt(null);
  };

  const addRound = (delta: number) => {
    haptic.tap();
    setRounds(r => Math.max(0, r + delta));
  };

  const save = (finished: boolean) =>
    finish(
      {
        completedExercises: rounds > 0 ? exercises.length : 0,
        totalExercises: exercises.length,
        finished,
        rounds,
      },
      `${rounds} ${rounds === 1 ? 'round' : 'rounds'} in ${formatClock(cap - remaining)}.`,
    );

  return (
    <>
      <SessionTopBar
        elapsed={elapsed}
        badge={`${rounds} ${rounds === 1 ? 'round' : 'rounds'}`}
        onClose={() => confirmQuit(started, () => void save(false))}
        muted={cues.muted}
        onToggleMute={cues.toggleMute}
      />

      <ThemedText type="title" style={playerStyles.title} numberOfLines={1}>{workout.title}</ThemedText>

      <View style={playerStyles.progress}>
        <ProgressBar value={(cap - remaining) / cap} accessibilityLabel="Time used" />
      </View>

      <Card
        elevation="md"
        style={[styles.timerCard, { backgroundColor: timeUp ? Colors.activeBg : Colors.accentSoft }]}
      >
        <ThemedText type="label" style={{ color: timeUp ? Colors.activeText : Colors.accent }}>
          {timeUp ? "TIME'S UP" : `AMRAP ${Math.round(cap / 60)} MIN`}
        </ThemedText>
        <ThemedText
          style={[styles.countdown, { color: timeUp ? Colors.activeText : Colors.accent }]}
          accessibilityRole="timer"
        >
          {formatClock(remaining)}
        </ThemedText>

        <View style={styles.counter}>
          <Pressable
            onPress={() => addRound(-1)}
            disabled={rounds === 0}
            accessibilityRole="button"
            accessibilityLabel="Remove a round"
            hitSlop={8}
            style={({ pressed }) => [styles.counterBtn, (pressed || rounds === 0) && { opacity: 0.4 }]}
          >
            <MaterialCommunityIcons name="minus" size={22} color={Colors.primary} />
          </Pressable>

          <View style={styles.counterValue}>
            <ThemedText style={styles.roundsNumber}>{rounds}</ThemedText>
            <ThemedText type="label" style={{ color: Colors.textMuted }}>ROUNDS</ThemedText>
          </View>

          <Pressable
            onPress={() => addRound(1)}
            disabled={!started}
            accessibilityRole="button"
            accessibilityLabel="Add a round"
            hitSlop={8}
            style={({ pressed }) => [
              styles.counterBtn,
              styles.counterBtnPrimary,
              (pressed || !started) && { opacity: 0.5 },
            ]}
          >
            <MaterialCommunityIcons name="plus" size={26} color={Colors.onBrand} />
          </Pressable>
        </View>
      </Card>

      {timeUp ? (
        <Button
          label="Save workout"
          icon="flag-checkered"
          onPress={() => void save(true)}
          loading={saving}
        />
      ) : (
        <View style={{ gap: Spacing.sm }}>
          <Button
            label={running ? 'Pause' : started ? 'Resume' : 'Start clock'}
            icon={running ? 'pause' : 'play'}
            onPress={running ? pause : start}
          />
          <Button
            label="End early"
            variant="ghost"
            size="sm"
            disabled={!started}
            loading={saving}
            onPress={() => void save(false)}
          />
        </View>
      )}

      <ThemedText type="subtitle" style={[playerStyles.listTitle, { marginTop: Spacing.xl }]}>
        One round
      </ThemedText>
      {exercises.map((exercise, i) => (
        <View key={`${exercise.name}-${i}`} style={playerStyles.listRow}>
          <ThemedText type="smallBold" style={{ color: Colors.accent, width: 20 }}>{i + 1}</ThemedText>
          <ThemedText type="defaultSemiBold" style={{ color: Colors.primary, flex: 1 }}>
            {exercise.name}
          </ThemedText>
          {describeExercise(exercise) ? (
            <ThemedText type="caption" style={{ color: Colors.textMuted }}>
              {describeExercise(exercise)}
            </ThemedText>
          ) : null}
        </View>
      ))}
    </>
  );
}

const styles = themed(() => StyleSheet.create({
  timerCard: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    marginBottom: Spacing.xl,
    borderRadius: Layout.radius.xl,
  },
  countdown: {
    fontSize: 64,
    lineHeight: 76,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginVertical: Spacing.xs,
  },
  counter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xl,
    marginTop: Spacing.md,
  },
  counterBtn: {
    width: 52,
    height: 52,
    borderRadius: Layout.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  counterBtnPrimary: {
    width: 64,
    height: 64,
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  counterValue: {
    alignItems: 'center',
    minWidth: 72,
  },
  roundsNumber: {
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '800',
    color: Colors.primary,
  },
}));
