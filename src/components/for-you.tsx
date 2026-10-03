import { useEffect, useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { getProgram, programProgress } from '@/constants/programs';
import { getCategoryMeta } from '@/constants/workout-types';
import { recommendWorkouts } from '@/utils/recommendations';
import { subscribeToWorkouts, type Workout } from '../services/firestore';
import { subscribeToWorkoutLogs, type WorkoutLog } from '../services/workout-logs';
import { useUserStore } from '../store/userStore';
import { useContentStore } from '@/store/contentStore';

/**
 * Home-screen personalisation: the next session of the member's program, and
 * a few recommended workouts with the reason for each. Renders nothing until
 * there is something worth showing.
 */
export function ForYou() {
  const router = useRouter();
  const { user } = useUserStore();
  const programList = useContentStore(s => s.programs);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);

  useEffect(() => subscribeToWorkouts(setWorkouts, err => console.warn('For you: workouts', err)), []);
  useEffect(() => {
    if (!user) return;
    return subscribeToWorkoutLogs(user.id, setLogs, err => console.warn('For you: logs', err), 100);
  }, [user]);

  const recommendations = useMemo(
    () =>
      recommendWorkouts(workouts, logs, {
        fitnessLevel: user?.fitnessLevel,
        workoutPreferences: user?.workoutPreferences,
      }),
    [workouts, logs, user?.fitnessLevel, user?.workoutPreferences],
  );

  const active = user?.activeProgram;
  const program = active ? getProgram(active.programId, programList) : null;
  const progress = program && active ? programProgress(program, active.completedDays) : null;

  if (!program && recommendations.length === 0) return null;

  return (
    <View style={{ marginBottom: Spacing.xl }}>
      {program && progress ? (
        <Animated.View entering={FadeInUp.delay(220).springify()}>
          <Pressable
            onPress={() =>
              router.push(
                (progress.next
                  ? `/workout/${progress.next.entry.workoutId}?program=${program.id}&day=${progress.next.key}`
                  : `/program/${program.id}`) as any,
              )
            }
            accessibilityRole="button"
            accessibilityLabel={
              progress.next ? `Next in ${program.title}: ${progress.next.entry.title}` : `${program.title} complete`
            }
            style={({ pressed }) => [styles.programCard, Elevation.sm, pressed && { opacity: 0.9 }]}
          >
            <Text style={styles.programEmoji}>{program.emoji}</Text>
            <View style={{ flex: 1, gap: 4 }}>
              <ThemedText type="label" style={{ color: Colors.textMuted }}>
                {program.title.toUpperCase()} · WEEK {(progress.next?.week ?? program.weeks.length - 1) + 1}
              </ThemedText>
              <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                {progress.next ? `Up next: ${progress.next.entry.title}` : 'Program complete! 🎉'}
              </ThemedText>
              <ProgressBar value={progress.done / progress.total} accessibilityLabel="Program progress" />
            </View>
            <MaterialCommunityIcons name="play-circle" size={30} color={Colors.accent} />
          </Pressable>
        </Animated.View>
      ) : null}

      {recommendations.length > 0 ? (
        <Animated.View entering={FadeInUp.delay(240).springify()}>
          <ThemedText type="subtitle" style={styles.title}>Recommended for you</ThemedText>
          {recommendations.map(({ workout, reason }) => {
            const meta = getCategoryMeta(workout);
            return (
              <Pressable
                key={workout.id}
                onPress={() => router.push(`/workout/${workout.id}` as any)}
                accessibilityRole="button"
                accessibilityLabel={`${workout.title}. ${reason}`}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
              >
                <View style={styles.emojiTile}>
                  <Text style={{ fontSize: 20 }}>{meta.emoji}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }} numberOfLines={1}>
                    {workout.title}
                  </ThemedText>
                  <ThemedText type="caption" style={{ color: Colors.accent }}>{reason}</ThemedText>
                </View>
                <ThemedText type="caption" style={{ color: Colors.textMuted }}>{workout.duration}</ThemedText>
              </Pressable>
            );
          })}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  title: {
    color: Colors.primary,
    marginBottom: Spacing.md,
  },
  programCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.accent,
    padding: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  programEmoji: {
    fontSize: 30,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  emojiTile: {
    width: 40,
    height: 40,
    borderRadius: Layout.radius.md,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
