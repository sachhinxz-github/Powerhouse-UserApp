import { useEffect, useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View, StyleSheet, Pressable, RefreshControl, Text, ScrollView } from 'react-native';
import Animated, { FadeInUp, Layout as ReanimatedLayout } from 'react-native-reanimated';
import { Link, useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonList } from '@/components/ui/skeleton';
import { TextField } from '@/components/ui/text-field';
import { Colors, Elevation, Layout, Spacing, themed } from '@/constants/theme';
import { EMPTY_STATE_IMAGES } from '@/constants/media';
import {
  CATEGORY_META,
  EMPTY_FILTERS,
  filterWorkouts,
  FORMAT_LABELS,
  getCategoryMeta,
  hasActiveFilters,
  LEVEL_LABELS,
  resolveCategory,
  resolveFormat,
  resolveLevel,
  WORKOUT_CATEGORIES,
  WORKOUT_LEVELS,
  type WorkoutFilters,
} from '@/constants/workout-types';
import { Button } from '@/components/ui/button';
import { getWorkouts, subscribeToWorkouts, Workout } from '../../services/firestore';
import { isCustomWorkoutId, subscribeToCustomWorkouts, type CustomWorkout } from '../../services/custom-workouts';
import { useUserStore } from '../../store/userStore';
import { cacheWorkouts, getCachedWorkouts } from '../../services/offline';

/** Intensity maps onto the shared badge tones so colour stays meaningful. */
const INTENSITY_TONE: Record<string, BadgeTone> = {
  Low: 'success',
  Medium: 'warning',
  High: 'danger',
};

const DURATION_OPTIONS = [20, 30, 45, 60];

export default function WorkoutsScreen() {
  const router = useRouter();
  const { user } = useUserStore();
  const [catalogue, setCatalogue] = useState<Workout[]>([]);
  const [mine, setMine] = useState<CustomWorkout[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** True while showing the on-device copy because Firestore is unreachable. */
  const [fromCache, setFromCache] = useState(false);
  const [filters, setFilters] = useState<WorkoutFilters>(EMPTY_FILTERS);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // Live catalogue: staff edits in the admin app show up without a reload.
  useEffect(() => {
    const unsubscribe = subscribeToWorkouts(
      data => {
        setCatalogue(data);
        setError(null);
        setFromCache(false);
        setLoading(false);
        void cacheWorkouts(data);
      },
      async err => {
        console.error('Error subscribing to workouts:', err);
        const cached = await getCachedWorkouts();
        if (cached?.length) {
          setCatalogue(cached);
          setFromCache(true);
        } else {
          setError('We could not load the workout catalogue.');
        }
        setLoading(false);
      },
    );
    return unsubscribe;
  }, []);

  // The member's own workouts. A failure here should not hide the catalogue.
  useEffect(() => {
    if (!user) return;
    return subscribeToCustomWorkouts(user.id, setMine, err =>
      console.warn('Could not load custom workouts:', err),
    );
  }, [user]);

  const workouts: Workout[] = useMemo(() => [...mine, ...catalogue], [mine, catalogue]);
  const favoriteIds = useMemo(() => new Set(user?.favoriteWorkoutIds ?? []), [user?.favoriteWorkoutIds]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      setCatalogue(await getWorkouts());
      setError(null);
    } catch (err) {
      console.error('Error refreshing workouts:', err);
      setError('We could not load the workout catalogue.');
    } finally {
      setRefreshing(false);
    }
  };

  // Only offer categories the catalogue actually has, in the canonical order.
  const categories = useMemo(() => {
    const present = new Set(workouts.map(resolveCategory));
    return WORKOUT_CATEGORIES.filter(c => present.has(c));
  }, [workouts]);

  const visible = useMemo(() => {
    const filtered = filterWorkouts(workouts, filters);
    return favoritesOnly ? filtered.filter(w => w.id && favoriteIds.has(w.id)) : filtered;
  }, [workouts, filters, favoritesOnly, favoriteIds]);
  const anyFilter = hasActiveFilters(filters) || favoritesOnly;
  const clearAll = () => {
    setFilters(EMPTY_FILTERS);
    setFavoritesOnly(false);
  };

  const update = (patch: Partial<WorkoutFilters>) => setFilters(f => ({ ...f, ...patch }));
  const toggle = <K extends keyof WorkoutFilters>(key: K, value: WorkoutFilters[K]) =>
    setFilters(f => ({ ...f, [key]: f[key] === value ? EMPTY_FILTERS[key] : value }));

  const advancedCount =
    (filters.level ? 1 : 0) + (filters.maxDuration ? 1 : 0) + (filters.noEquipment ? 1 : 0);

  return (
    <Screen
      withTabInset
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
      }
    >
      <View style={styles.pageHeader}>
        <ThemedText type="title" style={{ color: Colors.primary }}>Workouts</ThemedText>
        <ThemedText type="body" style={{ color: Colors.textMuted, marginTop: Spacing.xs }}>
          {loading
            ? 'Loading the catalogue...'
            : anyFilter
              ? `${visible.length} of ${workouts.length} routines match`
              : `${workouts.length} ${workouts.length === 1 ? 'routine' : 'routines'} ready to go`}
        </ThemedText>
      </View>

      {fromCache ? (
        <View style={styles.offlineNote}>
          <MaterialCommunityIcons name="cloud-off-outline" size={16} color={Colors.expiringText} />
          <ThemedText type="small" style={{ color: Colors.expiringText, flex: 1 }}>
            Offline: showing your saved copy of the catalogue.
          </ThemedText>
        </View>
      ) : null}

      {!loading && !error ? (
        <View style={styles.actions}>
          <Button
            label="AI builder"
            icon="creation"
            size="sm"
            fullWidth={false}
            onPress={() => router.push('/ai-builder' as any)}
            style={{ flex: 1 }}
          />
          <Button
            label="Create"
            icon="plus"
            size="sm"
            variant="secondary"
            fullWidth={false}
            onPress={() => router.push('/custom/edit' as any)}
            style={{ flex: 1 }}
          />
          <Button
            label="Programs"
            icon="calendar-check-outline"
            size="sm"
            variant="secondary"
            fullWidth={false}
            onPress={() => router.push('/programs' as any)}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}

      {!loading && !error && workouts.length > 0 ? (
        <>
          <TextField
            icon="magnify"
            placeholder="Search workouts, exercises, muscles"
            value={filters.query}
            onChangeText={query => update({ query })}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search workouts"
            containerStyle={{ marginBottom: Spacing.md }}
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
            style={styles.chipScroller}
          >
            <Chip
              label="All"
              selected={filters.category === null && !favoritesOnly}
              onPress={() => {
                update({ category: null });
                setFavoritesOnly(false);
              }}
            />
            {favoriteIds.size > 0 ? (
              <Chip
                label="Favourites"
                emoji="♥"
                selected={favoritesOnly}
                onPress={() => setFavoritesOnly(v => !v)}
              />
            ) : null}
            {categories.map(category => (
              <Chip
                key={category}
                label={CATEGORY_META[category].label}
                emoji={CATEGORY_META[category].emoji}
                selected={filters.category === category}
                onPress={() => toggle('category', category)}
              />
            ))}
          </ScrollView>

          <Pressable
            onPress={() => setShowMoreFilters(v => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showMoreFilters }}
            style={styles.moreToggle}
            hitSlop={6}
          >
            <MaterialCommunityIcons name="tune-variant" size={16} color={Colors.accent} />
            <ThemedText type="smallBold" style={{ color: Colors.accent }}>
              Filters{advancedCount ? ` (${advancedCount})` : ''}
            </ThemedText>
            <MaterialCommunityIcons
              name={showMoreFilters ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={Colors.accent}
            />
            {anyFilter ? (
              <Pressable
                onPress={clearAll}
                accessibilityRole="button"
                hitSlop={6}
                style={{ marginLeft: 'auto' }}
              >
                <ThemedText type="smallBold" style={{ color: Colors.textMuted }}>Clear all</ThemedText>
              </Pressable>
            ) : null}
          </Pressable>

          {showMoreFilters ? (
            <View style={styles.filterPanel}>
              <ThemedText type="label" style={styles.filterLabel}>LEVEL</ThemedText>
              <View style={styles.wrapRow}>
                {WORKOUT_LEVELS.map(level => (
                  <Chip
                    key={level}
                    label={LEVEL_LABELS[level]}
                    selected={filters.level === level}
                    onPress={() => toggle('level', level)}
                  />
                ))}
              </View>

              <ThemedText type="label" style={styles.filterLabel}>DURATION</ThemedText>
              <View style={styles.wrapRow}>
                {DURATION_OPTIONS.map(minutes => (
                  <Chip
                    key={minutes}
                    label={`≤ ${minutes} min`}
                    selected={filters.maxDuration === minutes}
                    onPress={() => toggle('maxDuration', minutes)}
                  />
                ))}
              </View>

              <ThemedText type="label" style={styles.filterLabel}>EQUIPMENT</ThemedText>
              <View style={styles.wrapRow}>
                <Chip
                  label="No equipment"
                  selected={filters.noEquipment}
                  onPress={() => update({ noEquipment: !filters.noEquipment })}
                />
              </View>
            </View>
          ) : null}
        </>
      ) : null}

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
      ) : visible.length === 0 ? (
        <EmptyState
          icon="filter-remove-outline"
          title="No matches"
          message="Nothing fits those filters. Try widening them."
          actionLabel="Clear filters"
          onAction={clearAll}
        />
      ) : (
        visible.map((workout, index) => {
          const category = getCategoryMeta(workout);
          const level = LEVEL_LABELS[resolveLevel(workout)];
          return (
            <Link key={workout.id} href={`/workout/${workout.id}` as any} asChild>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${workout.title}. ${category.label}, ${level}. ${workout.duration}, ${workout.intensity} intensity.`}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <Animated.View
                  entering={FadeInUp.delay(Math.min(index, 8) * 60).springify()}
                  layout={ReanimatedLayout.springify()}
                  style={[styles.card, Elevation.sm]}
                >
                  <View style={styles.emojiTile}>
                    <Text style={styles.emoji}>{category.emoji}</Text>
                  </View>

                  <View style={styles.details}>
                    <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }} numberOfLines={1}>
                      {workout.title}
                    </ThemedText>

                    <View style={styles.metaRow}>
                      <MaterialCommunityIcons name="clock-outline" size={13} color={Colors.textMuted} />
                      <ThemedText type="small" style={styles.meta}>{workout.duration}</ThemedText>
                      <View style={styles.dot} />
                      <ThemedText type="small" style={styles.meta}>{level}</ThemedText>
                      <View style={styles.dot} />
                      <ThemedText type="small" style={styles.meta} numberOfLines={1}>
                        {FORMAT_LABELS[resolveFormat(workout)]}
                      </ThemedText>
                    </View>

                    <View style={styles.badgeRow}>
                      <Badge label={category.label} tone="accent" />
                      {workout.id && isCustomWorkoutId(workout.id) ? <Badge label="Mine" tone="neutral" /> : null}
                      {workout.id && favoriteIds.has(workout.id) ? <Badge label="♥" tone="accent" /> : null}
                      <Badge
                        label={workout.intensity}
                        tone={INTENSITY_TONE[workout.intensity] ?? 'neutral'}
                      />
                    </View>
                  </View>

                  <MaterialCommunityIcons name="chevron-right" size={22} color={Colors.textMuted} />
                </Animated.View>
              </Pressable>
            </Link>
          );
        })
      )}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  pageHeader: {
    marginBottom: Spacing.lg,
  },
  offlineNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.expiringBg,
    borderRadius: Layout.radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  chipScroller: {
    marginBottom: Spacing.sm,
    flexGrow: 0,
  },
  chipRow: {
    gap: Spacing.sm,
    paddingRight: Spacing.lg,
  },
  moreToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  filterPanel: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
    gap: Spacing.sm,
  },
  filterLabel: {
    color: Colors.textMuted,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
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
    flexShrink: 1,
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
}));
