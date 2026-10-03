import { useEffect, useMemo, useState } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonList } from '@/components/ui/skeleton';
import { BarChart, HorizontalBars } from '@/components/ui/bar-chart';
import { Colors, Spacing, themed } from '@/constants/theme';
import { EMPTY_STATE_IMAGES } from '@/constants/media';
import { findLibraryExercise } from '@/constants/exercise-library';
import { CATEGORY_META } from '@/constants/workout-types';
import {
  categoryBreakdown,
  currentStreak,
  exerciseProgress,
  longestStreak,
  personalRecords,
  weeklyActivity,
} from '@/utils/stats';
import { subscribeToWorkoutLogs, type WorkoutLog } from '../services/workout-logs';
import { useUserStore } from '../store/userStore';
import { useContentStore } from '@/store/contentStore';

const shortDate = (date: Date) =>
  date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Streaks, weekly volume, category mix, personal records and lift progress. */
export default function StatsScreen() {
  const router = useRouter();
  const { user } = useUserStore();
  const library = useContentStore(s => s.exercises);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [liftChoice, setLiftChoice] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    return subscribeToWorkoutLogs(
      user.id,
      records => {
        setLogs(records);
        setLoading(false);
      },
      error => {
        console.error('Could not load stats:', error);
        setLoading(false);
      },
      300,
    );
  }, [user]);

  const weeks = useMemo(() => weeklyActivity(logs, 8), [logs]);
  const categories = useMemo(() => categoryBreakdown(logs), [logs]);
  const records = useMemo(
    () =>
      [...personalRecords(logs).values()].sort(
        (a, b) => (b.achievedAt?.getTime() ?? 0) - (a.achievedAt?.getTime() ?? 0),
      ),
    [logs],
  );

  // Default to the most recently improved lift until the member picks one.
  const lift = liftChoice ?? records[0]?.name ?? null;
  const progress = useMemo(
    () => (lift ? exerciseProgress(logs, lift).slice(-10) : []),
    [logs, lift],
  );

  if (!user) return null;

  const thisWeek = weeks[weeks.length - 1];
  const tiles = [
    { icon: 'fire' as const, label: 'Current streak', value: `${currentStreak(logs)}d` },
    { icon: 'trophy-outline' as const, label: 'Best streak', value: `${longestStreak(logs)}d` },
    { icon: 'clock-outline' as const, label: 'This week', value: `${thisWeek?.minutes ?? 0}m` },
    { icon: 'dumbbell' as const, label: 'Sessions', value: String(logs.length) },
  ];

  return (
    <Screen>
      <ScreenHeader title="Stats & records" />

      {loading ? (
        <SkeletonList count={4} />
      ) : logs.length === 0 ? (
        <EmptyState
          image={EMPTY_STATE_IMAGES.history}
          icon="chart-bar"
          title="No stats yet"
          message="Finish a workout and your streaks, weekly minutes and records will appear here."
          actionLabel="Browse workouts"
          onAction={() => router.push('/workouts')}
        />
      ) : (
        <>
          <Animated.View entering={FadeInUp.delay(40).springify()} style={styles.tiles}>
            {tiles.map(tile => (
              <Card key={tile.label} style={styles.tile}>
                <MaterialCommunityIcons name={tile.icon} size={18} color={Colors.accent} />
                <ThemedText type="heading1" style={{ color: Colors.primary }}>{tile.value}</ThemedText>
                <ThemedText type="label" style={{ color: Colors.textMuted }}>{tile.label.toUpperCase()}</ThemedText>
              </Card>
            ))}
          </Animated.View>

          <Animated.View entering={FadeInUp.delay(100).springify()}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>Minutes per week</ThemedText>
            <Card>
              <BarChart
                data={weeks.map(w => ({
                  key: w.weekStart.toISOString(),
                  label: shortDate(w.weekStart),
                  value: w.minutes,
                  description: `Week of ${shortDate(w.weekStart)} · ${w.sessions} ${w.sessions === 1 ? 'session' : 'sessions'}`,
                }))}
                formatValue={v => `${v} min`}
                labelEvery={2}
              />
            </Card>
          </Animated.View>

          {categories.length > 0 ? (
            <Animated.View entering={FadeInUp.delay(160).springify()}>
              <ThemedText type="subtitle" style={styles.sectionTitle}>Workouts by type</ThemedText>
              <Card>
                <HorizontalBars
                  data={categories.map(c => ({
                    key: c.category,
                    label: `${CATEGORY_META[c.category].emoji} ${CATEGORY_META[c.category].label}`,
                    value: c.count,
                    description: CATEGORY_META[c.category].label,
                  }))}
                  formatValue={v => String(v)}
                />
              </Card>
            </Animated.View>
          ) : null}

          <Animated.View entering={FadeInUp.delay(220).springify()}>
            <ThemedText type="subtitle" style={styles.sectionTitle}>Personal records</ThemedText>
            {records.length === 0 ? (
              <Card>
                <ThemedText type="small" style={{ color: Colors.textMuted }}>
                  Log weights in a strength workout to start tracking your best lifts.
                </ThemedText>
              </Card>
            ) : (
              records.slice(0, 8).map(record => {
                const entry = findLibraryExercise(record.name, library);
                return (
                  <Pressable
                    key={record.name}
                    disabled={!entry}
                    onPress={() => entry && router.push(`/exercise/${entry.id}` as any)}
                    accessibilityRole={entry ? 'button' : undefined}
                    style={({ pressed }) => [styles.recordRow, pressed && { opacity: 0.85 }]}
                  >
                    <MaterialCommunityIcons name="trophy" size={20} color={Colors.expiringAmber} />
                    <View style={{ flex: 1 }}>
                      <ThemedText type="defaultSemiBold" style={{ color: Colors.primary }}>{record.name}</ThemedText>
                      <ThemedText type="caption" style={{ color: Colors.textMuted }}>
                        Est. 1RM {record.bestOneRepMax} kg
                        {record.achievedAt ? ` · ${shortDate(record.achievedAt)}` : ''}
                      </ThemedText>
                    </View>
                    <ThemedText type="heading3" style={{ color: Colors.primary }}>
                      {record.bestWeightKg} kg × {record.repsAtBest}
                    </ThemedText>
                  </Pressable>
                );
              })
            )}
          </Animated.View>

          {records.length > 0 && lift ? (
            <Animated.View entering={FadeInUp.delay(280).springify()}>
              <ThemedText type="subtitle" style={styles.sectionTitle}>Lift progress</ThemedText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
                style={{ marginBottom: Spacing.md, flexGrow: 0 }}
              >
                {records.map(r => (
                  <Chip key={r.name} label={r.name} selected={r.name === lift} onPress={() => setLiftChoice(r.name)} />
                ))}
              </ScrollView>
              <Card>
                <BarChart
                  data={progress.map((p, i) => ({
                    key: `${p.date.getTime()}-${i}`,
                    label: shortDate(p.date),
                    value: p.topWeightKg,
                    description: `${shortDate(p.date)} · top set`,
                  }))}
                  formatValue={v => `${v} kg`}
                  labelEvery={progress.length > 6 ? 2 : 1}
                />
              </Card>
            </Animated.View>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = themed(() => StyleSheet.create({
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    gap: 2,
  },
  sectionTitle: {
    color: Colors.primary,
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    padding: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.sm,
  },
  chipRow: {
    gap: Spacing.sm,
  },
}));
