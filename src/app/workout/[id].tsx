import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Image } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Card } from '@/components/ui/card';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Colors, Elevation, Layout, Spacing } from '@/constants/theme';
import { getEmojiForWorkoutType } from '@/utils/workout-icons';
import { describeExercise, getWorkoutById, normalizeExercises, Workout } from '../../services/firestore';

const INTENSITY_TONE: Record<string, BadgeTone> = {
  Low: 'success',
  Medium: 'warning',
  High: 'danger',
};

export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchWorkout = async () => {
      if (id) {
        try {
          const data = await getWorkoutById(id);
          setWorkout(data);
        } catch (error) {
          console.error('Failed to load workout:', error);
        } finally {
          setLoading(false);
        }
      }
    };
    fetchWorkout();
  }, [id]);

  if (loading) {
    return (
      <Screen>
        <ScreenHeader title="Workout" />
        <Skeleton height={200} radius={Layout.radius.lg} />
        <Skeleton height={72} radius={Layout.radius.lg} style={{ marginTop: Spacing.xl }} />
        <Skeleton width="70%" height={16} style={{ marginTop: Spacing.xl }} />
        <Skeleton width="90%" height={16} style={{ marginTop: Spacing.sm }} />
      </Screen>
    );
  }

  if (!workout) {
    return (
      <Screen>
        <ScreenHeader title="Workout" />
        <EmptyState
          icon="magnify-close"
          title="Workout not found"
          message="This routine may have been removed from the catalogue."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const exercises = normalizeExercises(workout.exercises);

  const stats = [
    { icon: 'clock-outline' as const, label: 'Duration', value: workout.duration },
    { icon: 'fire' as const, label: 'Burn', value: workout.calories },
    { icon: 'lightning-bolt-outline' as const, label: 'Intensity', value: workout.intensity },
  ];

  return (
    <Screen>
      <ScreenHeader title={workout.title} subtitle={workout.type} />

      {/* Hero */}
      <Animated.View entering={FadeInUp.delay(60).springify()}>
        <View style={[styles.heroWrap, Elevation.md]}>
          {workout.image ? (
            <Image source={{ uri: workout.image }} style={styles.heroImage} resizeMode="cover" />
          ) : (
            <View style={styles.heroFallback}>
              <ThemedText style={styles.heroEmoji}>
                {getEmojiForWorkoutType(workout.type)}
              </ThemedText>
            </View>
          )}

          {/* Scrim keeps the badges legible over any photo. */}
          <LinearGradient
            colors={['transparent', 'rgba(21,23,61,0.75)']}
            style={styles.heroScrim}
          />

          <View style={styles.heroBadges}>
            <Badge label={workout.intensity} tone={INTENSITY_TONE[workout.intensity] ?? 'neutral'} />
            <Badge label={workout.type} tone="accent" />
          </View>
        </View>
      </Animated.View>

      {/* Stats */}
      <Animated.View entering={FadeInUp.delay(120).springify()}>
        <Card style={styles.statsCard}>
          {stats.map((stat, index) => (
            <View key={stat.label} style={styles.statWrap}>
              {index > 0 ? <View style={styles.statDivider} /> : null}
              <View style={styles.stat}>
                <MaterialCommunityIcons name={stat.icon} size={18} color={Colors.accent} />
                <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }} numberOfLines={1}>
                  {stat.value}
                </ThemedText>
                <ThemedText type="label" style={{ color: Colors.textMuted }}>{stat.label}</ThemedText>
              </View>
            </View>
          ))}
        </Card>
      </Animated.View>

      {/* Description */}
      {workout.description ? (
        <Animated.View entering={FadeInUp.delay(180).springify()}>
          <ThemedText type="body" style={styles.description}>{workout.description}</ThemedText>
        </Animated.View>
      ) : null}

      {/* Exercises */}
      <Animated.View entering={FadeInUp.delay(240).springify()}>
        <View style={styles.planHeader}>
          <ThemedText type="subtitle" style={{ color: Colors.primary }}>The plan</ThemedText>
          <ThemedText type="small" style={{ color: Colors.textMuted }}>
            {exercises.length} exercises
          </ThemedText>
        </View>

        {exercises.map((exercise, index) => {
          const target = describeExercise(exercise);
          return (
            <View key={`${exercise.name}-${index}`} style={styles.exerciseRow}>
              <View style={styles.exerciseIndex}>
                <ThemedText type="smallBold" style={{ color: Colors.accent }}>{index + 1}</ThemedText>
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                  {exercise.name}
                </ThemedText>
                {target ? (
                  <ThemedText type="caption" style={{ color: Colors.textMuted }}>{target}</ThemedText>
                ) : null}
              </View>
            </View>
          );
        })}
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(300).springify()}>
        <Button
          label="Start workout"
          icon="play"
          onPress={() => router.push(`/session/${workout.id}` as any)}
          disabled={exercises.length === 0}
          style={{ marginTop: Spacing.xl }}
          accessibilityHint="Opens the guided session player"
        />
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroWrap: {
    height: 200,
    borderRadius: Layout.radius.xl,
    overflow: 'hidden',
    backgroundColor: Colors.primarySoft,
    marginBottom: Spacing.lg,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
  },
  heroEmoji: {
    fontSize: 64,
    lineHeight: 76,
  },
  heroScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 96,
  },
  heroBadges: {
    position: 'absolute',
    left: Spacing.md,
    bottom: Spacing.md,
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginBottom: Spacing.xl,
  },
  statWrap: {
    flex: 1,
    flexDirection: 'row',
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  statDivider: {
    width: 1,
    backgroundColor: Colors.border,
    marginHorizontal: Spacing.sm,
  },
  description: {
    color: Colors.textMuted,
    marginBottom: Spacing.xl,
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: Layout.radius.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  exerciseIndex: {
    width: 28,
    height: 28,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
