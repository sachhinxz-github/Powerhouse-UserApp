import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View, Image } from 'react-native';
import Animated, { FadeInUp, ZoomIn } from 'react-native-reanimated';
import { useEffect, useMemo, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { describeExercise, getWorkouts, normalizeExercises, Workout } from '../services/firestore';
import { useContentStore } from '@/store/contentStore';

export default function WODScreen() {
  const router = useRouter();
  const wodWorkoutId = useContentStore(s => s.config.wodWorkoutId);
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchWOD = async () => {
      try {
        const workouts = await getWorkouts();
        const picked = wodWorkoutId ? workouts.find(w => w.id === wodWorkoutId) : undefined;
        if (picked) {
          // Staff chose today's workout in the admin app.
          setWorkout(picked);
        } else if (workouts.length > 0) {
          // Rotate through the catalogue by day-of-year. Using getDay() meant
          // the same weekday always landed on the same workout, so with a
          // catalogue smaller than 7 the rotation repeated every week.
          const startOfYear = new Date(new Date().getFullYear(), 0, 0);
          const dayOfYear = Math.floor((Date.now() - startOfYear.getTime()) / 86400000);
          setWorkout(workouts[dayOfYear % workouts.length]);
        }
      } catch (error) {
        console.error('Failed to fetch WOD:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchWOD();
  }, [wodWorkoutId]);

  const exercises = useMemo(() => normalizeExercises(workout?.exercises), [workout]);

  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <Screen>
      <ScreenHeader title="Workout of the day" subtitle={today} />

      {loading ? (
        <>
          <Skeleton height={240} radius={Layout.radius.xl} />
          <Skeleton width="45%" height={18} style={{ marginTop: Spacing.xl }} />
          <Skeleton height={56} radius={Layout.radius.md} style={{ marginTop: Spacing.md }} />
          <Skeleton height={56} radius={Layout.radius.md} style={{ marginTop: Spacing.sm }} />
        </>
      ) : !workout ? (
        <EmptyState
          icon="calendar-remove-outline"
          title="No workout today"
          message="Your gym has not published a routine for today yet."
        />
      ) : (
        <>
          {/* Hero */}
          <Animated.View entering={ZoomIn.delay(80).springify()} style={[styles.hero, Elevation.lg]}>
            {workout.image ? (
              <Image source={{ uri: workout.image }} style={styles.heroImage} resizeMode="cover" />
            ) : (
              <View style={styles.heroFallback}>
                <MaterialCommunityIcons name="fire" size={56} color={Colors.expiringAmber} />
              </View>
            )}

            {/* Scrim so the title stays readable over any photo. */}
            <LinearGradient
              colors={['rgba(21,23,61,0.15)', 'rgba(21,23,61,0.92)']}
              style={styles.heroScrim}
            />

            <View style={styles.heroContent}>
              <View style={styles.heroBadges}>
                <Badge label="Today" tone="warning" />
                <Badge label={workout.intensity} tone="accent" />
              </View>

              <ThemedText type="heading1" style={styles.heroTitle}>{workout.title}</ThemedText>

              <View style={styles.heroMeta}>
                <MaterialCommunityIcons name="clock-outline" size={14} color={Colors.textSubtleOnDark} />
                <ThemedText type="small" style={styles.heroMetaText}>{workout.duration}</ThemedText>
                <View style={styles.dot} />
                <MaterialCommunityIcons name="fire" size={14} color={Colors.textSubtleOnDark} />
                <ThemedText type="small" style={styles.heroMetaText}>{workout.calories}</ThemedText>
              </View>
            </View>
          </Animated.View>

          {workout.description ? (
            <ThemedText type="body" style={styles.description}>{workout.description}</ThemedText>
          ) : null}

          {/* Exercises */}
          <View style={styles.planHeader}>
            <ThemedText type="subtitle" style={{ color: Colors.primary }}>Exercises</ThemedText>
            <ThemedText type="small" style={{ color: Colors.textMuted }}>
              {exercises.length} moves
            </ThemedText>
          </View>

          {exercises.map((exercise, index) => (
            <Animated.View
              key={`${exercise.name}-${index}`}
              entering={FadeInUp.delay(160 + Math.min(index, 8) * 60).springify()}
              style={styles.exerciseRow}
            >
              <View style={styles.exerciseIndex}>
                <ThemedText type="smallBold" style={{ color: Colors.accent }}>{index + 1}</ThemedText>
              </View>
              <View style={styles.exerciseDetails}>
                <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
                  {exercise.name}
                </ThemedText>
                <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                  {describeExercise(exercise) || 'Complete set'}
                </ThemedText>
              </View>
            </Animated.View>
          ))}

          <Animated.View entering={FadeInUp.delay(600).springify()}>
            <Button
              label="Start workout"
              icon="play"
              onPress={() => router.push(`/session/${workout.id}` as any)}
              disabled={exercises.length === 0}
              style={{ marginTop: Spacing.xl }}
              accessibilityHint="Opens the guided session player"
            />
          </Animated.View>
        </>
      )}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  hero: {
    height: 260,
    borderRadius: Layout.radius.xl,
    overflow: 'hidden',
    backgroundColor: Colors.primary,
    justifyContent: 'flex-end',
    marginBottom: Spacing.lg,
  },
  heroImage: {
    position: 'absolute',
    width: '100%',
    height: '100%',
  },
  heroFallback: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  heroScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
  },
  heroContent: {
    padding: Spacing.xl,
    gap: Spacing.sm,
  },
  heroBadges: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  heroTitle: {
    color: Colors.onBrand,
  },
  heroMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  heroMetaText: {
    color: Colors.textSubtleOnDark,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.textSubtleOnDark,
    marginHorizontal: Spacing.xs,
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
  exerciseDetails: {
    flex: 1,
    gap: 1,
  },
}));
