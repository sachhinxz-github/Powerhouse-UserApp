import { useEffect, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View, StyleSheet, Pressable, RefreshControl, Text } from 'react-native';
import Animated, { FadeInUp, Layout as ReanimatedLayout } from 'react-native-reanimated';
import { Link } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonList } from '@/components/ui/skeleton';
import { Colors, Elevation, Layout, Spacing } from '@/constants/theme';
import { EMPTY_STATE_IMAGES } from '@/constants/media';
import { getEmojiForWorkoutType } from '@/utils/workout-icons';
import { getWorkouts, subscribeToWorkouts, Workout } from '../../services/firestore';

/** Intensity maps onto the shared badge tones so colour stays meaningful. */
const INTENSITY_TONE: Record<string, BadgeTone> = {
  Low: 'success',
  Medium: 'warning',
  High: 'danger',
};

export default function WorkoutsScreen() {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live catalogue: staff edits in the admin app show up without a reload.
  useEffect(() => {
    const unsubscribe = subscribeToWorkouts(
      data => {
        setWorkouts(data);
        setError(null);
        setLoading(false);
      },
      err => {
        console.error('Error subscribing to workouts:', err);
        setError('We could not load the workout catalogue.');
        setLoading(false);
      },
    );
    return unsubscribe;
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      setWorkouts(await getWorkouts());
      setError(null);
    } catch (err) {
      console.error('Error refreshing workouts:', err);
      setError('We could not load the workout catalogue.');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Screen
      withTabInset
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
      }
    >
      <View style={styles.pageHeader}>
        <ThemedText type="title" style={{ color: Colors.primary }}>Workouts</ThemedText>
        <ThemedText type="body" style={{ color: Colors.textMuted, marginTop: Spacing.xs }}>
          {loading
            ? 'Loading the catalogue...'
            : `${workouts.length} ${workouts.length === 1 ? 'routine' : 'routines'} ready to go`}
        </ThemedText>
      </View>

      {loading ? (
        <SkeletonList count={4} />
      ) : error ? (
        <EmptyState
          icon="wifi-off"
          tone="error"
          title="Could not load workouts"
          message={error}
          actionLabel="Try again"
          onAction={onRefresh}
        />
      ) : workouts.length === 0 ? (
        <EmptyState
          image={EMPTY_STATE_IMAGES.workouts}
          icon="dumbbell"
          title="No workouts yet"
          message="Your gym has not published any routines. Pull down to refresh."
        />
      ) : (
        workouts.map((workout, index) => (
          <Link key={workout.id} href={`/workout/${workout.id}` as any} asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${workout.title}. ${workout.duration}, ${workout.intensity} intensity.`}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Animated.View
                entering={FadeInUp.delay(Math.min(index, 8) * 60).springify()}
                layout={ReanimatedLayout.springify()}
                style={[styles.card, Elevation.sm]}
              >
                <View style={styles.emojiTile}>
                  <Text style={styles.emoji}>{getEmojiForWorkoutType(workout.type)}</Text>
                </View>

                <View style={styles.details}>
                  <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }} numberOfLines={1}>
                    {workout.title}
                  </ThemedText>

                  <View style={styles.metaRow}>
                    <MaterialCommunityIcons name="clock-outline" size={13} color={Colors.textMuted} />
                    <ThemedText type="small" style={styles.meta}>{workout.duration}</ThemedText>
                    <View style={styles.dot} />
                    <MaterialCommunityIcons name="fire" size={13} color={Colors.textMuted} />
                    <ThemedText type="small" style={styles.meta}>{workout.calories}</ThemedText>
                  </View>

                  <View style={styles.badgeRow}>
                    <Badge
                      label={workout.intensity}
                      tone={INTENSITY_TONE[workout.intensity] ?? 'neutral'}
                    />
                    <Badge label={workout.type} tone="accent" />
                  </View>
                </View>

                <MaterialCommunityIcons name="chevron-right" size={22} color={Colors.textMuted} />
              </Animated.View>
            </Pressable>
          </Link>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    marginBottom: Spacing.xl,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    padding: Spacing.lg,
    borderRadius: Layout.radius.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emojiTile: {
    width: 52,
    height: 52,
    borderRadius: Layout.radius.md,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  emoji: {
    fontSize: 24,
  },
  details: {
    flex: 1,
    gap: Spacing.xs,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  meta: {
    color: Colors.textMuted,
  },
  dot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.textMuted,
    marginHorizontal: Spacing.xs,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.995 }],
  },
});
