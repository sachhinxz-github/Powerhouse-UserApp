import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Pressable, Alert, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Timestamp } from 'firebase/firestore';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ProgressBar } from '@/components/ui/progress-bar';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Colors, Elevation, Layout, Spacing } from '@/constants/theme';
import {
  describeExercise,
  getWorkoutById,
  normalizeExercises,
  Workout,
  type Exercise,
} from '../../services/firestore';
import { logWorkout } from '../../services/workout-logs';
import { useUserStore } from '../../store/userStore';

const formatClock = (totalSeconds: number) => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const tap = () => {
  if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

export default function WorkoutSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useUserStore();

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);

  // Session start is fixed at mount so the log records real wall-clock time.
  // Lazy state initialisers rather than refs: these are read during render, and
  // a ref read (or a bare Date.now() call) there is not render-pure.
  const [startedAt] = useState(() => Timestamp.now());
  const [startedAtMs] = useState(() => Date.now());

  // A single clock drives both the elapsed timer and the rest countdown.
  // Deriving from Date.now() rather than counting ticks keeps the timer honest
  // when the app is backgrounded and intervals are throttled.
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!id) return;
    getWorkoutById(id)
      .then(setWorkout)
      .catch(error => console.error('Failed to load workout:', error))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const elapsed = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));

  // Rest is derived, not stored as a counter, so no state is written per tick.
  const restRemaining =
    restEndsAt === null ? null : Math.max(0, Math.ceil((restEndsAt - nowMs) / 1000));
  const isResting = restRemaining !== null && restRemaining > 0;

  // Buzz once when a rest period runs out.
  const wasResting = useRef(false);
  useEffect(() => {
    if (wasResting.current && !isResting && Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    wasResting.current = isResting;
  }, [isResting]);

  const exercises: Exercise[] = useMemo(
    () => normalizeExercises(workout?.exercises),
    [workout],
  );

  const total = exercises.length;
  const doneCount = completed.size;
  const allDone = total > 0 && doneCount === total;

  const finish = useCallback(
    async (finished: boolean) => {
      if (!user || !workout?.id) return;
      setSaving(true);
      try {
        await logWorkout({
          userId: user.id,
          workoutId: workout.id,
          workoutTitle: workout.title,
          startedAt,
          durationSeconds: elapsed,
          completedExercises: doneCount,
          totalExercises: total,
          finished,
        });
        router.back();
        Alert.alert(
          finished ? 'Workout complete' : 'Session saved',
          `${workout.title} · ${formatClock(elapsed)} · ${doneCount} of ${total} exercises.`,
        );
      } catch (error: any) {
        console.error('Could not save workout log:', error);
        Alert.alert('Could not save', error?.message || 'Your session was not recorded.');
      } finally {
        setSaving(false);
      }
    },
    [user, workout, elapsed, doneCount, total, router, startedAt],
  );

  const confirmQuit = () => {
    if (doneCount === 0) {
      router.back();
      return;
    }
    Alert.alert('End session?', 'Your progress so far will be saved.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'End and save', onPress: () => void finish(false) },
    ]);
  };

  const completeCurrent = () => {
    tap();
    setCompleted(prev => new Set(prev).add(currentIndex));

    const rest = exercises[currentIndex]?.restSeconds;
    if (rest && currentIndex < total - 1) setRestEndsAt(Date.now() + rest * 1000);

    if (currentIndex < total - 1) setCurrentIndex(i => i + 1);
  };

  if (loading) {
    return (
      <Screen>
        <Skeleton height={28} width="50%" />
        <Skeleton height={10} style={{ marginTop: Spacing.lg }} />
        <Skeleton height={160} radius={Layout.radius.xl} style={{ marginTop: Spacing.xl }} />
      </Screen>
    );
  }

  if (!workout || total === 0) {
    return (
      <Screen>
        <EmptyState
          icon="playlist-remove"
          title="Nothing to do here"
          message="This workout has no exercises listed."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const current = exercises[currentIndex];
  const target = describeExercise(current);

  return (
    <Screen>
      {/* Session bar */}
      <View style={styles.topBar}>
        <Pressable
          onPress={confirmQuit}
          accessibilityRole="button"
          accessibilityLabel="End session"
          hitSlop={12}
          style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="close" size={22} color={Colors.primary} />
        </Pressable>

        <View style={styles.clock}>
          <MaterialCommunityIcons name="timer-outline" size={16} color={Colors.accent} />
          <ThemedText type="heading3" style={{ color: Colors.primary }}>
            {formatClock(elapsed)}
          </ThemedText>
        </View>

        <Badge label={`${doneCount}/${total}`} tone="accent" />
      </View>

      <ThemedText type="title" style={styles.title} numberOfLines={1}>{workout.title}</ThemedText>

      <View style={styles.progress}>
        <ProgressBar
          value={total > 0 ? doneCount / total : 0}
          accessibilityLabel={`${doneCount} of ${total} exercises complete`}
        />
      </View>

      {/* Rest overlay */}
      {isResting ? (
        <Animated.View entering={FadeIn} style={[styles.restCard, Elevation.md]}>
          <MaterialCommunityIcons name="timer-sand" size={22} color={Colors.expiringText} />
          <View style={{ flex: 1 }}>
            <ThemedText type="defaultSemiBold" style={{ color: Colors.expiringText }}>
              Rest · {formatClock(restRemaining)}
            </ThemedText>
            <ThemedText type="caption" style={{ color: Colors.expiringText }}>
              Next: {exercises[currentIndex]?.name}
            </ThemedText>
          </View>
          <Pressable
            onPress={() => setRestEndsAt(null)}
            accessibilityRole="button"
            accessibilityLabel="Skip rest"
            hitSlop={8}
          >
            <ThemedText type="smallBold" style={{ color: Colors.expiringText }}>Skip</ThemedText>
          </Pressable>
        </Animated.View>
      ) : null}

      {/* Current exercise */}
      <Animated.View entering={FadeInUp.springify()} key={currentIndex}>
        <Card elevation="md" style={styles.currentCard}>
          <ThemedText type="label" style={{ color: Colors.textMuted }}>
            Exercise {currentIndex + 1} of {total}
          </ThemedText>

          <ThemedText type="heading1" style={styles.currentName}>{current.name}</ThemedText>

          {target ? (
            <View style={styles.targetRow}>
              <MaterialCommunityIcons name="repeat" size={16} color={Colors.accent} />
              <ThemedText type="defaultSemiBold" style={{ color: Colors.accent }}>{target}</ThemedText>
            </View>
          ) : null}

          {current.notes ? (
            <ThemedText type="small" style={{ color: Colors.textMuted, marginTop: Spacing.sm }}>
              {current.notes}
            </ThemedText>
          ) : null}

          <View style={styles.currentActions}>
            <Button
              label={completed.has(currentIndex) ? 'Completed' : 'Mark complete'}
              icon={completed.has(currentIndex) ? 'check' : undefined}
              onPress={completeCurrent}
              disabled={completed.has(currentIndex) && currentIndex === total - 1}
              variant={completed.has(currentIndex) ? 'secondary' : 'primary'}
            />

            <View style={styles.navRow}>
              <Button
                label="Previous"
                variant="ghost"
                size="sm"
                fullWidth={false}
                disabled={currentIndex === 0}
                onPress={() => {
                  tap();
                  setCurrentIndex(i => Math.max(0, i - 1));
                }}
              />
              <Button
                label="Skip"
                variant="ghost"
                size="sm"
                fullWidth={false}
                disabled={currentIndex >= total - 1}
                onPress={() => {
                  tap();
                  setCurrentIndex(i => Math.min(total - 1, i + 1));
                }}
              />
            </View>
          </View>
        </Card>
      </Animated.View>

      {/* Full list */}
      <ThemedText type="subtitle" style={styles.listTitle}>All exercises</ThemedText>

      {exercises.map((exercise, index) => {
        const isDone = completed.has(index);
        const isCurrent = index === currentIndex;

        return (
          <Pressable
            key={`${exercise.name}-${index}`}
            onPress={() => {
              tap();
              setCurrentIndex(index);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${exercise.name}${isDone ? ', completed' : ''}`}
            accessibilityState={{ selected: isCurrent }}
            style={({ pressed }) => [
              styles.listRow,
              isCurrent && styles.listRowCurrent,
              pressed && styles.pressed,
            ]}
          >
            <MaterialCommunityIcons
              name={isDone ? 'check-circle' : 'circle-outline'}
              size={22}
              color={isDone ? Colors.activeGreen : Colors.border}
            />
            <View style={{ flex: 1 }}>
              <ThemedText
                type="defaultSemiBold"
                style={{
                  color: isDone ? Colors.textMuted : Colors.primary,
                  textDecorationLine: isDone ? 'line-through' : 'none',
                }}
              >
                {exercise.name}
              </ThemedText>
              {describeExercise(exercise) ? (
                <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                  {describeExercise(exercise)}
                </ThemedText>
              ) : null}
            </View>
          </Pressable>
        );
      })}

      <Button
        label={allDone ? 'Finish workout' : `Finish (${doneCount}/${total})`}
        icon="flag-checkered"
        onPress={() => void finish(allDone)}
        loading={saving}
        style={{ marginTop: Spacing.xl }}
        accessibilityHint="Saves this session to your history"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: Layout.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  clock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Layout.radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  title: {
    color: Colors.primary,
  },
  progress: {
    marginTop: Spacing.md,
    marginBottom: Spacing.lg,
  },
  restCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.expiringBg,
    borderRadius: Layout.radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  currentCard: {
    marginBottom: Spacing.xl,
  },
  currentName: {
    color: Colors.primary,
    marginTop: Spacing.xs,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  currentActions: {
    marginTop: Spacing.xl,
    gap: Spacing.sm,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  listTitle: {
    color: Colors.primary,
    marginBottom: Spacing.md,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: Layout.radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.sm,
  },
  listRowCurrent: {
    borderColor: Colors.accent,
    backgroundColor: Colors.accentSoft,
  },
  pressed: {
    opacity: 0.85,
  },
});
