import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Alert, StyleSheet, View, Image, Pressable } from 'react-native';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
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
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import {
  FORMAT_LABELS,
  getCategoryMeta,
  LEVEL_LABELS,
  resolveFormat,
  resolveLevel,
  type WorkoutFormat,
} from '@/constants/workout-types';
import { findLibraryExercise } from '@/constants/exercise-library';
import { getProgram } from '@/constants/programs';
import { amrapCapSeconds, buildTimeline, totalRounds, totalSeconds } from '@/utils/session-timeline';
import {
  describeExercise,
  formatSeconds,
  getWorkoutById,
  normalizeExercises,
  Workout,
  type Exercise,
} from '../../services/firestore';
import { isCustomWorkoutId } from '../../services/custom-workouts';
import { haptic } from '@/components/session/session-kit';
import { useUserStore } from '../../store/userStore';
import { useContentStore } from '@/store/contentStore';

const INTENSITY_TONE: Record<string, BadgeTone> = {
  Low: 'success',
  Medium: 'warning',
  High: 'danger',
};

/** One line telling the member how the player will run this workout. */
const describeFormat = (format: WorkoutFormat, workout: Workout, exercises: Exercise[]): string => {
  switch (format) {
    case 'interval': {
      const segments = buildTimeline(format, workout, exercises);
      return `${totalRounds(segments)} rounds of timed work and rest · ${formatSeconds(totalSeconds(segments))} total`;
    }
    case 'timed':
      return `Each move is timed and advances on its own · ${formatSeconds(totalSeconds(buildTimeline(format, workout, exercises)))} total`;
    case 'emom':
      return `A new move starts at the top of every minute for ${buildTimeline(format, workout, exercises).length} minutes`;
    case 'amrap':
      return `As many rounds as possible in ${Math.round(amrapCapSeconds(workout) / 60)} minutes`;
    case 'distance':
      return 'Timed cardio. Enter your distance at the end to see your pace';
    default:
      return 'Work through each exercise at your own pace, with rest timers between them';
  }
};

export default function WorkoutDetailScreen() {
  const { id, program, day } = useLocalSearchParams<{ id: string; program?: string; day?: string }>();
  const router = useRouter();
  const { user, updateUser } = useUserStore();
  const library = useContentStore(s => s.exercises);
  const programList = useContentStore(s => s.programs);
  const programEntry = program ? getProgram(program, programList) : null;
  const isFavorite = !!id && !!user?.favoriteWorkoutIds?.includes(id);
  const isCustom = !!id && isCustomWorkoutId(id);

  const toggleFavorite = async () => {
    if (!user || !id) return;
    haptic.tap();
    const current = user.favoriteWorkoutIds ?? [];
    try {
      await updateUser({
        favoriteWorkoutIds: isFavorite ? current.filter(f => f !== id) : [...current, id],
      });
    } catch {
      Alert.alert('Could not update favourites', 'Please try again.');
    }
  };

  const favoriteButton = (
    <Pressable
      onPress={toggleFavorite}
      accessibilityRole="button"
      accessibilityLabel={isFavorite ? 'Remove from favourites' : 'Add to favourites'}
      accessibilityState={{ selected: isFavorite }}
      hitSlop={10}
      style={styles.favButton}
    >
      <MaterialCommunityIcons
        name={isFavorite ? 'heart' : 'heart-outline'}
        size={24}
        color={isFavorite ? Colors.accent : Colors.primary}
      />
    </Pressable>
  );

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
  const category = getCategoryMeta(workout);
  const format = resolveFormat(workout);
  const level = LEVEL_LABELS[resolveLevel(workout)];
  const equipment = workout.equipment ?? [];
  const muscles = workout.muscleGroups ?? [];

  const stats = [
    { icon: 'clock-outline' as const, label: 'Duration', value: workout.duration },
    { icon: 'fire' as const, label: 'Burn', value: workout.calories },
    { icon: 'signal-cellular-2' as const, label: 'Level', value: level },
  ];

  return (
    <Screen>
      <ScreenHeader
        title={workout.title}
        subtitle={programEntry && day ? `${programEntry.title} · ${day.replace('w', 'Week ').replace('d', ', day ')}` : category.label}
        right={favoriteButton}
      />

      {/* Hero */}
      <Animated.View entering={FadeInUp.delay(60).springify()}>
        <View style={[styles.heroWrap, Elevation.md]}>
          {workout.image ? (
            <Image source={{ uri: workout.image }} style={styles.heroImage} resizeMode="cover" />
          ) : (
            <View style={styles.heroFallback}>
              <ThemedText style={styles.heroEmoji}>
                {category.emoji}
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
            <Badge label={category.label} tone="accent" />
            {isCustom ? <Badge label="Mine" tone="neutral" /> : null}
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

      {/* How it runs, plus what you need */}
      <Animated.View entering={FadeInUp.delay(200).springify()}>
        <Card style={styles.formatCard}>
          <View style={styles.formatRow}>
            <MaterialCommunityIcons name={category.icon} size={20} color={Colors.accent} />
            <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>
              {FORMAT_LABELS[format]}
            </ThemedText>
          </View>
          <ThemedText type="small" style={{ color: Colors.textMuted }}>
            {describeFormat(format, workout, exercises)}
          </ThemedText>

          <View style={styles.tagGroup}>
            <ThemedText type="label" style={{ color: Colors.textMuted }}>EQUIPMENT</ThemedText>
            <View style={styles.tagRow}>
              {equipment.length > 0 ? (
                equipment.map(item => <Badge key={item} label={item} tone="neutral" />)
              ) : (
                <Badge label="None needed" tone="success" />
              )}
            </View>
          </View>

          {muscles.length > 0 ? (
            <View style={styles.tagGroup}>
              <ThemedText type="label" style={{ color: Colors.textMuted }}>TARGETS</ThemedText>
              <View style={styles.tagRow}>
                {muscles.map(m => <Badge key={m} label={m} tone="accent" />)}
              </View>
            </View>
          ) : null}
        </Card>
      </Animated.View>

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
          const entry = findLibraryExercise(exercise.name, library);
          const row = (
            <View style={styles.exerciseRow}>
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
              {entry ? (
                <MaterialCommunityIcons name="information-outline" size={18} color={Colors.textMuted} />
              ) : null}
            </View>
          );
          return entry ? (
            <Link key={`${exercise.name}-${index}`} href={`/exercise/${entry.id}` as any} asChild>
              <Pressable accessibilityRole="button" accessibilityHint="Opens the how-to guide">
                {row}
              </Pressable>
            </Link>
          ) : (
            <View key={`${exercise.name}-${index}`}>{row}</View>
          );
        })}
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(300).springify()}>
        <Button
          label="Start workout"
          icon="play"
          onPress={() =>
            router.push(
              (programEntry && day
                ? `/session/${workout.id}?program=${programEntry.id}&day=${day}`
                : `/session/${workout.id}`) as any,
            )
          }
          disabled={exercises.length === 0}
          style={{ marginTop: Spacing.xl }}
          accessibilityHint="Opens the guided session player"
        />
        {isCustom ? (
          <Button
            label="Edit workout"
            icon="pencil-outline"
            variant="ghost"
            onPress={() => router.push(`/custom/edit?id=${workout.id}` as any)}
            style={{ marginTop: Spacing.sm }}
          />
        ) : null}
      </Animated.View>
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  favButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  formatCard: {
    marginBottom: Spacing.xl,
    gap: Spacing.sm,
  },
  formatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  tagGroup: {
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  exerciseIndex: {
    width: 28,
    height: 28,
    borderRadius: Layout.radius.full,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
